// src/lib/tracker-platforms/adapters/torrenttrader.ts
//
// Functions: parseTorrentTraderCredentials, pageLines, labelled, cellValue,
//            bytesFor, parseTorrentTraderPage, fetchHtml, fetchFollowing,
//            TorrentTraderAdapter
//
// TorrentTrader sites (ILoveTorzz, ExecuteOrder66). No stats API, so stats are
// read from the logged-in page: the header greeting carries the user id and the
// seeding/leeching counts, the left user block carries the byte totals, class
// and seedbonus.

import { parse as parseHtml } from "node-html-parser"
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

interface TorrentTraderCredentials {
  cookies: string
  userAgent: string
}

export function parseTorrentTraderCredentials(apiToken: string): TorrentTraderCredentials {
  const { cookies, userAgent } = parseCredentialJson(apiToken, "TorrentTrader", [
    "cookies",
    "userAgent",
  ] as const)
  return {
    cookies: validateCookieHeader(cookies, {
      extraCookieNames: ["uid", "pass", "PHPSESSID"],
      example: "uid=123; pass=abc123",
    }),
    userAgent,
  }
}

const OWN_LINK =
  /account-details\.php\?id=(\d+)[^'"]*['"][^>]*>\s*<i[^>]*title=['"]Click to View your Account['"]/i
const REFRESH = /<meta[^>]+http-equiv=["']refresh["'][^>]+url=([^"'#\s>]+)/i
const GREETING =
  /logged in as\s*<a[^>]*account-details\.php\?id=(\d+)[^>]*>\s*(?:<[^>]+>\s*)*([^<]+)/i

function pageLines(html: string): string[] {
  const cleaned = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(td|tr|div|li|p|th)>/gi, "\n")
  return parseHtml(cleaned)
    .text.split("\n")
    .map((l) => normalizeWhitespace(l))
    .filter(Boolean)
}

function labelled(lines: string[], label: RegExp): string | undefined {
  for (const line of lines) {
    const m = line.match(label)
    if (m) return m[1].trim()
  }
  return undefined
}

/** A table layout puts the label and the value in separate cells, so separate lines. */
function cellValue(lines: string[], label: RegExp): string | undefined {
  for (let i = 0; i < lines.length - 1; i++) {
    if (label.test(lines[i])) return lines[i + 1]
  }
  return undefined
}

const BYTES = /^([\d.,]+\s*[KMGTPE]?i?B)\b/i

function bytesFor(lines: string[], name: string): bigint | undefined {
  const inline = labelled(lines, new RegExp(`^${name}\\s*:\\s*([\\d.,]+\\s*[KMGTPE]?i?B)\\b`, "i"))
  const cell = inline ?? cellValue(lines, new RegExp(`^${name}\\s*:?$`, "i"))?.match(BYTES)?.[1]
  return cell !== undefined ? tryParseSiteBytes(cell) : undefined
}

export function parseTorrentTraderPage(html: string, hostname: string): TrackerStats {
  if (isCloudflareChallenge(html)) {
    throw new Error("Cloudflare challenge detected. Cookies need refreshing")
  }
  if (!/account-logout\.php|logout\.php/i.test(html)) {
    throw new SessionExpiredError("Session expired. Browser cookies need to be refreshed")
  }

  const greeting = html.match(GREETING) ?? html.match(OWN_LINK)
  const lines = pageLines(html)
  const text = lines.join("\n")

  const uploadedBytes = bytesFor(lines, "Uploaded")
  const downloadedBytes = bytesFor(lines, "Downloaded")
  if (uploadedBytes === undefined || downloadedBytes === undefined) {
    throw new Error(
      `Unexpected response from ${hostname}: could not read the uploaded and downloaded totals`
    )
  }

  const seeding =
    text.match(/Currently seeding\s*:?\s*(\d[\d,]*)/i)?.[1] ??
    html.match(/fa-arrow-up['"][^>]*>\s*<\/i>\s*(\d[\d,]*)/i)?.[1]
  const leeching =
    text.match(/Currently leeching\s*:?\s*(\d[\d,]*)/i)?.[1] ??
    html.match(/fa-arrow-down['"][^>]*>\s*<\/i>\s*(\d[\d,]*)/i)?.[1]
  const bonus =
    labelled(lines, /^(?:Seed ?bonus|Bonus(?: points)?)\s*:\s*([\d.,]+)/i) ??
    cellValue(lines, /^(?:Seed ?bonus|Bonus(?: points)?)\s*:?$/i)?.match(/^([\d.,]+)/)?.[1]
  const group =
    labelled(lines, /^Class\s*:\s*(.+)$/i) ?? cellValue(lines, /^(?:Class|Rank)\s*:?$/i) ?? null

  const stats: TrackerStats = {
    username: normalizeWhitespace(greeting?.[2] ?? ""),
    group,
    uploadedBytes,
    downloadedBytes,
    ratio: computeRatio(uploadedBytes, downloadedBytes),
    bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
    seedingCount: seeding !== undefined ? (tryParseCount(seeding) ?? null) : null,
    leechingCount: leeching !== undefined ? (tryParseCount(leeching) ?? null) : null,
    seedbonus: bonus !== undefined ? (tryParseCount(bonus) ?? null) : null,
    hitAndRuns: null,
    requiredRatio: null,
    warned: null,
    freeleechTokens: null,
  }
  const id = greeting ? Number.parseInt(greeting[1], 10) : Number.NaN
  if (Number.isFinite(id) && id > 0) stats.remoteUserId = id
  return stats
}

function fetchHtml(
  url: string,
  creds: TorrentTraderCredentials,
  options?: FetchOptions
): Promise<string> {
  return fetchTrackerHtml({
    url,
    cookies: creds.cookies,
    userAgent: creds.userAgent,
    proxyAgent: options?.proxyAgent,
    label: "TorrentTrader",
    sessionExpiredMessage: "Session expired. Browser cookies need to be refreshed",
    followRedirects: { loginPattern: /account-login\.php|login\.php/i },
  })
}

/** ILoveTorzz's account.php is a meta-refresh to account-details.php?id=N; follow it once. */
async function fetchFollowing(
  baseUrl: string,
  path: string,
  creds: TorrentTraderCredentials,
  options?: FetchOptions
): Promise<string> {
  const html = await fetchHtml(new URL(path, baseUrl).toString(), creds, options)
  const next = html.match(REFRESH)?.[1]
  if (!next) return html
  const target = new URL(next.replace(/&amp;/g, "&"), new URL(path, baseUrl))
  if (target.host !== new URL(baseUrl).host) return html
  return fetchHtml(target.toString(), creds, options)
}

export class TorrentTraderAdapter implements TrackerAdapter {
  async fetchStats(
    baseUrl: string,
    apiToken: string,
    apiPath: string,
    options?: FetchOptions
  ): Promise<TrackerStats> {
    const creds = parseTorrentTraderCredentials(apiToken)
    const hostname = new URL(baseUrl).hostname
    return parseTorrentTraderPage(
      await fetchFollowing(baseUrl, apiPath || "/account.php", creds, options),
      hostname
    )
  }

  async fetchRaw(
    baseUrl: string,
    apiToken: string,
    apiPath: string,
    options?: FetchOptions
  ): Promise<DebugApiCall[]> {
    const creds = parseTorrentTraderCredentials(apiToken)
    const hostname = new URL(baseUrl).hostname
    const endpoint = apiPath || "/account.php"
    try {
      const html = await fetchFollowing(baseUrl, endpoint, creds, options)
      return [
        {
          label: "Account Page",
          endpoint,
          data: parseTorrentTraderPage(html, hostname),
          error: null,
        },
      ]
    } catch (err) {
      return [
        {
          label: "Account Page",
          endpoint,
          data: null,
          error: err instanceof Error ? err.message : "Request failed",
        },
      ]
    }
  }
}
