// src/lib/tracker-platforms/__tests__/digitalcore.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest"
import { PROXY_AUTH_REQUIRED_CAUSE, sanitizeNetworkError } from "@/lib/error-utils"
import { log } from "@/lib/logger"
import { DigitalCoreAdapter, parseDigitalCoreCredentials } from "../adapters/digitalcore"
import type { DigitalCorePlatformMeta } from "../contract"

// ---------------------------------------------------------------------------
// Fixture factories
// ---------------------------------------------------------------------------

function mockStatusResponse(overrides?: Partial<Record<string, unknown>>) {
  return {
    user: {
      id: 54321,
      username: "dcuser",
      class: 20,
      avatar: "https://digitalcore.club/avatars/dcuser.jpg",
      uploaded: 536870912000,
      downloaded: 134217728000,
      warned: "no",
      bonuspoang: 4200,
      hit_and_run_total: 1,
      hnr: 1,
      hnr_warned: "no",
      myseedstotal: 88,
      invites: 2,
      donor: "no",
      seedboxdonor: "yes",
      enabled: "yes",
      leechbonus: 0,
      parkerad: 0,
      downloadban: 0,
      uploadban: 0,
      connectable: 1,
      crown: 0,
      skull: 0,
      pokal: 1,
      coin: 0,
      ...overrides,
    },
    settings: { serverTime: 1712500000 },
  }
}

function mockUserProfileResponse(overrides?: Partial<Record<string, unknown>>) {
  return {
    id: 54321,
    username: "dcuser",
    added: "2021-06-15 09:00:00",
    last_access: "2026-04-08 12:30:00",
    uploaded: 536870912000,
    downloaded: 134217728000,
    uploaded_real: 536870912000,
    downloaded_real: 134217728000,
    class: 20,
    avatar: "https://digitalcore.club/avatars/dcuser.jpg",
    warned: "no",
    bonuspoang: 4200,
    donor: "no",
    seedboxdonor: "yes",
    enabled: "yes",
    parkerad: 0,
    peersSeeder: 88,
    peersLeecher: 3,
    torrents: 120,
    requests: 5,
    forumPosts: 42,
    torrentComments: 10,
    invites: 2,
    invitees: 7,
    leechbonus: 0,
    hnr_warned: "no",
    crown: 0,
    skull: 0,
    pokal: 1,
    coin: 0,
    hearts: 2,
    ...overrides,
  }
}

/** Build a mock Response that uses .text() (matching fetchDCJson's parseJsonSafe path) */
function mockResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : `Error ${status}`,
    text: async () => JSON.stringify(data),
  } as Response
}

function mockErrorResponse(status: number, body?: string): Response {
  return {
    ok: false,
    status,
    statusText: `Error ${status}`,
    text: async () => body ?? "",
  } as Response
}

// ---------------------------------------------------------------------------
// parseDigitalCoreCredentials
// ---------------------------------------------------------------------------

