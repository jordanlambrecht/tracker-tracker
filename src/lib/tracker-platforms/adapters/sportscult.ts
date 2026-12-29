// src/lib/tracker-platforms/adapters/sportscult.ts
//
// Functions: parseSportscultCredentials, assertAuthenticated, tryParseXbtitBytes,
//            parseSportscultPanel, extractUidFromCookies, extractOwnUserId,
//            fetchHtml, bootstrapError, SportscultAdapter

import { parse as parseHtml } from "node-html-parser"
import { computeBufferBytes, computeRatio } from "@/lib/data-transforms"
import { validateCookieHeader } from "@/lib/tracker-credentials/cookie-header"
import type { DebugApiCall, FetchOptions, TrackerAdapter, TrackerStats } from "../contract"
import { presentClass } from "../helpers/class-name"
import { parseCredentialJson } from "../helpers/cookie-credentials"
import { SessionExpiredError } from "../helpers/errors"
import { fetchTrackerHtml } from "../helpers/html-fetch"
import {
  isCloudflareChallenge,
  normalizeWhitespace,
  tryParseCount,
  tryParseSiteBytes,
} from "../helpers/html-parse"

const LABEL = "SportsCult"
const SESSION_EXPIRED = "Session expired. Browser cookies need to be refreshed"
const HOME_PATH = "/index.php"

export interface SportscultCredentials {
  cookies: string
  userAgent: string
}

/** @internal Used by tests. */
export function parseSportscultCredentials(apiToken: string): SportscultCredentials {
  const { cookies, userAgent } = parseCredentialJson(apiToken, LABEL, [
    "cookies",
    "userAgent",
  ] as const)

  return {
    cookies: validateCookieHeader(cookies, {
      extraCookieNames: ["PHPSESSID", "uid", "pass"],
      example: "uid=123; pass=abc123",
    }),
    userAgent,
  }
}

/** Every signed-in page carries the header Logout link; a login page has none. */
function assertAuthenticated(html: string): void {
  if (isCloudflareChallenge(html)) {
    throw new Error("Cloudflare challenge detected. Cookies need refreshing")
  }
  if (!html.includes("logout.php")) throw new SessionExpiredError(SESSION_EXPIRED)
}

/** xbtit divides by 1024 and labels the result KB, MB, GB, so the unit is binary. */
function tryParseXbtitBytes(value: string): bigint | undefined {
  return tryParseSiteBytes(value.replace(/([KMGTP])B$/i, "$1iB"))
}

/**
 * The user control panel is a table of <td class="header">Label:</td><td
 * class="lista">value</td> rows. Only the bonus sits outside it, in the header.
 *
 * @internal Used by tests.
 */
export function parseSportscultPanel(html: string, hostname: string): TrackerStats {
  assertAuthenticated(html)
  const doc = parseHtml(html)

  const rows = new Map<string, string>()
  for (const labelCell of doc.querySelectorAll("td.header")) {
    const label = normalizeWhitespace(labelCell.textContent ?? "")
    // First match wins: the torrent tables further down reuse the cell class.
    if (rows.has(label)) continue
    rows.set(label, normalizeWhitespace(labelCell.nextElementSibling?.textContent ?? ""))
  }

  const uploadedBytes = tryParseXbtitBytes(rows.get("Uploaded:") ?? "")
  const downloadedBytes = tryParseXbtitBytes(rows.get("Downloaded:") ?? "")
  if (uploadedBytes === undefined) {
    throw new Error(`Unexpected response from ${hostname}: unreadable uploaded byte total`)
  }
  if (downloadedBytes === undefined) {
    throw new Error(`Unexpected response from ${hostname}: unreadable downloaded byte total`)
  }

  // "(Bonus 12.34)", or "(Bonus ---)" for an account without points.
  const bonusText = doc.querySelector('a[href*="module=seedbonus"]')?.textContent
  const stats: TrackerStats = {
    username: rows.get("User:") ?? "",
    group: presentClass(rows.get("Rank:")),
    uploadedBytes,
    downloadedBytes,
    ratio: computeRatio(uploadedBytes, downloadedBytes),
    bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
    // The panel lists active torrents without a total.
    seedingCount: null,
    leechingCount: null,
    seedbonus: tryParseCount(bonusText?.replace(/-{2,}/g, "")) ?? null,
    hitAndRuns: null,
    requiredRatio: null,
    // The wording of an active warning is unknown, so anything else stays null.
    warned: rows.get("Warning:") === "No active warning" ? false : null,
    freeleechTokens: null,
  }
  // "04/03/2026 12:45:12", day first. "Last access" is left out: a poll moves it.
  const joined = rows.get("Joined on:")?.match(/^(\d{2})\/(\d{2})\/(\d{4})\b/)
  if (joined) stats.joinedDate = `${joined[3]}-${joined[2]}-${joined[1]}`
  return stats
}

