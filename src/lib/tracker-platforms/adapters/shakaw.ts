// src/lib/tracker-platforms/adapters/shakaw.ts
//
// Functions: parseShakawCredentials, assertAuthenticated, extractOwnUserId,
//            parseShakawBytes, parseShakawDate, textOf, tabCount,
//            parseShakawProfile, fetchHtml, bootstrapError, lookupOwnUserId,
//            ShakawAdapter

import { type HTMLElement as ParsedElement, parse as parseHtml } from "node-html-parser"
import { computeBufferBytes, computeRatio } from "@/lib/data-transforms"
import { validateCookieHeader } from "@/lib/tracker-credentials/cookie-header"
import type { DebugApiCall, FetchOptions, TrackerAdapter, TrackerStats } from "../contract"
import { parseCredentialJson } from "../helpers/cookie-credentials"
import { SessionExpiredError } from "../helpers/errors"
import { fetchTrackerHtml } from "../helpers/html-fetch"
import {
  isCloudflareChallenge,
  normalizeWhitespace,
  tryParseCount,
  tryParseSiteBytes,
} from "../helpers/html-parse"

// ---------------------------------------------------------------------------
// Credential handling
//
// ShaKaw has no API: its own pages are the only place stats appear, and the
// login form is the only way in. Cookies plus the User-Agent the session was
// issued to, as with RetroToon and FileList.
// ---------------------------------------------------------------------------

export interface ShakawCredentials {
  cookies: string
  userAgent: string
}

/** @internal Used by tests. */
export function parseShakawCredentials(apiToken: string): ShakawCredentials {
  const { cookies, userAgent } = parseCredentialJson(apiToken, "ShaKaw", [
    "cookies",
    "userAgent",
  ] as const)

  return {
    cookies: validateCookieHeader(cookies, {
      extraCookieNames: ["tbshakaw_iddu", "tbshakaw_spasse"],
      example: "tbshakaw_iddu=12345; tbshakaw_spasse=abc123; PHPSESSID=def456",
    }),
    userAgent,
  }
}

// ---------------------------------------------------------------------------
// Page-shape notes
//
// perfil.php?usuario_id=N renders each figure in its own element with a stable
// id: <div id="div_classe"><h4>Classe:</h4><span class="informacao_do_usuario">,
// <div id="upload_total">...<span class="informacao_do_ratio">, and hidden
// <span id="span_quantidade_de_torrents_semeando"> counters for the torrent
// tabs. Numbers are printed pt-BR style: "21,128 GB", "13h56, 25/09/2026".
// ---------------------------------------------------------------------------

/**
 * Every authenticated page links sair.php (log out) in its footer. A request
 * without a session answers 200 with the "Entrar" login page, not a redirect,
 * so this is the session check.
 */
function assertAuthenticated(html: string, page: string): void {
  // Before the logout check: a challenge body also lacks the link, and its
  // message is the more useful error.
  if (isCloudflareChallenge(html)) {
    throw new Error("Cloudflare challenge detected. Cookies need refreshing")
  }

  if (!html.includes("sair.php")) {
    throw new SessionExpiredError(`Session expired. Browser cookies need to be refreshed (${page})`)
  }
}

/**
 * The nav bar's own "Perfil" link, `perfil.php?usuario_id=N`, on every page.
 * The page body's hidden span_usuario_id is not used: on someone else's
 * profile it holds their id.
 * @internal Used by tests.
 */
export function extractOwnUserId(html: string): number | undefined {
  const doc = parseHtml(html)
  for (const link of doc.querySelectorAll("a.link_do_nav")) {
    if (link.getAttribute("title") !== "Perfil") continue
    const match = (link.getAttribute("href") ?? "").match(/perfil\.php\?usuario_id=(\d+)/)
    if (!match) continue
    const id = Number.parseInt(match[1], 10)
    return Number.isFinite(id) && id > 0 ? id : undefined
  }
  return undefined
}

/**
 * "21,128 GB", "230,525 MB", "0 KB". The comma is the decimal separator, so
 * tryParseSiteBytes, which strips commas as grouping, would read 21,128 GB as
 * 21128 GB. A dot here is a thousands separator, as pt-BR prints one.
 *
 * The units are binary despite the labels: read as decimal, a profile showing
 * 21,128 GB displayed as 19.68 GiB in the app.
 * @internal Used by tests.
 */