describe("parseDigitalCoreCredentials", () => {
  it("parses a valid JSON credential blob with uid and pass", () => {
    const json = JSON.stringify({ uid: "54321", pass: "abc123xyz" })
    const creds = parseDigitalCoreCredentials(json)
    expect(creds.uid).toBe("54321")
    expect(creds.pass).toBe("abc123xyz")
  })

  it("trims whitespace from uid and pass", () => {
    const json = JSON.stringify({ uid: "  54321  ", pass: "  abc123xyz  " })
    const creds = parseDigitalCoreCredentials(json)
    expect(creds.uid).toBe("54321")
    expect(creds.pass).toBe("abc123xyz")
  })

  it("throws on non-JSON string", () => {
    expect(() => parseDigitalCoreCredentials("just-a-plain-string")).toThrow(
      "DigitalCore credentials must be a JSON object"
    )
  })

  it("throws on missing uid field", () => {
    const json = JSON.stringify({ pass: "abc123xyz" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("uid")
  })

  it("rejects a uid carrying a DevTools truncation mark", () => {
    // A non-ASCII character is never part of a cookie value. Without this it
    // reaches undici, which throws a TypeError naming the whole Cookie header.
    expect(() =>
      parseDigitalCoreCredentials(JSON.stringify({ uid: "12345\u2026", pass: "abcdef" }))
    ).toThrow(/non-ASCII/)
  })

  it("rejects a pass carrying a DevTools truncation mark, naming the field", () => {
    expect(() =>
      parseDigitalCoreCredentials(JSON.stringify({ uid: "12345", pass: "abc\u2026def" }))
    ).toThrow(/pass contains a non-ASCII/)
  })

  it("still accepts an ordinary ASCII credential", () => {
    const creds = parseDigitalCoreCredentials(JSON.stringify({ uid: "12345", pass: "abcdef" }))
    expect(creds.uid).toBe("12345")
    expect(creds.pass).toBe("abcdef")
  })

  it("throws on missing pass field", () => {
    const json = JSON.stringify({ uid: "54321" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("pass")
  })

  it("throws when uid is not a string", () => {
    const json = JSON.stringify({ uid: 54321, pass: "abc123xyz" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow()
  })

  it("throws when pass is not a string", () => {
    const json = JSON.stringify({ uid: "54321", pass: 9999 })
    expect(() => parseDigitalCoreCredentials(json)).toThrow()
  })

  it("throws on empty uid after trimming", () => {
    const json = JSON.stringify({ uid: "   ", pass: "abc123xyz" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("uid cannot be empty")
  })

  it("throws on empty pass after trimming", () => {
    const json = JSON.stringify({ uid: "54321", pass: "   " })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("pass cannot be empty")
  })

  it("throws when uid contains a semicolon (injection guard)", () => {
    const json = JSON.stringify({ uid: "54321; HttpOnly", pass: "abc123xyz" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("invalid characters")
  })

  it("throws when pass contains a newline (injection guard)", () => {
    const json = JSON.stringify({ uid: "54321", pass: "abc\nSet-Cookie: evil=1" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("invalid characters")
  })

  it("throws when uid contains a carriage return (injection guard)", () => {
    const json = JSON.stringify({ uid: "543\r21", pass: "abc123xyz" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("invalid characters")
  })

  it("throws when uid contains a NUL, without echoing the value", () => {
    const json = JSON.stringify({ uid: "543\u000021", pass: "abc123xyz" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("invalid characters")
    expect(() => parseDigitalCoreCredentials(json)).not.toThrow("543")
  })

  it("throws when pass contains an escape character (injection guard)", () => {
    const json = JSON.stringify({ uid: "54321", pass: "abc\u001bxyz" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("invalid characters")
    expect(() => parseDigitalCoreCredentials(json)).not.toThrow("xyz")
  })

  it("throws when pass contains DEL, the top of the control range", () => {
    const json = JSON.stringify({ uid: "54321", pass: "abc\u007fxyz" })
    expect(() => parseDigitalCoreCredentials(json)).toThrow("invalid characters")
  })

  it("throws on a JSON array instead of object", () => {
    expect(() => parseDigitalCoreCredentials('["uid", "pass"]')).toThrow()
  })

  it("throws on a JSON null value", () => {
    expect(() => parseDigitalCoreCredentials("null")).toThrow()
  })

  // -------------------------------------------------------------------------
  // Optional userAgent
  // -------------------------------------------------------------------------

  it("parses an optional userAgent", () => {
    const creds = parseDigitalCoreCredentials(
      JSON.stringify({ uid: "54321", pass: "abc123xyz", userAgent: "Mozilla/5.0" })
    )
    expect(creds.userAgent).toBe("Mozilla/5.0")
  })

  // Blobs saved before this field existed are {uid, pass} only. If this throws,
  // existing users stop polling on upgrade.
  it("accepts a legacy blob with no userAgent and reports it as absent", () => {
    const creds = parseDigitalCoreCredentials(JSON.stringify({ uid: "54321", pass: "abc123xyz" }))
    expect(creds.uid).toBe("54321")
    expect(creds.pass).toBe("abc123xyz")
    expect(creds.userAgent).toBeUndefined()
  })

  // Guards against reusing `unsafeChars` (which rejects ";") for this field.
  // Every real browser UA contains semicolons.
  it("accepts semicolons in userAgent", () => {
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0"
    const creds = parseDigitalCoreCredentials(
      JSON.stringify({ uid: "54321", pass: "abc123xyz", userAgent: ua })
    )
    expect(creds.userAgent).toBe(ua)
  })

  it("treats a blank userAgent as absent rather than throwing", () => {
    const creds = parseDigitalCoreCredentials(
      JSON.stringify({ uid: "54321", pass: "abc123xyz", userAgent: "   " })
    )
    expect(creds.userAgent).toBeUndefined()
  })

  it("throws when userAgent is not a string", () => {
    expect(() =>
      parseDigitalCoreCredentials(
        JSON.stringify({ uid: "54321", pass: "abc123xyz", userAgent: 123 })
      )
    ).toThrow("userAgent must be a string")
  })
})

// ---------------------------------------------------------------------------
// DigitalCoreAdapter.fetchStats, happy path
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchStats - core stats", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("returns correct username and class group name from status", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.username).toBe("dcuser")
    expect(stats.group).toBe("Viceroy") // class 20 maps to "Viceroy"
  })

  it("converts uploaded/downloaded to BigInt from integer bytes", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.uploadedBytes).toBe(BigInt(536870912000))
    expect(stats.downloadedBytes).toBe(BigInt(134217728000))
  })

  it("floors float values before BigInt conversion", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        mockResponse(mockStatusResponse({ uploaded: 1073741824.9, downloaded: 536870912.7 }))
      )
      .mockResolvedValueOnce(
        mockResponse(mockUserProfileResponse({ uploaded: 1073741824.9, downloaded: 536870912.7 }))
      )

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.uploadedBytes).toBe(BigInt(1073741824))
    expect(stats.downloadedBytes).toBe(BigInt(536870912))
  })

  it("computes ratio as uploaded / downloaded", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    // 536870912000 / 134217728000 = 4.0
    expect(stats.ratio).toBeCloseTo(4.0)
  })

  it("returns Infinity for ratio when downloaded is zero and uploaded is positive", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ uploaded: 1000000, downloaded: 0 })))
      .mockResolvedValueOnce(
        mockResponse(mockUserProfileResponse({ uploaded: 1000000, downloaded: 0 }))
      )

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.ratio).toBe(Infinity)
  })

  it("returns 0 for ratio when both uploaded and downloaded are zero", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ uploaded: 0, downloaded: 0 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ uploaded: 0, downloaded: 0 })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.ratio).toBe(0)
  })

  it("computes bufferBytes as uploaded - downloaded", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.bufferBytes).toBe(BigInt(536870912000) - BigInt(134217728000))
  })

  // A deficit account must report its actual shortfall, not 0. Clamping drew a
  // flat line on the buffer chart while the account deteriorated.
  it("reports a negative bufferBytes when downloaded exceeds uploaded", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ uploaded: 100, downloaded: 500 })))
      .mockResolvedValueOnce(
        mockResponse(mockUserProfileResponse({ uploaded: 100, downloaded: 500 }))
      )

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.bufferBytes).toBe(BigInt(-400))
  })

  it("maps seedingCount from myseedstotal", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ myseedstotal: 77 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ peersSeeder: 77 })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.seedingCount).toBe(77)
  })

  it("maps hitAndRuns from hit_and_run_total", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ hit_and_run_total: 3 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.hitAndRuns).toBe(3)
  })

  it("reports unknown rather than zero when the status response omits the counts", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        mockResponse(
          mockStatusResponse({
            myseedstotal: undefined,
            bonuspoang: undefined,
            hit_and_run_total: undefined,
          })
        )
      )
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.seedingCount).toBeNull()
    expect(stats.seedbonus).toBeNull()
    expect(stats.hitAndRuns).toBeNull()
  })

  it("maps seedbonus from bonuspoang", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ bonuspoang: 9876 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ bonuspoang: 9876 })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.seedbonus).toBe(9876)
  })

  it("sets warned to false when warned is 'no'", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ warned: "no" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ warned: "no" })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.warned).toBe(false)
  })

  it("sets warned to true when warned is 'yes'", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ warned: "yes" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ warned: "yes" })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.warned).toBe(true)
  })

  it("resolves requiredRatio as null (DigitalCore does not expose required ratio)", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.requiredRatio).toBeNull()
  })

  it("resolves freeleechTokens as null (DigitalCore does not expose freeleech tokens)", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.freeleechTokens).toBeNull()
  })

  it("sets avatarUrl from user.avatar when present", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.avatarUrl).toBe("https://digitalcore.club/avatars/dcuser.jpg")
  })

  it("sets avatarUrl to undefined when avatar is empty string", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ avatar: "" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ avatar: "" })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.avatarUrl).toBeUndefined()
  })

  it("sets remoteUserId from user.id", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.remoteUserId).toBe(54321)
  })
})

