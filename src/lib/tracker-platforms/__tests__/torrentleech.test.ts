// src/lib/tracker-platforms/__tests__/torrentleech.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  isUnreachableMessage,
  PROXY_AUTH_REQUIRED_CAUSE,
  sanitizeNetworkError,
} from "@/lib/error-utils"
import { parseTlCredentials, parseTlProfile, TorrentleechAdapter } from "../adapters/torrentleech"
import { SessionExpiredError } from "../helpers/errors"

// The proxy path is what these tests are checking is taken, so proxyFetch is
// mocked rather than exercised. tunnel.ts has its own coverage.
vi.mock("@/lib/tunnel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tunnel")>()),
  proxyFetch: vi.fn(),
}))

// Markup copied from a live TorrentLeech profile page with the figures replaced.
// The structure stays verbatim so the fixture cannot share the parser's
// assumptions.
//
// The pieces that matter, and why each is here:
//   - the "Classic TL" nav link, present on every page, which a loose class
//     match hits before the real class
//   - the top bar, the only source of seeding/leeching counts and hit-and-runs,
//     where the count follows the size in parentheses
//   - the asymmetric uploaded/downloaded spans
const NAV_HTML = `
<ul class="nav">
  <li><a href="http://wiki.torrentleech.org">Wiki</a></li>
  <li><a href="http://classic.torrentleech.org">Classic TL</a></li>
  <li><a href="http://v4.torrentleech.org">V4 TL</a></li>
</ul>`

const TOP_BAR_HTML = `
<span class="menu-info">
  <div title="Uploaded (Seeding)" class="div-menu-item">
    <i class="fa fa-arrow-circle-o-up"></i> <span class="link">10.5 GB</span> (12)
  </div>
  <div title="Downloaded (Leeching)" class="div-menu-item">
    <i class="fa fa-arrow-circle-o-down"></i> <span class="link">5.25 GB</span> (3)
  </div>
  <div title="Buffer" class="div-menu-item"><i class="fa fa-refresh"></i> 5.25 GB</div>
  <div title="Ratio" class="div-menu-item"><i class="fa fa-percent"></i> 2.000</div>
  <div title="Hit and Run" class="div-menu-item">
    <span class="link"><i class="fa fa-ban"></i>  2</span>
  </div>
</span>
<span class="menu-info">
  <div class="div-menu-item"><span class="link">TL Points: <span class="total-TL-points">2,750.50</span></span></div>
  <div class="div-menu-item">Slots: <span>&infin;</span></div>
</span>`

// The asymmetry is the site's, not a typo. The uploaded span carries
// `profile-uploaded-details` and the downloaded span has no counterpart.
const PROFILE_HTML = `
<div class="profile-details">
  <div class="profile-username profile-details-item">testuser</div>
  <div class="label label-success label-user-class profile-details-item">
    Registered
  </div>
</div>
<div class="profile-info">
  <div class="profile-uploaded">
    <i class="fa fa-arrow-circle-o-up"></i> uploaded:<span class="profile-info-details profile-uploaded-details">10.5 GB</span>
  </div>
  <div class="profile-downloaded">
    <i class="fa fa-arrow-circle-o-down"></i> downloaded: <span class="profile-info-details">5.25 GB</span>
  </div>
  <div class="profile-ratio">
    <i class="fa fa-percent"></i> ratio:<span class="profile-info-details profile-ratio-details">2.000</span>
  </div>
  <div class="profile-slots"><i class="fa fa-braille"></i> slots:<span class="profile-info-details">&infin;</span></div>
</div>
<table>
  <tr><td>Username</td><td>testuser</td></tr>
  <tr><td>Class</td><td>Registered</td></tr>
</table>`

const FULL_PROFILE_PAGE = `<!doctype html><html><head></head><body>${NAV_HTML}${TOP_BAR_HTML}${PROFILE_HTML}</body></html>`

// Asserted inside the byte-total error messages, so a parser that stops
// threading the hostname through fails here rather than shipping a message
// the settings sheet cannot attribute to a tracker.
const TL_HOSTNAME = "www.torrentleech.org"

function setCookieResponse(cookies: string[], overrides: Partial<Response> = {}): Response {
  return {
    ok: true,
    status: 302,
    statusText: "Found",
    headers: { getSetCookie: () => cookies } as unknown as Headers,
    ...overrides,
  } as Response
}

