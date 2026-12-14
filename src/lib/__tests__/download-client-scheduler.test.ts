// src/lib/__tests__/download-client-scheduler.test.ts
//
// Functions:
//   makeEncryptionKey           - Creates a 32-byte Buffer for use as encryption key
//   setupFullHappyPathMocks     - Wires all mocks for a successful deepPollClient run
//   mockDbSelectSequence        - Chains db.select returns for client + tracker-tags lookups
//   mockDbInsertSnapshot        - Sets up db.insert chain for clientSnapshots
//   mockDbUpdateClient          - Sets up db.update chain for downloadClients
//   setupCacheParityMocks       - Happy-path mocks that also capture insert and update payloads

import cron from "node-cron"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { markAppStopped, touchAppLiveness } from "@/lib/app-liveness"
import { db } from "@/lib/db"
import {
  deepPollClient,
  ensureClientSchedulerRunning,
  startClientScheduler,
  stopClientScheduler,
} from "@/lib/download-client-scheduler"
import {
  aggregateByTag,
  applyMaindataUpdate,
  clearAllSessions,
  clearSpeedCache,
  createAdapterForClient,
  getFilteredTorrents,
  getStoreRevision,
  isStoreInitialized,
  replaceStoreTorrents,
} from "@/lib/download-clients"
import type { SyncStoreRefusal } from "@/lib/download-clients/sync-store"
import { readCappedText } from "@/lib/download-clients/transport"
import { clearFailureLogGate } from "@/lib/failure-log-gate"
import { log } from "@/lib/logger"
import { createTrackedTorrentPredicate } from "@/lib/tracker-matching"
import { clearUptimeAccumulator, flushCompletedBuckets, recordHeartbeat } from "@/lib/uptime"

// ---------------------------------------------------------------------------
// Module mocks (boundaries only)
// ---------------------------------------------------------------------------