// ---------------------------------------------------------------------------
// DigitalCoreAdapter.fetchStats, "yes"/"no" boolean normalization
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchStats - boolean string normalization", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("normalizes donor 'yes' to true in baseMeta", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ donor: "yes" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ donor: "yes" })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.donor).toBe(true)
  })

  it("normalizes donor 'no' to false in baseMeta", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ donor: "no" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ donor: "no" })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.donor).toBe(false)
  })

  it("normalizes seedboxdonor 'yes' to seedboxDonor true", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ seedboxdonor: "yes" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ seedboxdonor: "yes" })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.seedboxDonor).toBe(true)
  })

  it("normalizes parkerad 1 to parked true", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ parkerad: 1 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ parkerad: 1 })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.parked).toBe(true)
  })

  it("normalizes downloadban 1 to downloadBan true", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ downloadban: 1 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.downloadBan).toBe(true)
  })

  it("normalizes uploadban 1 to uploadBan true", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ uploadban: 1 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.uploadBan).toBe(true)
  })

  it("normalizes connectable 1 to true, connectable 0 to false", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ connectable: 0 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.connectable).toBe(false)
  })

  it("normalizes hnr_warned 'yes' to hnrWarned true", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ hnr_warned: "yes" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ hnr_warned: "yes" })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.hnrWarned).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// DigitalCoreAdapter.fetchStats, class ID mapping
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchStats - class ID mapping", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  const knownClasses: Array<[number, string]> = [
    [0, "Rogue"],
    [10, "Sentinel"],
    [20, "Viceroy"],
    [30, "Sentry"],
    [31, "Guardian"],
    [32, "Vanguard"],
    [50, "Uploader"],
    [51, "Titan"],
    [60, "Developer"],
    [70, "VIP"],
    [75, "FLS"],
    [80, "Moderator"],
    [90, "Administrator"],
  ]

  for (const [classId, expectedName] of knownClasses) {
    it(`maps class ID ${classId} to "${expectedName}"`, async () => {
      vi.spyOn(global, "fetch")
        .mockResolvedValueOnce(mockResponse(mockStatusResponse({ class: classId })))
        .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ class: classId })))

      const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

      expect(stats.group).toBe(expectedName)
    })
  }

  it("names the class from the status response's own sectionClassNames", async () => {
    // DirtyBytes runs DigitalCore's code with its own class names, which its
    // status sends in settings.sectionClassNames. Class 0 there is "Peeker".
    const status = mockStatusResponse({ class: 0 })
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        mockResponse({
          ...status,
          settings: {
            ...status.settings,
            sectionClassNames: { "0": "Peeker", "10": "Flirt", "29": "Developer" },
          },
        })
      )
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ class: 0 })))

    const stats = await adapter.fetchStats("https://dirtybytes.net", validToken, "")

    expect(stats.group).toBe("Peeker")
  })

  it("falls back to the built-in names when sectionClassNames lacks the id", async () => {
    const status = mockStatusResponse({ class: 20 })
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        mockResponse({
          ...status,
          settings: { ...status.settings, sectionClassNames: { "0": "Peeker", "20": "  " } },
        })
      )
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.group).toBe("Viceroy")
  })

  it("falls back to 'Class N' for an unknown class ID", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ class: 99 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ class: 99 })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.group).toBe("Class 99")
  })

  it("maps a class id sent as text the way it maps the number", async () => {
    // The status types the id as a number, but nothing enforces that on the
    // wire, and the lookup has always found "20" as well as 20.
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ class: "20" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.group).toBe("Viceroy")
  })

  it("reports no class when the status response carries no class id", async () => {
    // JSON.stringify drops an undefined key and keeps a null one, so this
    // covers an omitted id and a JSON null, and a blank id is no id either.
    for (const classId of [undefined, null, "", "  "]) {
      vi.spyOn(global, "fetch")
        .mockResolvedValueOnce(mockResponse(mockStatusResponse({ class: classId })))
        .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

      const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

      expect(stats.group).toBeNull()
    }
  })
})

