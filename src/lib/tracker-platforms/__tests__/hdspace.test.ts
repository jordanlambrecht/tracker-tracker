// src/lib/tracker-platforms/__tests__/hdspace.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest"
import { HdspaceAdapter, parseHdspaceCredentials, parseHdspacePanel } from "../adapters/hdspace"
import { SessionExpiredError } from "../helpers/errors"

const HOST = "hd-space.org"
const BASE = `https://${HOST}`
const PANEL = "/index.php?page=usercp"

// Trimmed from a member's own "User Control Panel" page on hd-space.org, read
// in September 2026. The username, user id, dates and every figure are
// replaced. The replaced totals keep what the live page showed: its Ratio cell
// equals UP / DL x 1024 for totals labelled GB and MB. The markup is what the
// site emits: unclosed <td>s, <font> tags, an attribute-less <align>, and icon
// images between the two active-torrent counts.
const PANEL_HTML = `<!DOCTYPE html><html><head><title>HD-Space - Sharing The Universe .::. Index->My Panel</title></head><body>
<table class="lista" cellpadding="0" cellspacing="0" width="100%" align="center"><tr>
<td class="" align="center" style="text-align:center;">Welcome back <span style='color:#F5FFFA'>trackerfan</span> <a href="logout.php">(Logout)</a></td>
<td class="" align="center" style="text-align:center;"><align=center class=>Last access:<font color=steelblue> 14/09/2026 08:15:42</font></td>
<td align='center' style='text-align:center'> Site Free Leech: <font color='red'>Not Active</font> </td>
<td align="center"><td class='' align='center' style='text-align:center'>Active Torrents : <b><img src='images/actseed.png'> <font color="green">9</font> <img src='images/actleech.png'> <font color="red">1</font></b></td>
</tr></table>
<table class="lista" border="0" width="100%" cellpadding="4" cellspacing="1"><tr>
<td style="text-align:center;" align="center">Rank: HD Spacer</td>
<td class="green" align="center"> UP: 48.25 GB</td><td class="red" align="center"> DL: 31.50 MB</td><td class="yellow" align="center"> Ratio: 1,568.51</td>
<td class="green" align="center"><a href=index.php?page=modules&module=seedbonus>Bonus: 4,321.75</a></td>
<td style="text-align:center;" align="center"><a href="index.php?page=usercp&amp;uid=12345">My Panel</a></td>
</tr></table>
<table><tr><td class="header" align="left">User:</td><td class="lista" align="left">trackerfan</td></tr>
<tr><td class="header" align="left">Rank:</td><td class="lista" align="left">HD Spacer</td></tr>
<tr><td class="header" align="left">Joined on:</td><td class="lista" colspan="2" align="left">March 07, 2021,&nbsp;11:32:07&nbsp;</td></tr>
<tr><td class="header" align="left">Last access:</td><td class="lista" colspan="2" align="left"><b>Today</b> at&nbsp;08:15:42&nbsp;</td></tr></table>
</body></html>`

const LOGIN_HTML = `<html><body><form action="index.php?page=login" method="post"><input name="uid"><input name="pwd" type="password"></form></body></html>`

const CHALLENGE_HTML = `<html><head><title>Just a moment...</title></head><body><script>window._cf_chl_opt={}</script></body></html>`

const COOKIES = "cf_clearance=abc.def-ghi; PHPSESSID=s3ss10n; uid=12345; pass=deadbeef"
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0.0.0"
const CREDS = JSON.stringify({ cookies: COOKIES, userAgent: USER_AGENT })

function htmlResponse(body: string, status = 200, headers?: Record<string, string>): Response {
  return new Response(body, { status, headers })
}

// 48.25 x 1024^3 and 31.50 x 1024^2.
const UPLOADED = 51_808_043_008n
const DOWNLOADED = 33_030_144n

