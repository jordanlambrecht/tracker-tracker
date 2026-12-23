// src/lib/proxy-auth.ts
//
// Functions: proxyAuthEnabled, proxyAuthLogoutUrl, verifyProxyAuth
//
// Sign-in delegated to an authenticating reverse proxy (Authentik, Authelia, oauth2-proxy
// and similar, in front of Traefik, Caddy or nginx). Off unless PROXY_AUTH_SECRET is set.
//
// Two things must both hold before a request is believed:
//   1. It carries PROXY_AUTH_SECRET in the x-proxy-auth-secret header. Only the proxy knows
//      that value, so a client that reaches the app directly cannot forge a sign-in by
//      sending a username header itself.
//   2. The username the proxy reports is on the PROXY_AUTH_USERS allow list.

import { timingSafeEqual } from "node:crypto"

export const PROXY_SECRET_HEADER = "x-proxy-auth-secret"
const DEFAULT_USER_HEADER = "x-authentik-username"
const SECRET_MIN = 32

export type ProxyAuthResult =
  | { ok: true; user: string }
  | { ok: false; reason: "disabled" | "no_secret" | "bad_secret" | "no_user" | "user_not_allowed" }

function configuredSecret(): string | null {
  const secret = process.env.PROXY_AUTH_SECRET
  return secret && secret.length >= SECRET_MIN ? secret : null
}

function allowedUsers(): string[] {
  return (process.env.PROXY_AUTH_USERS ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean)
}

/** On only with a long enough secret AND at least one allowed username. */
export function proxyAuthEnabled(): boolean {
  return configuredSecret() !== null && allowedUsers().length > 0
}

/** Where Log Out sends the browser, so the proxy's own session ends too. Null when unset. */
export function proxyAuthLogoutUrl(): string | null {
  const url = process.env.PROXY_AUTH_LOGOUT_URL?.trim()
  return url ? url : null
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  // timingSafeEqual throws on a length mismatch
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

export function verifyProxyAuth(headers: Headers): ProxyAuthResult {
  const secret = configuredSecret()
  const users = allowedUsers()
  if (!secret || users.length === 0) return { ok: false, reason: "disabled" }

  const presented = headers.get(PROXY_SECRET_HEADER)
  if (!presented) return { ok: false, reason: "no_secret" }
  if (!safeEqual(presented, secret)) return { ok: false, reason: "bad_secret" }

  const headerName = (process.env.PROXY_AUTH_USER_HEADER ?? DEFAULT_USER_HEADER).trim().toLowerCase()
  const user = headers.get(headerName || DEFAULT_USER_HEADER)?.trim()
  if (!user) return { ok: false, reason: "no_user" }
  // Exact match on purpose. Identity providers can hold two accounts whose names
  // differ only by case (Authentik does by default), and only the listed one may enter.
  if (!users.includes(user)) return { ok: false, reason: "user_not_allowed" }

  return { ok: true, user }
}
