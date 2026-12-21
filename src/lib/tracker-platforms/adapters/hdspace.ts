// src/lib/tracker-platforms/adapters/hdspace.ts
//
// Functions: parseHdspaceCredentials, visibleText, headerBytes, panelDate,
//            activeTorrents, parseHdspacePanel, fetchHtml, HdspaceAdapter

import { computeBufferBytes, computeRatio } from "@/lib/data-transforms"
import { parseBytes } from "@/lib/parser"
import { validateCookieHeader } from "@/lib/tracker-credentials/cookie-header"
import type { DebugApiCall, FetchOptions, TrackerAdapter, TrackerStats } from "../contract"
import { parseCredentialJson } from "../helpers/cookie-credentials"
import { SessionExpiredError } from "../helpers/errors"
import { fetchTrackerHtml } from "../helpers/html-fetch"
import { isCloudflareChallenge, normalizeWhitespace, tryParseCount } from "../helpers/html-parse"

// ---------------------------------------------------------------------------
// HD-Space runs a customised xbtit with no API, behind a Cloudflare managed
// challenge that answers every request lacking a browser's cf_clearance with a
// 403. A login the app performs itself therefore never reaches the site, so
// the adapter replays a copied browser session the way IPTorrents and FileList
// do: the pasted Cookie header plus the User-Agent cf_clearance is bound to.
// ---------------------------------------------------------------------------

/** The user control panel. Intrinsic to xbtit, so the adapter owns the path. */
const PANEL_ENDPOINT = "/index.php?page=usercp"

const SESSION_EXPIRED = "Session expired. Browser cookies need to be refreshed"

// ---------------------------------------------------------------------------
// Credential handling
// ---------------------------------------------------------------------------

export interface HdspaceCredentials {
  cookies: string
  userAgent: string
}

/** @internal Used by tests. */
export function parseHdspaceCredentials(apiToken: string): HdspaceCredentials {
  const { cookies, userAgent } = parseCredentialJson(apiToken, "HD-Space", [
    "cookies",
    "userAgent",
  ] as const)

  return {
    cookies: validateCookieHeader(cookies, {
      extraCookieNames: ["uid", "pass", "PHPSESSID"],
      requiredCookieNames: ["cf_clearance"],
      example: "cf_clearance=abc123; uid=123; pass=abc123",
    }),
    userAgent,
  }
}

// ---------------------------------------------------------------------------
// Panel page parser
// ---------------------------------------------------------------------------

/**
 * The page as the text a reader sees. The site has served the header as a run
 * of table cells with unclosed tags and as spans with inline SVG icons, with
 * the same labels in both, so the labels are matched in the flattened text
 * and not through the markup.
 */
function visibleText(html: string): string {
  return normalizeWhitespace(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
  )
}

/**
 * xbtit labels its totals KB, MB and GB but counts them in 1024s: with UP
 * labelled GB and DL labelled MB, the header's own Ratio cell equals
 * UP / DL x 1024 (checked on a live page, September 2026). The label is mapped
 * to its binary unit before parsing, so the totals match what the site counts.
 */
const XBTIT_UNITS: Record<string, string> = {
  B: "B",
  KB: "KiB",
  MB: "MiB",
  GB: "GiB",
  TB: "TiB",
  PB: "PiB",
}

