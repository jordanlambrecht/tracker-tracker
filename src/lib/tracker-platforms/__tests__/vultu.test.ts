// src/lib/tracker-platforms/__tests__/vultu.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest"
import { vultu } from "@/data/trackers/vultu"
import { VultuAdapter } from "../adapters/vultu"

// The example response from vultu's own API page (https://vultu.org/help/api,
// "Estatísticas"), read on 2026-12-24. The figures are the site's made-up ones.
const ME = {
  username: "fulano",
  joinedAt: "2026-10-21T18:04:11Z",
  class: "PowerUser",
  uploaded: 3529343623987,
  uploadedEarned: 3188548907827,
  downloaded: 1462364162048,
  gold: 18420,
  seeding: 148,
  leeching: 2,
  seedSize: 5299720601190,
  seedtimeSeconds: 20822400,
  hitAndRuns: 1,
  warnings: 0,
  invites: 2,
  uploads: 37,
  requestsFilled: 4,
}

const BASE = "https://vultu.org"
const PATH = "/api/v1/me"
const okResponse = (body: unknown) => ({ ok: true, json: async () => body }) as Response
const mockBody = (body: unknown) =>
  vi.spyOn(global, "fetch").mockResolvedValueOnce(okResponse(body))
const without = (...keys: (keyof typeof ME)[]) =>
  Object.fromEntries(Object.entries(ME).filter(([k]) => !keys.includes(k as keyof typeof ME)))

describe("VultuAdapter.fetchStats", () => {
  const adapter = new VultuAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("maps the /api/v1/me response into TrackerStats", async () => {
    mockBody(ME)

    const stats = await adapter.fetchStats(BASE, "key", PATH)

    expect(stats.username).toBe("fulano")
    // The total with store credit, not uploadedEarned: the ratio counts it.
    expect(stats.uploadedBytes).toBe(3529343623987n)
    expect(stats.downloadedBytes).toBe(1462364162048n)
    expect(stats.ratio).toBeCloseTo(3529343623987 / 1462364162048, 4)
    expect(stats.bufferBytes).toBe(3529343623987n - 1462364162048n)
    expect(stats.seedingCount).toBe(148)
    expect(stats.leechingCount).toBe(2)
    expect(stats.seedbonus).toBe(18420)
    expect(stats.hitAndRuns).toBe(1)
    expect(stats.warned).toBe(false)
    expect(stats.joinedDate).toBe("2026-10-21T18:04:11Z")
  })

  it("leaves fields vultu does not report as null", async () => {
    mockBody(ME)

    const stats = await adapter.fetchStats(BASE, "key", PATH)

    expect(stats.requiredRatio).toBeNull()
    expect(stats.freeleechTokens).toBeNull()
  })

  it("names every class the API sends as the registry ladder does", async () => {
    const ladder = vultu.userClasses.map((c) => c.name)
    const names: (string | null)[] = []
    for (const cls of ["Leech", "User", "PowerUser", "Elite", "Veteran", "Legend", "Immortal"]) {
      mockBody({ ...ME, class: cls })
      names.push((await adapter.fetchStats(BASE, "key", PATH)).group)
    }
    expect(names).toEqual(ladder.slice(0, names.length))
  })

  it("reports a missing or blank class as null", async () => {
    for (const body of [without("class"), { ...ME, class: " " }]) {
      mockBody(body)
      expect((await adapter.fetchStats(BASE, "key", PATH)).group).toBeNull()
    }
  })

  it("reads hitAndRuns null, sent while the H&R rule is off, as unknown", async () => {
    mockBody({ ...ME, hitAndRuns: null })
    expect((await adapter.fetchStats(BASE, "key", PATH)).hitAndRuns).toBeNull()
  })

  it("reads an active warning as warned", async () => {
    mockBody({ ...ME, warnings: 2 })
    expect((await adapter.fetchStats(BASE, "key", PATH)).warned).toBe(true)
  })

  it("reports absent figures as null, never as zero or not warned", async () => {
    mockBody(without("gold", "seeding", "leeching", "hitAndRuns", "warnings", "username"))

    const stats = await adapter.fetchStats(BASE, "key", PATH)

    expect(stats.username).toBe("")
    expect(stats.seedbonus).toBeNull()
    expect(stats.seedingCount).toBeNull()
    expect(stats.leechingCount).toBeNull()
    expect(stats.hitAndRuns).toBeNull()
    expect(stats.warned).toBeNull()
  })

  it("gives an account with nothing downloaded an infinite ratio", async () => {
    mockBody({ ...ME, downloaded: 0 })
    expect((await adapter.fetchStats(BASE, "key", PATH)).ratio).toBe(Infinity)
  })

  it("rejects a missing or non-numeric byte total instead of reading it as zero", async () => {
    for (const field of ["uploaded", "downloaded"] as const) {
      mockBody(without(field))
      await expect(adapter.fetchStats(BASE, "key", PATH)).rejects.toThrow(
        `Unexpected response from vultu.org: missing ${field}`
      )
      mockBody({ ...ME, [field]: "1024" })
      await expect(adapter.fetchStats(BASE, "key", PATH)).rejects.toThrow(
        `Unexpected response from vultu.org: non-numeric ${field}`
      )
    }
  })

  it("sends the stats key as a Bearer token and not in the URL", async () => {
    const spy = mockBody(ME)

    await adapter.fetchStats(BASE, "secret-key", PATH)

    const [url, init] = spy.mock.calls[0]
    expect(String(url)).toBe("https://vultu.org/api/v1/me")
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer secret-key")
  })

  it("does not expose the stats key in a refusal", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
    } as Response)

    await expect(adapter.fetchStats(BASE, "secret-key", PATH)).rejects.toSatisfy((err: Error) => {
      expect(err.message).toContain("401")
      expect(err.message).not.toContain("secret-key")
      return true
    })
  })

  it("names the host when the request times out", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(
      new DOMException("The operation timed out.", "TimeoutError")
    )
    await expect(adapter.fetchStats(BASE, "key", PATH)).rejects.toThrow("vultu.org")
  })
})

describe("VultuAdapter.fetchRaw", () => {
  const adapter = new VultuAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("returns the raw response for the debug view", async () => {
    mockBody(ME)
    expect(await adapter.fetchRaw(BASE, "key", PATH)).toEqual([
      { label: "User Stats", endpoint: PATH, data: ME, error: null },
    ])
  })

  it("reports an error DebugApiCall instead of throwing when fetch rejects", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("fetch failed"))

    const [call] = await adapter.fetchRaw(BASE, "key", PATH)

    expect(call.data).toBeNull()
    expect(call.error).toContain("vultu.org")
  })

  it("flags a 200 that fetchStats would fail, and keeps its body (standard 2.6)", async () => {
    const body = without("uploaded")
    mockBody(body)

    const [call] = await adapter.fetchRaw(BASE, "key", PATH)

    expect(call.error).toBe("Unexpected response from vultu.org: missing uploaded")
    expect(call.data).toEqual(body)
  })
})
