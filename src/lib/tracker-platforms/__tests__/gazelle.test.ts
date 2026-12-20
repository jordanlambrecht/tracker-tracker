// src/lib/tracker-platforms/__tests__/gazelle.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest"
import { sanitizeNetworkError } from "@/lib/error-utils"
import { log } from "@/lib/logger"
import { GazelleAdapter } from "../adapters/gazelle"

// Minimal valid Gazelle index response
function mockGazelleResponse(overrides?: Record<string, unknown>) {
  return {
    status: "success",
    response: {
      username: "JohnDoe",
      id: 12345,
      authkey: "abc123",
      passkey: "def456",
      userstats: {
        uploaded: 536870912000,
        downloaded: 134217728000,
        ratio: 4.0,
        requiredratio: 0.6,
        class: "Power User",
        bonusPoints: 12500,
        freeleechTokens: 3,
        ...overrides,
      },
    },
  }
}

describe("GazelleAdapter", () => {
  const adapter = new GazelleAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("refuses a byte total the index omitted rather than reading it as zero", async () => {
    // A measured 0 here reads as an account that stopped seeding: computeRatio
    // returns 0, the ratio-danger alert and the no-seeds badge fire, and the
    // zero lands in snapshot history indistinguishable from a real one.
    for (const field of ["uploaded", "downloaded"] as const) {
      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => mockGazelleResponse({ [field]: undefined }),
      } as Response)

      await expect(
        adapter.fetchStats("https://redacted.sh", "fake-token", "/ajax.php")
      ).rejects.toThrow(`Unexpected response from redacted.sh: missing ${field}`)
    }
  })

  it("parses a valid Gazelle API response into TrackerStats", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse(),
    } as Response)

    const stats = await adapter.fetchStats("https://redacted.sh", "fake-token", "/ajax.php")

    expect(stats.username).toBe("JohnDoe")
    expect(stats.group).toBe("Power User")
    expect(stats.uploadedBytes).toBe(BigInt(536870912000))
    expect(stats.downloadedBytes).toBe(BigInt(134217728000))
    expect(stats.ratio).toBeCloseTo(4.0)
    expect(stats.bufferBytes).toBe(BigInt(536870912000) - BigInt(134217728000))
    expect(stats.seedbonus).toBe(12500)
    // The index response carries neither count, so they are unknown here and
    // only the enrichment call can fill them in.
    expect(stats.seedingCount).toBeNull()
    expect(stats.leechingCount).toBeNull()
    expect(stats.hitAndRuns).toBeNull()
    expect(stats.requiredRatio).toBeCloseTo(0.6)
    expect(stats.freeleechTokens).toBe(3)
    expect(stats.warned).toBeNull()
  })

  it("handles numeric seeding/leeching when present", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse({ seedingcount: 42, leechingcount: 3 }),
    } as Response)

    const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php")

    expect(stats.seedingCount).toBe(42)
    expect(stats.leechingCount).toBe(3)
  })

  it("handles lowercase bonuspoints field name", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse({ bonusPoints: undefined, bonuspoints: 9999 }),
    } as Response)

    const stats = await adapter.fetchStats("https://orpheus.network", "token", "/ajax.php")

    expect(stats.seedbonus).toBe(9999)
  })

  it("returns null for freeleechTokens when not present", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse({ freeleechTokens: undefined }),
    } as Response)

    const stats = await adapter.fetchStats("https://gazellegames.net", "token", "/ajax.php")

    expect(stats.freeleechTokens).toBeNull()
  })

  it("returns null for requiredRatio when not present", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse({ requiredratio: undefined }),
    } as Response)

    const stats = await adapter.fetchStats("https://gazellegames.net", "token", "/ajax.php")

    expect(stats.requiredRatio).toBeNull()
  })

  it("reports no class when the index carries none", async () => {
    for (const className of [undefined, "", "   "]) {
      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => mockGazelleResponse({ class: className }),
      } as Response)

      const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php")

      expect(stats.group).toBeNull()
    }
  })

  it("throws on non-ok response", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
    } as Response)

    await expect(
      adapter.fetchStats("https://redacted.sh", "bad-token", "/ajax.php")
    ).rejects.toThrow("401")
  })

  it("throws on API-level failure status", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: "failure", error: "Invalid API key" }),
    } as Response)

    await expect(
      adapter.fetchStats("https://redacted.sh", "bad-token", "/ajax.php")
    ).rejects.toThrow("Invalid API key")
  })

  // The refusal arrives as a 200 envelope, so its text is the card's only signal.
  it("reads a refused key as invalid credentials on the card", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: "failure", error: "Invalid API key" }),
    } as Response)

    const err = await adapter
      .fetchStats("https://redacted.sh", "bad-token", "/ajax.php")
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err).not.toBeNull()
    expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe("Invalid credentials")
  })

  it("names the status when the failure carries a blank reason", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: "failure", error: "   " }),
    } as Response)

    await expect(
      adapter.fetchStats("https://redacted.sh", "bad-token", "/ajax.php")
    ).rejects.toThrow("Gazelle API returned status: failure")
  })

  it("throws a sanitized error on network failure", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("fetch failed"))

    await expect(adapter.fetchStats("https://redacted.sh", "token", "/ajax.php")).rejects.toThrow(
      "Failed to connect to redacted.sh"
    )
  })

  it("constructs URL with action=index query param", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse(),
    } as Response)

    await adapter.fetchStats("https://redacted.sh", "my-secret-token", "/ajax.php")

    const calledUrl = fetchSpy.mock.calls[0][0] as string
    expect(calledUrl).toContain("https://redacted.sh/ajax.php")
    expect(calledUrl).toContain("action=index")
    expect(calledUrl).not.toContain("my-secret-token")
  })

  it("sends Authorization header with token", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse(),
    } as Response)

    await adapter.fetchStats("https://redacted.sh", "my-secret-token", "/ajax.php")

    const fetchOptions = fetchSpy.mock.calls[0][1] as RequestInit
    expect(fetchOptions.headers).toBeDefined()
    const headers = fetchOptions.headers as Record<string, string>
    expect(headers.Authorization).toBe("token my-secret-token")
  })

  it("sends raw Authorization header when authStyle is 'raw'", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse(),
    } as Response)

    await adapter.fetchStats("https://redacted.sh", "my-secret-token", "/ajax.php", {
      authStyle: "raw",
    })

    const fetchOptions = fetchSpy.mock.calls[0][1] as RequestInit
    const headers = fetchOptions.headers as Record<string, string>
    expect(headers.Authorization).toBe("my-secret-token")
  })

  describe("cookie auth style", () => {
    const blob = JSON.stringify({ cookies: "Cookie: session=abc123", userAgent: "Mozilla/5.0 Test" })

    it("sends the session cookie and the browser's User-Agent, never an Authorization header", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => mockGazelleResponse(),
      } as Response)

      const stats = await adapter.fetchStats("https://bj-share.info", blob, "/ajax.php", {
        authStyle: "cookie",
      })

      const headers = (fetchSpy.mock.calls[0][1] as RequestInit).headers as Record<string, string>
      expect(headers.Cookie).toBe("session=abc123")
      expect(headers["User-Agent"]).toBe("Mozilla/5.0 Test")
      expect(headers.Authorization).toBeUndefined()
      expect(stats.username).toBe("JohnDoe")
    })

    it("reads the login bounce as an expired session", async () => {
      vi.spyOn(global, "fetch").mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { Location: "/login.php" } })
      )

      await expect(
        adapter.fetchStats("https://bj-share.info", blob, "/ajax.php", { authStyle: "cookie" })
      ).rejects.toThrow("Session expired. Browser cookies need to be refreshed")
    })

    it("keeps refusing a redirect in token mode, where it is not a session", async () => {
      vi.spyOn(global, "fetch").mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { Location: "/login.php" } })
      )

      await expect(
        adapter.fetchStats("https://redacted.sh", "my-secret-token", "/ajax.php")
      ).rejects.toThrow("answered with a 302 redirect")
    })

    it("keeps a CR LF in the pasted cookie out of the request headers", async () => {
      const fetchSpy = vi.spyOn(global, "fetch")
      const injected = JSON.stringify({ cookies: "session=abc\r\nX: 1", userAgent: "UA" })

      await expect(
        adapter.fetchStats("https://bj-share.info", injected, "/ajax.php", { authStyle: "cookie" })
      ).rejects.toThrow()
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it("refuses a bare key where the cookies blob belongs, before any request", async () => {
      const fetchSpy = vi.spyOn(global, "fetch")

      await expect(
        adapter.fetchStats("https://bj-share.info", "e83136aa-plain-key", "/ajax.php", {
          authStyle: "cookie",
        })
      ).rejects.toThrow("Gazelle credentials must be a JSON object")
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  it("captures giftTokens as freeleechTokens when userstats.freeleechTokens is absent", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: "success",
        response: {
          username: "JohnDoe",
          id: 60517,
          giftTokens: 7,
          meritTokens: 3,
          userstats: {
            uploaded: 100000,
            downloaded: 50000,
            ratio: 2.0,
            class: "User",
          },
        },
      }),
    } as Response)

    const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php")

    expect(stats.freeleechTokens).toBe(7)
    expect(stats.remoteUserId).toBe(60517)
  })

  it("enriches stats with user profile when enrich option is set", async () => {
    // First call: index response
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: "success",
          response: {
            username: "JohnDoe",
            id: 60517,
            giftTokens: 7,
            meritTokens: 3,
            notifications: { messages: 1, notifications: 0, newAnnouncement: false, newBlog: true },
            userstats: {
              uploaded: 100000000000,
              downloaded: 50000000000,
              ratio: 2.0,
              requiredratio: 0.6,
              class: "Power User",
            },
          },
        }),
      } as Response)
      // Second call: user profile response
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: "success",
          response: {
            username: "JohnDoe",
            avatar: "https://example.com/avatar.png",
            stats: {
              joinedDate: "2020-01-15 10:30:00",
              lastAccess: "2026-03-10 12:00:00",
              uploaded: 100000000000,
              downloaded: 50000000000,
              ratio: 2.0,
              requiredRatio: 0.6,
            },
            ranks: {
              uploaded: 85,
              downloaded: 70,
              uploads: 45,
              requests: 30,
              bounty: 60,
              posts: 90,
              artists: 15,
              overall: 72,
            },
            personal: {
              class: "Power User",
              paranoia: 0,
              paranoiaText: "Off",
              donor: true,
              warned: false,
              enabled: true,
            },
            community: {
              posts: 150,
              torrentComments: 25,
              collagesStarted: 2,
              collagesContrib: 10,
              requestsFilled: 5,
              requestsVoted: 30,
              perfectFlacs: 12,
              uploaded: 45,
              groups: 30,
              seeding: 250,
              leeching: 2,
              snatched: 500,
              invited: 3,
            },
          },
        }),
      } as Response)

    const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php", {
      authStyle: "raw",
      enrich: true,
    })

    // Core stats from index
    expect(stats.username).toBe("JohnDoe")
    expect(stats.group).toBe("Power User")
    expect(stats.freeleechTokens).toBe(7)

    // Enriched from user profile
    expect(stats.warned).toBe(false)
    expect(stats.joinedDate).toBe("2020-01-15 10:30:00")
    expect(stats.seedingCount).toBe(250)
    expect(stats.leechingCount).toBe(2)

    // Platform meta
    expect(stats.platformMeta).toBeDefined()
    const meta = stats.platformMeta as import("../contract").GazellePlatformMeta
    expect(meta.donor).toBe(true)
    expect(meta.ranks?.uploaded).toBe(85)
    expect(meta.ranks?.overall).toBe(72)
    expect(meta.community?.perfectFlacs).toBe(12)
    expect(meta.community?.snatched).toBe(500)
    expect(meta.notifications?.messages).toBe(1)
    expect(meta.giftTokens).toBe(7)
    expect(meta.meritTokens).toBe(3)
  })

  it("continues with core stats when enrichment fails", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: "success",
          response: {
            username: "JohnDoe",
            id: 60517,
            userstats: {
              uploaded: 100000,
              downloaded: 50000,
              ratio: 2.0,
              class: "User",
            },
          },
        }),
      } as Response)
      // Enrichment call fails
      .mockRejectedValueOnce(new Error("network error"))

    const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php", {
      enrich: true,
    })

    expect(stats.username).toBe("JohnDoe")
    expect(stats.warned).toBeNull() // Default when enrichment fails; null means "unknown"
  })

  it("still returns meta when enrichment fails, so the last poll's ranks do not stay", async () => {
    // With no meta in the result the scheduler keeps the previous poll's JSON,
    // which would show the last good ranks as current (standard 2.2).
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({ ok: true, json: async () => mockGazelleResponse() } as Response)
      .mockRejectedValueOnce(new Error("network error"))

    const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php", {
      enrich: true,
    })

    expect(stats.platformMeta).toEqual({})
  })

  it("keeps the index's own fields when enrichment fails", async () => {
    const notifications = { messages: 2, notifications: 0, newAnnouncement: true, newBlog: false }
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ...mockGazelleResponse(),
          response: { ...mockGazelleResponse().response, notifications, giftTokens: 4 },
        }),
      } as Response)
      .mockRejectedValueOnce(new Error("network error"))

    const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php", {
      enrich: true,
    })

    expect(stats.platformMeta).toEqual({ notifications, giftTokens: 4 })
  })

  it.each([
    [{ status: "failure", error: "bad id parameter" }, "bad id parameter"],
    [{ status: "failure" }, "Gazelle API returned status: failure"],
    [{ status: "failure", error: " " }, "Gazelle API returned status: failure"],
    [{ status: "success" }, "Unexpected response from redacted.sh: missing response"],
  ])("logs a profile reply that carries no profile once, with its reason", async (body, reason) => {
    const warnSpy = vi.spyOn(log, "warn").mockImplementation(() => undefined)
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({ ok: true, json: async () => mockGazelleResponse() } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => body } as Response)

    await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php", { enrich: true })

    expect(warnSpy).toHaveBeenCalledOnce()
    expect(warnSpy).toHaveBeenCalledWith(
      { hostname: "redacted.sh", reason },
      "gazelle: enrichment returned no profile"
    )
  })

  // A deficit account must report its actual shortfall, not 0.
  it("handles a negative buffer when downloaded exceeds uploaded", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => mockGazelleResponse({ uploaded: 100, downloaded: 500 }),
    } as Response)

    const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php")

    expect(stats.bufferBytes).toBe(BigInt(-400))
  })

  // Gazelle reports its own buffer, signed, and the enriched value overwrites
  // the derived one, so clamping it here would keep enriched Gazelle sites
  // reporting 0 for a deficit no matter what the shared helpers do. It is also
  // not merely uploaded - downloaded: freeleech and bonus spending break that
  // identity, which is why the tracker's own number wins.
  it("keeps the sign on the tracker's own buffer from the enrichment call", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockGazelleResponse({ uploaded: 100, downloaded: 500 }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: "success",
          response: {
            username: "JohnDoe",
            stats: {
              joinedDate: "2020-01-15 10:30:00",
              uploaded: 100,
              downloaded: 500,
              buffer: -2627286052460,
            },
            personal: { warned: false },
          },
        }),
      } as Response)

    const stats = await adapter.fetchStats("https://redacted.sh", "token", "/ajax.php", {
      authStyle: "raw",
      enrich: true,
    })

    // The tracker's own number, not the -400 the totals would imply.
    expect(stats.bufferBytes).toBe(BigInt(-2627286052460))
  })
})