// ---------------------------------------------------------------------------
// DigitalCoreAdapter.fetchStats, enrichment (second call)
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchStats - enrichment", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("populates joinedDate and lastAccessDate from user profile", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.joinedDate).toBe("2021-06-15 09:00:00")
    expect(stats.lastAccessDate).toBe("2026-04-08 12:30:00")
  })

  it("populates leechingCount from peersLeecher in user profile", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ peersLeecher: 7 })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.leechingCount).toBe(7)
  })

  it("overrides warned with user profile value (more authoritative)", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ warned: "no" })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ warned: "yes" })))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.warned).toBe(true)
  })

  it("merges extended platformMeta fields from user profile", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.uploadedReal).toBe(536870912000)
    expect(meta.downloadedReal).toBe(134217728000)
    expect(meta.torrents).toBe(120)
    expect(meta.requests).toBe(5)
    expect(meta.forumPosts).toBe(42)
    expect(meta.torrentComments).toBe(10)
    expect(meta.invitees).toBe(7)
    expect(meta.hearts).toBe(2)
  })

  it("preserves baseMeta fields after enrichment merge", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ donor: "yes", crown: 1, pokal: 1 })))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.donor).toBe(true)
    expect(meta.crown).toBe(true)
    expect(meta.pokal).toBe(true)
  })

  it("uses options.remoteUserId for the enrichment call URL when provided", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse({ id: 99999 })))

    await adapter.fetchStats("https://digitalcore.club", validToken, "", {
      remoteUserId: 99999,
    })

    const enrichmentUrl = fetchSpy.mock.calls[1][0] as string
    expect(enrichmentUrl).toContain("/api/v1/users/99999")
  })

  it("falls back to status user.id for enrichment URL when remoteUserId not provided", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    await adapter.fetchStats("https://digitalcore.club", validToken, "")

    const enrichmentUrl = fetchSpy.mock.calls[1][0] as string
    expect(enrichmentUrl).toContain("/api/v1/users/54321")
  })
})

