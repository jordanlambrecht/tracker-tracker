// src/lib/tracker-platforms/__tests__/shakaw.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  extractOwnUserId,
  parseShakawBytes,
  parseShakawCredentials,
  parseShakawDate,
  parseShakawProfile,
  ShakawAdapter,
} from "../adapters/shakaw"
import { SessionExpiredError } from "../helpers/errors"

const HOST = "tracker.shakaw.com.br"
const BASE_URL = `https://${HOST}`

const VALID_TOKEN = JSON.stringify({
  cookies: "PHPSESSID=0123456789abcdef0123456789abcdef",
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TestUA",
})

// ---------------------------------------------------------------------------
// Rebuilt from a live perfil.php capture on 2026-12-19 rather than pasted: the
// real page carries the member's e-mail, inviter and torrent list. Element ids,
// classes and the pt-BR number and date formats are kept as served.
// ---------------------------------------------------------------------------

const NAV = `<nav>
<div class="largura_dos_links_do_nav">
<a class="link_do_nav" href="pagina_inicial.php" title="Início">Início</a>
<a class="link_do_nav" href="foruns.php" title="Fóruns">Fóruns</a>
<a class="link_do_nav" href="bonus.php?usuario_id=4242" title="Bônus">Bônus</a>
<a class="link_do_nav" href="perfil.php?usuario_id=4242" title="Perfil">Perfil</a>
</div>
<div id="div_informacoes_do_nav">
<span class="informacao_upload" title="Upload Total">Up: 21,128 GB</span> ·
<span class="informacao_download" title="Download Considerado">Down: 32,363 GB</span> ·
<span class="informacao_ratio" title="Ratio">Ratio: 0,653</span>
</div>
</nav>`

const FOOTER = `<footer><a class="link_do_rodape_do_site" href="sair.php" title="Sair">Sair</a></footer>`

function page(body: string, title = "ShaKaw :: AnimeFan"): string {
  return `<!DOCTYPE html><html lang="pt-br"><head><title>${title}</title></head><body>${NAV}
<div id="div_pagina_do_sistema">${body}</div>${FOOTER}</body></html>`
}

function info(id: string, label: string, value: string): string {
  return `<div id="${id}" class="conteudo_do_conteudo">
<h4 class="titulo_informacao_do_usuario">${label}</h4>
<span class="informacao_do_usuario">${value}</span></div>`
}

function ratioBlock(id: string, label: string, value: string): string {
  const words = label
    .split(" ")
    .map((w) => `<h4 class="titulo_informacao_do_ratio">${w}</h4>`)
    .join(" ")
  return `<div id="${id}" class="conteudo_do_conteudo">${words}
<span class="informacao_do_ratio">${value}</span></div>`
}

function tab(name: string, count: string): string {
  return `<div id="div_torrents_${name}"><header class="cabecalho_torrents">
<span id="span_quantidade_de_torrents_${name}" class="tag_oculta">${count}</span>
<a class="link_ir_para" href="torrents.php">Ir para a página de Torrents</a></header></div>`
}

interface ProfileParts {
  classe?: string
  upload?: string
  download?: string
  seeding?: string
  leeching?: string
}

function profileBody(parts: ProfileParts = {}): string {
  return `<span id="span_usuario_id" class="tag_oculta">4242</span>
<div class="linhas"><h1 id="h1_nick">AnimeFan</h1></div>
${info("div_cadastrado_em", "Cadastrado em:", "13h56, 25/09/2026")}
${info("div_ultima_visita", "Última vez online:", "23h25, 19/12/2026")}
${info("div_classe", "Classe:", parts.classe ?? "Leecher")}
${ratioBlock("upload_real", "Upload Real", "16,679 GB")}
${ratioBlock("bonus_seeder", "Bônus Seeder", "4,449 GB")}
${ratioBlock("upload_total", "Upload Total", parts.upload ?? "21,128 GB")}
${ratioBlock("download_considerado_a", "Download Considerado", parts.download ?? "32,363 GB")}
${ratioBlock("download", "Download", "32,363 GB")}
${ratioBlock("ratio", "Ratio", "0,653")}
${tab("semeando", parts.seeding ?? "5")}
${tab("baixando", parts.leeching ?? "0")}`
}

