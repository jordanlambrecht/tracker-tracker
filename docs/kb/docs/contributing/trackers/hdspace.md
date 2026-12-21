# HD-Space (HDS)

| Field        | Value                                                            |
| ------------ | ---------------------------------------------------------------- |
| Platform     | HD-Space (custom, xbtit)                                         |
| Base URL     | `https://hd-space.org`                                           |
| API Endpoint | `https://hd-space.org/index.php?page=usercp` (HTML)              |
| Auth Method  | Browser cookies (`cf_clearance` + site session) and User-Agent   |
| Enrichment   | No, one page carries everything                                  |
| Auth Style   | N/A                                                              |

## Notes

HD-Space runs a customised **xbtit** codebase with no API, and the site sits
behind a Cloudflare managed challenge. In September 2026 a plain request to the
login page was answered `403` with `cf-mitigated: challenge`, with or without
browser-like headers, so a login the app performs itself never reaches the site.
The adapter follows the IPTorrents and FileList model instead: the user pastes
the browser's whole `Cookie` request header, and the UI captures the browser's
User-Agent, which `cf_clearance` is bound to.

Credentials are stored as a JSON blob `{"cookies": "...", "userAgent": "..."}`.
The Cookie header must include `cf_clearance`; a paste without it is refused
before saving, since Cloudflare would challenge every poll. Requests have to
leave from the same public IP as the browser that was issued the cookies.

One page is read per poll, the user control panel. Everything but the join date
comes from the header block xbtit renders on every signed-in page:

| Stat                  | Source                                                 |
| --------------------- | ------------------------------------------------------ |
| username              | `Welcome back <name>` in the header                    |
| class (`group`)       | `Rank: ...` in the header                              |
| uploaded / downloaded | `UP: ...` and `DL: ...` in the header                  |
| ratio, buffer         | derived from the byte totals                           |
| seeding / leeching    | `Active Torrents`, two counts after the icons, or None |
| seedbonus             | `Bonus: ...` in the header                             |
| join date             | `Joined on <Month> <day>, <year>` row of the panel     |
| remote user id        | the `page=usercp&uid=...` link                         |

Hit-and-runs, warnings, required ratio and freeleech tokens are not on either
block, so they stay `null`.

### Byte units

xbtit labels sizes `KB`, `MB` and `GB` but counts them in 1024s. On a live page
with UP labelled GB and DL labelled MB, the header's own Ratio cell equalled
UP / DL x 1024. The adapter maps the labels to KiB, MiB and GiB before parsing,
so the totals and the derived ratio match the site.

### Markup

The site has served the header in two layouts. Until December 2026 it was a run
of table cells with unclosed `<td>`s, `<font>` tags and an attribute-less
`<align>` element, with the rank in a later cell and `(Logout)` after the
username. Since the redesign it is a set of spans with inline SVG icons, the
rank sits beside the username, and the panel rows carry no colon. The labels are
the same in both, so the adapter strips the tags and matches the labels in the
flattened text, and the tests carry a fixture of each layout. An account with
nothing active shows `Active Torrents None`, read as zero seeding and zero
leeching.

### Cloudflare

When `cf_clearance` expires or the public IP changes, Cloudflare serves its
challenge in place of the panel. The adapter reports "Cloudflare challenge
detected. Cookies need refreshing" and does not parse the challenge page. Paste
fresh cookies from the browser.

### Session expiry

A redirect to `index.php?page=login`, or a page with no `logout.php` link, is
reported as an expired session.
