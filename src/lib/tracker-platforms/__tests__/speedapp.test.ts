// src/lib/tracker-platforms/__tests__/speedapp.test.ts
//
// RetroFlix and SpeedApp share one API: GET /api/me behind a Bearer token,
// with the class as a numeric id. The key sets below are the ones each site
// sent when the adapter was written in November 2026. Every value is invented.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { SpeedAppAdapter } from "../adapters/speedapp"

const HOST = "speedapp.example"
const BASE = `https://${HOST}`
const TOKEN = "test-token"

const SPEEDAPP_RESPONSE = {
  username: "ExampleUser",
  id: 12345,
  class: 2,
  uploaded: 1234567890123,
  downloaded: 234567890123,
  credits: 4242,
  created_at: "2020-05-17T08:30:00.000000Z",
  seeding_count: 12,
  warned: false,
  hit_and_run_count: 1,
  free_leech_tokens: 3,
}

const RETROFLIX_RESPONSE = {
  username: "ExampleUser",
  user_id: 12345,
  class: 3,
  uploaded: 1234567890123,
  downloaded: 234567890123,
  seed_bonus: "77.50",
  created_at: "2019-09-21T10:00:00.000000Z",
  last_seen_at: "2026-01-01T00:00:00.000000Z",
  avatar_url: "https://retroflix.example/avatars/12345.png",
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe("SpeedAppAdapter.fetchStats", () => {
  it("maps SpeedApp's response and sends the token as Bearer", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockImplementation(async () => jsonResponse(SPEEDAPP_RESPONSE))

    const stats = await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")

    const [url, init] = fetchSpy.mock.calls[0]
    expect(String(url)).toBe(`${BASE}/api/me`)
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${TOKEN}`)
    expect(stats.username).toBe("ExampleUser")
    expect(stats.group).toBe("2")
    expect(stats.uploadedBytes).toBe(1234567890123n)
    expect(stats.downloadedBytes).toBe(234567890123n)
    expect(stats.bufferBytes).toBe(1000000000000n)
    expect(stats.seedbonus).toBe(4242)
    expect(stats.seedingCount).toBe(12)
    expect(stats.hitAndRuns).toBe(1)
    expect(stats.freeleechTokens).toBe(3)
    expect(stats.remoteUserId).toBe(12345)
    expect(stats.joinedDate).toBe("2020-05-17T08:30:00.000000Z")
  })

  it("reads RetroFlix's bonus spelling and avatar, and nothing it does not send", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(RETROFLIX_RESPONSE))

    const stats = await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")

    expect(stats.group).toBe("3")
    expect(stats.seedbonus).toBe(77.5)
    expect(stats.avatarUrl).toBe("https://retroflix.example/avatars/12345.png")
    expect(stats.seedingCount).toBeNull()
    expect(stats.hitAndRuns).toBeNull()
    expect(stats.freeleechTokens).toBeNull()
    expect(stats.warned).toBeNull()
    // last_seen_at is not read: whether a poll moves it is unknown.
    expect(stats.lastAccessDate).toBeUndefined()
  })

  it("reports what neither site sends as null", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(SPEEDAPP_RESPONSE))

    const stats = await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")

    expect(stats.leechingCount).toBeNull()
    expect(stats.requiredRatio).toBeNull()
  })

  it("reads SpeedApp's warned flag and leaves it null when it is missing or not a boolean", async () => {
    const { warned: _warned, ...rest } = SPEEDAPP_RESPONSE
    vi.spyOn(global, "fetch")
      .mockImplementationOnce(async () => jsonResponse({ ...SPEEDAPP_RESPONSE, warned: true }))
      .mockImplementationOnce(async () => jsonResponse(SPEEDAPP_RESPONSE))
      .mockImplementationOnce(async () => jsonResponse(rest))
      .mockImplementationOnce(async () => jsonResponse({ ...SPEEDAPP_RESPONSE, warned: 1 }))

    const adapter = new SpeedAppAdapter()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).warned).toBe(true)
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).warned).toBe(false)
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).warned).toBeNull()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).warned).toBeNull()
  })

  it("reads the member id from user_id or id, and leaves it unset when neither is sent", async () => {
    const { id: _id, ...rest } = SPEEDAPP_RESPONSE
    vi.spyOn(global, "fetch")
      .mockImplementationOnce(async () => jsonResponse(RETROFLIX_RESPONSE))
      .mockImplementationOnce(async () => jsonResponse(rest))

    const adapter = new SpeedAppAdapter()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).remoteUserId).toBe(12345)
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).remoteUserId).toBeUndefined()
  })

  it("reports a missing or blank class as null", async () => {
    const { class: _class, ...rest } = SPEEDAPP_RESPONSE
    vi.spyOn(global, "fetch")
      .mockImplementationOnce(async () => jsonResponse(rest))
      .mockImplementationOnce(async () => jsonResponse({ ...rest, class: "  " }))

    const adapter = new SpeedAppAdapter()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).group).toBeNull()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).group).toBeNull()
  })

  it("derives the ratio for a zero-download account", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () =>
      jsonResponse({ ...SPEEDAPP_RESPONSE, downloaded: 0 })
    )

    const stats = await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")

    expect(stats.ratio).toBe(Number.POSITIVE_INFINITY)
  })

  it.each(["uploaded", "downloaded"] as const)(
    "fails naming the host and field when %s is missing",
    async (field) => {
      const { [field]: _omitted, ...rest } = SPEEDAPP_RESPONSE
      vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(rest))

      await expect(new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")).rejects.toThrow(
        `Unexpected response from ${HOST}`
      )
    }
  )

  it("fails on a non-numeric byte total instead of storing zero", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () =>
      jsonResponse({ ...SPEEDAPP_RESPONSE, uploaded: "" })
    )

    await expect(new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")).rejects.toThrow(HOST)
  })

  it("rejects a refused token", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () =>
      jsonResponse({ error: true, message: "Unauthorized. Please authenticate." }, 401)
    )

    await expect(new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")).rejects.toThrow()
  })

  it("refuses a token with a line break before any request", async () => {
    const fetchSpy = vi.spyOn(global, "fetch")

    await expect(new SpeedAppAdapter().fetchStats(BASE, "abc\ndef", "/api/me")).rejects.toThrow()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe("SpeedAppAdapter.fetchRaw", () => {
  it("returns the unmodified body", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(SPEEDAPP_RESPONSE))

    const calls = await new SpeedAppAdapter().fetchRaw(BASE, TOKEN, "/api/me")

    expect(calls).toEqual([
      { label: "User Stats", endpoint: "/api/me", data: SPEEDAPP_RESPONSE, error: null },
    ])
  })

  it("flags a 200 body the poll would reject", async () => {
    const { uploaded: _uploaded, ...rest } = SPEEDAPP_RESPONSE
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(rest))

    const calls = await new SpeedAppAdapter().fetchRaw(BASE, TOKEN, "/api/me")

    expect(calls[0].data).toEqual(rest)
    expect(calls[0].error).toContain(`Unexpected response from ${HOST}`)
  })

  it("reports a failed request instead of throwing", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse({}, 403))

    const calls = await new SpeedAppAdapter().fetchRaw(BASE, TOKEN, "/api/me")

    expect(calls[0].data).toBeNull()
    expect(calls[0].error).toBeTruthy()
  })
})