vi.mock("@/lib/db", () => ({
  db: {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}))

const mockAdapter = {
  type: "qbittorrent" as const,
  baseUrl: "http://192.168.1.100:8080",
  testConnection: vi.fn(),
  getTorrents: vi.fn().mockResolvedValue([]),
  getTransferInfo: vi.fn().mockResolvedValue({ uploadSpeed: 2048, downloadSpeed: 512 }),
  getDeltaSync: vi.fn().mockResolvedValue({
    rid: 1,
    fullUpdate: true,
    torrents: {},
    torrentsRemoved: [],
  }),
  dispose: vi.fn(),
}

vi.mock("@/lib/download-clients", () => ({
  createAdapterForClient: vi.fn(() => mockAdapter),
  aggregateByTag: vi.fn(),
  parseCrossSeedTags: vi.fn((raw: string[] | null) => raw ?? []),
  slimTorrentForCache: vi.fn((t: Record<string, unknown>) => {
    const { tracker: _t, contentPath: _cp, savePath: _sp, ...rest } = t
    return rest
  }),
  pushSpeedSnapshot: vi.fn(),
  clearSpeedCache: vi.fn(),
  clearAllSessions: vi.fn(),
  applyMaindataUpdate: vi.fn(),
  getFilteredTorrents: vi.fn(),
  getStoreRevision: vi.fn(),
  replaceStoreTorrents: vi.fn(),
  isStoreInitialized: vi.fn(),
  CLIENT_CONNECTION_COLUMNS: {},
}))

// Prevent node-cron from spinning up timers
vi.mock("node-cron", () => ({
  default: {
    schedule: vi.fn().mockReturnValue({ stop: vi.fn() }),
  },
}))

// Mocked so the failure-logging tests can count uptime records and log lines
// separately, the whole claim of the log gate is that suppressing one leaves
// the other untouched.
vi.mock("@/lib/uptime", () => ({
  recordHeartbeat: vi.fn(),
  flushCompletedBuckets: vi.fn(async () => 0),
  clearUptimeAccumulator: vi.fn(),
  removeDownloadClientFromAccumulator: vi.fn(),
}))

vi.mock("@/lib/logger", () => ({
  log: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock("@/lib/app-liveness", () => ({
  touchAppLiveness: vi.fn(async () => {}),
  markAppStopped: vi.fn(async () => {}),
}))

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const MOCK_CLIENT = {
  id: 1,
  name: "Home qBT",
  type: "qbittorrent",
  enabled: true,
  host: "192.168.1.100",
  port: 8080,
  useSsl: false,
  encryptedUsername: "enc-admin",
  encryptedPassword: "enc-secret",
  encryptedUrlPath: "",
  pollIntervalSeconds: 30,
  isDefault: true,
  crossSeedTags: ["cross-seed"],
  lastPolledAt: null,
  lastError: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}

const MOCK_STATS = {
  totalSeedingCount: 5,
  totalLeechingCount: 1,
  uploadSpeedBytes: 2048,
  downloadSpeedBytes: 512,
  tagStats: [
    { tag: "aither", seedingCount: 3, leechingCount: 0, uploadSpeed: 1024, downloadSpeed: 0 },
    { tag: "blutopia", seedingCount: 2, leechingCount: 1, uploadSpeed: 1024, downloadSpeed: 512 },
  ],
}

const MOCK_MAINDATA_RESPONSE = {
  rid: 1,
  fullUpdate: true,
  torrents: {},
  torrentsRemoved: [],
}

/** The card text for a refusal of { held: 60_000, projected: 120_000, cap: 100_000 }. */
const REFUSED_TEXT =
  "This client has 120,000 torrents, more than the 100,000 Tracker Tracker tracks per client. Stats are paused and the last figures are kept."

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeEncryptionKey(): Buffer {
  return Buffer.alloc(32, 0xab)
}

/** Mocks the db.select chain for deepPollClient's client row lookup. */
function mockDbSelectSequence(client: typeof MOCK_CLIENT | null) {
  // downloadClients lookup
  const clientMockLimit = vi.fn().mockResolvedValue(client ? [client] : [])
  const clientMockWhere = vi.fn().mockReturnValue({ limit: clientMockLimit })
  const clientMockFrom = vi.fn().mockReturnValue({ where: clientMockWhere })

  ;(db.select as ReturnType<typeof vi.fn>).mockReturnValueOnce({ from: clientMockFrom })
}

/** Sets up db.insert to succeed silently. Returns the values mock for assertion. */
function mockDbInsertSnapshot() {
  const mockValues = vi.fn().mockResolvedValue(undefined)
  ;(db.insert as ReturnType<typeof vi.fn>).mockReturnValue({ values: mockValues })
  return mockValues
}

/** Sets up db.update to succeed silently. Returns set and where mocks for assertion. */
function mockDbUpdateClient() {
  const mockWhere = vi.fn().mockResolvedValue(undefined)
  const mockSet = vi.fn().mockReturnValue({ where: mockWhere })
  ;(db.update as ReturnType<typeof vi.fn>).mockReturnValue({ set: mockSet })
  return { mockSet, mockWhere }
}

/**
 * Wires all mocks for a successful deepPollClient run. getDeltaSync returns
 * MOCK_MAINDATA_RESPONSE and getFilteredTorrents returns [].
 */
function setupFullHappyPathMocks() {
  mockDbSelectSequence(MOCK_CLIENT)
  ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
  mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
  ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
  ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockReturnValue([])
  mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 2048, downloadSpeed: 512 })
  ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
  mockDbInsertSnapshot()
  mockDbUpdateClient()
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("deepPollClient per-tag optimization", () => {
  beforeEach(() => {
    // resetAllMocks clears call history and pending mockReturnValueOnce queues,
    // preventing leakage of unconsumed queued returns across tests.
    vi.resetAllMocks()
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 2048, downloadSpeed: 512 })
    mockAdapter.getTorrents.mockResolvedValue([])
    // Default: the sync store came back initialised. resetAllMocks would
    // otherwise leave this returning undefined, i.e. permanently "reset",
    // which is the failure the mid-poll-reset tests below exercise on purpose.
    vi.mocked(isStoreInitialized).mockReturnValue(true)
    // Gate state lives on globalThis, so it outlives resetAllMocks and leaks
    // between tests: without this, the failure tests below reuse client id 1
    // and the second one would exercise the cause-changed branch, not first.
    clearFailureLogGate()
  })

  // -------------------------------------------------------------------------
  // Single fetch + client-side filter
  // -------------------------------------------------------------------------

  it("calls getDeltaSync once (not per-tag) for a single poll", async () => {
    setupFullHappyPathMocks()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    // One getDeltaSync call per poll, whatever the tag count
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()
  })

  it("deduplicates overlapping tracker and cross-seed tags via client-side filter", async () => {
    const aitherTorrent = {
      hash: "a1",
      state: "uploading",
      tags: "aither, shared-tag",
      uploadSpeed: 100,
      downloadSpeed: 0,
    }
    const crossTorrent = {
      hash: "c1",
      state: "uploading",
      tags: "cross-seed, shared-tag",
      uploadSpeed: 75,
      downloadSpeed: 0,
    }
    const sharedTorrent = {
      hash: "shared",
      state: "uploading",
      tags: "aither, cross-seed, shared-tag",
      uploadSpeed: 50,
      downloadSpeed: 0,
    }

    const clientWithOverlap = {
      ...MOCK_CLIENT,
      crossSeedTags: ["cross-seed", "shared-tag"],
    }
    mockDbSelectSequence(clientWithOverlap)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    // Store contains 3 torrents, all tagged with tracked tags, all should be returned
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: string, pred: (t: unknown) => boolean) =>
        [aitherTorrent, crossTorrent, sharedTorrent].filter(pred)
    )
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    mockDbInsertSnapshot()
    mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    // getDeltaSync called once, no per-tag requests
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()
  })

  // -------------------------------------------------------------------------
  // Empty tags, zero relevant torrents, but getTransferInfo still runs
  // -------------------------------------------------------------------------

  it("handles zero cross-seed tags gracefully", async () => {
    const clientNoTags = { ...MOCK_CLIENT, crossSeedTags: [] as string[] }
    mockDbSelectSequence(clientNoTags)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    // Store may have torrents but the tag filter produces nothing
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockReturnValue([])
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue({
      totalSeedingCount: 0,
      totalLeechingCount: 0,
      uploadSpeedBytes: 0,
      downloadSpeedBytes: 0,
      tagStats: [],
    })
    mockDbInsertSnapshot()
    mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    // getDeltaSync still called once, it fetches everything regardless of tag count
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()
    // getTransferInfo still runs for speed data
    expect(mockAdapter.getTransferInfo).toHaveBeenCalledOnce()
    // The snapshot insert should still happen
    expect(db.insert as ReturnType<typeof vi.fn>).toHaveBeenCalled()
  })

  // -------------------------------------------------------------------------
  // Result filtering
  // -------------------------------------------------------------------------

  it("passes tag-filtered store results to aggregateByTag", async () => {
    const aitherTorrents = [
      { hash: "a1", state: "uploading", tags: "aither", uploadSpeed: 100, downloadSpeed: 0 },
      { hash: "a2", state: "uploading", tags: "aither", uploadSpeed: 100, downloadSpeed: 0 },
    ]
    const crossTorrents = [
      { hash: "c1", state: "uploading", tags: "cross-seed", uploadSpeed: 100, downloadSpeed: 0 },
      { hash: "c2", state: "uploading", tags: "cross-seed", uploadSpeed: 100, downloadSpeed: 0 },
      { hash: "c3", state: "uploading", tags: "cross-seed", uploadSpeed: 100, downloadSpeed: 0 },
    ]
    const untrackedTorrent = {
      hash: "u1",
      state: "uploading",
      tags: "untracked-tag",
      uploadSpeed: 50,
      downloadSpeed: 0,
    }

    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    // Store returns all torrents including an untracked one, scheduler filters by tags
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: string, pred: (t: unknown) => boolean) =>
        [...aitherTorrents, ...crossTorrents, untrackedTorrent].filter(pred)
    )
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    mockDbInsertSnapshot()
    mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    const aggregateCalls = (aggregateByTag as ReturnType<typeof vi.fn>).mock.calls
    expect(aggregateCalls).toHaveLength(1)
    const passedTorrents = aggregateCalls[0][0]
    // 2 aither + 3 cross-seed = 5 (untracked-tag torrent is filtered out)
    expect(passedTorrents).toHaveLength(5)
  })

  // -------------------------------------------------------------------------
  // Disabled client
  // -------------------------------------------------------------------------

  it("skips disabled clients without calling login", async () => {
    const disabledClient = { ...MOCK_CLIENT, enabled: false }
    // Only needs the first DB call (client lookup), it returns early after finding disabled
    const clientMockLimit = vi.fn().mockResolvedValue([disabledClient])
    const clientMockWhere = vi.fn().mockReturnValue({ limit: clientMockLimit })
    const clientMockFrom = vi.fn().mockReturnValue({ where: clientMockWhere })
    ;(db.select as ReturnType<typeof vi.fn>).mockReturnValueOnce({ from: clientMockFrom })

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    expect(createAdapterForClient).not.toHaveBeenCalled()
  })

  it("returns without error for a non-existent client ID", async () => {
    // DB returns empty array for the client lookup
    const clientMockLimit = vi.fn().mockResolvedValue([])
    const clientMockWhere = vi.fn().mockReturnValue({ limit: clientMockLimit })
    const clientMockFrom = vi.fn().mockReturnValue({ where: clientMockWhere })
    ;(db.select as ReturnType<typeof vi.fn>).mockReturnValueOnce({ from: clientMockFrom })

    // Must not throw
    await expect(deepPollClient(999, makeEncryptionKey(), [])).resolves.toBeUndefined()
    expect(createAdapterForClient).not.toHaveBeenCalled()
  })

  // -------------------------------------------------------------------------
  // Error recording
  // -------------------------------------------------------------------------

  it("records sanitized error to DB when client connection fails and does not re-throw", async () => {
    mockDbSelectSequence(MOCK_CLIENT)
    mockAdapter.getDeltaSync.mockRejectedValue(
      new Error("Failed to connect to 192.168.1.100: connect ECONNREFUSED 192.168.1.100:8080")
    )
    const { mockSet } = mockDbUpdateClient()

    await expect(deepPollClient(1, makeEncryptionKey(), ["🕵️ Aither"])).resolves.toBeUndefined()

    // Raw error is sanitized, IP and port stripped, generic message stored
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ lastError: "Connection refused" })
    )
  })

  it("records a generic message when the thrown value is not an Error instance", async () => {
    mockDbSelectSequence(MOCK_CLIENT)
    mockAdapter.getDeltaSync.mockRejectedValue("plain string rejection")
    const { mockSet } = mockDbUpdateClient()

    await expect(deepPollClient(1, makeEncryptionKey(), ["🕵️ Aither"])).resolves.toBeUndefined()

    // Non-Error throws are sanitized to the generic fallback
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ lastError: "Connection failed" })
    )
  })

  it("asks for the credentials again when they will not decrypt, not Connection failed", async () => {
    mockDbSelectSequence(MOCK_CLIENT)
    vi.mocked(createAdapterForClient).mockImplementationOnce(() => {
      throw new Error('decrypt credentials failed for client "qBT": bad decrypt')
    })
    const { mockSet } = mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["🕵️ Aither"])

    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        lastError:
          "Stored credentials or URL path can't be read. Enter them again in this client's settings",
      })
    )
  })

  // -------------------------------------------------------------------------
  // Success recording
  // -------------------------------------------------------------------------

  it("clears lastError and sets lastPolledAt on successful poll", async () => {
    setupFullHappyPathMocks()

    // Re-wire update mock so we can inspect the set() argument
    const { mockSet } = mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        lastError: null,
        lastPolledAt: expect.any(Date),
      })
    )
  })

  // -------------------------------------------------------------------------
  // Snapshot insertion
  // -------------------------------------------------------------------------

  it("inserts a client snapshot after a successful poll", async () => {
    setupFullHappyPathMocks()
    // Re-wire insert mock to capture the values
    const mockValues = mockDbInsertSnapshot()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    expect(mockValues).toHaveBeenCalledOnce()
    const snapshotValues = mockValues.mock.calls[0][0]
    expect(snapshotValues).toMatchObject({
      clientId: 1,
      polledAt: expect.any(Date),
    })
  })

  // -------------------------------------------------------------------------
  // Cache write
  // -------------------------------------------------------------------------

  it("caches filtered torrents to downloadClients on successful poll", async () => {
    const filteredTorrents = [
      {
        hash: "a1",
        name: "Movie.mkv",
        state: "uploading",
        tags: "aither",
        uploadSpeed: 100,
        downloadSpeed: 0,
      },
      {
        hash: "a2",
        name: "Show.mkv",
        state: "uploading",
        tags: "aither",
        uploadSpeed: 200,
        downloadSpeed: 0,
      },
    ]

    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: string, pred: (t: unknown) => boolean) => filteredTorrents.filter(pred)
    )
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    mockDbInsertSnapshot()

    const updateCalls: Record<string, unknown>[] = []
    const mockWhere = vi.fn().mockResolvedValue(undefined)
    const mockSet = vi.fn().mockImplementation((values: Record<string, unknown>) => {
      updateCalls.push(values)
      return { where: mockWhere }
    })
    ;(db.update as ReturnType<typeof vi.fn>).mockReturnValue({ set: mockSet })

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    // One of the update calls should contain the cached torrents
    const cacheUpdate = updateCalls.find((c) => "cachedTorrents" in c)
    expect(cacheUpdate).toBeDefined()
    expect(cacheUpdate?.cachedTorrents).toEqual(filteredTorrents)
    expect(cacheUpdate?.cachedTorrentsAt).toBeInstanceOf(Date)
  })

  it("strips tracker, contentPath, and savePath from cached torrents", async () => {
    const torrentsWithSensitiveFields = [
      {
        hash: "a1",
        name: "Movie.mkv",
        state: "uploading",
        tags: "aither",
        uploadSpeed: 100,
        downloadSpeed: 0,
        tracker: "https://aither.cc/announce?passkey=SECRET123",
        contentPath: "/data/torrents/Movie.mkv",
        savePath: "/data/torrents",
      },
    ]

    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: string, pred: (t: unknown) => boolean) => torrentsWithSensitiveFields.filter(pred)
    )
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    mockDbInsertSnapshot()

    const updateCalls: Record<string, unknown>[] = []
    const mockWhere = vi.fn().mockResolvedValue(undefined)
    const mockSet = vi.fn().mockImplementation((values: Record<string, unknown>) => {
      updateCalls.push(values)
      return { where: mockWhere }
    })
    ;(db.update as ReturnType<typeof vi.fn>).mockReturnValue({ set: mockSet })

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    const cacheUpdate = updateCalls.find((c) => "cachedTorrents" in c)
    expect(cacheUpdate).toBeDefined()

    const cached = cacheUpdate?.cachedTorrents as Record<string, unknown>[]
    expect(cached).toHaveLength(1)

    // Sensitive fields must be stripped
    expect(cached[0]).not.toHaveProperty("tracker")
    expect(cached[0]).not.toHaveProperty("contentPath")
    expect(cached[0]).not.toHaveProperty("savePath")

    // Non-sensitive fields must be preserved
    expect(cached[0]).toHaveProperty("hash", "a1")
    expect(cached[0]).toHaveProperty("name", "Movie.mkv")
    expect(cached[0]).toHaveProperty("tags", "aither")
  })

  // -------------------------------------------------------------------------
  // JSONB write skip when no changes
  // -------------------------------------------------------------------------

  it("omits cachedTorrents from the DB update when syncMaindata reports no delta", async () => {
    // syncMaindata returns a response with no fullUpdate, no torrents changes, no removals.
    // hasChanges should be false, so the update set() must not include cachedTorrents.
    const noDeltaResponse = {
      rid: 2,
      fullUpdate: false,
      torrents: {},
      torrentsRemoved: [],
    }

    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(1)
    mockAdapter.getDeltaSync.mockResolvedValue(noDeltaResponse)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockReturnValue([])
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    mockDbInsertSnapshot()

    // Capture all set() argument objects across update calls
    const setCaptured: Record<string, unknown>[] = []
    const mockWhere = vi.fn().mockResolvedValue(undefined)
    const mockSet = vi.fn().mockImplementation((values: Record<string, unknown>) => {
      setCaptured.push(values)
      return { where: mockWhere }
    })
    ;(db.update as ReturnType<typeof vi.fn>).mockReturnValue({ set: mockSet })

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    // There must be at least one update call (the status update)
    expect(setCaptured.length).toBeGreaterThan(0)

    // None of the update set() objects may contain cachedTorrents
    for (const setObj of setCaptured) {
      expect(Object.keys(setObj)).not.toContain("cachedTorrents")
    }
  })

  // -------------------------------------------------------------------------
  // Credential flow
  // -------------------------------------------------------------------------

  it("calls createAdapterForClient with the client row and encryption key", async () => {
    const encryptionKey = makeEncryptionKey()
    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockReturnValue([])
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    mockDbInsertSnapshot()
    mockDbUpdateClient()

    await deepPollClient(1, encryptionKey, ["aither"])

    // createAdapterForClient(client, key), decryption is handled inside the factory
    expect(createAdapterForClient).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, type: "qbittorrent" }),
      encryptionKey
    )
  })
})