describe("parseHdspacePanel", () => {
  it("reads the header block and the panel's join date", () => {
    const stats = parseHdspacePanel(PANEL_HTML, HOST)

    expect(stats.username).toBe("trackerfan")
    expect(stats.group).toBe("HD Spacer")
    expect(stats.uploadedBytes).toBe(UPLOADED)
    expect(stats.downloadedBytes).toBe(DOWNLOADED)
    expect(stats.bufferBytes).toBe(UPLOADED - DOWNLOADED)
    expect(stats.seedingCount).toBe(9)
    expect(stats.leechingCount).toBe(1)
    expect(stats.seedbonus).toBe(4321.75)
    expect(stats.remoteUserId).toBe(12345)
    expect(stats.joinedDate).toBe("2021-03-07")
  })

  it("reads the GB and MB labels as binary units, matching the site's own ratio", () => {
    const stats = parseHdspacePanel(PANEL_HTML, HOST)

    // The header prints 1,568.51. Decimal units would give 1,531.75, off by
    // the 1024 / 1000 between the two labels.
    expect(stats.ratio).toBeCloseTo(1568.51, 2)
  })

  it("leaves the figures the site does not report as null", () => {
    const stats = parseHdspacePanel(PANEL_HTML, HOST)

    expect(stats.hitAndRuns).toBeNull()
    expect(stats.requiredRatio).toBeNull()
    expect(stats.warned).toBeNull()
    expect(stats.freeleechTokens).toBeNull()
    expect(stats.platformMeta).toBeUndefined()
  })

  it("derives an infinite ratio for an account that has downloaded nothing", () => {
    const html = PANEL_HTML.replace("DL: 31.50 MB", "DL: 0.00 KB").replace(
      "Ratio: 1,568.51",
      "Ratio: &#8734;"
    )
    const stats = parseHdspacePanel(html, HOST)

    expect(stats.downloadedBytes).toBe(0n)
    expect(stats.ratio).toBe(Number.POSITIVE_INFINITY)
  })

  it("reads a total printed with a grouping comma", () => {
    const stats = parseHdspacePanel(PANEL_HTML.replace("UP: 48.25 GB", "UP: 1,022.50 GB"), HOST)

    expect(stats.uploadedBytes).toBe(1_097_901_015_040n)
  })

  it("reports no class when the header carries no Rank", () => {
    const html = PANEL_HTML.replace("Rank: HD Spacer</td>", "</td>")
    const stats = parseHdspacePanel(html, HOST)

    expect(stats.group).toBeNull()
  })

  it("reports unknown counts when the Active Torrents cell is missing", () => {
    const html = PANEL_HTML.replace(/Active Torrents : <b>.*?<\/b>/, "")
    const stats = parseHdspacePanel(html, HOST)

    expect(stats.seedingCount).toBeNull()
    expect(stats.leechingCount).toBeNull()
  })

  it("reports an unknown bonus when the header carries none", () => {
    const html = PANEL_HTML.replace("Bonus: 4,321.75", "Seed Bonus")
    const stats = parseHdspacePanel(html, HOST)

    expect(stats.seedbonus).toBeNull()
  })

  it("leaves the join date and user id out on a page that is not the panel", () => {
    const html = PANEL_HTML.replace(/<tr><td class="header" align="left">Joined on:.*?<\/tr>/, "")
      .replace(/<td[^>]*><a href="index\.php\?page=usercp&amp;uid=12345">My Panel<\/a><\/td>/, "")
    const stats = parseHdspacePanel(html, HOST)

    expect(stats.username).toBe("trackerfan")
    expect(stats.joinedDate).toBeUndefined()
    expect(stats.remoteUserId).toBeUndefined()
  })

  it("treats a page with no logout link as an expired session", () => {
    expect(() => parseHdspacePanel(LOGIN_HTML, HOST)).toThrow(SessionExpiredError)
  })

  it("recognises a Cloudflare challenge before anything else", () => {
    expect(() => parseHdspacePanel(CHALLENGE_HTML, HOST)).toThrow(
      "Cloudflare challenge detected. Cookies need refreshing"
    )
  })

  it("fails, naming the host, when a signed-in page carries neither total", () => {
    const html = `<html><body>Welcome back <span>trackerfan</span> <a href="logout.php">(Logout)</a><p>maintenance</p></body></html>`

    expect(() => parseHdspacePanel(html, HOST)).toThrow(
      `Unexpected response from ${HOST}: Could not find the UP and DL totals`
    )
  })

  it("fails when exactly one total is unreadable, and never reads it as zero", () => {
    expect(() => parseHdspacePanel(PANEL_HTML.replace("DL: 31.50 MB", "DL: n/a"), HOST)).toThrow(
      `Unexpected response from ${HOST}: unreadable downloaded byte total`
    )
    expect(() => parseHdspacePanel(PANEL_HTML.replace("UP: 48.25 GB", "UP: n/a"), HOST)).toThrow(
      `Unexpected response from ${HOST}: unreadable uploaded byte total`
    )
  })

  it("fails, naming the host, when the header carries no username", () => {
    const html = PANEL_HTML.replace("Welcome back", "Hello")

    expect(() => parseHdspacePanel(html, HOST)).toThrow(
      `Unexpected response from ${HOST}: Could not find the username`
    )
  })
})