const PROFILE_PAGE = page(profileBody())

// perfil.php without an id: a short notice under the same nav bar.
const BOOTSTRAP_PAGE = page(
  `<div class="aviso"><h2>Aviso</h2><p>O ID do usuário não é válido.</p></div>`,
  "ShaKaw :: Aviso"
)

// A request without a session gets the login form with a 200.
const LOGIN_PAGE = `<!DOCTYPE html><html><head><title>ShaKaw :: Entrar</title></head><body>
<form action="pagina_inicial.php?acao=login" method="post">
<input name="nick"><input name="senha" type="password"></form></body></html>`

function okPage(html: string): Response {
  return { ok: true, status: 200, text: async () => html } as Response
}

// ---------------------------------------------------------------------------

describe("parseShakawCredentials", () => {
  it("accepts a well-formed blob and strips a copied 'Cookie: ' prefix", () => {
    const creds = parseShakawCredentials(
      JSON.stringify({ cookies: "Cookie: PHPSESSID=abc", userAgent: "UA" })
    )
    expect(creds).toEqual({ cookies: "PHPSESSID=abc", userAgent: "UA" })
  })

  it("rejects the site's cookie name pasted instead of the header value", () => {
    expect(() =>
      parseShakawCredentials(JSON.stringify({ cookies: "tbshakaw_spasse", userAgent: "UA" }))
    ).toThrow(/cookie name/)
  })

  it("rejects a string with no key=value pair", () => {
    expect(() =>
      parseShakawCredentials(JSON.stringify({ cookies: "nonsense", userAgent: "UA" }))
    ).toThrow(/key=value/)
  })

  it("rejects a blob missing userAgent", () => {
    expect(() => parseShakawCredentials(JSON.stringify({ cookies: "PHPSESSID=abc" }))).toThrow(
      /userAgent/
    )
  })
})

describe("parseShakawBytes", () => {
  it("reads the comma as the decimal separator, and the units as binary", () => {
    expect(parseShakawBytes("21,128 GB")).toBe(22_686_017_257n)
    expect(parseShakawBytes("230,525 MB")).toBe(241_722_982n)
  })

  it("reads a dot as a thousands separator", () => {
    expect(parseShakawBytes("1.234,5 GB")).toBe(1_325_534_281_728n)
  })

  it("reads a whole number and a zero", () => {
    expect(parseShakawBytes("12 TB")).toBe(13_194_139_533_312n)
    expect(parseShakawBytes("0 KB")).toBe(0n)
  })

  it("returns undefined for anything else", () => {
    expect(parseShakawBytes("")).toBeUndefined()
    expect(parseShakawBytes("---")).toBeUndefined()
    expect(parseShakawBytes("21,128")).toBeUndefined()
  })
})

describe("parseShakawDate", () => {
  it("turns the site's time-and-date into a bare ISO date", () => {
    expect(parseShakawDate("13h56, 25/09/2026")).toBe("2026-09-25")
  })

  it("returns undefined when there is no date", () => {
    expect(parseShakawDate("---")).toBeUndefined()
  })
})

describe("extractOwnUserId", () => {
  it("reads the id from the nav bar's Perfil link", () => {
    expect(extractOwnUserId(BOOTSTRAP_PAGE)).toBe(4242)
  })

  it("ignores the page body's span_usuario_id, which is the viewed member's", () => {
    const otherProfile = PROFILE_PAGE.replace(
      '<span id="span_usuario_id" class="tag_oculta">4242</span>',
      '<span id="span_usuario_id" class="tag_oculta">777</span>'
    )
    expect(extractOwnUserId(otherProfile)).toBe(4242)
  })

  it("returns undefined on a page with no nav link", () => {
    expect(extractOwnUserId(LOGIN_PAGE)).toBeUndefined()
  })
})