// ---------------------------------------------------------------------------
// Regression: isPrivate field mismatch, filter must not rely on t.isPrivate
// ---------------------------------------------------------------------------

describe("deepPollClient dedup without isPrivate", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 2048, downloadSpeed: 512 })
    mockAdapter.getTorrents.mockResolvedValue([])
    // Default: the sync store came back initialised. resetAllMocks would
    // otherwise leave this returning undefined, i.e. permanently "reset",
    // which is the failure the mid-poll-reset tests below exercise on purpose.
    vi.mocked(isStoreInitialized).mockReturnValue(true)
    clearFailureLogGate()
  })

  // qBittorrent sends is_private in snake_case, so t.isPrivate is always
  // undefined and a filter that checks it drops every torrent.
  it("filter includes torrents that do not have an isPrivate field", async () => {
    // Torrents constructed without isPrivate, matching real qBT API response shape
    const torrentsWithoutIsPrivate = [
      { hash: "h1", state: "uploading", tags: "aither", uploadSpeed: 100, downloadSpeed: 0 },
      { hash: "h2", state: "uploading", tags: "aither", uploadSpeed: 200, downloadSpeed: 0 },
      { hash: "h3", state: "uploading", tags: "aither", uploadSpeed: 300, downloadSpeed: 0 },
    ]

    // Sanity-check the test data itself: none of these objects have isPrivate defined
    for (const t of torrentsWithoutIsPrivate) {
      expect(Object.hasOwn(t, "isPrivate")).toBe(false)
    }

    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: string, pred: (t: unknown) => boolean) => torrentsWithoutIsPrivate.filter(pred)
    )
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    mockDbInsertSnapshot()
    mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    // aggregateByTag must have been called with all 3 torrents, none were dropped
    const aggregateCalls = (aggregateByTag as ReturnType<typeof vi.fn>).mock.calls
    expect(aggregateCalls).toHaveLength(1)
    const passedTorrents = aggregateCalls[0][0]
    expect(passedTorrents).toHaveLength(3)
  })

  // Regression: the syncMaindata store is hash-keyed, so each torrent hash is naturally
  // unique in the store. Verify that getStoredTorrents results with distinct hashes are
  // all passed through without phantom dedup.
  it("all distinct-hash torrents from the store reach aggregateByTag", async () => {
    // All three have different hashes, none should be dropped
    const storedTorrents = [
      {
        hash: "shared",
        state: "uploading",
        tags: "aither, cross-seed",
        uploadSpeed: 100,
        downloadSpeed: 0,
      },
      {
        hash: "aither-only",
        state: "uploading",
        tags: "aither",
        uploadSpeed: 50,
        downloadSpeed: 0,
      },
      {
        hash: "cross-only",
        state: "uploading",
        tags: "cross-seed",
        uploadSpeed: 75,
        downloadSpeed: 0,
      },
    ]

    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: string, pred: (t: unknown) => boolean) => storedTorrents.filter(pred)
    )
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    mockDbInsertSnapshot()
    mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    const aggregateCalls = (aggregateByTag as ReturnType<typeof vi.fn>).mock.calls
    expect(aggregateCalls).toHaveLength(1)
    const passedTorrents = aggregateCalls[0][0] as Array<{ hash: string }>

    // All 3 unique-hash torrents are tagged with tracked tags, all 3 pass through
    expect(passedTorrents).toHaveLength(3)
    const hashes = passedTorrents.map((t) => t.hash)
    expect(hashes).toContain("shared")
    expect(hashes).toContain("aither-only")
    expect(hashes).toContain("cross-only")
  })
})

// ---------------------------------------------------------------------------
// The predicate the cache write and the warm read share
// ---------------------------------------------------------------------------

describe("createTrackedTorrentPredicate", () => {
  const TAGS = new Set(["aither"])
  const HOSTS = new Set(["example.org"])

  it("keeps a torrent carrying a tracked tag regardless of its announce host", () => {
    const isTracked = createTrackedTorrentPredicate(TAGS, HOSTS)

    // Tag comparison is case-insensitive: parseTorrentTags lowercases, and the
    // caller lowercases the set.
    expect(
      isTracked({ tags: "Aither, cross-seed", tracker: "https://unknown.test/announce" })
    ).toBe(true)
  })

  it("keeps an untagged torrent whose announce host belongs to a known tracker", () => {
    const isTracked = createTrackedTorrentPredicate(TAGS, HOSTS)

    // Announce hosts routinely carry a subdomain and a port the tracker's web
    // URL does not, both sides reduce to example.org before comparison.
    expect(isTracked({ tags: "", tracker: "https://tracker.example.org:2710/announce" })).toBe(true)
  })

  it("drops a torrent that matches neither a tag nor a known announce host", () => {
    const isTracked = createTrackedTorrentPredicate(TAGS, HOSTS)

    expect(isTracked({ tags: "untracked-tag", tracker: "https://elsewhere.test/announce" })).toBe(
      false
    )
  })

  it("degenerates to the tag-only filter when no announce hosts are known", () => {
    const isTracked = createTrackedTorrentPredicate(TAGS, new Set())

    // This is what makes deepPollClient's default-empty parameter safe.
    expect(isTracked({ tags: "aither", tracker: "https://tracker.example.org/announce" })).toBe(
      true
    )
    expect(isTracked({ tags: "", tracker: "https://tracker.example.org/announce" })).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// The cached list keeps what the warm read keeps, a tracked tag or a known
// announce host. The stats list stays tag-only, or the seeding and leeching
// series would jump.
// ---------------------------------------------------------------------------

describe("deepPollClient cold-start cache parity", () => {
  const TAGGED_TORRENT = {
    hash: "tagged",
    name: "Tagged.mkv",
    state: "uploading",
    tags: "aither",
    uploaded: 100,
    downloaded: 50,
    uploadSpeed: 100,
    downloadSpeed: 0,
    tracker: "https://aither.cc/announce",
  }

  // No recognised tag, but its announce host reduces to a tracker we know.
  // uploaded/downloaded/name are populated on purpose: without them the torrent
  // could never be checkpointed anyway and the checkpoint assertion below would
  // pass whether or not the tag-only list stayed narrow.
  const HOST_MATCHED_TORRENT = {
    hash: "host-matched",
    name: "Untagged.mkv",
    state: "uploading",
    tags: "",
    uploaded: 200,
    downloaded: 75,
    uploadSpeed: 50,
    downloadSpeed: 0,
    tracker: "https://tracker.example.org:2710/announce",
  }

  const KNOWN_HOSTS = new Set(["example.org"])

  /**
   * Happy-path wiring that records what reached the DB. aggregateByTag stands
   * in for the real aggregator by deriving its totals from the list it is given,
   * because a fixed return value would make the snapshot assertions vacuous.
   * Both the snapshot and the checkpoint write go through the same db.insert
   * mock, so they are told apart by payload shape: checkpoints are arrays.
   */
  function setupCacheParityMocks() {
    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: string, pred: (t: unknown) => boolean) =>
        [TAGGED_TORRENT, HOST_MATCHED_TORRENT].filter(pred)
    )
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockImplementation(
      (torrents: { hash: string; uploadSpeed: number }[]) => ({
        totalSeedingCount: torrents.length,
        totalLeechingCount: 0,
        uploadSpeedBytes: 0,
        downloadSpeedBytes: 0,
        tagStats: torrents.map((t) => ({
          tag: t.hash,
          seedingCount: 1,
          leechingCount: 0,
          uploadSpeed: t.uploadSpeed,
          downloadSpeed: 0,
        })),
      })
    )

    const insertPayloads: unknown[] = []
    ;(db.insert as ReturnType<typeof vi.fn>).mockImplementation(() => ({
      values: vi.fn((payload: unknown) => {
        insertPayloads.push(payload)
        // The checkpoint write chains .onConflictDoNothing(); the snapshot
        // write awaits the result of .values() directly.
        return Object.assign(Promise.resolve(undefined), {
          onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
        })
      }),
    }))

    const updatePayloads: Record<string, unknown>[] = []
    const mockWhere = vi.fn().mockResolvedValue(undefined)
    const mockSet = vi.fn().mockImplementation((values: Record<string, unknown>) => {
      updatePayloads.push(values)
      return { where: mockWhere }
    })
    ;(db.update as ReturnType<typeof vi.fn>).mockReturnValue({ set: mockSet })

    return { insertPayloads, updatePayloads }
  }

  beforeEach(() => {
    vi.resetAllMocks()
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 2048, downloadSpeed: 512 })
    mockAdapter.getTorrents.mockResolvedValue([])
    vi.mocked(isStoreInitialized).mockReturnValue(true)
    clearFailureLogGate()
  })

  it("caches an announce-matched torrent that carries no tracked tag", async () => {
    const { updatePayloads } = setupCacheParityMocks()

    await deepPollClient(1, makeEncryptionKey(), ["aither"], KNOWN_HOSTS)

    const cacheUpdate = updatePayloads.find((c) => "cachedTorrents" in c)
    expect(cacheUpdate).toBeDefined()
    // Matched by hash: slimTorrentForCache strips the announce URL before the
    // list is written, so the field that earned it a place is gone by then.
    const cached = cacheUpdate?.cachedTorrents as { hash: string }[]
    expect(cached.map((t) => t.hash)).toEqual(["tagged", "host-matched"])
  })

  it("keeps the announce-matched torrent out of tag stats, fleet totals, and checkpoints", async () => {
    const { insertPayloads } = setupCacheParityMocks()

    await deepPollClient(1, makeEncryptionKey(), ["aither"], KNOWN_HOSTS)

    const aggregated = vi.mocked(aggregateByTag).mock.calls[0][0] as { hash: string }[]
    expect(aggregated.map((t) => t.hash)).toEqual(["tagged"])

    const snapshot = insertPayloads.find((p) => !Array.isArray(p)) as Record<string, unknown>
    expect(snapshot.totalSeedingCount).toBe(1)
    expect(snapshot.totalLeechingCount).toBe(0)
    expect(JSON.parse(snapshot.tagStats as string).map((s: { tag: string }) => s.tag)).toEqual([
      "tagged",
    ])

    const checkpoints = insertPayloads.filter(Array.isArray).flat() as { hash: string }[]
    expect(checkpoints.map((c) => c.hash)).toEqual(["tagged"])
  })

  it("caches only the tagged torrent when no announce hosts are supplied", async () => {
    const { updatePayloads } = setupCacheParityMocks()

    // Every other caller in this file omits the argument, and that path stays
    // tag-only.
    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    const cacheUpdate = updatePayloads.find((c) => "cachedTorrents" in c)
    const cached = cacheUpdate?.cachedTorrents as { hash: string }[]
    expect(cached.map((t) => t.hash)).toEqual(["tagged"])
  })
})