describe("parseTlProfile", () => {
  it("reads the join date from the Registration date row", () => {
    const page = `${FULL_PROFILE_PAGE}<table><tr><td>Registration date</td><td>Thursday 14th June 2018</td></tr></table>`
    expect(parseTlProfile(page, "testuser", TL_HOSTNAME).joinedDate).toBe("2018-06-14")
  })

  it("pads a single-digit day and survives a no-break space in the label", () => {
    const page = `${FULL_PROFILE_PAGE}<table><tr><td>Registration\u00a0date</td><td>Friday 1st February 2019</td></tr></table>`
    expect(parseTlProfile(page, "testuser", TL_HOSTNAME).joinedDate).toBe("2019-02-01")
  })

  it("leaves the join date unset without a readable Registration date row", () => {
    expect(parseTlProfile(FULL_PROFILE_PAGE, "testuser", TL_HOSTNAME).joinedDate).toBeUndefined()
    const garbled = `${FULL_PROFILE_PAGE}<table><tr><td>Registration date</td><td>14 Juny 2018</td></tr></table>`
    expect(parseTlProfile(garbled, "testuser", TL_HOSTNAME).joinedDate).toBeUndefined()
  })

  it("extracts uploaded/downloaded/ratio from the profile page", () => {
    const stats = parseTlProfile(FULL_PROFILE_PAGE, "testuser", TL_HOSTNAME)
    expect(stats.username).toBe("testuser")
    expect(stats.uploadedBytes).toBe(10_500_000_000n)
    expect(stats.downloadedBytes).toBe(5_250_000_000n)
    expect(stats.ratio).toBeCloseTo(2.0)
    expect(stats.bufferBytes).toBe(10_500_000_000n - 5_250_000_000n)
  })

  it("reads downloaded bytes from a span with no profile-downloaded-details class", () => {
    // The regression guard. If this ever reads 0 again, ratio becomes Infinity
    // and every torrent on the tracker looks satisfied.
    const stats = parseTlProfile(FULL_PROFILE_PAGE, "testuser", TL_HOSTNAME)
    expect(stats.downloadedBytes).toBeGreaterThan(0n)
    expect(stats.ratio).not.toBe(Infinity)
  })

  it("still prefers profile-downloaded-details when the markup is symmetric", () => {
    const symmetric = FULL_PROFILE_PAGE.replace(
      '<span class="profile-info-details">5.25 GB</span>',
      '<span class="profile-info-details profile-downloaded-details">1.25 GB</span>'
    )
    expect(parseTlProfile(symmetric, "testuser", TL_HOSTNAME).downloadedBytes).toBe(1_250_000_000n)
  })

  it("reads the user class from the badge, not the Classic TL nav link", () => {
    const stats = parseTlProfile(FULL_PROFILE_PAGE, "testuser", TL_HOSTNAME)
    expect(stats.group).toBe("Registered")
  })

  it("falls back to the Class table row when the badge is absent", () => {
    const noBadge = FULL_PROFILE_PAGE.replace("label-user-class", "label-something-else")
    expect(parseTlProfile(noBadge, "testuser", TL_HOSTNAME).group).toBe("Registered")
  })

  it("reports no class when the page carries neither", () => {
    const noClass = `<!doctype html><html><body>${NAV_HTML}${PROFILE_HTML.replace(
      "label-user-class",
      "x"
    ).replace("<td>Class</td>", "<td>Rank</td>")}</body></html>`
    expect(parseTlProfile(noClass, "testuser", TL_HOSTNAME).group).toBeNull()
  })

  it("counts torrents from the parenthesised figure, not the size beside it", () => {
    // "10.5 GB (12)": the first number in that cell is 10, which is a byte
    // total masquerading as a torrent count.
    const stats = parseTlProfile(FULL_PROFILE_PAGE, "testuser", TL_HOSTNAME)
    expect(stats.seedingCount).toBe(12)
    expect(stats.leechingCount).toBe(3)
  })

  it("reports hit and runs from the top bar", () => {
    expect(parseTlProfile(FULL_PROFILE_PAGE, "testuser", TL_HOSTNAME).hitAndRuns).toBe(2)
  })

  it("reports zero hit and runs as 0, not null", () => {
    const clean = FULL_PROFILE_PAGE.replace(
      '<i class="fa fa-ban"></i>  2',
      '<i class="fa fa-ban"></i>  0'
    )
    expect(parseTlProfile(clean, "testuser", TL_HOSTNAME).hitAndRuns).toBe(0)
  })

  it("reports hit and runs as null when the top bar has no such cell", () => {
    const noCell = FULL_PROFILE_PAGE.replace('title="Hit and Run"', 'title="Something Else"')
    expect(parseTlProfile(noCell, "testuser", TL_HOSTNAME).hitAndRuns).toBeNull()
  })

  it("reads TL Points from the total-TL-points span", () => {
    expect(parseTlProfile(FULL_PROFILE_PAGE, "testuser", TL_HOSTNAME).seedbonus).toBeCloseTo(2750.5)
  })

  it("falls back to the TL Points label when the span class is absent", () => {
    const noSpan = FULL_PROFILE_PAGE.replace("total-TL-points", "tl-points-renamed")
    expect(parseTlProfile(noSpan, "testuser", TL_HOSTNAME).seedbonus).toBeCloseTo(2750.5)
  })

  // The hit and run assertion above already reads a missing top bar as unknown.
  // Seeding and leeching came back as a measured zero from the same absent
  // widget, which is what puts a tracker on the "no seeds" badge.
  it("reports counts as unknown when the top bar is missing entirely", () => {
    const noTopBar = `<!doctype html><html><body>${PROFILE_HTML}</body></html>`
    const stats = parseTlProfile(noTopBar, "testuser", TL_HOSTNAME)
    expect(stats.seedingCount).toBeNull()
    expect(stats.leechingCount).toBeNull()
    expect(stats.seedbonus).toBeNull()
  })

  it("reports an infinite ratio (∞) as Infinity", () => {
    const infPage = `<!doctype html><html><body>
      <div class="profile-uploaded"><span class="profile-info-details profile-uploaded-details">10.5 GB</span></div>
      <div class="profile-downloaded"><span class="profile-info-details">0 B</span></div>
      <div class="profile-ratio"><span class="profile-info-details profile-ratio-details">&infin;</span></div>
    </body></html>`
    const stats = parseTlProfile(infPage, "testuser", TL_HOSTNAME)
    expect(stats.ratio).toBe(Infinity)
  })

  it("derives Infinity for a zero-download account even with no ratio cell", () => {
    const noRatioCell = `<!doctype html><html><body>
      <div class="profile-uploaded"><span class="profile-info-details profile-uploaded-details">250 GB</span></div>
      <div class="profile-downloaded"><span class="profile-info-details">0 B</span></div>
    </body></html>`
    const stats = parseTlProfile(noRatioCell, "testuser", TL_HOSTNAME)
    expect(stats.uploadedBytes).toBe(250_000_000_000n)
    expect(stats.downloadedBytes).toBe(0n)
    expect(stats.ratio).toBe(Infinity)
  })

  it("raises session expiry as a type, so withTlSession need not read the message", () => {
    const loginPage = `<!doctype html><html><body><form action="/user/account/login/">login</form></body></html>`
    expect(() => parseTlProfile(loginPage, "testuser", TL_HOSTNAME)).toThrow(SessionExpiredError)
  })

  it("detects session expiry from a login page redirect", () => {
    const loginPage = `<!doctype html><html><body><form action="/user/account/login/">login</form></body></html>`
    expect(() => parseTlProfile(loginPage, "testuser", TL_HOSTNAME)).toThrow("Session expired")
  })

  it("detects Cloudflare challenge and throws, and the card names it", () => {
    const cfChallenge = `<!doctype html><html><head><title>Just a moment...</title></head><body></body></html>`
    let message = ""
    try {
      parseTlProfile(cfChallenge, "testuser", TL_HOSTNAME)
    } catch (err) {
      message = err instanceof Error ? err.message : ""
    }
    expect(message).toBe("Cloudflare challenge detected. The TorrentLeech session needs refreshing")
    expect(sanitizeNetworkError(message, "Poll failed")).toBe(
      "Cloudflare challenge blocked the request"
    )
  })

  it("throws when profile stats are missing (unauthenticated page)", () => {
    const noStats = `<!doctype html><html><body><p>Nothing here</p></body></html>`
    expect(() => parseTlProfile(noStats, "testuser", TL_HOSTNAME)).toThrow("profile stats")
  })

  // One total readable and the other not is a page-shape change, not an account
  // with nothing on that side. Substituting 0n there writes a fabricated figure
  // into snapshot history and makes the ratio 0 or Infinity (standard 2.1).
  it("rejects a page whose uploaded total is unreadable while downloaded parses", () => {
    const noUploadedFigure = FULL_PROFILE_PAGE.replace(
      '<span class="profile-info-details profile-uploaded-details">10.5 GB</span>',
      ""
    )
    expect(() => parseTlProfile(noUploadedFigure, "testuser", TL_HOSTNAME)).toThrow(
      "Unexpected response from www.torrentleech.org: unreadable uploaded byte total"
    )
  })

  it("rejects a page whose downloaded total is unreadable while uploaded parses", () => {
    const noDownloadedFigure = FULL_PROFILE_PAGE.replace(
      '<span class="profile-info-details">5.25 GB</span>',
      ""
    )
    expect(() => parseTlProfile(noDownloadedFigure, "testuser", TL_HOSTNAME)).toThrow(
      "Unexpected response from www.torrentleech.org: unreadable downloaded byte total"
    )
  })

  it("reads a rendered zero upload as 0n instead of calling it unreadable", () => {
    const zeroUpload = FULL_PROFILE_PAGE.replace(
      '<span class="profile-info-details profile-uploaded-details">10.5 GB</span>',
      '<span class="profile-info-details profile-uploaded-details">0 B</span>'
    )
    const stats = parseTlProfile(zeroUpload, "testuser", TL_HOSTNAME)
    expect(stats.uploadedBytes).toBe(0n)
    expect(stats.downloadedBytes).toBe(5_250_000_000n)
    expect(stats.ratio).toBe(0)
  })

  it("reads a page with no profile stats as an unexpected response", () => {
    // The tracker answered, so the card must not read "Poll failed", which is
    // also what a host that never answered gets.
    let message = ""
    try {
      parseTlProfile(
        "<html><body><p>Down for maintenance</p></body></html>",
        "testuser",
        TL_HOSTNAME
      )
    } catch (err) {
      message = err instanceof Error ? err.message : ""
    }
    expect(message).toBe(
      `Unexpected response from ${TL_HOSTNAME}: Could not find profile stats on TorrentLeech page. The page may not be authenticated`
    )
    expect(sanitizeNetworkError(message, "Poll failed")).toBe(
      "Tracker returned an unexpected response"
    )
  })
})