// ---------------------------------------------------------------------------
// DigitalCoreAdapter.fetchStats, enrichment failure fallback
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchStats - enrichment failure fallback", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("still returns core stats when enrichment call throws a network error", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockRejectedValueOnce(new Error("network error"))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.username).toBe("dcuser")
    expect(stats.uploadedBytes).toBe(BigInt(536870912000))
    expect(stats.downloadedBytes).toBe(BigInt(134217728000))
  })

  it("retains baseMeta (not undefined) when enrichment fails", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse({ donor: "yes", invites: 3 })))
      .mockRejectedValueOnce(new Error("timeout"))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta).toBeDefined()
    expect(meta.donor).toBe(true)
    expect(meta.invites).toBe(3)
  })

  it("leaves joinedDate and lastAccessDate undefined when enrichment fails", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockRejectedValueOnce(new Error("network error"))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.joinedDate).toBeUndefined()
    expect(stats.lastAccessDate).toBeUndefined()
  })

  it("leaves leechingCount at 0 when enrichment fails", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockRejectedValueOnce(new Error("network error"))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    // leechingCount comes only from enrichment, so it stays null when that call fails.
    expect(stats.leechingCount).toBeNull()
  })

  it("logs a warning (does not throw) when enrichment fails", async () => {
    // Through log, not console: the in-app event feed is built by parsing pino
    // output, so a console.warn failure is invisible to the operator.
    const warnSpy = vi.spyOn(log, "warn").mockImplementation(() => undefined)

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockRejectedValueOnce(new Error("upstream timeout"))

    await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(warnSpy).toHaveBeenCalledOnce()
    expect(String(warnSpy.mock.calls[0][1])).toMatch(/digitalcore: enrichment failed/i)
  })

  it("still returns stats when enrichment returns a non-ok HTTP response", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockErrorResponse(500))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")

    expect(stats.username).toBe("dcuser")
  })
})

// ---------------------------------------------------------------------------
// DigitalCoreAdapter.fetchStats, 401 / error responses
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchStats - HTTP error handling", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("throws session-expired message on 401 from status endpoint", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(mockErrorResponse(401))

    await expect(adapter.fetchStats("https://digitalcore.club", validToken, "")).rejects.toThrow(
      "Session expired"
    )
  })

  it("throws session-expired on 401 from enrichment (auth errors propagate)", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockErrorResponse(401))

    // Auth failures during enrichment are not swallowed. They propagate so
    // the user knows their cookies need refreshing.
    await expect(adapter.fetchStats("https://digitalcore.club", validToken, "")).rejects.toThrow(
      "Session expired"
    )
  })

  it("throws on non-401 non-ok response from status endpoint", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(mockErrorResponse(503))

    await expect(adapter.fetchStats("https://digitalcore.club", validToken, "")).rejects.toThrow(
      "Tracker API error: 503"
    )
  })

  it("leaves a failed status for the scheduler to classify once", async () => {
    // Sanitized here as well, "Authentication failed" and "API returned N" would
    // read "Poll failed" after the scheduler's pass.
    for (const [status, card] of [
      [503, "API returned 503"],
      [403, "Authentication failed"],
    ] as const) {
      vi.spyOn(global, "fetch").mockResolvedValueOnce(mockErrorResponse(status))
      const err = await adapter
        .fetchStats("https://digitalcore.club", validToken, "")
        .then(() => null)
        .catch((e: unknown) => (e instanceof Error ? e : null))
      expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe(card)
    }
  })

  it("reads a direct 407 as the host's answer, not a proxy fault", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 407,
      statusText: "Proxy Authentication Required",
      text: async () => "",
    } as Response)

    const err = await adapter
      .fetchStats("https://digitalcore.club", validToken, "")
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err?.message).toBe("Tracker API error: 407 Proxy Authentication Required")
    expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe("API returned 407")
  })

  it("throws with sanitized message on network failure", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("fetch failed"))

    await expect(adapter.fetchStats("https://digitalcore.club", validToken, "")).rejects.toThrow(
      "Failed to connect to digitalcore.club"
    )
  })

  it("throws a timeout message when AbortSignal fires", async () => {
    const timeoutError = new DOMException("signal timed out", "TimeoutError")
    vi.spyOn(global, "fetch").mockRejectedValueOnce(timeoutError)

    await expect(adapter.fetchStats("https://digitalcore.club", validToken, "")).rejects.toThrow(
      "timed out"
    )
  })

  // The tracker answered, so the card must not read "Poll failed", which is
  // also what a host that never answered gets.
  it.each([
    ["no user data", { user: null, settings: {} }, "missing user data"],
    [
      "no byte totals",
      {
        user: { id: 1, username: "dcuser", class: 20, uploaded: undefined, downloaded: undefined },
        settings: {},
      },
      "missing uploaded",
    ],
    [
      "a byte total that is not a number",
      {
        user: { id: 1, username: "dcuser", class: 20, uploaded: "12 GB", downloaded: 0 },
        settings: {},
      },
      "non-numeric uploaded",
    ],
  ])("reads a status response with %s as an unexpected response", async (_case, body, detail) => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(mockResponse(body))

    const err = await adapter
      .fetchStats("https://digitalcore.club", validToken, "")
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err?.message).toBe(`Unexpected response from digitalcore.club: ${detail}`)
    expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe(
      "Tracker returned an unexpected response"
    )
  })
})

