// src/lib/proxy-auth.test.ts
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  PROXY_SECRET_HEADER,
  proxyAuthEnabled,
  proxyAuthLogoutUrl,
  verifyProxyAuth,
} from "@/lib/proxy-auth"

const SECRET = "s".repeat(48)
const VARS = [
  "PROXY_AUTH_SECRET",
  "PROXY_AUTH_USERS",
  "PROXY_AUTH_USER_HEADER",
  "PROXY_AUTH_LOGOUT_URL",
] as const

function h(init: Record<string, string>): Headers {
  return new Headers(init)
}

describe("proxy-auth", () => {
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const v of VARS) {
      saved[v] = process.env[v]
      delete process.env[v]
    }
  })

  afterEach(() => {
    for (const v of VARS) {
      if (saved[v] === undefined) delete process.env[v]
      else process.env[v] = saved[v]
    }
  })

  it("is off with nothing configured", () => {
    expect(proxyAuthEnabled()).toBe(false)
    expect(verifyProxyAuth(h({ [PROXY_SECRET_HEADER]: SECRET }))).toEqual({
      ok: false,
      reason: "disabled",
    })
  })

  it("is off when the secret is shorter than 32 characters", () => {
    process.env.PROXY_AUTH_SECRET = "short"
    process.env.PROXY_AUTH_USERS = "alice"
    expect(proxyAuthEnabled()).toBe(false)
  })

  it("is off when no username is allowed", () => {
    process.env.PROXY_AUTH_SECRET = SECRET
    process.env.PROXY_AUTH_USERS = " , "
    expect(proxyAuthEnabled()).toBe(false)
  })

  describe("when configured", () => {
    beforeEach(() => {
      process.env.PROXY_AUTH_SECRET = SECRET
      process.env.PROXY_AUTH_USERS = "Alice, bob"
    })

    it("accepts an allowed user with the right secret", () => {
      expect(proxyAuthEnabled()).toBe(true)
      expect(
        verifyProxyAuth(h({ [PROXY_SECRET_HEADER]: SECRET, "x-authentik-username": "Alice" }))
      ).toEqual({ ok: true, user: "Alice" })
    })

    it("refuses a name that differs from a listed one only by case", () => {
      // An identity provider can hold both "Alice" and "alice" as separate accounts.
      for (const variant of ["alice", "ALICE", "Bob"]) {
        expect(
          verifyProxyAuth(h({ [PROXY_SECRET_HEADER]: SECRET, "x-authentik-username": variant }))
        ).toEqual({ ok: false, reason: "user_not_allowed" })
      }
    })

    it("refuses a username header that arrives without the secret", () => {
      expect(verifyProxyAuth(h({ "x-authentik-username": "alice" }))).toEqual({
        ok: false,
        reason: "no_secret",
      })
    })

    it("refuses a wrong secret, including one of a different length", () => {
      for (const bad of ["x".repeat(48), "x"]) {
        expect(
          verifyProxyAuth(h({ [PROXY_SECRET_HEADER]: bad, "x-authentik-username": "alice" }))
        ).toEqual({ ok: false, reason: "bad_secret" })
      }
    })

    it("refuses when the proxy reports no user", () => {
      expect(verifyProxyAuth(h({ [PROXY_SECRET_HEADER]: SECRET }))).toEqual({
        ok: false,
        reason: "no_user",
      })
    })

    it("refuses a user who is not on the allow list", () => {
      expect(
        verifyProxyAuth(h({ [PROXY_SECRET_HEADER]: SECRET, "x-authentik-username": "mallory" }))
      ).toEqual({ ok: false, reason: "user_not_allowed" })
    })

    it("reads the username from a custom header", () => {
      process.env.PROXY_AUTH_USER_HEADER = "Remote-User"
      expect(
        verifyProxyAuth(h({ [PROXY_SECRET_HEADER]: SECRET, "remote-user": "bob" }))
      ).toEqual({ ok: true, user: "bob" })
      expect(
        verifyProxyAuth(h({ [PROXY_SECRET_HEADER]: SECRET, "x-authentik-username": "bob" }))
      ).toEqual({ ok: false, reason: "no_user" })
    })
  })

  it("returns the logout URL only when set", () => {
    expect(proxyAuthLogoutUrl()).toBeNull()
    process.env.PROXY_AUTH_LOGOUT_URL = "  /outpost.goauthentik.io/sign_out "
    expect(proxyAuthLogoutUrl()).toBe("/outpost.goauthentik.io/sign_out")
  })
})