export function parseShakawBytes(value: string): bigint | undefined {
  const match = value.trim().match(/^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?\s*([KMGT]?B)$/i)
  if (!match) return undefined
  const [, whole, fraction, unit] = match
  const binaryUnit = unit.length === 1 ? "B" : `${unit[0].toUpperCase()}iB`
  return tryParseSiteBytes(`${whole.replace(/\./g, "")}${fraction ? `.${fraction}` : ""} ${binaryUnit}`)
}

/**
 * "13h56, 25/09/2026" to a bare "2026-09-25", the shape the scheduler keeps as
 * printed. The time is dropped, since the site does not say its time zone.
 * @internal Used by tests.
 */
export function parseShakawDate(value: string): string | undefined {
  const match = value.match(/(\d{2})\/(\d{2})\/(\d{4})/)
  if (!match) return undefined
  const [, day, month, year] = match
  return `${year}-${month}-${day}`
}

function textOf(doc: ParsedElement, selector: string): string {
  return normalizeWhitespace(doc.querySelector(selector)?.textContent ?? "")
}

/** A hidden tab counter; absent means the tab was not rendered, so unknown. */
function tabCount(doc: ParsedElement, tab: string): number | null {
  const count = tryParseCount(textOf(doc, `#span_quantidade_de_torrents_${tab}`))
  return count === undefined ? null : Math.trunc(count)
}

// ---------------------------------------------------------------------------
// Profile page parser (perfil.php?usuario_id=N)
// ---------------------------------------------------------------------------

/** @internal Used by tests. */
export function parseShakawProfile(html: string, hostname: string): TrackerStats {
  assertAuthenticated(html, "profile")

  const doc = parseHtml(html)

  // "Upload Total" (real upload plus seeding and donation bonus) over
  // "Download Considerado" (golden torrents excluded) is the site's own ratio.
  // The nav bar repeats both but is deliberately not a fallback: a page
  // without these blocks is not a profile at all.
  const uploadedBytes = parseShakawBytes(textOf(doc, "#upload_total span.informacao_do_ratio"))
  const downloadedBytes = parseShakawBytes(
    textOf(doc, "#download_considerado_a span.informacao_do_ratio")
  )

  if (uploadedBytes === undefined && downloadedBytes === undefined) {
    throw new Error(
      `Unexpected response from ${hostname}: Could not find profile stats on the ShaKaw page. The page may not be authenticated`
    )
  }
  // One side readable and the other not is a page-shape change, not an account
  // with nothing on that side (standard 2.1).
  if (uploadedBytes === undefined) {
    throw new Error(`Unexpected response from ${hostname}: unreadable uploaded byte total`)
  }
  if (downloadedBytes === undefined) {
    throw new Error(`Unexpected response from ${hostname}: unreadable downloaded byte total`)
  }

  const stats: TrackerStats = {
    username: textOf(doc, "#h1_nick"),
    group: textOf(doc, "#div_classe span.informacao_do_usuario") || null,
    uploadedBytes,
    downloadedBytes,
    ratio: computeRatio(uploadedBytes, downloadedBytes),
    bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
    seedingCount: tabCount(doc, "semeando"),
    leechingCount: tabCount(doc, "baixando"),
    // The seeding bonus is credited straight into upload, not kept as points.
    seedbonus: null,
    // The site has no hit-and-run system.
    hitAndRuns: null,
    // The 0.6 minimum is site-wide and lives in the registry entry.
    requiredRatio: null,
    // Not surfaced on the profile.
    warned: null,
    freeleechTokens: null,
  }
  const joinedDate = parseShakawDate(textOf(doc, "#div_cadastrado_em span.informacao_do_usuario"))
  if (joinedDate) stats.joinedDate = joinedDate
  const lastAccessDate = parseShakawDate(
    textOf(doc, "#div_ultima_visita span.informacao_do_usuario")
  )
  if (lastAccessDate) stats.lastAccessDate = lastAccessDate
  return stats
}

// ---------------------------------------------------------------------------
// HTML fetcher
// ---------------------------------------------------------------------------