// ---------------------------------------------------------------------------
// parseJsonSafe, HTML/Cloudflare/invalid JSON detection
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchStats - non-JSON response handling", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("throws a clear message when the API returns an HTML page (maintenance)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => "<!DOCTYPE html><html><body>Maintenance</body></html>",
    } as Response)

    await expect(adapter.fetchStats("https://digitalcore.club", validToken, "")).rejects.toThrow(
      "HTML instead of JSON"
    )
  })

  it("throws a clear message when the API returns a Cloudflare challenge page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () =>
        "<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>",
    } as Response)

    const err = await adapter
      .fetchStats("https://digitalcore.club", validToken, "")
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err?.message).toContain("HTML instead of JSON")
    // A shape problem, not the challenge card: an HTML body here could as well
    // be a maintenance page.
    expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe(
      "Tracker returned an unexpected response"
    )
  })

  it("throws an unexpected-response message for non-HTML non-JSON responses", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => "this is not json or html",
    } as Response)

    await expect(adapter.fetchStats("https://digitalcore.club", validToken, "")).rejects.toThrow(
      "Unexpected response from DigitalCore"
    )
  })

  it("handles empty response body gracefully", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => "",
    } as Response)

    await expect(adapter.fetchStats("https://digitalcore.club", validToken, "")).rejects.toThrow(
      "Unexpected response from DigitalCore"
    )
  })
})

// ---------------------------------------------------------------------------
// DigitalCoreAdapter.fetchStats, cookie header construction
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchStats - cookie header", () => {
  const adapter = new DigitalCoreAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("sends uid and pass as Cookie header", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const token = JSON.stringify({ uid: "54321", pass: "secretpass" })
    await adapter.fetchStats("https://digitalcore.club", token, "")

    const fetchOptions = fetchSpy.mock.calls[0][1] as RequestInit
    const headers = fetchOptions.headers as Record<string, string>
    expect(headers.Cookie).toBe("uid=54321; pass=secretpass")
  })

  it("hits the /api/v1/status endpoint for the first call", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    await adapter.fetchStats(
      "https://digitalcore.club",
      JSON.stringify({ uid: "1", pass: "p" }),
      ""
    )

    const statusUrl = fetchSpy.mock.calls[0][0] as string
    expect(statusUrl).toBe("https://digitalcore.club/api/v1/status")
  })
})

// ---------------------------------------------------------------------------
// DigitalCoreAdapter.fetchRaw
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter.fetchRaw", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("returns two DebugApiCall entries on full success", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "")

    expect(calls).toHaveLength(2)
    expect(calls[0].label).toBe("Status")
    expect(calls[0].endpoint).toBe("/api/v1/status")
    expect(calls[0].data).toBeDefined()
    expect(calls[0].error).toBeNull()

    expect(calls[1].label).toBe("User Profile")
    expect(calls[1].endpoint).toBe("/api/v1/users/54321")
    expect(calls[1].data).toBeDefined()
    expect(calls[1].error).toBeNull()
  })

  it("records a failed status call and skips the profile it has no id for", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("network failure"))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "")

    expect(calls).toHaveLength(2)
    expect(calls[0].label).toBe("Status")
    expect(calls[0].data).toBeNull()
    expect(calls[0].error).toMatch(/network failure|Failed to connect/)
    // A view that ends after one entry cannot be told from a one-call adapter.
    expect(calls[1]).toEqual({
      label: "User Profile",
      endpoint: "/api/v1/users",
      data: null,
      error: "Skipped: Status failed and no user id is cached",
    })
  })

  it("skips the profile when a status the poll rejects leaves no id", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse({ user: null, settings: {} }))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "")

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(calls[0].error).toBe("Unexpected response from digitalcore.club: missing user data")
    expect(calls[1]).toEqual({
      label: "User Profile",
      endpoint: "/api/v1/users",
      data: null,
      error: "Skipped: Status failed and no user id is cached",
    })
  })

  it("does not take the profile id from a status the poll rejects", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(mockResponse({ user: { id: 54321, username: "dcuser" } }))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "")

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(calls[0].error).toBe("Unexpected response from digitalcore.club: missing uploaded")
    expect(calls[1].error).toBe("Skipped: Status failed and no user id is cached")
  })

  it("still calls the profile after a failed status request, when the id is cached", async () => {
    const profile = mockUserProfileResponse()
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockErrorResponse(502))
      .mockResolvedValueOnce(mockResponse(profile))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "", {
      remoteUserId: 54321,
    })

    expect(calls).toHaveLength(2)
    expect(calls[0].error).toBe("Tracker API error: 502 Error 502")
    expect(calls[1]).toEqual({
      label: "User Profile",
      endpoint: "/api/v1/users/54321",
      data: profile,
      error: null,
    })
  })

  it("records a null status body as one failed Status entry", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(mockResponse(null))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "")

    expect(calls.map((c) => c.label)).toEqual(["Status", "User Profile"])
    expect(calls[0].error).toBe("Unexpected response from digitalcore.club: missing user data")
  })

  it("captures error on user profile call when that call fails", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockRejectedValueOnce(new Error("profile timeout"))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "")

    expect(calls).toHaveLength(2)
    expect(calls[1].label).toBe("User Profile")
    expect(calls[1].data).toBeNull()
    expect(calls[1].error).toMatch(/profile timeout|Failed to connect/)
  })

  it("uses options.remoteUserId in user profile endpoint when provided", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "", {
      remoteUserId: 77777,
    })

    expect(calls[1].endpoint).toBe("/api/v1/users/77777")
  })

  it("still calls the profile after a status the poll rejects, when the id is cached", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse({ user: null, settings: {} }))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    const calls = await adapter.fetchRaw("https://digitalcore.club", validToken, "", {
      remoteUserId: 54321,
    })

    expect(calls).toHaveLength(2)
    expect(calls[0].error).toBe("Unexpected response from digitalcore.club: missing user data")
    expect(calls[1].label).toBe("User Profile")
    expect(calls[1].error).toBeNull()
  })

  it("throws immediately on invalid credentials before any fetch", async () => {
    await expect(adapter.fetchRaw("https://digitalcore.club", "not-json", "")).rejects.toThrow(
      "DigitalCore credentials"
    )
  })
})