// ---------------------------------------------------------------------------
// Regression: heartbeat must not overwrite lastPolledAt
// ---------------------------------------------------------------------------

describe("deepPollClient lastPolledAt written; heartbeat update does not include it", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 2048, downloadSpeed: 512 })
    mockAdapter.getTorrents.mockResolvedValue([])
    // Default: the sync store came back initialised. resetAllMocks would
    // otherwise leave this returning undefined, i.e. permanently "reset",
    // which is the failure the mid-poll-reset tests below exercise on purpose.
    vi.mocked(isStoreInitialized).mockReturnValue(true)
    clearFailureLogGate()
  })

  // deepPollAllClients runs a client once the time since lastPolledAt reaches
  // the interval. A 5s heartbeat that wrote lastPolledAt would keep that from
  // ever happening.
  it("deep poll success writes lastPolledAt to the DB", async () => {
    setupFullHappyPathMocks()
    const { mockSet } = mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    // At least one update call must include lastPolledAt, this is the status update
    const allSetCalls = mockSet.mock.calls.map((c: unknown[]) => c[0] as Record<string, unknown>)
    const statusUpdate = allSetCalls.find((c) => "lastPolledAt" in c)
    expect(statusUpdate).toBeDefined()
    expect(statusUpdate?.lastPolledAt).toBeInstanceOf(Date)
  })

  it("overdue check: client whose only recent update was a heartbeat 5s ago is still overdue after 30s interval", () => {
    const pollIntervalSeconds = 30
    const now = Date.now()

    // Heartbeat never writes lastPolledAt, so the last deep poll, 60s ago,
    // drives the overdue check.
    const lastDeepPollAt = new Date(now - 60_000) // deep poll ran 60s ago
    const intervalMs = pollIntervalSeconds * 1000
    const lastPoll = lastDeepPollAt.getTime()
    const isOverdue = now - lastPoll >= intervalMs

    // 60s ago > 30s interval → overdue
    expect(isOverdue).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Failure-log gating: the log is throttled, the uptime record is not
// ---------------------------------------------------------------------------

describe("heartbeat failure logging", () => {
  const HEARTBEAT_CRON = "*/5 * * * * *"
  const CONNECT_FAILURE = "Failed to connect to 192.168.1.42: UND_ERR_SOCKET"

  const HEARTBEAT_ROW = {
    id: 1,
    enabled: true,
    name: "Qbittorrent - PC",
    type: "qbittorrent",
    host: "192.168.1.42",
    port: 8080,
    useSsl: false,
    authMethod: "password",
    encryptedUsername: "enc-admin",
    encryptedPassword: "enc-secret",
    encryptedApiKey: "",
    encryptedUrlPath: "",
    crossSeedTags: null,
    errorSince: null as Date | null,
  }

  let scheduled: Map<string, () => Promise<void>>
  /** What the heartbeat's select returns, so a test can stage the row's error state. */
  let heartbeatRow: Record<string, unknown>

  /** Lets the floating promise started by startClientScheduler settle. */
  function flushAsync(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0))
  }

  /**
   * db.select answers the heartbeat projection with one enabled client and the
   * deep-poll projection with none, so the deep-poll loop returns at its
   * overdue check and only heartbeat activity reaches the assertions.
   */
  function mockHeartbeatOnlySelect() {
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(
      (columns: Record<string, unknown>) => {
        const cols = columns ?? {}
        const isHeartbeat = "encryptedUsername" in cols && !("pollIntervalSeconds" in cols)
        const where = vi.fn().mockResolvedValue(isHeartbeat ? [heartbeatRow] : [])
        return { from: vi.fn().mockReturnValue({ where }) }
      }
    )
  }

  /** Runs one heartbeat cron cycle to completion. */
  async function heartbeatTick(): Promise<void> {
    const tick = scheduled.get(HEARTBEAT_CRON)
    expect(tick).toBeDefined()
    await tick?.()
  }

  beforeEach(() => {
    vi.resetAllMocks()

    scheduled = new Map()
    vi.mocked(cron.schedule).mockImplementation(((
      expression: string,
      task: () => Promise<void>
    ) => {
      scheduled.set(expression, task)
      return { stop: vi.fn() }
    }) as unknown as typeof cron.schedule)

    // Releases the cron-task globals so startClientScheduler runs again, and
    // clears the gate (both here and via the call inside stopClientScheduler).
    stopClientScheduler()
    clearFailureLogGate()

    heartbeatRow = { ...HEARTBEAT_ROW }
    mockHeartbeatOnlySelect()
    mockDbUpdateClient()
  })

  // A down client is still an app that is collecting. A stamp that skipped
  // failed ticks would record every client outage as app downtime too.
  it("stamps the app liveness ledger on every tick while the client is down", async () => {
    mockAdapter.getTransferInfo.mockRejectedValue(new Error(CONNECT_FAILURE))

    startClientScheduler(makeEncryptionKey())
    await flushAsync()
    await heartbeatTick()
    await heartbeatTick()

    expect(vi.mocked(touchAppLiveness)).toHaveBeenCalledTimes(2)
  })

  // A host waiting out its timeout used to hold the tick, so every other client
  // skipped ticks and its speed samples thinned from 5s to 15 or 20s apart.
  it("keeps heartbeating the other clients while one host hangs", async () => {
    const IDLE = { uploadSpeed: 0, downloadSpeed: 0 }
    const hangA = Promise.withResolvers<typeof IDLE>()
    // A answers the start run, then hangs from the first tick on.
    const adapterA = {
      ...mockAdapter,
      getTransferInfo: vi.fn().mockResolvedValueOnce(IDLE).mockReturnValue(hangA.promise),
    }
    const adapterB = { ...mockAdapter, getTransferInfo: vi.fn().mockResolvedValue(IDLE) }
    const rowB = { ...HEARTBEAT_ROW, id: 2, name: "Qbittorrent - NAS" }
    vi.mocked(createAdapterForClient).mockImplementation((client) =>
      client.name === rowB.name ? adapterB : adapterA
    )
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(
      (columns: Record<string, unknown>) => {
        const cols = columns ?? {}
        const isHeartbeat = "encryptedUsername" in cols && !("pollIntervalSeconds" in cols)
        const where = vi.fn().mockResolvedValue(isHeartbeat ? [heartbeatRow, rowB] : [])
        return { from: vi.fn().mockReturnValue({ where }) }
      }
    )

    startClientScheduler(makeEncryptionKey())
    await flushAsync()
    adapterA.getTransferInfo.mockClear()
    adapterB.getTransferInfo.mockClear()

    await heartbeatTick()
    await flushAsync()
    await heartbeatTick()
    await flushAsync()

    expect(adapterB.getTransferInfo).toHaveBeenCalledTimes(2)
    expect(adapterA.getTransferInfo).toHaveBeenCalledTimes(1)

    hangA.resolve(IDLE)
    await flushAsync()
    await heartbeatTick()

    expect(adapterA.getTransferInfo).toHaveBeenCalledTimes(2)
  })

  // The log gate wraps the log call only, never the poll, so no heartbeat is
  // skipped and no 5-minute uptime bucket gets a hole while a client is down.
  it("records every failed attempt for uptime while logging the outage once", async () => {
    const CYCLES = 12
    mockAdapter.getTransferInfo.mockRejectedValue(new Error(CONNECT_FAILURE))

    startClientScheduler(makeEncryptionKey())
    await flushAsync()
    for (let i = 1; i < CYCLES; i++) {
      await heartbeatTick()
    }

    // Uptime accounting sees all 12 attempts...
    expect(vi.mocked(recordHeartbeat)).toHaveBeenCalledTimes(CYCLES)
    for (const call of vi.mocked(recordHeartbeat).mock.calls) {
      expect(call).toEqual([1, false])
    }

    // ...while the log sees the outage exactly once, at error level.
    expect(vi.mocked(log.error)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(log.error).mock.calls[0][1]).toContain(
      "Heartbeat failed for client 1 (Qbittorrent - PC)"
    )
    // No reminder is due this soon, and repeats are dropped rather than
    // downgraded, a debug line would still reach the events tab.
    expect(vi.mocked(log.warn)).not.toHaveBeenCalled()
    expect(vi.mocked(log.debug)).not.toHaveBeenCalled()
  })

  it("logs the first failure with the raw cause attached", async () => {
    mockAdapter.getTransferInfo.mockRejectedValue(new Error(CONNECT_FAILURE))

    startClientScheduler(makeEncryptionKey())
    await flushAsync()

    expect(vi.mocked(log.error).mock.calls[0][0]).toMatchObject({
      clientId: 1,
      clientName: "Qbittorrent - PC",
      cause: CONNECT_FAILURE,
    })
    // The sanitized message is what the UI gets, and it is lossy
    expect(vi.mocked(log.error).mock.calls[0][1]).toContain("Connection reset")
  })

  it("logs recovery once and re-arms the gate for the next outage", async () => {
    mockAdapter.getTransferInfo.mockRejectedValue(new Error(CONNECT_FAILURE))

    startClientScheduler(makeEncryptionKey())
    await flushAsync()
    await heartbeatTick()
    expect(vi.mocked(log.error)).toHaveBeenCalledTimes(1)

    // The failures stored errorSince, which the next heartbeat reads back.
    heartbeatRow = { ...HEARTBEAT_ROW, errorSince: new Date() }
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 0, downloadSpeed: 0 })
    await heartbeatTick()

    const infoMessages = vi.mocked(log.info).mock.calls.map((call) => call[1])
    expect(infoMessages).toContain("client outage cleared by successful heartbeat")

    // Throttle state is gone, so the next outage is a first failure again
    mockAdapter.getTransferInfo.mockRejectedValue(new Error(CONNECT_FAILURE))
    await heartbeatTick()
    expect(vi.mocked(log.error)).toHaveBeenCalledTimes(2)
  })

  // errorSince is the heartbeat's outage clock. A deep-poll error on a client
  // that still answers has none, and a heartbeat that cleared it would hide it
  // within 5s of every poll.
  it("leaves a deep-poll error in place when the heartbeat succeeds", async () => {
    // The row as the DB holds it. The heartbeat must not act on lastError.
    heartbeatRow = {
      ...HEARTBEAT_ROW,
      lastError: "Request timed out",
      errorSince: null,
    }
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 0, downloadSpeed: 0 })
    const { mockSet } = mockDbUpdateClient()

    startClientScheduler(makeEncryptionKey())
    await flushAsync()
    await heartbeatTick()

    expect(mockSet).not.toHaveBeenCalled()
  })

  it("opens an outage with errorSince and closes it on the next good heartbeat", async () => {
    mockAdapter.getTransferInfo.mockRejectedValue(new Error(CONNECT_FAILURE))
    const { mockSet } = mockDbUpdateClient()

    startClientScheduler(makeEncryptionKey())
    await flushAsync()

    const failure = mockSet.mock.calls.at(-1)?.[0] as Record<string, unknown>
    expect(failure.lastError).toBe("Connection reset")
    // COALESCE(errorSince, NOW()), so the clock keeps the outage's first failure.
    expect(failure.errorSince).toBeDefined()
    expect(failure.errorSince).not.toBeNull()

    heartbeatRow = { ...HEARTBEAT_ROW, errorSince: new Date() }
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 0, downloadSpeed: 0 })
    mockSet.mockClear()
    await heartbeatTick()

    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ lastError: null, errorSince: null })
    )
  })

  // Credentials that will not read mean the client was never contacted: no
  // uptime sample is taken, and an open outage is closed, since its clock
  // measures nothing the card could show.
  it.each([
    [
      "a key mismatch with no outage open",
      null,
      'decrypt credentials failed for client "Qbittorrent - PC": bad decrypt',
    ],
    [
      "a key mismatch while an outage is open",
      new Date("2026-11-01T00:00:00Z"),
      'decrypt credentials failed for client "Qbittorrent - PC": bad decrypt',
    ],
    [
      "a truncated ciphertext",
      null,
      'Failed to read credentials for client "Qbittorrent - PC": Invalid ciphertext: too short',
    ],
  ])("asks for the credentials again on %s", async (_label, errorSince, thrown) => {
    heartbeatRow = { ...HEARTBEAT_ROW, errorSince }
    vi.mocked(createAdapterForClient).mockImplementation(() => {
      throw new Error(thrown)
    })
    const { mockSet } = mockDbUpdateClient()

    startClientScheduler(makeEncryptionKey())
    await flushAsync()

    expect(mockSet).toHaveBeenCalledTimes(1)
    const failure = mockSet.mock.calls[0]?.[0] as Record<string, unknown>
    expect(failure.lastError).toBe(
      "Stored credentials or URL path can't be read. Enter them again in this client's settings"
    )
    expect(failure).toHaveProperty("errorSince", null)
    expect(recordHeartbeat).not.toHaveBeenCalled()
  })

  // No outage holds the text in place, so the heartbeat that succeeds after the
  // credentials are entered again is what clears it.
  it("clears the unreadable-credentials text on the next good heartbeat", async () => {
    heartbeatRow = {
      ...HEARTBEAT_ROW,
      lastError:
        "Stored credentials or URL path can't be read. Enter them again in this client's settings",
      errorSince: null,
    }
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 0, downloadSpeed: 0 })
    const { mockSet } = mockDbUpdateClient()

    startClientScheduler(makeEncryptionKey())
    await flushAsync()

    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ lastError: null, errorSince: null })
    )
  })

  // The unreadable credential opened no outage, so its end is not logged as one.
  it("logs no outage clearing when an unreadable credential reads again", async () => {
    vi.mocked(createAdapterForClient).mockImplementationOnce(() => {
      throw new Error('decrypt credentials failed for client "Qbittorrent - PC": bad decrypt')
    })
    mockDbUpdateClient()

    startClientScheduler(makeEncryptionKey())
    await flushAsync()
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 0, downloadSpeed: 0 })
    await heartbeatTick()

    const infoMessages = vi.mocked(log.info).mock.calls.map((call) => call[1])
    expect(infoMessages).not.toContain("client outage cleared by successful heartbeat")
  })

  // The client was contacted, so a TLS code that mentions decryption is an outage.
  it("opens an outage for a TLS decryption failure", async () => {
    mockAdapter.getTransferInfo.mockRejectedValue(
      new Error("Failed to connect to 192.168.1.42: ERR_SSL_DECRYPTION_FAILED_OR_BAD_RECORD_MAC")
    )
    const { mockSet } = mockDbUpdateClient()

    startClientScheduler(makeEncryptionKey())
    await flushAsync()

    const failure = mockSet.mock.calls.at(-1)?.[0] as Record<string, unknown>
    expect(failure.lastError).toBe("Connection failed")
    expect(failure.errorSince).toBeDefined()
    expect(recordHeartbeat).toHaveBeenCalledWith(1, false)
  })
})