// ---------------------------------------------------------------------------
// User id: the panel refuses a request without the account's own uid. Order:
// the id cached by an earlier poll, the uid cookie, then the My Panel link.
// ---------------------------------------------------------------------------

function extractUidFromCookies(cookies: string): number | undefined {
  const match = cookies.match(/(?:^|;\s*)uid=([1-9]\d*)\s*(?:;|$)/)
  return match ? Number.parseInt(match[1], 10) : undefined
}

function extractOwnUserId(html: string): number | undefined {
  const match = html.match(/page=usercp&(?:amp;)?uid=([1-9]\d*)/)
  return match ? Number.parseInt(match[1], 10) : undefined
}

function fetchHtml(
  url: string,
  creds: SportscultCredentials,
  proxyAgent?: FetchOptions["proxyAgent"]
): Promise<string> {
  return fetchTrackerHtml({
    url,
    cookies: creds.cookies,
    userAgent: creds.userAgent,
    proxyAgent,
    label: LABEL,
    sessionExpiredMessage: SESSION_EXPIRED,
    followRedirects: { loginPattern: /page=login/i },
  })
}

function bootstrapError(hostname: string): string {
  return `Unexpected response from ${hostname}: Could not find the My Panel link on the SportsCult homepage`
}

export class SportscultAdapter implements TrackerAdapter {
  // _apiPath is ignored: the panel path is intrinsic to the platform.
  async fetchStats(
    baseUrl: string,
    apiToken: string,
    _apiPath: string,
    options?: FetchOptions
  ): Promise<TrackerStats> {
    const creds = parseSportscultCredentials(apiToken)
    const hostname = new URL(baseUrl).hostname

    let uid = options?.remoteUserId ?? extractUidFromCookies(creds.cookies)
    if (uid === undefined) {
      const homeHtml = await fetchHtml(`${baseUrl}${HOME_PATH}`, creds, options?.proxyAgent)
      assertAuthenticated(homeHtml)
      uid = extractOwnUserId(homeHtml)
      if (uid === undefined) throw new Error(bootstrapError(hostname))
    }

    const html = await fetchHtml(
      `${baseUrl}${HOME_PATH}?page=usercp&uid=${uid}`,
      creds,
      options?.proxyAgent
    )
    // Returned so the scheduler persists it and later polls skip discovery.
    return { ...parseSportscultPanel(html, hostname), remoteUserId: uid }
  }

  async fetchRaw(
    baseUrl: string,
    apiToken: string,
    _apiPath: string,
    options?: FetchOptions
  ): Promise<DebugApiCall[]> {
    const calls: DebugApiCall[] = []
    // Outside any try: bad credentials are a caller error, not a call entry.
    const creds = parseSportscultCredentials(apiToken)
    const hostname = new URL(baseUrl).hostname

    let uid = options?.remoteUserId ?? extractUidFromCookies(creds.cookies)
    if (uid === undefined) {
      const lookup = { label: "Home Page (user id lookup)", endpoint: HOME_PATH }
      try {
        const homeHtml = await fetchHtml(`${baseUrl}${HOME_PATH}`, creds, options?.proxyAgent)
        assertAuthenticated(homeHtml)
        uid = extractOwnUserId(homeHtml)
        if (uid === undefined) throw new Error(bootstrapError(hostname))
        calls.push({ ...lookup, data: { userId: uid }, error: null })
      } catch (err) {
        calls.push({
          ...lookup,
          data: null,
          error: err instanceof Error ? err.message : "Request failed",
        })
        return calls
      }
    }

    const panel = {
      label: "User Control Panel",
      endpoint: `${HOME_PATH}?page=usercp&uid=${uid}`,
    }
    try {
      const html = await fetchHtml(`${baseUrl}${panel.endpoint}`, creds, options?.proxyAgent)
      calls.push({ ...panel, data: parseSportscultPanel(html, hostname), error: null })
    } catch (err) {
      calls.push({
        ...panel,
        data: null,
        error: err instanceof Error ? err.message : "Request failed",
      })
    }
    return calls
  }
}