describe("parseTlCredentials", () => {
  it("parses a valid JSON credential blob", () => {
    const json = JSON.stringify({ username: "testuser", password: "hunter2" })
    const creds = parseTlCredentials(json)
    expect(creds.username).toBe("testuser")
    expect(creds.password).toBe("hunter2")
  })

  it("throws on missing username field", () => {
    const json = JSON.stringify({ password: "hunter2" })
    expect(() => parseTlCredentials(json)).toThrow()
  })

  it("throws on missing password field", () => {
    const json = JSON.stringify({ username: "testuser" })
    expect(() => parseTlCredentials(json)).toThrow()
  })

  it("throws on non-JSON string", () => {
    expect(() => parseTlCredentials("not-json")).toThrow()
  })

  it("omits alt2FAToken entirely when the account has no 2FA", () => {
    const json = JSON.stringify({ username: "testuser", password: "hunter2" })
    expect(parseTlCredentials(json)).not.toHaveProperty("alt2FAToken")
  })

  it("parses the Alt 2FA Token when present", () => {
    const json = JSON.stringify({
      username: "testuser",
      password: "hunter2",
      alt2FAToken: "  abc123def456  ",
    })
    expect(parseTlCredentials(json).alt2FAToken).toBe("abc123def456")
  })

  it("accepts the all-lowercase alt2fatoken spelling other clients store", () => {
    const json = JSON.stringify({
      username: "testuser",
      password: "hunter2",
      alt2fatoken: "abc123def456",
    })
    expect(parseTlCredentials(json).alt2FAToken).toBe("abc123def456")
  })

  it("treats a blank Alt 2FA Token as absent rather than sending an empty field", () => {
    const json = JSON.stringify({ username: "u", password: "p", alt2FAToken: "   " })
    expect(parseTlCredentials(json)).not.toHaveProperty("alt2FAToken")
  })

  it("throws when the Alt 2FA Token is not a string", () => {
    const json = JSON.stringify({ username: "u", password: "p", alt2FAToken: 123456 })
    expect(() => parseTlCredentials(json)).toThrow("alt2FAToken must be a string")
  })
})