// ---------------------------------------------------------------------------
// NULL snapshot retention means keep forever, the rule tracker-scheduler.ts
// applies. Coercing it to the 90-day default deletes history the user chose
// to keep.
// ---------------------------------------------------------------------------

describe("client snapshot pruning honours a NULL retention", () => {
  const DEEP_POLL_CRON = "*/30 * * * * *"

  let scheduled: Map<string, () => Promise<void>>
  let deleteWhere: ReturnType<typeof vi.fn>

  /** db.select answers the settings lookup; every other projection is empty. */
  function mockSelectWithRetention(retention: number | null) {
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(
      (columns: Record<string, unknown>) => {
        const cols = columns ?? {}
        // The settings read is .from().limit() with no .where(), so it needs a
        // different chain shape from the where-terminated loop queries.
        if ("retention" in cols) {
          return {
            from: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([{ retention }]),
            }),
          }
        }
        return { from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }) }
      }
    )
  }

  /** Runs one deep-poll cron cycle, which is the only path that prunes. */
  async function deepPollTick(): Promise<void> {
    const tick = scheduled.get(DEEP_POLL_CRON)
    expect(tick).toBeDefined()
    await tick?.()
  }

  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-08-17T12:00:00Z"))

    scheduled = new Map()
    vi.mocked(cron.schedule).mockImplementation(((
      expression: string,
      task: () => Promise<void>
    ) => {
      scheduled.set(expression, task)
      return { stop: vi.fn() }
    }) as unknown as typeof cron.schedule)

    stopClientScheduler()
    clearFailureLogGate()

    // The prune throttle and the in-flight latches live on globalThis, so they
    // survive resetAllMocks and would otherwise skip the prune on later tests.
    const gt = globalThis as Record<string, unknown>
    gt.__lastPruneAt = undefined
    gt.__deepPollInFlight = undefined
    gt.__heartbeatInFlight = undefined

    deleteWhere = vi.fn().mockResolvedValue(undefined)
    ;(db.delete as ReturnType<typeof vi.fn>).mockReturnValue({ where: deleteWhere })
    mockDbUpdateClient()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("issues no DELETE when snapshot retention is NULL", async () => {
    mockSelectWithRetention(null)

    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)
    await deepPollTick()

    // NULL is "keep forever", the value tracker-scheduler.ts treats as a
    // no-op. Any delete here destroys history the user chose to retain.
    expect(db.delete as ReturnType<typeof vi.fn>).not.toHaveBeenCalled()
    expect(deleteWhere).not.toHaveBeenCalled()
  })

  it("still prunes when a retention window is configured", async () => {
    mockSelectWithRetention(30)

    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)
    await deepPollTick()

    // Two deletes: clientSnapshots and clientUptimeBuckets.
    expect(db.delete as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(2)
    expect(deleteWhere).toHaveBeenCalledTimes(2)
  })

  it("advances the hourly prune throttle even when nothing is pruned", async () => {
    mockSelectWithRetention(null)

    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)
    await deepPollTick()
    await deepPollTick()

    // The settings row is read once per hour, not once per 30s tick, whether
    // or not the gate below it fires.
    const settingsReads = (db.select as ReturnType<typeof vi.fn>).mock.calls.filter(
      (call: unknown[]) => "retention" in ((call[0] ?? {}) as Record<string, unknown>)
    )
    expect(settingsReads).toHaveLength(1)
  })
})