describe("GazelleAdapter - security", () => {
  const adapter = new GazelleAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("does not expose the API token in error messages", async () => {
    const secretToken = "super-secret-api-token-12345"

    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: "Forbidden",
    } as Response)

    await expect(
      adapter.fetchStats("https://example.com", secretToken, "/ajax.php")
    ).rejects.toSatisfy((err: Error) => {
      expect(err.message).not.toContain(secretToken)
      return true
    })
  })

  it("does not expose the API token on network failure", async () => {
    const secretToken = "super-secret-api-token-12345"

    vi.spyOn(global, "fetch").mockRejectedValueOnce(
      new Error("request to https://example.com/ajax.php failed")
    )

    await expect(
      adapter.fetchStats("https://example.com", secretToken, "/ajax.php")
    ).rejects.toSatisfy((err: Error) => {
      expect(err.message).not.toContain(secretToken)
      expect(err.message).toContain("example.com")
      return true
    })
  })

  it("throws a timeout-specific message when AbortSignal fires", async () => {
    const timeoutError = new DOMException("signal timed out", "TimeoutError")
    vi.spyOn(global, "fetch").mockRejectedValueOnce(timeoutError)

    await expect(adapter.fetchStats("https://example.com", "token", "/ajax.php")).rejects.toThrow(
      "Request to example.com timed out"
    )
  })

  it("fills the counts from the profile call when enrichment succeeds", async () => {
    // The normal Redacted poll: the index carries no counts, so a working
    // enrichment call is the only thing standing between the user and a
    // permanently unknown seeding figure.
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: "success",
          response: {
            username: "JohnDoe",
            id: 60517,
            userstats: {
              uploaded: 100000000000,
              downloaded: 50000000000,
              ratio: 2.0,
              requiredratio: 0.6,
              class: "Power User",
            },
          },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: "success",
          response: {
            username: "JohnDoe",
            stats: { joinedDate: "2024-11-03 07:22:21", lastAccess: "2026-09-04 17:21:37" },
            personal: { class: "Power User" },
            community: { seeding: 31, leeching: 2 },
          },
        }),
      } as Response)

    const stats = await adapter.fetchStats("https://redacted.sh", "fake-token", "/ajax.php", {
      enrich: true,
      remoteUserId: 60517,
    })

    expect(stats.seedingCount).toBe(31)
    expect(stats.leechingCount).toBe(2)
  })
})