// ─── Issue #167: connectable must come from the profile endpoint ──────────
// A live account returned connectable:0 from /api/v1/status while
// /api/v1/users/:id returned unconnectable:0, i.e. actually connectable.
// The profile endpoint wins, exactly as it already does for `warned`.
describe("DigitalCoreAdapter - connectable (issue #167)", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  const run = async (unconnectable: number | undefined) => {
    // Status says not connectable; the profile endpoint is the tie-breaker.
    const status = mockStatusResponse({ connectable: 0 })
    const profile = mockUserProfileResponse() as Record<string, unknown>
    if (unconnectable === undefined) delete profile.unconnectable
    else profile.unconnectable = unconnectable

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(status),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(profile),
      } as Response)

    return adapter.fetchStats("https://digitalcore.club", validToken, "")
  }

  it("reports connectable when the profile says unconnectable: 0", async () => {
    const stats = await run(0)
    expect((stats.platformMeta as { connectable?: boolean })?.connectable).toBe(true)
  })

  it("reports not connectable when the profile says unconnectable: 1", async () => {
    const stats = await run(1)
    expect((stats.platformMeta as { connectable?: boolean })?.connectable).toBe(false)
  })

  it("keeps the status value when the profile omits the field", async () => {
    const stats = await run(undefined)
    expect((stats.platformMeta as { connectable?: boolean })?.connectable).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// DigitalCore routes through the shared adapterRequest helper, so the proxy
// path sends the app User-Agent and handles a 401 like the direct path.
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter - proxy routing", () => {
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
  })

  function proxyOk(payload: unknown) {
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => payload,
      buffer: async () => Buffer.from(JSON.stringify(payload)),
    }
  }

  it("sends the app User-Agent through the proxy and never falls back to a direct fetch", async () => {
    const proxyFetch = vi
      .fn()
      .mockResolvedValueOnce(proxyOk(mockStatusResponse()))
      .mockResolvedValueOnce(proxyOk(mockUserProfileResponse()))
    vi.doMock("@/lib/tunnel", () => ({ proxyFetch }))

    const { DigitalCoreAdapter: FreshAdapter } = await import("../adapters/digitalcore")
    const { DEFAULT_USER_AGENT } = await import("@/lib/user-agent")
    const fetchSpy = vi.spyOn(global, "fetch")

    const stats = await new FreshAdapter().fetchStats("https://digitalcore.club", validToken, "", {
      proxyAgent: {} as never,
    })

    expect(stats.username).toBe("dcuser")
    expect(proxyFetch.mock.calls[0][2].headers["User-Agent"]).toBe(DEFAULT_USER_AGENT)
    // The session cookie must still ride along with it.
    expect(proxyFetch.mock.calls[0][2].headers.Cookie).toContain("uid=54321")
    // A direct fetch here would leak the user's real IP past their tunnel.
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.doUnmock("@/lib/tunnel")
  })

  it("still reports an expired session through the proxy", async () => {
    const proxyFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({}),
      buffer: async () => Buffer.from("{}"),
    })
    vi.doMock("@/lib/tunnel", () => ({ proxyFetch }))

    const { DigitalCoreAdapter: FreshAdapter } = await import("../adapters/digitalcore")

    await expect(
      new FreshAdapter().fetchStats("https://digitalcore.club", validToken, "", {
        proxyAgent: {} as never,
      })
    ).rejects.toThrow("Session expired")
    vi.doUnmock("@/lib/tunnel")
  })

  it("reads a proxied 407 as the proxy refusing its own login", async () => {
    const proxyFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 407,
      statusText: "Proxy Authentication Required",
      json: async () => ({}),
      buffer: async () => Buffer.from(""),
    })
    vi.doMock("@/lib/tunnel", () => ({ proxyFetch }))

    const { DigitalCoreAdapter: FreshAdapter } = await import("../adapters/digitalcore")

    const err = await new FreshAdapter()
      .fetchStats("https://digitalcore.club", validToken, "", { proxyAgent: {} as never })
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err?.message).toBe(
      `Failed to connect to digitalcore.club via proxy: ${PROXY_AUTH_REQUIRED_CAUSE}`
    )
    expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe("Proxy connection failed")
    vi.doUnmock("@/lib/tunnel")
  })
})