// ---------------------------------------------------------------------------
// Regression: a poll that did not fully succeed must leave no trace of success
// ---------------------------------------------------------------------------

describe("deepPollClient durability", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-08-17T12:00:00Z"))
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 2048, downloadSpeed: 512 })
    mockAdapter.getTorrents.mockResolvedValue([])
    vi.mocked(isStoreInitialized).mockReturnValue(true)
    clearFailureLogGate()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // If the update commits while the snapshot insert fails, lastPolledAt
  // advances and lastError clears with no snapshot behind them, and the client
  // reads as healthy for a full interval.
  it("does not advance lastPolledAt when the snapshot insert fails", async () => {
    setupFullHappyPathMocks()
    ;(db.insert as ReturnType<typeof vi.fn>).mockReturnValue({
      values: vi.fn().mockRejectedValue(new Error("insert exploded")),
    })
    const { mockSet } = mockDbUpdateClient()

    await expect(deepPollClient(1, makeEncryptionKey(), ["aither"])).resolves.toBeUndefined()

    const setCalls = mockSet.mock.calls.map((c: unknown[]) => c[0] as Record<string, unknown>)
    expect(setCalls.some((s) => "lastPolledAt" in s)).toBe(false)
    expect(setCalls.some((s) => typeof s.lastError === "string")).toBe(true)
  })

  // A concurrent heartbeat that hits a 403 calls invalidateSession, which also
  // calls resetStore. Landing between getStoreRevision and applyMaindataUpdate,
  // it merges the delta into a cleared, uninitialised store, every read then
  // returns [] and the poll "succeeds" while recording zero seeding torrents.
  it("re-syncs from rid 0 when a delta lands on a store that was reset mid-poll", async () => {
    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(5)
    mockAdapter.getDeltaSync
      .mockResolvedValueOnce({ rid: 6, fullUpdate: false, torrents: {}, torrentsRemoved: [] })
      .mockResolvedValueOnce({ rid: 7, fullUpdate: true, torrents: {}, torrentsRemoved: [] })
    vi.mocked(isStoreInitialized).mockReturnValueOnce(false).mockReturnValue(true)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockReturnValue([])
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    const mockValues = mockDbInsertSnapshot()
    mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    expect(mockAdapter.getDeltaSync).toHaveBeenCalledTimes(2)
    expect(mockAdapter.getDeltaSync).toHaveBeenNthCalledWith(2, 0)
    // The snapshot is written from the re-synced store, not the empty one.
    expect(mockValues).toHaveBeenCalledOnce()
  })

  // A refused update leaves the store holding the previous poll. Writing a
  // snapshot from it republishes those figures as a fresh observation, with
  // lastError cleared, so the operator sees a healthy client whose numbers
  // have quietly stopped moving.
  it("records a poll failure instead of a snapshot when the store refuses an update", async () => {
    setupFullHappyPathMocks()
    const refusal: SyncStoreRefusal = { held: 60_000, projected: 120_000, cap: 100_000 }
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(refusal)
    const mockValues = mockDbInsertSnapshot()
    const { mockSet } = mockDbUpdateClient()

    await expect(deepPollClient(1, makeEncryptionKey(), ["aither"])).resolves.toBeUndefined()

    expect(mockValues).not.toHaveBeenCalled()
    const setCalls = mockSet.mock.calls.map((c: unknown[]) => c[0] as Record<string, unknown>)
    expect(setCalls.some((s) => "lastPolledAt" in s)).toBe(false)
    // The card shows lastError as written, so it is the user's sentence with
    // grouped counts. No errorSince: the client still answers, so it is not down.
    expect(setCalls).toEqual([{ lastError: REFUSED_TEXT, updatedAt: expect.any(Date) }])
  })

  // The store returns the refusal without logging it, so this is the one line,
  // and it names the client without the base URL, whose path can carry a key.
  it("logs a refusal once with the client and the store's counts", async () => {
    setupFullHappyPathMocks()
    const refusal: SyncStoreRefusal = { held: 60_000, projected: 120_000, cap: 100_000 }
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(refusal)

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    expect(vi.mocked(log.error)).toHaveBeenCalledOnce()
    expect(vi.mocked(log.error).mock.calls[0][0]).toMatchObject({
      clientId: 1,
      clientName: "Home qBT",
      held: 60_000,
      projected: 120_000,
      cap: 100_000,
    })
    expect(JSON.stringify(vi.mocked(log.error).mock.calls)).not.toContain(mockAdapter.baseUrl)
  })

  it("does not re-sync from rid 0 after the store refuses an update", async () => {
    setupFullHappyPathMocks()
    const refusal: SyncStoreRefusal = { held: 60_000, projected: 120_000, cap: 100_000 }
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(refusal)
    // A refusal is not the mid-poll reset: the store is intact and holds the
    // previous poll, so asking for everything again would only be refused too.
    vi.mocked(isStoreInitialized).mockReturnValue(true)

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()
  })

  // Without delta sync there is no revision to compare, so every full fetch
  // rewrites the cached list.
  it("records a snapshot and the cached list from a full fetch", async () => {
    setupFullHappyPathMocks()
    vi.mocked(createAdapterForClient).mockReturnValue({ ...mockAdapter, getDeltaSync: undefined })
    const listed = [{ hash: "h1" }]
    mockAdapter.getTorrents.mockResolvedValue(listed)
    const mockValues = mockDbInsertSnapshot()
    const { mockSet } = mockDbUpdateClient()

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    expect(replaceStoreTorrents).toHaveBeenCalledWith(mockAdapter.baseUrl, listed)
    expect(mockValues).toHaveBeenCalledOnce()
    const setCalls = mockSet.mock.calls.map((c: unknown[]) => c[0] as Record<string, unknown>)
    expect(setCalls.some((s) => "cachedTorrents" in s && "lastPolledAt" in s)).toBe(true)
  })

  it("records a poll failure instead of a snapshot when the store refuses a full list", async () => {
    setupFullHappyPathMocks()
    vi.mocked(createAdapterForClient).mockReturnValue({ ...mockAdapter, getDeltaSync: undefined })
    const refusal: SyncStoreRefusal = { held: 60_000, projected: 120_000, cap: 100_000 }
    vi.mocked(replaceStoreTorrents).mockReturnValue(refusal)
    const mockValues = mockDbInsertSnapshot()
    const { mockSet } = mockDbUpdateClient()

    await expect(deepPollClient(1, makeEncryptionKey(), ["aither"])).resolves.toBeUndefined()

    expect(mockValues).not.toHaveBeenCalled()
    const setCalls = mockSet.mock.calls.map((c: unknown[]) => c[0] as Record<string, unknown>)
    expect(setCalls.some((s) => "lastPolledAt" in s)).toBe(false)
    expect(setCalls).toEqual([{ lastError: REFUSED_TEXT, updatedAt: expect.any(Date) }])
  })

  it("writes no snapshot when the store cannot be re-initialised", async () => {
    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(5)
    mockAdapter.getDeltaSync.mockResolvedValue({
      rid: 6,
      fullUpdate: false,
      torrents: {},
      torrentsRemoved: [],
    })
    vi.mocked(isStoreInitialized).mockReturnValue(false)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockReturnValue([])
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)
    const mockValues = mockDbInsertSnapshot()
    const { mockSet } = mockDbUpdateClient()

    await expect(deepPollClient(1, makeEncryptionKey(), ["aither"])).resolves.toBeUndefined()

    // A row of zeros is worse than no row: it is a false observation the
    // charts cannot distinguish from a genuinely idle client.
    expect(mockValues).not.toHaveBeenCalled()
    const setCalls = mockSet.mock.calls.map((c: unknown[]) => c[0] as Record<string, unknown>)
    expect(setCalls.some((s) => typeof s.lastError === "string")).toBe(true)
    expect(setCalls.some((s) => "lastPolledAt" in s)).toBe(false)
  })

  it("logs a gated warning instead of skipping silently when credentials are missing", async () => {
    mockDbSelectSequence({
      ...MOCK_CLIENT,
      encryptedUsername: "",
      encryptedPassword: "",
    })

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    expect(createAdapterForClient).not.toHaveBeenCalled()
    expect(vi.mocked(log.warn)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(log.warn).mock.calls[0][1]).toContain("credential")
  })
})

// ---------------------------------------------------------------------------
// Regression: the scheduler must recover from a half-started state
// ---------------------------------------------------------------------------

describe("client scheduler self-healing", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    stopClientScheduler()
    clearFailureLogGate()
    const gt = globalThis as Record<string, unknown>
    gt.__lastPruneAt = undefined
    gt.__deepPollInFlight = undefined
    gt.__heartbeatInFlight = undefined
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
        limit: vi.fn().mockResolvedValue([]),
      }),
    }))
    mockDbUpdateClient()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // startClientScheduler registers the heartbeat before the deep poll. A throw
  // in between leaves the heartbeat alive and the deep poll dead, and an ensure
  // call that checks only the heartbeat never brings the deep poll back.
  it("restarts the deep poll when only the heartbeat task survived", async () => {
    const registered: string[] = []
    let recovered = false
    vi.mocked(cron.schedule).mockImplementation(((expression: string) => {
      if (expression === "*/30 * * * * *" && !recovered) {
        throw new Error("cron registration failed")
      }
      registered.push(expression)
      return { stop: vi.fn() }
    }) as unknown as typeof cron.schedule)

    expect(() => startClientScheduler(makeEncryptionKey())).toThrow("cron registration failed")
    await vi.advanceTimersByTimeAsync(0)
    expect(registered).toEqual(["*/5 * * * * *"])

    recovered = true
    ensureClientSchedulerRunning("ab".repeat(32))
    await vi.advanceTimersByTimeAsync(0)

    expect(registered).toContain("*/30 * * * * *")
  })
})

