// src/lib/tracker-platforms/__tests__/torrenttrader.test.ts

import { afterEach, describe, expect, it, vi } from "vitest"
import {
  parseTorrentTraderCredentials,
  parseTorrentTraderPage,
  TorrentTraderAdapter,
} from "../adapters/torrenttrader"
import { SessionExpiredError } from "../helpers/errors"

const HOST = "tracker.example"
const BASE = `https://${HOST}`

const VALID_TOKEN = JSON.stringify({
  cookies: "uid=777; pass=0123456789abcdef0123456789abcdef",
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TestUA",
})

// Made-up pages in the two layouts TorrentTrader themes use: label and value
// on one line, or in separate table cells.
const INLINE_PAGE = `<html><body>
<div>logged in as <a href="account-details.php?id=777"><b>SampleUser</b></a> [<a href="account-logout.php">Logout</a>]</div>
<div>Uploaded: 12.50 GB</div>
<div>Downloaded: 2.50 GB</div>
<div>Class: Member</div>
<div>Seed bonus: 1,234</div>
<div>Currently seeding: 15</div>
<div>Currently leeching: 1</div>
</body></html>`

const TABLE_PAGE = `<html><body>
<a href="account-details.php?id=888"><i class="fa fa-user" title="Click to View your Account"></i></a>
<span><i class="fa fa-arrow-up"></i> 7</span> <span><i class="fa fa-arrow-down"></i> 0</span>
<table>
<tr><td>Uploaded:</td><td>3.00 GB</td></tr>
<tr><td>Downloaded:</td><td>1.50 GB</td></tr>
<tr><td>Class</td><td>Power User</td></tr>
<tr><td>Bonus points:</td><td>42</td></tr>
</table>
<a href="logout.php">Logout</a>
</body></html>`

const REFRESH_PAGE = `<html><head><meta http-equiv="refresh" content="0;url=account-details.php?id=888"></head><body></body></html>`

function htmlResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { "content-type": "text/html" } })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("parseTorrentTraderCredentials", () => {
  it("accepts a uid and pass cookie blob", () => {
    expect(parseTorrentTraderCredentials(VALID_TOKEN).cookies).toContain("uid=777")
  })

  it("rejects a credential that is not a JSON blob", () => {
    expect(() => parseTorrentTraderCredentials("not json")).toThrow()
  })
})

describe("parseTorrentTraderPage", () => {
  it("reads the inline layout", () => {
    const stats = parseTorrentTraderPage(INLINE_PAGE, HOST)
    expect(stats.username).toBe("SampleUser")
    expect(stats.group).toBe("Member")
    expect(stats.ratio).toBeCloseTo(5)
    expect(stats.seedingCount).toBe(15)
    expect(stats.leechingCount).toBe(1)
    expect(stats.seedbonus).toBe(1234)
    expect(stats.remoteUserId).toBe(777)
  })

  it("reads the table layout and the own-account link", () => {
    const stats = parseTorrentTraderPage(TABLE_PAGE, HOST)
    expect(stats.group).toBe("Power User")
    expect(stats.ratio).toBeCloseTo(2)
    expect(stats.seedingCount).toBe(7)
    expect(stats.leechingCount).toBe(0)
    expect(stats.seedbonus).toBe(42)
    expect(stats.remoteUserId).toBe(888)
  })

  it("treats a page without a logout link as an expired session", () => {
    expect(() => parseTorrentTraderPage("<html><body>Login</body></html>", HOST)).toThrow(
      SessionExpiredError
    )
  })

  it("names the host when the byte totals are missing", () => {
    const page = `<html><body><a href="logout.php">Logout</a></body></html>`
    expect(() => parseTorrentTraderPage(page, HOST)).toThrow(HOST)
  })
})

describe("TorrentTraderAdapter", () => {
  it("follows one meta refresh to the account details page", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockImplementationOnce(async () => htmlResponse(REFRESH_PAGE))
      .mockImplementationOnce(async () => htmlResponse(TABLE_PAGE))

    const stats = await new TorrentTraderAdapter().fetchStats(BASE, VALID_TOKEN, "/account.php")

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(String(fetchSpy.mock.calls[1][0])).toContain("account-details.php?id=888")
    expect(stats.remoteUserId).toBe(888)
  })

  it("returns the parsed page from fetchRaw", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () => htmlResponse(INLINE_PAGE))

    const calls = await new TorrentTraderAdapter().fetchRaw(BASE, VALID_TOKEN, "/account.php")

    expect(calls).toHaveLength(1)
    expect(calls[0].error).toBeNull()
    expect(calls[0].data).toMatchObject({ username: "SampleUser" })
  })

  it("reports a failed page read from fetchRaw instead of throwing", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async () =>
      htmlResponse("<html><body>Login</body></html>")
    )

    const calls = await new TorrentTraderAdapter().fetchRaw(BASE, VALID_TOKEN, "/account.php")

    expect(calls[0].data).toBeNull()
    expect(calls[0].error).toBeTruthy()
  })
})