// ---------------------------------------------------------------------------
// DigitalCore's cookies are copied out of a browser, so a stored UA should
// reach the wire on both transports rather than the app default.
// ---------------------------------------------------------------------------

describe("DigitalCoreAdapter - stored userAgent", () => {
  const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0"
  const tokenWithUa = JSON.stringify({
    uid: "54321",
    pass: "abc123xyz",
    userAgent: BROWSER_UA,
  })

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it("sends it on the direct path, alongside the session cookie", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(mockResponse(mockStatusResponse()))
      .mockResolvedValueOnce(mockResponse(mockUserProfileResponse()))

    await new DigitalCoreAdapter().fetchStats("https://digitalcore.club", tokenWithUa, "")

    const headers = fetchSpy.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers["User-Agent"]).toBe(BROWSER_UA)
    expect(headers.Cookie).toBe("uid=54321; pass=abc123xyz")
  })

  it("sends it through the proxy instead of the app default", async () => {
    const proxyFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () => mockStatusResponse(),
        buffer: async () => Buffer.from(JSON.stringify(mockStatusResponse())),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () => mockUserProfileResponse(),
        buffer: async () => Buffer.from(JSON.stringify(mockUserProfileResponse())),
      })
    vi.doMock("@/lib/tunnel", () => ({ proxyFetch }))

    const { DigitalCoreAdapter: FreshAdapter } = await import("../adapters/digitalcore")
    const { DEFAULT_USER_AGENT } = await import("@/lib/user-agent")

    await new FreshAdapter().fetchStats("https://digitalcore.club", tokenWithUa, "", {
      proxyAgent: {} as never,
    })

    const headers = proxyFetch.mock.calls[0][2].headers
    expect(headers["User-Agent"]).toBe(BROWSER_UA)
    expect(headers["User-Agent"]).not.toBe(DEFAULT_USER_AGENT)
    vi.doUnmock("@/lib/tunnel")
  })
})

// sanitizeNetworkError picks a rule by matching the raw message. A body error
// without the "Unexpected response from" prefix reaches the user as a bare
// poll failure.
describe("DigitalCore body errors classify as a tracker fault, not a credential one", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  for (const [label, body] of [
    ["a maintenance page", "<!DOCTYPE html><html><body>maintenance</body></html>"],
    ["an unparseable body", "this is not json or html"],
  ] as const) {
    it(`reports ${label} as an unexpected response`, async () => {
      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => body,
      } as Response)

      const err = await adapter
        .fetchStats("https://digitalcore.club", validToken, "")
        .then(() => null)
        .catch((e: unknown) => (e instanceof Error ? e : null))

      expect(err).not.toBeNull()
      expect(sanitizeNetworkError(err?.message ?? "")).toBe(
        "Tracker returned an unexpected response"
      )
    })
  }
})

// An omitted flag must stay unknown, not read as "no", so every
// DigitalCorePlatformMeta flag is optional and warned can be null.
describe("DigitalCore keeps an omitted flag unknown rather than false", () => {
  const adapter = new DigitalCoreAdapter()
  const validToken = JSON.stringify({ uid: "54321", pass: "abc123xyz" })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("leaves omitted flags undefined and warned null", async () => {
    const status = mockStatusResponse()
    for (const key of ["donor", "seedboxdonor", "enabled", "warned", "parkerad", "connectable"]) {
      delete (status.user as Record<string, unknown>)[key]
    }
    vi.spyOn(global, "fetch").mockResolvedValue(mockResponse(status))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    const meta = stats.platformMeta as DigitalCorePlatformMeta

    expect(meta.donor).toBeUndefined()
    expect(meta.seedboxDonor).toBeUndefined()
    expect(meta.enabled).toBeUndefined()
    expect(meta.parked).toBeUndefined()
    expect(meta.connectable).toBeUndefined()
    expect(stats.warned).toBeNull()
  })

  it("still reports a flag the API did send", async () => {
    const status = mockStatusResponse()
    ;(status.user as Record<string, unknown>).donor = "yes"
    ;(status.user as Record<string, unknown>).warned = "no"
    vi.spyOn(global, "fetch").mockResolvedValue(mockResponse(status))

    const stats = await adapter.fetchStats("https://digitalcore.club", validToken, "")
    expect((stats.platformMeta as DigitalCorePlatformMeta).donor).toBe(true)
    expect(stats.warned).toBe(false)
  })
})
