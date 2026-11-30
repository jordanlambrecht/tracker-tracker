// src/lib/tracker-platforms/__tests__/milkie.test.ts

import { afterEach, describe, expect, it, vi } from "vitest"
import { MilkieAdapter } from "../adapters/milkie"

const BASE = "https://tracker.example"
const KEY = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"
const GIB = 1024 ** 3

// Made-up /api/v1/auth body. The real one also carries the account's keys,
// which must never reach fetchRaw's output.
const BODY = {
  user: {
    displayName: "SampleUser",
    createdAt: "2025-03-03T12:00:00.000Z",
    uploaded: 10 * GIB,
    downloaded: GIB,
    apiKey: "secret-api-key",
    rssKey: "secret-rss-key",
  },
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("MilkieAdapter", () => {
  it("reads the account from the auth endpoint", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(BODY))

    const stats = await new MilkieAdapter().fetchStats(BASE, KEY, "/api/v1/auth")

    expect(stats.username).toBe("SampleUser")
    expect(stats.ratio).toBeCloseTo(10)
    expect(stats.joinedDate).toBe("2025-03-03")
  })

  it("keeps the account's keys out of fetchRaw", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse(BODY))

    const calls = await new MilkieAdapter().fetchRaw(BASE, KEY, "/api/v1/auth")
    const raw = JSON.stringify(calls)

    expect(calls[0].error).toBeNull()
    expect(raw).not.toContain("secret-api-key")
    expect(raw).not.toContain("secret-rss-key")
  })

  it("reports a body without a user object", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => jsonResponse({}))

    const calls = await new MilkieAdapter().fetchRaw(BASE, KEY, "/api/v1/auth")

    expect(calls[0].error).toContain("no user object")
  })
})