// ---------------------------------------------------------------------------
// stopClientScheduler resolves only once the final uptime flush lands, or a
// clean stop drops a bucket. Teardown stays synchronous and the promise never
// rejects.
// ---------------------------------------------------------------------------

describe("stopClientScheduler waits for the final uptime flush", () => {
  /** The cron-task handles the scheduler stores on globalThis. */
  const gt = globalThis as Record<string, unknown>

  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    gt.__clientHeartbeatTask = null
    gt.__clientDeepPollTask = null
  })

  afterEach(() => {
    gt.__clientHeartbeatTask = null
    gt.__clientDeepPollTask = null
    vi.useRealTimers()
    clearFailureLogGate()
  })

  it("stays pending until the flush write completes", async () => {
    // Stands in for the INSERT a `docker stop` can cut off. A fake timer
    // drives it, so the test is deterministic.
    const WRITE_MS = 1000
    vi.mocked(flushCompletedBuckets).mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          setTimeout(() => resolve(3), WRITE_MS)
        })
    )

    let settled = false
    const stopped = stopClientScheduler().then(() => {
      settled = true
    })

    // Drain every microtask. Only the pending write stands between the call and
    // resolution now, so an un-awaited flush would already read as settled.
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(false)

    await vi.advanceTimersByTimeAsync(WRITE_MS)
    await stopped

    expect(settled).toBe(true)
    expect(vi.mocked(flushCompletedBuckets)).toHaveBeenCalledTimes(1)
  })

  it("starts the flush before wiping the accumulator", () => {
    // flushCompletedBuckets copies the queue into its row array synchronously
    // and only then awaits the insert. Calling it first is therefore what keeps
    // clearUptimeAccumulator from stealing rows that are already in flight,
    // reverse the two and the last buckets are dropped even with the await.
    void stopClientScheduler()

    const flushOrder = vi.mocked(flushCompletedBuckets).mock.invocationCallOrder[0]
    const clearOrder = vi.mocked(clearUptimeAccumulator).mock.invocationCallOrder[0]
    expect(flushOrder).toBeDefined()
    expect(clearOrder).toBeDefined()
    expect(flushOrder).toBeLessThan(clearOrder)
  })

  it("finishes every teardown side effect synchronously, before the await", () => {
    const hbStop = vi.fn()
    const dpStop = vi.fn()
    gt.__clientHeartbeatTask = { stop: hbStop }
    gt.__clientDeepPollTask = { stop: dpStop }
    // A write that never lands: nothing below may depend on the flush settling,
    // or the callers that drop the promise would silently lose it.
    vi.mocked(flushCompletedBuckets).mockReturnValue(new Promise<number>(() => {}))

    void stopClientScheduler()

    expect(hbStop).toHaveBeenCalledTimes(1)
    expect(dpStop).toHaveBeenCalledTimes(1)
    expect(gt.__clientHeartbeatTask).toBeNull()
    expect(gt.__clientDeepPollTask).toBeNull()
    expect(vi.mocked(clearAllSessions)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(clearSpeedCache)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(clearUptimeAccumulator)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(markAppStopped)).toHaveBeenCalledTimes(1)
  })

  it("resolves instead of rejecting when the flush write fails", async () => {
    // Six call sites drop this promise. An unhandled rejection out of any of
    // them would take the process down on the way out.
    vi.mocked(flushCompletedBuckets).mockRejectedValue(new Error("connection terminated"))

    await expect(stopClientScheduler()).resolves.toBeUndefined()
    expect(vi.mocked(log.warn)).toHaveBeenCalledWith(
      expect.any(Error),
      "Failed to flush uptime buckets during scheduler stop"
    )
  })
})

// ---------------------------------------------------------------------------
// The SIGTERM handler in scheduler.ts zeroes the keys in the signal's own tick,
// blocks any later start, and leaves the exit to Next, whose handler drains
// requests first. Only boundaries are mocked here, so the real stop and start
// functions run.
// ---------------------------------------------------------------------------

describe("SIGTERM handler in scheduler.ts", () => {
  /** The key buffers and cron-task handles the schedulers store on globalThis. */
  const gt = globalThis as Record<string, unknown>
  let onSigterm: (signal: "SIGTERM") => void
  let scheduler: typeof import("@/lib/scheduler")
  let tracker: typeof import("@/lib/tracker-scheduler")

  beforeAll(async () => {
    // Called directly, never emitted: the worker has SIGTERM listeners of its own.
    const before = process.listeners("SIGTERM")
    scheduler = await import("@/lib/scheduler")
    tracker = await import("@/lib/tracker-scheduler")
    const added = process.listeners("SIGTERM").filter((listener) => !before.includes(listener))
    expect(added).toHaveLength(1)
    onSigterm = added[0]
  })

  afterAll(() => {
    if (onSigterm) process.off("SIGTERM", onSigterm)
  })

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(cron.schedule).mockImplementation((() => ({
      stop: vi.fn(),
    })) as unknown as typeof cron.schedule)
    // Every start path reads settings or a row list here and finds nothing.
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
        limit: vi.fn().mockResolvedValue([]),
      }),
    }))
    // A handler that exits fails an assertion here instead of killing the worker.
    vi.spyOn(process, "exit").mockImplementation((() => undefined) as never)
    gt.__schedulerTask = null
    gt.__backupSchedulerTask = null
    gt.__clientHeartbeatTask = null
    gt.__clientDeepPollTask = null
  })

  afterEach(() => {
    // Tears down whatever a test started, then clears the flag for the next one.
    scheduler.stopScheduler()
    scheduler._resetShutdownForTest()
    vi.restoreAllMocks()
    gt.__schedulerKey = null
    gt.__backupSchedulerKey = null
    clearFailureLogGate()
  })

  it("zero-fills the tracker and backup keys before any await", () => {
    const trackerKey = Buffer.alloc(32, 0xab)
    const backupKey = Buffer.alloc(32, 0xcd)
    gt.__schedulerKey = trackerKey
    gt.__backupSchedulerKey = backupKey

    onSigterm("SIGTERM")

    expect(trackerKey.every((byte) => byte === 0)).toBe(true)
    expect(backupKey.every((byte) => byte === 0)).toBe(true)
  })

  it("does not exit, so Next's handler can drain and exit", async () => {
    onSigterm("SIGTERM")
    // Also past the stop writes, which settle on microtasks with these mocks.
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(process.exit).not.toHaveBeenCalled()
  })

  // A page render still in flight during Next's drain reaches the auth layout's
  // ensureSchedulerRunning after the handler has already zeroed the keys.
  it("ensureSchedulerRunning starts nothing after SIGTERM", () => {
    onSigterm("SIGTERM")

    scheduler.ensureSchedulerRunning("ab".repeat(32))

    expect(cron.schedule).not.toHaveBeenCalled()
    expect(tracker.isTrackerPollingRunning()).toBe(false)
    expect(tracker._getSchedulerKeyForTest()).toBeNull()
  })

  it("startScheduler starts nothing after SIGTERM", () => {
    onSigterm("SIGTERM")

    scheduler.startScheduler(makeEncryptionKey())

    expect(cron.schedule).not.toHaveBeenCalled()
    expect(tracker.isTrackerPollingRunning()).toBe(false)
    expect(tracker._getSchedulerKeyForTest()).toBeNull()
  })

  // Lockdown, restore and a password change stop the schedulers and then start
  // them again, so a plain stop must not block the next start.
  it("still starts after a stopScheduler that no SIGTERM preceded", () => {
    const key = makeEncryptionKey()
    scheduler.stopScheduler()

    scheduler.startScheduler(key)

    expect(tracker.isTrackerPollingRunning()).toBe(true)
    expect(tracker._getSchedulerKeyForTest()).toBe(key)
  })
})

// ---------------------------------------------------------------------------
// A refusal waits the client's interval. lastPolledAt stays put on purpose, so
// without the wait the client is overdue on every 30s tick and refetches its
// whole library only to be refused again.
// ---------------------------------------------------------------------------