describe("TorrentleechAdapter.fetchStats", () => {
  const adapter = new TorrentleechAdapter()
  const validToken = JSON.stringify({ username: "testuser", password: "hunter2" })

  beforeEach(async () => {
    vi.restoreAllMocks()
    const { proxyFetch } = await import("@/lib/tunnel")
    vi.mocked(proxyFetch).mockReset()
    // The adapter caches login sessions on globalThis so it doesn't
    // re-authenticate every poll. Clear it so each test starts cold.
    ;(
      globalThis as { __trackerLoginSessions?: Map<string, string> }
    ).__trackerLoginSessions?.clear()
  })

  it("logs in, fetches the profile, and returns parsed stats", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(setCookieResponse(["tluid=abc123; Path=/", "tlpass=xyz; Path=/"]))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => FULL_PROFILE_PAGE,
      } as Response)

    const stats = await adapter.fetchStats("https://www.torrentleech.org", validToken, "")

    expect(stats.username).toBe("testuser")
    expect(stats.uploadedBytes).toBe(10_500_000_000n)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    const loginCall = fetchSpy.mock.calls[0]
    expect(loginCall[0]).toBe("https://www.torrentleech.org/user/account/login/")
    expect(loginCall[1]?.method).toBe("POST")

    const profileCall = fetchSpy.mock.calls[1]
    expect(profileCall[0]).toBe("https://www.torrentleech.org/profile/testuser")
    const profileHeaders = profileCall[1]?.headers as Record<string, string>
    expect(profileHeaders.Cookie).toContain("tluid=abc123")
  })

  it("recovers a dead session in the debug call, not only in the poll", async () => {
    // fetchRaw retries a dead session like the poll does, or the debug view shows
    // a failed call beside a healthy poll.
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(setCookieResponse(["tluid=stale; Path=/"]))
      .mockResolvedValueOnce({ ok: false, status: 302, statusText: "Found" } as Response)
      .mockResolvedValueOnce(setCookieResponse(["tluid=fresh; Path=/"]))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => FULL_PROFILE_PAGE,
      } as Response)

    const calls = await adapter.fetchRaw("https://www.torrentleech.org", validToken, "")

    expect(calls).toHaveLength(1)
    expect(calls[0].error).toBeNull()
    expect(calls[0].data).not.toBeNull()
    // login, dead profile, login again, profile
    expect(fetchSpy).toHaveBeenCalledTimes(4)
  })

  it("escapes the username in the debug endpoint the way the poll does", async () => {
    const spacedToken = JSON.stringify({ username: "test user", password: "pw" })
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(setCookieResponse(["tluid=abc123; Path=/"]))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => FULL_PROFILE_PAGE,
      } as Response)

    const calls = await adapter.fetchRaw("https://www.torrentleech.org", spacedToken, "")

    expect(calls[0].endpoint).toBe("/profile/test%20user")
    expect(String(fetchSpy.mock.calls[1][0])).toBe(
      "https://www.torrentleech.org/profile/test%20user"
    )
  })

  it("throws 'Invalid TorrentLeech credentials' when login response has no tluid cookie", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      setCookieResponse([], { ok: true, status: 200, statusText: "OK" })
    )

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Invalid TorrentLeech credentials")
  })

  it("posts alt2FAToken as a third login field when the account has 2FA", async () => {
    const tokenCreds = JSON.stringify({
      username: "testuser",
      password: "hunter2",
      alt2FAToken: "abc123def456",
    })
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(setCookieResponse(["tluid=abc123; Path=/"]))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => FULL_PROFILE_PAGE,
      } as Response)

    await adapter.fetchStats("https://www.torrentleech.org", tokenCreds, "")

    const body = fetchSpy.mock.calls[0][1]?.body as string
    const form = new URLSearchParams(body)
    // The field name is TorrentLeech's own spelling, not ours. The login form
    // reads `alt2FAToken` and silently ignores anything else.
    expect(form.get("alt2FAToken")).toBe("abc123def456")
    expect(form.get("username")).toBe("testuser")
    expect(form.get("password")).toBe("hunter2")
  })

  it("does not send an alt2FAToken field at all for accounts without 2FA", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(setCookieResponse(["tluid=abc123; Path=/"]))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => FULL_PROFILE_PAGE,
      } as Response)

    await adapter.fetchStats("https://www.torrentleech.org", validToken, "")

    const body = fetchSpy.mock.calls[0][1]?.body as string
    expect(new URLSearchParams(body).has("alt2FAToken")).toBe(false)
  })

  it("names 2FA as the cause when the login page asks for a One Time Password", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      setCookieResponse([], {
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => `<div class="login-container"><h2>One Time Password</h2></div>`,
      } as Partial<Response>)
    )

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Alt 2FA Token")
  })

  it("blames the token too when a 2FA login is refused", async () => {
    const tokenCreds = JSON.stringify({
      username: "testuser",
      password: "hunter2",
      alt2FAToken: "wrong-token",
    })
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      setCookieResponse([], {
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => `<p class="text-danger">Invalid login</p>`,
      } as Partial<Response>)
    )

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", tokenCreds, "")
    ).rejects.toThrow("Invalid TorrentLeech credentials or Alt 2FA Token")
  })

  it("rejects a 200 login that still set tluid, as TL does on a REFUSED login", async () => {
    // Measured against the live site: a rejected login answers 200 with the
    // login page and still sets tluid/tlpass/member_id/pass_hash/session_id.
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      setCookieResponse(["tluid=abc123; Path=/", "tlpass=xyz; Path=/"], {
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => `<form name="login-form"><a href="/user/account/login">in</a></form>`,
      } as Partial<Response>)
    )

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Invalid TorrentLeech credentials")
  })

  it("names 2FA when a cookie-bearing 200 login shows the One Time Password page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      setCookieResponse(["tluid=abc123; Path=/"], {
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => `<div class="login-container"><h2>One Time Password</h2></div>`,
      } as Partial<Response>)
    )

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Alt 2FA Token")
  })

  it("still accepts a 200 login that does not look like the login page", async () => {
    // Guards the fallback: the redirect is the signal today, but a 200 with a
    // real page and a session cookie must not start failing.
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        setCookieResponse(["tluid=abc123; Path=/"], {
          ok: true,
          status: 200,
          statusText: "OK",
          text: async () => `<html><body>Welcome back</body></html>`,
        } as Partial<Response>)
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => FULL_PROFILE_PAGE,
      } as Response)

    const stats = await adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    expect(stats.username).toBe("testuser")
  })

  // The card text comes from matching the message, and "Invalid credentials"
  // would send the user off to change a password that works.
  it.each([
    [500, "Internal Server Error", "API returned 500"],
    [503, "Service Unavailable", "API returned 503"],
    [429, "Too Many Requests", "API returned 429"],
    [407, "Proxy Authentication Required", "API returned 407"],
  ])(
    "reports a %i on the login by its status, not as a refused login",
    async (status, statusText, card) => {
      vi.spyOn(global, "fetch").mockResolvedValueOnce(
        setCookieResponse([], {
          ok: false,
          status,
          statusText,
          text: async () => "<html><h1>Down for maintenance</h1></html>",
        } as Partial<Response>)
      )

      const err = await adapter
        .fetchStats("https://www.torrentleech.org", validToken, "")
        .then(() => null)
        .catch((e: unknown) => (e instanceof Error ? e : null))

      expect(err?.message).toBe(`Tracker API error: ${status} ${statusText}`)
      expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe(card)
    }
  )

  it("reports a proxy that wants its own credentials as a proxy problem", async () => {
    const { proxyFetch } = await import("@/lib/tunnel")
    // https-proxy-agent hands a refused CONNECT back as the response.
    vi.mocked(proxyFetch).mockResolvedValueOnce({
      ok: false,
      status: 407,
      statusText: "Proxy Authentication Required",
      headers: {},
      json: async () => ({}),
      text: async () => "<html><h1>407 Proxy Authentication Required</h1></html>",
      buffer: async () => Buffer.from(""),
    })

    const err = await adapter
      .fetchStats("https://www.torrentleech.org", validToken, "", { proxyAgent: {} as never })
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err?.message).toBe(
      `Failed to connect to www.torrentleech.org via proxy: ${PROXY_AUTH_REQUIRED_CAUSE}`
    )
    expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe("Proxy connection failed")
  })

  it("does not cache a session cookie that arrived with a server error", async () => {
    // TorrentLeech sets tluid on a refused login too, so the cookie proves
    // nothing when the status says the site never reached a verdict.
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue(
      setCookieResponse(["tluid=abc123; Path=/"], {
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "<html><h1>Down for maintenance</h1></html>",
      } as Partial<Response>)
    )

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Tracker API error: 503")
    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Tracker API error: 503")

    // Two logins and no profile fetch, so nothing was cached between the polls.
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    for (const [url] of fetchSpy.mock.calls) {
      expect(String(url)).toBe("https://www.torrentleech.org/user/account/login/")
    }
  })

  it("names a Cloudflare challenge on the login instead of blaming the credentials", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      setCookieResponse([], {
        ok: false,
        status: 403,
        statusText: "Forbidden",
        text: async () =>
          `<!doctype html><html><head><title>Just a moment...</title></head><body><form action="/user/account/login/?__cf_chl_f_tk=x"></form></body></html>`,
      } as Partial<Response>)
    )

    const err = await adapter
      .fetchStats("https://www.torrentleech.org", validToken, "")
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err?.message).toBe("Cloudflare challenge detected on the TorrentLeech login page")
    expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe(
      "Cloudflare challenge blocked the request"
    )
  })

  it("names a challenge by its other marker, and ahead of a 503 status", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      setCookieResponse([], {
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "<html><body><script>window._cf_chl_opt = {}</script></body></html>",
      } as Partial<Response>)
    )

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Cloudflare challenge detected on the TorrentLeech login page")
  })

  it("still blames the credentials when the refused login form embeds a Turnstile widget", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      setCookieResponse(["tluid=abc123; Path=/"], {
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () =>
          `<form name="login-form"><script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script></form>`,
      } as Partial<Response>)
    )

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Invalid TorrentLeech credentials")
  })

  it("sends the login POST through the proxy when one is configured", async () => {
    const { proxyFetch } = await import("@/lib/tunnel")
    const proxySpy = vi.mocked(proxyFetch)
    proxySpy.mockResolvedValueOnce({
      ok: true,
      status: 302,
      statusText: "Found",
      headers: { "set-cookie": ["tluid=abc123; Path=/"] },
      json: async () => ({}),
      text: async () => "",
      buffer: async () => Buffer.from(""),
    })
    proxySpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      json: async () => ({}),
      text: async () => FULL_PROFILE_PAGE,
      buffer: async () => Buffer.from(FULL_PROFILE_PAGE),
    })
    const fetchSpy = vi.spyOn(global, "fetch")

    const agent = {} as never
    const stats = await adapter.fetchStats("https://www.torrentleech.org", validToken, "", {
      proxyAgent: agent,
    })

    expect(stats.username).toBe("testuser")
    // The request carrying the password goes through the proxy, and nothing goes
    // out the direct path.
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(proxySpy).toHaveBeenCalledTimes(2)

    const [url, passedAgent, opts] = proxySpy.mock.calls[0]
    expect(url).toBe("https://www.torrentleech.org/user/account/login/")
    expect(passedAgent).toBe(agent)
    expect(opts?.method).toBe("POST")
    expect(new URLSearchParams(opts?.body ?? "").get("username")).toBe("testuser")
    expect(proxySpy.mock.calls[1][0]).toContain("/profile/testuser")
  })

  it("still uses a direct fetch for the login when no proxy is configured", async () => {
    const { proxyFetch } = await import("@/lib/tunnel")
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(setCookieResponse(["tluid=abc123; Path=/"]))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => FULL_PROFILE_PAGE,
      } as Response)

    await adapter.fetchStats("https://www.torrentleech.org", validToken, "")

    expect(vi.mocked(proxyFetch)).not.toHaveBeenCalled()
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it("reads the 2FA hint from the proxied response body too", async () => {
    const { proxyFetch } = await import("@/lib/tunnel")
    vi.mocked(proxyFetch).mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      json: async () => ({}),
      text: async () => `<div class="login-container"><h2>One Time Password</h2></div>`,
      buffer: async () => Buffer.from(""),
    })

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "", {
        proxyAgent: {} as never,
      })
    ).rejects.toThrow("Alt 2FA Token")
  })

  it("detects a Cloudflare challenge on the profile page", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(setCookieResponse(["tluid=abc123; Path=/"]))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () =>
          `<!doctype html><html><head><title>Just a moment...</title></head><body></body></html>`,
      } as Response)

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Cloudflare")
  })

  it("throws a sanitized error on network failure during login", async () => {
    const cause = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new TypeError("fetch failed", { cause }))

    await expect(
      adapter.fetchStats("https://www.torrentleech.org", validToken, "")
    ).rejects.toThrow("Failed to connect to www.torrentleech.org: ECONNREFUSED")
  })

  it("words a proxied login timeout the way the other proxied requests do", async () => {
    const { proxyFetch } = await import("@/lib/tunnel")
    vi.mocked(proxyFetch).mockRejectedValueOnce(new Error("Request timed out after 15000ms"))

    const err = await adapter
      .fetchStats("https://www.torrentleech.org", validToken, "", { proxyAgent: {} as never })
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err?.message).toBe("Request to www.torrentleech.org timed out (via proxy)")
    const card = sanitizeNetworkError(err?.message ?? "", "Poll failed")
    expect(card).toBe("Request timed out")
    expect(isUnreachableMessage(card)).toBe(true)
  })

  it("keeps the proxy's reason when a proxied login cannot connect", async () => {
    const { proxyFetch } = await import("@/lib/tunnel")
    vi.mocked(proxyFetch).mockRejectedValueOnce(
      new Error("Proxy connection ended before receiving CONNECT response")
    )

    const err = await adapter
      .fetchStats("https://www.torrentleech.org", validToken, "", { proxyAgent: {} as never })
      .then(() => null)
      .catch((e: unknown) => (e instanceof Error ? e : null))

    expect(err?.message).toBe(
      "Failed to connect to www.torrentleech.org via proxy: Proxy connection ended before receiving CONNECT response"
    )
    expect(sanitizeNetworkError(err?.message ?? "", "Poll failed")).toBe("Proxy connection failed")
  })

  it("reuses the cached session instead of logging in on every poll", async () => {
    const loginResponse = {
      ok: true,
      status: 200,
      headers: { getSetCookie: () => ["tluid=123; Path=/", "tlpass=abc; Path=/"] },
      text: async () => "",
    } as unknown as Response
    const profileResponse = {
      ok: true,
      status: 200,
      headers: { getSetCookie: () => [] },
      text: async () => PROFILE_HTML,
    } as unknown as Response

    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(loginResponse)
      .mockResolvedValueOnce(profileResponse)
      .mockResolvedValueOnce(profileResponse)

    const token = JSON.stringify({ username: "tluser", password: "pw" })
    await adapter.fetchStats("https://www.torrentleech.org", token, "")
    await adapter.fetchStats("https://www.torrentleech.org", token, "")

    // 3 calls total: one login + two profile fetches, not two logins.
    expect(fetchSpy).toHaveBeenCalledTimes(3)
    const loginCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("/user/account/login/")
    )
    expect(loginCalls).toHaveLength(1)
  })

  // The connection test authenticates through this same cache, so a key that
  // ignores the password let the settings sheet report success for a credential
  // it never sent: type a wrong new password, press Test, get a green tick from
  // the session the old password had established.
  it("logs in again when the password changes rather than reusing the session", async () => {
    const loginResponse = {
      ok: true,
      status: 200,
      headers: { getSetCookie: () => ["tluid=123; Path=/", "tlpass=abc; Path=/"] },
      text: async () => "",
    } as unknown as Response
    const profileResponse = {
      ok: true,
      status: 200,
      headers: { getSetCookie: () => [] },
      text: async () => PROFILE_HTML,
    } as unknown as Response

    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(loginResponse)
      .mockResolvedValueOnce(profileResponse)
      .mockResolvedValueOnce(loginResponse)
      .mockResolvedValueOnce(profileResponse)

    await adapter.fetchStats(
      "https://www.torrentleech.org",
      JSON.stringify({ username: "tluser", password: "first-password" }),
      ""
    )
    await adapter.fetchStats(
      "https://www.torrentleech.org",
      JSON.stringify({ username: "tluser", password: "second-password" }),
      ""
    )

    const loginCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("/user/account/login/")
    )
    expect(loginCalls).toHaveLength(2)
  })

  it("logs in again when the alt 2FA token changes", async () => {
    const loginResponse = {
      ok: true,
      status: 200,
      headers: { getSetCookie: () => ["tluid=123; Path=/", "tlpass=abc; Path=/"] },
      text: async () => "",
    } as unknown as Response
    const profileResponse = {
      ok: true,
      status: 200,
      headers: { getSetCookie: () => [] },
      text: async () => PROFILE_HTML,
    } as unknown as Response

    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(loginResponse)
      .mockResolvedValueOnce(profileResponse)
      .mockResolvedValueOnce(loginResponse)
      .mockResolvedValueOnce(profileResponse)

    await adapter.fetchStats(
      "https://www.torrentleech.org",
      JSON.stringify({ username: "tluser", password: "pw", alt2FAToken: "token-one" }),
      ""
    )
    await adapter.fetchStats(
      "https://www.torrentleech.org",
      JSON.stringify({ username: "tluser", password: "pw", alt2FAToken: "token-two" }),
      ""
    )

    const loginCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("/user/account/login/")
    )
    expect(loginCalls).toHaveLength(2)
  })
})