describe("parseShakawProfile", () => {
  it("parses every figure the profile shows", () => {
    const stats = parseShakawProfile(PROFILE_PAGE, HOST)

    expect(stats.username).toBe("AnimeFan")
    expect(stats.group).toBe("Leecher")
    expect(stats.uploadedBytes).toBe(22_686_017_257n)
    expect(stats.downloadedBytes).toBe(34_749_506_650n)
    expect(stats.ratio).toBeCloseTo(0.6528, 4)
    // Negative: the account has downloaded more than it uploaded.
    expect(stats.bufferBytes).toBe(-12_063_489_393n)
    expect(stats.seedingCount).toBe(5)
    expect(stats.leechingCount).toBe(0)
    expect(stats.joinedDate).toBe("2026-09-25")
    expect(stats.lastAccessDate).toBe("2026-12-19")
  })

  it("reports every figure the site does not publish as null", () => {
    const stats = parseShakawProfile(PROFILE_PAGE, HOST)

    expect(stats.seedbonus).toBeNull()
    expect(stats.hitAndRuns).toBeNull()
    expect(stats.requiredRatio).toBeNull()
    expect(stats.warned).toBeNull()
    expect(stats.freeleechTokens).toBeNull()
    expect(stats.platformMeta).toBeUndefined()
  })

  it("reports no class when the class is blank", () => {
    expect(parseShakawProfile(page(profileBody({ classe: " " })), HOST).group).toBeNull()
  })

  it("reports unknown counts, not zero, when the tab counters are missing", () => {
    const noTabs = PROFILE_PAGE.replace(/<div id="div_torrents_[\s\S]*?<\/div>/g, "")
    const stats = parseShakawProfile(noTabs, HOST)
    expect(stats.seedingCount).toBeNull()
    expect(stats.leechingCount).toBeNull()
  })

  it("reads a promoted account with a buffer", () => {
    const stats = parseShakawProfile(
      page(profileBody({ classe: "Power User", upload: "1.204,5 GB", download: "300,25 GB" })),
      HOST
    )
    expect(stats.group).toBe("Power User")
    expect(stats.uploadedBytes).toBe(1_293_322_027_008n)
    expect(stats.bufferBytes).toBe(970_931_044_352n)
  })

  it("throws session-expired on the login page", () => {
    expect(() => parseShakawProfile(LOGIN_PAGE, HOST)).toThrow(SessionExpiredError)
  })

  it("throws when an authenticated page carries no profile blocks", () => {
    expect(() => parseShakawProfile(BOOTSTRAP_PAGE, HOST)).toThrow(
      `Unexpected response from ${HOST}: Could not find profile stats on the ShaKaw page`
    )
  })

  it("throws naming the uploaded total when only the download can be read", () => {
    expect(() => parseShakawProfile(page(profileBody({ upload: "---" })), HOST)).toThrow(
      `Unexpected response from ${HOST}: unreadable uploaded byte total`
    )
  })

  it("throws naming the downloaded total when only the upload can be read", () => {
    expect(() => parseShakawProfile(page(profileBody({ download: "---" })), HOST)).toThrow(
      `Unexpected response from ${HOST}: unreadable downloaded byte total`
    )
  })
})

describe("ShakawAdapter.fetchStats", () => {
  const adapter = new ShakawAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("looks up the user id, then reads the profile", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(okPage(BOOTSTRAP_PAGE))
      .mockResolvedValueOnce(okPage(PROFILE_PAGE))

    const stats = await adapter.fetchStats(BASE_URL, VALID_TOKEN, "")

    expect(fetchSpy.mock.calls.map((c) => c[0])).toEqual([
      `${BASE_URL}/perfil.php`,
      `${BASE_URL}/perfil.php?usuario_id=4242`,
    ])
    expect(stats.username).toBe("AnimeFan")
    expect(stats.remoteUserId).toBe(4242)
  })

  it("makes one request when the user id is cached", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(okPage(PROFILE_PAGE))

    const stats = await adapter.fetchStats(BASE_URL, VALID_TOKEN, "/ignored", {
      remoteUserId: 9001,
    })

    expect(fetchSpy.mock.calls.map((c) => c[0])).toEqual([
      `${BASE_URL}/perfil.php?usuario_id=9001`,
    ])
    expect(stats.remoteUserId).toBe(9001)
  })

  it("sends the pasted cookies and the copied User-Agent", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(okPage(PROFILE_PAGE))

    await adapter.fetchStats(BASE_URL, VALID_TOKEN, "", { remoteUserId: 4242 })

    const headers = fetchSpy.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers.Cookie).toBe("PHPSESSID=0123456789abcdef0123456789abcdef")
    expect(headers["User-Agent"]).toBe("Mozilla/5.0 (Windows NT 10.0; Win64; x64) TestUA")
  })

  it("reports a session problem when the lookup page is the login form", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(okPage(LOGIN_PAGE))

    await expect(adapter.fetchStats(BASE_URL, VALID_TOKEN, "")).rejects.toBeInstanceOf(
      SessionExpiredError
    )
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it("throws without fetching the profile when the nav link is missing", async () => {
    const noLink = BOOTSTRAP_PAGE.replace(/<a class="link_do_nav" href="perfil[^>]*>Perfil<\/a>/, "")
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce(okPage(noLink))

    await expect(adapter.fetchStats(BASE_URL, VALID_TOKEN, "")).rejects.toThrow(
      `Unexpected response from ${HOST}: Could not find the profile link on the ShaKaw page`
    )
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it("throws session-expired when a redirect points at the login page", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: "/entrar.php" } })
    )

    await expect(
      adapter.fetchStats(BASE_URL, VALID_TOKEN, "", { remoteUserId: 4242 })
    ).rejects.toThrow("Session expired. Browser cookies need to be refreshed")
  })
})