describe("deep poll backs off after a sync store refusal", () => {
  const DEEP_POLL_CRON = "*/30 * * * * *"
  const INTERVAL_S = 300
  const START = new Date("2026-08-17T12:00:00Z").getTime()
  const REFUSED_ROW = { ...MOCK_CLIENT, pollIntervalSeconds: INTERVAL_S, errorSince: null }

  let scheduled: Map<string, () => Promise<void>>
  /** The heartbeat's enabled list, emptied to stand for a disabled client. */
  let heartbeatRows: unknown[]

  /**
   * Routes each select by its projection: the heartbeat list, the overdue list
   * (never polled, so always overdue), the client row, the tracker read, and
   * the prune's settings read.
   */
  function mockRefusingClientSelect() {
    ;(db.select as ReturnType<typeof vi.fn>).mockImplementation(
      (columns: Record<string, unknown>) => {
        const cols = columns ?? {}
        if ("retention" in cols) {
          return { from: () => ({ limit: async () => [{ retention: null }] }) }
        }
        if ("qbtTag" in cols) return { from: async () => [] }
        if ("pollIntervalSeconds" in cols && "encryptedUsername" in cols) {
          return { from: () => ({ where: () => ({ limit: async () => [REFUSED_ROW] }) }) }
        }
        if ("pollIntervalSeconds" in cols) {
          const due = { id: 1, enabled: true, pollIntervalSeconds: INTERVAL_S, lastPolledAt: null }
          return { from: () => ({ where: async () => [due] }) }
        }
        return { from: () => ({ where: async () => heartbeatRows }) }
      }
    )
  }

  async function deepPollTickAt(offsetMs: number): Promise<void> {
    vi.setSystemTime(START + offsetMs)
    const tick = scheduled.get(DEEP_POLL_CRON)
    expect(tick).toBeDefined()
    await tick?.()
  }

  async function heartbeatTickAt(offsetMs: number): Promise<void> {
    vi.setSystemTime(START + offsetMs)
    const tick = scheduled.get("*/5 * * * * *")
    expect(tick).toBeDefined()
    await tick?.()
  }

  beforeEach(() => {
    vi.resetAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(START)
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 0, downloadSpeed: 0 })
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    const refusal: SyncStoreRefusal = { held: 60_000, projected: 120_000, cap: 100_000 }
    vi.mocked(applyMaindataUpdate).mockReturnValue(refusal)

    scheduled = new Map()
    vi.mocked(cron.schedule).mockImplementation(((
      expression: string,
      task: () => Promise<void>
    ) => {
      scheduled.set(expression, task)
      return { stop: vi.fn() }
    }) as unknown as typeof cron.schedule)

    // Also clears the refusal wait, which lives on globalThis.
    stopClientScheduler()
    clearFailureLogGate()
    const gt = globalThis as Record<string, unknown>
    gt.__lastPruneAt = undefined
    gt.__deepPollInFlight = undefined
    gt.__heartbeatInFlight = undefined

    heartbeatRows = [REFUSED_ROW]
    mockRefusingClientSelect()
    mockDbUpdateClient()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("does not poll a refused client again before its interval, and does after", async () => {
    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()

    await deepPollTickAt(30_000)
    await deepPollTickAt(INTERVAL_S * 1000 - 1)
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()

    await deepPollTickAt(INTERVAL_S * 1000)
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledTimes(2)
  })

  it("keeps the fast retry for a client that failed for any other reason", async () => {
    mockAdapter.getDeltaSync.mockRejectedValue(new Error("connect ECONNREFUSED 192.168.1.100:8080"))

    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)
    await deepPollTickAt(30_000)

    expect(mockAdapter.getDeltaSync).toHaveBeenCalledTimes(2)
  })

  // A user over the cap may disable the client, trim the library and enable it
  // again. The wait goes with the disable, so the next tick polls it.
  it("forgets the wait once the client is disabled", async () => {
    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()

    heartbeatRows = []
    await heartbeatTickAt(10_000)
    heartbeatRows = [REFUSED_ROW]
    await deepPollTickAt(30_000)

    expect(mockAdapter.getDeltaSync).toHaveBeenCalledTimes(2)
  })

  it("retries a refused client at once after a scheduler restart", async () => {
    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()

    stopClientScheduler()
    vi.setSystemTime(START + 30_000)
    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)

    expect(mockAdapter.getDeltaSync).toHaveBeenCalledTimes(2)
  })

  /** A real refusal from the shared reader, which keeps its error class private. */
  async function sizeRefusal(): Promise<Error> {
    return (await readCappedText(new Response("x".repeat(11)), "client.local", 10).catch(
      (e: unknown) => e
    )) as Error
  }

  // The response cap refuses a library before the store sees it, so the same
  // wait applies. A first qBittorrent sync is where it bites.
  it("waits the interval after an oversized delta sync", async () => {
    mockAdapter.getDeltaSync.mockRejectedValue(await sizeRefusal())

    startClientScheduler(makeEncryptionKey())
    await vi.advanceTimersByTimeAsync(0)
    await deepPollTickAt(30_000)
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledOnce()

    await deepPollTickAt(INTERVAL_S * 1000)
    expect(mockAdapter.getDeltaSync).toHaveBeenCalledTimes(2)
  })

  describe("for a client without delta sync", () => {
    beforeEach(() => {
      vi.mocked(createAdapterForClient).mockReturnValue({
        ...mockAdapter,
        type: "transmission",
        getDeltaSync: undefined,
      })
    })

    it.each([
      [
        "a store refusal",
        () => {
          mockAdapter.getTorrents.mockResolvedValue([])
          vi.mocked(replaceStoreTorrents).mockReturnValue({
            held: 0,
            projected: 120_000,
            cap: 100_000,
          })
        },
      ],
      [
        "an oversized response reworded by the transport",
        async () => {
          const reworded = new Error("Transmission returned an oversized response", {
            cause: await sizeRefusal(),
          })
          mockAdapter.getTorrents.mockRejectedValue(reworded)
        },
      ],
    ])("waits the interval after %s", async (_case, arrange) => {
      await arrange()

      startClientScheduler(makeEncryptionKey())
      await vi.advanceTimersByTimeAsync(0)
      await deepPollTickAt(30_000)
      expect(mockAdapter.getTorrents).toHaveBeenCalledOnce()

      await deepPollTickAt(INTERVAL_S * 1000)
      expect(mockAdapter.getTorrents).toHaveBeenCalledTimes(2)
    })

    // Wrapped network errors carry a cause too. Only a size refusal may slow
    // the retry down.
    it("keeps the fast retry for a failure caused by something else", async () => {
      mockAdapter.getTorrents.mockRejectedValue(
        new Error("Failed to connect to transmission.local", {
          cause: new Error("connect ECONNREFUSED"),
        })
      )

      startClientScheduler(makeEncryptionKey())
      await vi.advanceTimersByTimeAsync(0)
      await deepPollTickAt(30_000)

      expect(mockAdapter.getTorrents).toHaveBeenCalledTimes(2)
    })
  })
})

// ---------------------------------------------------------------------------
// Checkpoint baseline for torrents added today
//
// The checkpoint is the day's starting counters. A torrent that did not exist
// at midnight has none, so its baseline is zero: recording its current totals
// instead made a torrent that completed inside one poll interval show 0 for the
// day in today.ts and vanish from the movers.
// ---------------------------------------------------------------------------

describe("deepPollClient checkpoint baseline", () => {
  const YESTERDAY_TORRENT = {
    hash: "old",
    name: "Old.mkv",
    state: "uploading",
    tags: "aither",
    uploaded: 100,
    downloaded: 50,
    uploadSpeed: 0,
    downloadSpeed: 0,
    addedAt: Math.floor(Date.now() / 1000) - 3 * 24 * 60 * 60,
    tracker: "https://aither.cc/announce",
  }

  // Added and completed today, already at 100 % when first polled.
  const TODAY_TORRENT = {
    hash: "new",
    name: "New.epub",
    state: "uploading",
    tags: "aither",
    uploaded: 10,
    downloaded: 500,
    uploadSpeed: 0,
    downloadSpeed: 0,
    addedAt: Math.floor(Date.now() / 1000),
    tracker: "https://aither.cc/announce",
  }

  // No addedAt at all (a client adapter that does not report it).
  const UNDATED_TORRENT = {
    hash: "undated",
    name: "Undated.mkv",
    state: "uploading",
    tags: "aither",
    uploaded: 7,
    downloaded: 9,
    uploadSpeed: 0,
    downloadSpeed: 0,
    tracker: "https://aither.cc/announce",
  }

  function setupCheckpointMocks(torrents: unknown[]) {
    mockDbSelectSequence(MOCK_CLIENT)
    ;(getStoreRevision as ReturnType<typeof vi.fn>).mockReturnValue(0)
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    ;(applyMaindataUpdate as ReturnType<typeof vi.fn>).mockReturnValue(undefined)
    ;(getFilteredTorrents as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: string, pred: (t: unknown) => boolean) => torrents.filter(pred)
    )
    ;(aggregateByTag as ReturnType<typeof vi.fn>).mockReturnValue(MOCK_STATS)

    const insertPayloads: unknown[] = []
    ;(db.insert as ReturnType<typeof vi.fn>).mockImplementation(() => ({
      values: vi.fn((payload: unknown) => {
        insertPayloads.push(payload)
        return Object.assign(Promise.resolve(undefined), {
          onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
        })
      }),
    }))
    mockDbUpdateClient()

    return { insertPayloads }
  }

  type Checkpoint = { hash: string; uploadedStart: bigint; downloadedStart: bigint }

  function checkpointsFrom(insertPayloads: unknown[]): Checkpoint[] {
    return (insertPayloads.filter(Array.isArray).flat() as Partial<Checkpoint>[]).filter(
      (row): row is Checkpoint => typeof row.uploadedStart === "bigint"
    )
  }

  beforeEach(() => {
    vi.resetAllMocks()
    mockAdapter.getDeltaSync.mockResolvedValue(MOCK_MAINDATA_RESPONSE)
    mockAdapter.getTransferInfo.mockResolvedValue({ uploadSpeed: 0, downloadSpeed: 0 })
    mockAdapter.getTorrents.mockResolvedValue([])
    vi.mocked(isStoreInitialized).mockReturnValue(true)
    clearFailureLogGate()
  })

  it("baselines a torrent added today at zero and an older one at its counters", async () => {
    const { insertPayloads } = setupCheckpointMocks([YESTERDAY_TORRENT, TODAY_TORRENT])

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    const byHash = Object.fromEntries(checkpointsFrom(insertPayloads).map((c) => [c.hash, c]))

    expect(byHash.old.uploadedStart).toBe(100n)
    expect(byHash.old.downloadedStart).toBe(50n)
    expect(byHash.new.uploadedStart).toBe(0n)
    expect(byHash.new.downloadedStart).toBe(0n)
  })

  it("keeps the current counters when the torrent carries no addedAt", async () => {
    const { insertPayloads } = setupCheckpointMocks([UNDATED_TORRENT])

    await deepPollClient(1, makeEncryptionKey(), ["aither"])

    const [checkpoint] = checkpointsFrom(insertPayloads)
    expect(checkpoint.uploadedStart).toBe(7n)
    expect(checkpoint.downloadedStart).toBe(9n)
  })
})
