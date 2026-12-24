// src/app/api/auth/proxy/proxy-route.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest"
import { clearSession, createSession, readSession } from "@/lib/auth"
import { masterKeyFingerprint } from "@/lib/crypto"
import { db } from "@/lib/db"
import { proxyAuthEnabled, proxyAuthLogoutUrl, verifyProxyAuth } from "@/lib/proxy-auth"
import { startScheduler } from "@/lib/scheduler"
import { unwrapSchedulerKey } from "@/lib/scheduler-key-store"

vi.mock("@/lib/db", () => ({ db: { select: vi.fn() } }))
vi.mock("@/lib/db/schema", () => ({ appSettings: {} }))
vi.mock("@/lib/auth", () => ({
  createSession: vi.fn(),
  readSession: vi.fn(),
  clearSession: vi.fn(),
}))
vi.mock("@/lib/crypto", () => ({ masterKeyFingerprint: vi.fn() }))
vi.mock("@/lib/scheduler", () => ({ startScheduler: vi.fn() }))
vi.mock("@/lib/scheduler-key-store", () => ({ unwrapSchedulerKey: vi.fn() }))
vi.mock("@/lib/proxy-auth", () => ({
  proxyAuthEnabled: vi.fn(),
  proxyAuthLogoutUrl: vi.fn(),
  verifyProxyAuth: vi.fn(),
}))

const SETTINGS = {
  id: 1,
  passwordHash: "hash",
  encryptionSalt: "salt",
  sessionTimeoutMinutes: 120,
}
const KEY = Buffer.alloc(32, 7)

function settingsRow(row: unknown) {
  const limit = vi.fn().mockResolvedValue(row ? [row] : [])
  ;(db.select as ReturnType<typeof vi.fn>).mockReturnValue({
    from: vi.fn().mockReturnValue({ limit }),
  })
}

function req(): Request {
  return new Request("http://app.internal:3000/api/auth/proxy")
}

describe("GET /api/auth/proxy", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(proxyAuthEnabled).mockReturnValue(true)
    vi.mocked(verifyProxyAuth).mockReturnValue({ ok: true, user: "alice" })
    vi.mocked(masterKeyFingerprint).mockReturnValue("fp")
    vi.mocked(unwrapSchedulerKey).mockReturnValue(KEY)
    settingsRow(SETTINGS)
  })

  it("is a 404 when the feature is off", async () => {
    vi.mocked(proxyAuthEnabled).mockReturnValue(false)
    const { GET } = await import("./route")
    const res = await GET(req())
    expect(res.status).toBe(404)
    expect(createSession).not.toHaveBeenCalled()
  })

  it("is a 401 and mints nothing when the proxy headers do not verify", async () => {
    vi.mocked(verifyProxyAuth).mockReturnValue({ ok: false, reason: "bad_secret" })
    const { GET } = await import("./route")
    const res = await GET(req())
    expect(res.status).toBe(401)
    expect(unwrapSchedulerKey).not.toHaveBeenCalled()
    expect(createSession).not.toHaveBeenCalled()
  })

  it("sends an unconfigured instance to setup", async () => {
    settingsRow(null)
    const { GET } = await import("./route")
    const res = await GET(req())
    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe("/setup")
    expect(createSession).not.toHaveBeenCalled()
  })

  it("asks for the password once when no stored key can be unwrapped", async () => {
    vi.mocked(unwrapSchedulerKey).mockReturnValue(null)
    const { GET } = await import("./route")
    const res = await GET(req())
    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe("/login?proxy=password")
    expect(createSession).not.toHaveBeenCalled()
    expect(startScheduler).not.toHaveBeenCalled()
  })

  it("mints a session from the stored key with the current fingerprint", async () => {
    const { GET } = await import("./route")
    const res = await GET(req())
    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe("/")
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(masterKeyFingerprint).toHaveBeenCalledWith("hash", "salt")
    expect(createSession).toHaveBeenCalledWith(KEY.toString("hex"), "fp", 120)
    expect(startScheduler).toHaveBeenCalledWith(KEY)
  })

  it("falls back to the form when the session cannot be created", async () => {
    vi.mocked(createSession).mockRejectedValue(new Error("SESSION_SECRET missing"))
    const { GET } = await import("./route")
    const res = await GET(req())
    expect(res.headers.get("location")).toBe("/login?proxy=failed")
    expect(startScheduler).not.toHaveBeenCalled()
  })
})

describe("POST /api/auth/logout with proxy sign-in", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(readSession).mockResolvedValue({ status: "valid", encryptionKey: "k" })
    vi.mocked(clearSession).mockResolvedValue(undefined)
  })

  it("returns no redirect when the feature is off", async () => {
    vi.mocked(proxyAuthEnabled).mockReturnValue(false)
    const { POST } = await import("../logout/route")
    expect(await (await POST()).json()).toEqual({ success: true })
  })

  it("points at the proxy's sign-out when one is configured", async () => {
    vi.mocked(proxyAuthEnabled).mockReturnValue(true)
    vi.mocked(proxyAuthLogoutUrl).mockReturnValue("/outpost.goauthentik.io/sign_out")
    const { POST } = await import("../logout/route")
    expect(await (await POST()).json()).toEqual({
      success: true,
      redirect: "/outpost.goauthentik.io/sign_out",
    })
    expect(clearSession).toHaveBeenCalled()
  })

  it("points at a login page that does not sign back in when none is configured", async () => {
    vi.mocked(proxyAuthEnabled).mockReturnValue(true)
    vi.mocked(proxyAuthLogoutUrl).mockReturnValue(null)
    const { POST } = await import("../logout/route")
    expect(await (await POST()).json()).toEqual({ success: true, redirect: "/login?signedout=1" })
  })
})