describe("GazelleAdapter.fetchRaw", () => {
  const adapter = new GazelleAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("returns the index call as a successful call", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => mockGazelleResponse(),
    } as Response)

    const calls = await adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php")

    expect(calls.length).toBeGreaterThan(0)
    expect(calls[0].label).toBe("Index")
    expect(calls[0].error).toBeNull()
    expect(calls[0].data).not.toBeNull()
  })

  it("records a failed index request instead of throwing", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
    } as Response)

    const calls = await adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php")

    expect(calls).toHaveLength(2)
    expect(calls[0].data).toBeNull()
    expect(calls[0].error).toBeTruthy()
    // A view that ends after one entry cannot be told from a one-call adapter.
    expect(calls[1]).toEqual({
      label: "User Profile",
      endpoint: "/ajax.php?action=user",
      data: null,
      error: "Skipped: Index failed and no user id is cached",
    })
  })

  it("skips the profile call when the index is refused and no id is cached", async () => {
    // A rejected key answers HTTP 200 with a failure status.
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ status: "failure", error: "bad credentials" }),
    } as Response)

    const calls = await adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php")

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(calls[0].error).toBe("Gazelle API returned status: failure: bad credentials")
    expect(calls[1]).toEqual({
      label: "User Profile",
      endpoint: "/ajax.php?action=user",
      data: null,
      error: "Skipped: Index failed and no user id is cached",
    })
  })

  it("skips the profile call when a healthy index carries no id", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "success",
        response: {
          username: "JohnDoe",
          userstats: { uploaded: 100000, downloaded: 50000, ratio: 2.0, class: "User" },
        },
      }),
    } as Response)

    const calls = await adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php")

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(calls[0].error).toBeNull()
    expect(calls[1]).toEqual({
      label: "User Profile",
      endpoint: "/ajax.php?action=user",
      data: null,
      error: "Skipped: Index carried no user id",
    })
  })

  it("does not take the profile id from an index the poll rejects", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ status: "success", response: { username: "JohnDoe", id: 12345 } }),
    } as Response)

    const calls = await adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php")

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(calls[0].error).toBe("Unexpected response from redacted.sh: missing userstats")
    expect(calls[1].error).toBe("Skipped: Index failed and no user id is cached")
  })

  it("still calls the profile after a failed index, when the id is cached", async () => {
    const profile = { status: "success", response: { username: "JohnDoe" } }
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({ ok: false, status: 502, statusText: "Bad Gateway" } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => profile } as Response)

    const calls = await adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php", {
      remoteUserId: 60517,
    })

    expect(calls).toHaveLength(2)
    expect(calls[0].error).toBe("Tracker API error: 502 Bad Gateway")
    expect(calls[1]).toEqual({
      label: "User Profile",
      endpoint: "/ajax.php?action=user&id=60517",
      data: profile,
      error: null,
    })
  })

  it("still calls the profile after a refused index, when the id is cached", async () => {
    vi.useFakeTimers()
    try {
      const fetchSpy = vi
        .spyOn(global, "fetch")
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status: "failure", error: "bad credentials" }),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status: "success", response: { username: "JohnDoe" } }),
        } as Response)

      const pending = adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php", {
        remoteUserId: 60517,
      })
      await vi.advanceTimersByTimeAsync(1500)
      const calls = await pending

      expect(fetchSpy).toHaveBeenCalledTimes(2)
      expect(calls[0].error).toBe("Gazelle API returned status: failure: bad credentials")
      expect(calls[1].endpoint).toBe("/ajax.php?action=user&id=60517")
    } finally {
      vi.useRealTimers()
    }
  })

  it("waits the poll's pause before the profile call", async () => {
    // Strict Gazelle sites rate-limit back-to-back calls, and pressing debug is
    // no exception.
    vi.useFakeTimers()
    try {
      const fetchSpy = vi
        .spyOn(global, "fetch")
        .mockResolvedValueOnce({ ok: true, json: async () => mockGazelleResponse() } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ status: "success", response: { username: "JohnDoe" } }),
        } as Response)

      const pending = adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php")
      await vi.advanceTimersByTimeAsync(1499)
      expect(fetchSpy).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(1)
      expect(fetchSpy).toHaveBeenCalledTimes(2)
      await pending
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    [{ status: "failure", error: "bad id parameter" }, "bad id parameter"],
    [{ status: "success" }, "Unexpected response from redacted.sh: missing response"],
  ])(
    "fails a profile entry that carries no profile with the reason the poll logs",
    async (body, reason) => {
      vi.useFakeTimers()
      try {
        vi.spyOn(global, "fetch")
          .mockResolvedValueOnce({ ok: true, json: async () => mockGazelleResponse() } as Response)
          .mockResolvedValueOnce({ ok: true, json: async () => body } as Response)

        const pending = adapter.fetchRaw("https://redacted.sh", "fake-token", "/ajax.php")
        await vi.advanceTimersByTimeAsync(1500)
        const calls = await pending

        expect(calls[1]).toMatchObject({ label: "User Profile", data: body, error: reason })
      } finally {
        vi.useRealTimers()
      }
    }
  )
})