function fetchHtml(
  url: string,
  creds: ShakawCredentials,
  proxyAgent?: FetchOptions["proxyAgent"]
): Promise<string> {
  return fetchTrackerHtml({
    url,
    cookies: creds.cookies,
    userAgent: creds.userAgent,
    proxyAgent,
    label: "ShaKaw",
    sessionExpiredMessage: "Session expired. Browser cookies need to be refreshed",
    followRedirects: { loginPattern: /entrar\.php/i },
  })
}

// ---------------------------------------------------------------------------
// Adapter class
// ---------------------------------------------------------------------------

/** The sanitizer keys on the prefix; without it the card reads "Poll failed". */
function bootstrapError(hostname: string): string {
  return `Unexpected response from ${hostname}: Could not find the profile link on the ShaKaw page. The page may not be authenticated`
}

// Without an id perfil.php answers a short "invalid id" notice, which still
// carries the nav bar and its own-profile link: the cheapest page that does.
const BOOTSTRAP_PATH = "/perfil.php"

async function lookupOwnUserId(
  baseUrl: string,
  creds: ShakawCredentials,
  options?: FetchOptions
): Promise<number | undefined> {
  const html = await fetchHtml(`${baseUrl}${BOOTSTRAP_PATH}`, creds, options?.proxyAgent)
  // Checked before the id is read: a login page carries no nav link either,
  // and that is a session problem, not a missing id.
  assertAuthenticated(html, "user id lookup")
  return extractOwnUserId(html)
}

export class ShakawAdapter implements TrackerAdapter {
  // _apiPath is ignored: perfil.php is intrinsic to the platform, so the
  // adapter owns it.
  async fetchStats(
    baseUrl: string,
    apiToken: string,
    _apiPath: string,
    options?: FetchOptions
  ): Promise<TrackerStats> {
    const creds = parseShakawCredentials(apiToken)
    const hostname = new URL(baseUrl).hostname

    const uid = options?.remoteUserId ?? (await lookupOwnUserId(baseUrl, creds, options))
    if (uid === undefined) throw new Error(bootstrapError(hostname))

    const html = await fetchHtml(
      `${baseUrl}/perfil.php?usuario_id=${uid}`,
      creds,
      options?.proxyAgent
    )
    const stats = parseShakawProfile(html, hostname)
    // Persisted by the scheduler so later polls make one request.
    stats.remoteUserId = uid
    return stats
  }

  async fetchRaw(
    baseUrl: string,
    apiToken: string,
    _apiPath: string,
    options?: FetchOptions
  ): Promise<DebugApiCall[]> {
    const calls: DebugApiCall[] = []
    // Outside any try: bad credentials are a caller error, not a call entry.
    const creds = parseShakawCredentials(apiToken)
    const hostname = new URL(baseUrl).hostname

    let uid = options?.remoteUserId

    // Skipped when the id is cached, as fetchStats skips it.
    if (uid === undefined) {
      try {
        uid = await lookupOwnUserId(baseUrl, creds, options)
        calls.push({
          label: "User Id Lookup",
          endpoint: BOOTSTRAP_PATH,
          data: { userId: uid ?? null },
          error: uid === undefined ? bootstrapError(hostname) : null,
        })
      } catch (err) {
        calls.push({
          label: "User Id Lookup",
          endpoint: BOOTSTRAP_PATH,
          data: null,
          error: err instanceof Error ? err.message : "Request failed",
        })
      }
    }

    if (uid === undefined) {
      calls.push({
        label: "Profile Page",
        endpoint: "/perfil.php",
        data: null,
        error: "Skipped: User Id Lookup failed and no user id is cached",
      })
      return calls
    }

    const endpoint = `/perfil.php?usuario_id=${uid}`
    try {
      const html = await fetchHtml(`${baseUrl}${endpoint}`, creds, options?.proxyAgent)
      calls.push({
        label: "Profile Page",
        endpoint,
        data: parseShakawProfile(html, hostname),
        error: null,
      })
    } catch (err) {
      calls.push({
        label: "Profile Page",
        endpoint,
        data: null,
        error: err instanceof Error ? err.message : "Request failed",
      })
    }

    return calls
  }
}