describe("ShakawAdapter.fetchRaw", () => {
  const adapter = new ShakawAdapter()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it("returns the lookup and the parsed profile", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(okPage(BOOTSTRAP_PAGE))
      .mockResolvedValueOnce(okPage(PROFILE_PAGE))

    const calls = await adapter.fetchRaw(BASE_URL, VALID_TOKEN, "")

    expect(calls.map((c) => c.endpoint)).toEqual(["/perfil.php", "/perfil.php?usuario_id=4242"])
    expect(calls.every((c) => c.error === null)).toBe(true)
    expect(calls[0].data).toEqual({ userId: 4242 })
  })

  it("skips the lookup when the user id is cached", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(okPage(PROFILE_PAGE))

    const calls = await adapter.fetchRaw(BASE_URL, VALID_TOKEN, "", { remoteUserId: 4242 })

    expect(calls.map((c) => c.endpoint)).toEqual(["/perfil.php?usuario_id=4242"])
  })

  it("records a skipped profile entry when the lookup fails", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(okPage(LOGIN_PAGE))

    const calls = await adapter.fetchRaw(BASE_URL, VALID_TOKEN, "")

    expect(calls).toHaveLength(2)
    expect(calls[0].error).toMatch(/Session expired/)
    expect(calls[1]).toMatchObject({
      endpoint: "/perfil.php",
      data: null,
      error: "Skipped: User Id Lookup failed and no user id is cached",
    })
  })

  it("throws on a malformed credential blob rather than recording a call", async () => {
    await expect(adapter.fetchRaw(BASE_URL, "not-json", "")).rejects.toThrow(
      /must be a JSON object/
    )
  })
})
