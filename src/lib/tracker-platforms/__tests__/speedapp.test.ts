// src/lib/tracker-platforms/__tests__/speedapp.test.ts
//
// RetroFlix and SpeedApp run the same software: GET /api/me behind a Bearer
// token, with the class as a numeric id. The keys are the ones both sites sent
// on 2026-12-29. Every value is invented.
import { beforeEach, describe, expect, it, vi } from "vitest"
import { retroflix } from "@/data/trackers/retroflix"
import { speedapp } from "@/data/trackers/speedapp"
import { buildFetchOptions } from ".."
import { SpeedAppAdapter } from "../adapters/speedapp"

const HOST = "speedapp.example"
const BASE = `https://${HOST}`
const TOKEN = "test-token"

const RESPONSE = {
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
  it("maps the response and sends the token as Bearer", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockImplementation(async () => jsonResponse(RESPONSE))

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

  it.each([
    [speedapp, "Power User", "Coder"],
    [retroflix, "Movie Lover", "Special Effects"],
  ])(
    "names the class from the registry entry, and shows an unknown id as sent",
    async (entry, second, last) => {
      const options = buildFetchOptions({ entry })
      const group = async (id: number) => {
        vi.spyOn(global, "fetch").mockImplementationOnce(async () =>
          jsonResponse({ ...RESPONSE, class: id })
        )
        return (await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me", options)).group
      }

      expect(await group(2)).toBe(second)
      expect(await group(21)).toBe(last)
      expect(await group(22)).toBe("22")
    }
  )

  it("reports what the API does not send as null", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(RESPONSE))

    const stats = await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")

    expect(stats.leechingCount).toBeNull()
    expect(stats.requiredRatio).toBeNull()
  })

  it("reads the warned flag and leaves it null when it is missing or not a boolean", async () => {
    const { warned: _warned, ...rest } = RESPONSE
    vi.spyOn(global, "fetch")
      .mockImplementationOnce(async () => jsonResponse({ ...RESPONSE, warned: true }))
      .mockImplementationOnce(async () => jsonResponse(RESPONSE))
      .mockImplementationOnce(async () => jsonResponse(rest))
      .mockImplementationOnce(async () => jsonResponse({ ...RESPONSE, warned: 1 }))

    const adapter = new SpeedAppAdapter()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).warned).toBe(true)
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).warned).toBe(false)
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).warned).toBeNull()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).warned).toBeNull()
  })

  it("leaves the member id unset when it is missing", async () => {
    const { id: _id, ...rest } = RESPONSE
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(rest))

    const stats = await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")

    expect(stats.remoteUserId).toBeUndefined()
  })

  it("reads a bonus balance sent as a string", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () =>
      jsonResponse({ ...RESPONSE, credits: "77.50" })
    )

    const stats = await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")

    expect(stats.seedbonus).toBe(77.5)
  })

  it("reports a missing or blank class as null", async () => {
    const { class: _class, ...rest } = RESPONSE
    vi.spyOn(global, "fetch")
      .mockImplementationOnce(async () => jsonResponse(rest))
      .mockImplementationOnce(async () => jsonResponse({ ...rest, class: "  " }))

    const adapter = new SpeedAppAdapter()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).group).toBeNull()
    expect((await adapter.fetchStats(BASE, TOKEN, "/api/me")).group).toBeNull()
  })

  it("derives the ratio for a zero-download account", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () =>
      jsonResponse({ ...RESPONSE, downloaded: 0 })
    )

    const stats = await new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")

    expect(stats.ratio).toBe(Number.POSITIVE_INFINITY)
  })

  it.each(["uploaded", "downloaded"] as const)(
    "fails naming the host and field when %s is missing",
    async (field) => {
      const { [field]: _omitted, ...rest } = RESPONSE
      vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(rest))

      await expect(new SpeedAppAdapter().fetchStats(BASE, TOKEN, "/api/me")).rejects.toThrow(
        `Unexpected response from ${HOST}`
      )
    }
  )

  it("fails on a non-numeric byte total instead of storing zero", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () =>
      jsonResponse({ ...RESPONSE, uploaded: "" })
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
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(RESPONSE))

    const calls = await new SpeedAppAdapter().fetchRaw(BASE, TOKEN, "/api/me")

    expect(calls).toEqual([
      { label: "User Stats", endpoint: "/api/me", data: RESPONSE, error: null },
    ])
  })

  it("flags a 200 body the poll would reject", async () => {
    const { uploaded: _uploaded, ...rest } = RESPONSE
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