describe("parseHdspaceCredentials", () => {
  it("accepts a cookies and userAgent blob and strips a pasted Cookie: prefix", () => {
    const creds = parseHdspaceCredentials(
      JSON.stringify({ cookies: `Cookie: ${COOKIES}`, userAgent: USER_AGENT })
    )

    expect(creds).toEqual({ cookies: COOKIES, userAgent: USER_AGENT })
  })

  it("rejects a bare API key", () => {
    expect(() => parseHdspaceCredentials("abc123")).toThrow("HD-Space credentials must be")
  })

  it("rejects a blob with no userAgent", () => {
    expect(() => parseHdspaceCredentials(JSON.stringify({ cookies: COOKIES }))).toThrow(
      "HD-Space credentials must contain"
    )
  })

  it("refuses a paste with no cf_clearance, which Cloudflare would challenge", () => {
    const blob = JSON.stringify({ cookies: "uid=12345; pass=deadbeef", userAgent: USER_AGENT })

    expect(() => parseHdspaceCredentials(blob)).toThrow("Cookie string has no cf_clearance cookie")
  })

  it("refuses a lone cookie name", () => {
    const blob = JSON.stringify({ cookies: "PHPSESSID", userAgent: USER_AGENT })

    expect(() => parseHdspaceCredentials(blob)).toThrow("pasted a cookie name")
  })
})

describe("HdspaceAdapter.fetchStats", () => {
  const adapter = new HdspaceAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("fetches the user panel with the pasted cookies and the browser's User-Agent", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(htmlResponse(PANEL_HTML))

    const stats = await adapter.fetchStats(BASE, CREDS, PANEL)

    expect(stats.username).toBe("trackerfan")
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]
    expect(url).toBe(`${BASE}${PANEL}`)
    const headers = (init as RequestInit).headers as Record<string, string>
    expect(headers.Cookie).toBe(COOKIES)
    expect(headers["User-Agent"]).toBe(USER_AGENT)
  })

  it("owns the panel path, whatever apiPath the row stores", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(htmlResponse(PANEL_HTML))

    await adapter.fetchStats(BASE, CREDS, "/somewhere-else")

    expect(fetchSpy.mock.calls[0][0]).toBe(`${BASE}${PANEL}`)
  })

  it("reports a redirect to the login page as an expired session", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      htmlResponse("", 302, { Location: `${BASE}/index.php?page=login` })
    )

    await expect(adapter.fetchStats(BASE, CREDS, PANEL)).rejects.toThrow(SessionExpiredError)
  })

  it("reports a login page served in place as an expired session", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(htmlResponse(LOGIN_HTML))

    await expect(adapter.fetchStats(BASE, CREDS, PANEL)).rejects.toThrow(SessionExpiredError)
  })

  it("reports a Cloudflare challenge as cookies needing a refresh", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(htmlResponse(CHALLENGE_HTML, 403))

    await expect(adapter.fetchStats(BASE, CREDS, PANEL)).rejects.toThrow("Cloudflare challenge")
  })

  it("names the host when the request times out", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(
      new DOMException("signal timed out", "TimeoutError")
    )

    await expect(adapter.fetchStats(BASE, CREDS, PANEL)).rejects.toThrow(HOST)
  })

  it("never puts a cookie in the error for a failed request", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(htmlResponse("nope", 500))

    const failure = await adapter.fetchStats(BASE, CREDS, PANEL).catch((e: Error) => e.message)

    expect(failure).not.toContain("deadbeef")
    expect(failure).not.toContain("abc.def-ghi")
  })
})

describe("HdspaceAdapter.fetchRaw", () => {
  const adapter = new HdspaceAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("returns one User Control Panel call carrying the parsed stats", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(htmlResponse(PANEL_HTML))

    const calls = await adapter.fetchRaw(BASE, CREDS, PANEL)

    expect(calls).toHaveLength(1)
    expect(calls[0].label).toBe("User Control Panel")
    expect(calls[0].endpoint).toBe(PANEL)
    expect(calls[0].error).toBeNull()
    expect((calls[0].data as { username: string }).username).toBe("trackerfan")
  })

  it("reports the failure the poll would fail with, and no data", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(htmlResponse(LOGIN_HTML))

    const calls = await adapter.fetchRaw(BASE, CREDS, PANEL)

    expect(calls).toHaveLength(1)
    expect(calls[0].data).toBeNull()
    expect(calls[0].error).toBe("Session expired. Browser cookies need to be refreshed")
  })

  it("throws on a bad credential blob instead of returning a call entry", async () => {
    await expect(adapter.fetchRaw(BASE, "abc123", PANEL)).rejects.toThrow(
      "HD-Space credentials must be"
    )
  })

  it("keeps the credential out of the call entry", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(htmlResponse(PANEL_HTML))

    const calls = await adapter.fetchRaw(BASE, CREDS, PANEL)

    expect(JSON.stringify(calls, (_k, v) => (typeof v === "bigint" ? String(v) : v))).not.toContain(
      "deadbeef"
    )
  })
})
