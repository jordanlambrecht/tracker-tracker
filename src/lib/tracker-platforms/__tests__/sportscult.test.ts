// src/lib/tracker-platforms/__tests__/sportscult.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  parseSportscultCredentials,
  parseSportscultPanel,
  SportscultAdapter,
} from "../adapters/sportscult"

// Row markup and labels follow the live user control panel (2026-12). Every
// name, id, date and figure is invented.
const HOST = "sportscult.org"
const BASE = `https://${HOST}`

interface PanelValues {
  rank?: string
  up?: string
  down?: string
  bonus?: string
  warning?: string
  joined?: string
}

function panel(values: PanelValues = {}): string {
  const {
    rank = "ProAthlete",
    up = "300.00 GB",
    down = "100.00 GB",
    bonus = "1,234.50",
    warning = "No active warning",
    joined = "04/03/2025 11:22:33",
  } = values
  const row = (label: string, value: string) =>
    `<tr><td class="header">${label}</td><td class="lista">${value}</td></tr>`
  return `<html><body><a href="logout.php">(Logout)</a> Welcome back ExampleUser
<a href="index.php?page=modules&amp;module=seedbonus">(Bonus ${bonus})</a>
<a href="index.php?page=usercp&amp;uid=12345">My Panel</a><table>
${row("User:", "ExampleUser")}${row("Rank:", rank)}${row("Joined on:", joined)}
${row("Last access:", "05/03/2025 10:00:00")}${row("Downloaded:", down)}${row("Uploaded:", up)}
${row("Ratio:", "3.00")}${row("Warning:", warning)}
<tr><td class="block">Uploaded Torrents</td></tr>
<tr><td class="header">Uploaded:</td><td class="header">Ratio</td></tr></table></body></html>`
}

const token = (cookies: string) => JSON.stringify({ cookies, userAgent: "TestUA/1.0" })
const UID_TOKEN = token("uid=12345; pass=CANARY")
const NO_UID_TOKEN = token("PHPSESSID=CANARY")

const page = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/html" } })

describe("parseSportscultCredentials", () => {
  it("rejects a pasted cookie name", () => {
    expect(() => parseSportscultCredentials(token("PHPSESSID"))).toThrow(/cookie name/)
  })
})

describe("parseSportscultPanel", () => {
  it("reads the panel rows and the header bonus", () => {
    const stats = parseSportscultPanel(panel(), HOST)
    expect(stats.username).toBe("ExampleUser")
    expect(stats.group).toBe("ProAthlete")
    expect(stats.uploadedBytes).toBe(322_122_547_200n)
    expect(stats.downloadedBytes).toBe(107_374_182_400n)
    expect(stats.bufferBytes).toBe(214_748_364_800n)
    expect(stats.ratio).toBe(3)
    expect(stats.seedbonus).toBe(1234.5)
    expect(stats.warned).toBe(false)
    expect(stats.joinedDate).toBe("2025-03-04")
  })

  it("leaves what the page does not report as null", () => {
    const stats = parseSportscultPanel(panel(), HOST)
    expect(stats.seedingCount).toBeNull()
    expect(stats.leechingCount).toBeNull()
    expect(stats.hitAndRuns).toBeNull()
    expect(stats.requiredRatio).toBeNull()
    expect(stats.freeleechTokens).toBeNull()
    expect(stats.lastAccessDate).toBeUndefined()
  })

  it("reads a new account with no transfer and no bonus", () => {
    const stats = parseSportscultPanel(
      panel({ rank: "Sportsman", up: "0.00 KB", down: "0.00 KB", bonus: "---" }),
      HOST
    )
    expect(stats.uploadedBytes).toBe(0n)
    expect(stats.downloadedBytes).toBe(0n)
    expect(stats.seedbonus).toBeNull()
  })

  it("does not guess at an unknown warning text, a blank class or an odd date", () => {
    const stats = parseSportscultPanel(
      panel({ warning: "Something else", rank: "", joined: "unknown" }),
      HOST
    )
    expect(stats.warned).toBeNull()
    expect(stats.group).toBeNull()
    expect(stats.joinedDate).toBeUndefined()
  })

  it.each([
    ["uploaded", { up: "n/a" }],
    ["downloaded", { down: "" }],
  ])("throws on an unreadable %s total", (name, values) => {
    expect(() => parseSportscultPanel(panel(values), HOST)).toThrow(
      `Unexpected response from ${HOST}: unreadable ${name} byte total`
    )
  })

  it("tells a Cloudflare page from an expired session", () => {
    expect(() => parseSportscultPanel("<title>Just a moment...</title>", HOST)).toThrow(
      /Cloudflare/
    )
    expect(() => parseSportscultPanel("<form>login</form>", HOST)).toThrow(/Session expired/)
  })
})

describe("SportscultAdapter.fetchStats", () => {
  const adapter = new SportscultAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("makes one request when the uid cookie is there", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(page(panel()))
    const stats = await adapter.fetchStats(BASE, UID_TOKEN, "")
    expect(stats.remoteUserId).toBe(12345)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls[0][0]).toBe(`${BASE}/index.php?page=usercp&uid=12345`)
  })

  it("prefers the cached user id over the cookie", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(page(panel()))
    await adapter.fetchStats(BASE, UID_TOKEN, "", { remoteUserId: 777 })
    expect(fetchSpy.mock.calls[0][0]).toBe(`${BASE}/index.php?page=usercp&uid=777`)
  })

  it("looks the uid up on the homepage when nothing else has it", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(page(panel()))
      .mockResolvedValueOnce(page(panel()))
    const stats = await adapter.fetchStats(BASE, NO_UID_TOKEN, "")
    expect(stats.remoteUserId).toBe(12345)
    expect(fetchSpy.mock.calls[0][0]).toBe(`${BASE}/index.php`)
  })

  it("reports a homepage without a panel link", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(page('<a href="logout.php">x</a>'))
    await expect(adapter.fetchStats(BASE, NO_UID_TOKEN, "")).rejects.toThrow(
      `Unexpected response from ${HOST}: Could not find the My Panel link`
    )
  })
})

describe("SportscultAdapter.fetchRaw", () => {
  const adapter = new SportscultAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("lists the lookup and the panel", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(page(panel()))
      .mockResolvedValueOnce(page(panel()))
    const calls = await adapter.fetchRaw(BASE, NO_UID_TOKEN, "")
    expect(calls.map((c) => c.label)).toEqual(["Home Page (user id lookup)", "User Control Panel"])
    expect(calls.map((c) => c.error)).toEqual([null, null])
  })

  it("stops after a failed lookup", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(page("<form></form>"))
    const calls = await adapter.fetchRaw(BASE, NO_UID_TOKEN, "")
    expect(calls).toHaveLength(1)
    expect(calls[0].data).toBeNull()
    expect(calls[0].error).toMatch(/Session expired/)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it("records an unreadable panel", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(page(panel({ up: "n/a" })))
    const calls = await adapter.fetchRaw(BASE, UID_TOKEN, "")
    expect(calls[0].data).toBeNull()
    expect(calls[0].error).toBe(
      `Unexpected response from ${HOST}: unreadable uploaded byte total`
    )
  })
})