/** The header's "UP:" or "DL:" total, or undefined when it is absent or unreadable. */
function headerBytes(text: string, label: "UP" | "DL"): bigint | undefined {
  const match = text.match(new RegExp(`(?:^| )${label}: ?([\\d.,]+) ?([KMGTP]?B)(?= |$)`))
  if (!match) return undefined
  try {
    return parseBytes(`${match[1].replace(/,/g, "")} ${XBTIT_UNITS[match[2]]}`)
  } catch {
    return undefined
  }
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

/** A panel row such as "Joined on March 07, 2021, 11:32:07", as "2021-03-07". */
function panelDate(text: string, label: string): string | undefined {
  // The label is printed with and without a colon.
  const match = text.match(new RegExp(`(?:^| )${label}:? ?([A-Z][a-z]+) (\\d{1,2}), (\\d{4})`))
  if (!match) return undefined
  const month = MONTHS.indexOf(match[1]) + 1
  if (month === 0) return undefined
  return `${match[3]}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`
}

/**
 * "Active Torrents <seed icon> 16 <leech icon> 0". The icons are images or
 * inline SVG, so two bare counts are left once the tags are gone. An account
 * with nothing active reads "Active Torrents None", which is the site saying
 * zero of each. Undefined when the cell is absent or holds anything else.
 */
function activeTorrents(text: string): { seeding: number; leeching: number } | undefined {
  const cell = text.match(/(?:^| )Active Torrents ?:? ?(?:(\d+) (\d+)|(None))(?= |$)/)
  if (!cell) return undefined
  if (cell[3]) return { seeding: 0, leeching: 0 }
  return { seeding: Number.parseInt(cell[1], 10), leeching: Number.parseInt(cell[2], 10) }
}

/**
 * Reads the header block xbtit renders on every signed-in page, plus the
 * "Joined on" row only the control panel carries.
 * @internal
 */
export function parseHdspacePanel(html: string, hostname: string): TrackerStats {
  if (isCloudflareChallenge(html)) {
    throw new Error("Cloudflare challenge detected. Cookies need refreshing")
  }

  // Every signed-in page carries the logout link, and no signed-out one does.
  if (!/href=["']?logout\.php/i.test(html)) {
    throw new SessionExpiredError(SESSION_EXPIRED)
  }

  const text = visibleText(html)

  const uploadedBytes = headerBytes(text, "UP")
  const downloadedBytes = headerBytes(text, "DL")

  // Neither total readable means this is a page shape the parser does not know.
  if (uploadedBytes === undefined && downloadedBytes === undefined) {
    throw new Error(
      `Unexpected response from ${hostname}: Could not find the UP and DL totals in the HD-Space header. The page structure may have changed.`
    )
  }
  // One side readable and the other not is a page-shape change, not an account
  // with nothing on that side, and both fields are non-nullable bigint.
  if (uploadedBytes === undefined) {
    throw new Error(`Unexpected response from ${hostname}: unreadable uploaded byte total`)
  }
  if (downloadedBytes === undefined) {
    throw new Error(`Unexpected response from ${hostname}: unreadable downloaded byte total`)
  }

  // "Welcome back alice Rank: Members Logout", or "Welcome back alice (Logout)"
  // in the table layout, where the rank sits in a later cell.
  const username = text.match(/(?:^| )Welcome back (\S+) (?:Rank:|\(Logout\))/)?.[1]
  if (!username) {
    throw new Error(
      `Unexpected response from ${hostname}: Could not find the username in the HD-Space header`
    )
  }

  // "Rank: HD Spacer Logout", or "Rank: HD Spacer UP: 1.50 GB" in the table
  // layout. The class runs up to whichever label follows it.
  const rank = text.match(/(?:^| )Rank: ?([^:]+?) (?:Logout|UP:)/)?.[1].trim()

  const active = activeTorrents(text)

  const bonus = text.match(/(?:^| )Bonus: ?([\d,]+(?:\.\d+)?)(?= |$)/)?.[1]

  // The "My Panel" link carries the signed-in member's id.
  const uid = html.match(/page=usercp&(?:amp;)?uid=(\d+)/)?.[1]

  return {
    username,
    group: rank || null,
    uploadedBytes,
    downloadedBytes,
    // Derived from byte totals, not the header's own Ratio text, which is a
    // grouped number or an infinity sign.
    ratio: computeRatio(uploadedBytes, downloadedBytes),
    bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
    seedingCount: active?.seeding ?? null,
    leechingCount: active?.leeching ?? null,
    seedbonus: tryParseCount(bonus) ?? null,
    // The header and the panel report none of these.
    hitAndRuns: null,
    requiredRatio: null,
    warned: null,
    freeleechTokens: null,
    // A bare YYYY-MM-DD, which the scheduler stores as printed.
    joinedDate: panelDate(text, "Joined on"),
    remoteUserId: uid ? Number.parseInt(uid, 10) : undefined,
  }
}

// ---------------------------------------------------------------------------
// HTML fetcher, direct fetch or proxy
// ---------------------------------------------------------------------------

function fetchHtml(
  url: string,
  creds: HdspaceCredentials,
  proxyAgent?: FetchOptions["proxyAgent"]
): Promise<string> {
  // xbtit may answer index.php with a redirect to itself, so the chain is
  // followed and only a bounce to the login page reads as an expired session.
  return fetchTrackerHtml({
    url,
    cookies: creds.cookies,
    userAgent: creds.userAgent,
    proxyAgent,
    label: "HD-Space",
    sessionExpiredMessage: SESSION_EXPIRED,
    followRedirects: { loginPattern: /page=login|login\.php/i },
  })
}

// ---------------------------------------------------------------------------
// Adapter class
// ---------------------------------------------------------------------------

export class HdspaceAdapter implements TrackerAdapter {
  // One page per poll. _apiPath is ignored: index.php?page=usercp is intrinsic
  // to xbtit, so the adapter owns it.
  async fetchStats(
    baseUrl: string,
    apiToken: string,
    _apiPath: string,
    options?: FetchOptions
  ): Promise<TrackerStats> {
    const creds = parseHdspaceCredentials(apiToken)
    const hostname = new URL(baseUrl).hostname
    const html = await fetchHtml(`${baseUrl}${PANEL_ENDPOINT}`, creds, options?.proxyAgent)
    return parseHdspacePanel(html, hostname)
  }

  async fetchRaw(
    baseUrl: string,
    apiToken: string,
    _apiPath: string,
    options?: FetchOptions
  ): Promise<DebugApiCall[]> {
    const calls: DebugApiCall[] = []
    // Outside any try: bad credentials are a caller error, not a call entry.
    const creds = parseHdspaceCredentials(apiToken)
    const hostname = new URL(baseUrl).hostname

    try {
      const html = await fetchHtml(`${baseUrl}${PANEL_ENDPOINT}`, creds, options?.proxyAgent)
      calls.push({
        label: "User Control Panel",
        endpoint: PANEL_ENDPOINT,
        data: parseHdspacePanel(html, hostname),
        error: null,
      })
    } catch (err) {
      calls.push({
        label: "User Control Panel",
        endpoint: PANEL_ENDPOINT,
        data: null,
        error: err instanceof Error ? err.message : "Request failed",
      })
    }

    return calls
  }
}
