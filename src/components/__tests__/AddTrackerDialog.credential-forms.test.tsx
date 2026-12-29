// src/components/__tests__/AddTrackerDialog.credential-forms.test.tsx
//
// Join Date visibility and the cookie-paste messages come from the credential
// table; these pin what the user sees in the dialog.

import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AddTrackerDialog } from "@/components/AddTrackerDialog"

const fetchMock = vi.fn()

/** Nothing added yet, so every live tracker can be picked. */
const NONE_HELD: ReadonlyMap<string, boolean> = new Map()

function jsonResponse(body: unknown, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => body }
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (url: unknown) => {
    const target = String(url)
    if (target === "/api/trackers/test-connection") {
      return jsonResponse({ username: "someone", group: "User" })
    }
    if (target === "/api/trackers") return jsonResponse({ id: 1 })
    return jsonResponse({})
  })
  vi.stubGlobal("fetch", fetchMock)
})

/**
 * Picks a preset by its exact registry name. Clicking the option beats typing
 * and pressing Enter: the combobox filters on a fuzzy subsequence match, so the
 * first hit for a short query is not always the tracker meant here.
 */
async function pick(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(screen.getByPlaceholderText("Search trackers…"), name)
  await user.click(
    screen.getByRole("option", { name: (accessible) => accessible.startsWith(name) })
  )
}

const JOIN_DATE = "Join Date (optional)"

describe("AddTrackerDialog preset switch", () => {
  it("drops a pasted API token when the preset changes so it never reaches another host", async () => {
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, "Aither")
    await user.type(screen.getByLabelText("API Token"), "tok123")
    await user.click(screen.getByRole("button", { name: "Clear selection" }))
    await pick(user, "Blutopia")

    expect(screen.getByLabelText("API Token")).toHaveValue("")
  })

  it("drops pasted cookies when the preset changes", async () => {
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, "FileList")
    await user.type(screen.getByLabelText("Browser Cookies"), "uid=1; pass=abc")
    await user.click(screen.getByRole("button", { name: "Clear selection" }))
    await pick(user, "RetroToon World")

    expect(screen.getByLabelText("Browser Cookies")).toHaveValue("")
  })
})

describe("AddTrackerDialog join date visibility", () => {
  // Every platform that reports its own join date, plus a Gazelle tracker with
  // enrichment turned on, which is a per-tracker fact rather than a platform one.
  const HIDDEN = [
    ["avistaz", "AvistaZ"],
    ["digitalcore", "DigitalCore.Club"],
    ["filelist", "FileList"],
    ["retrotoon", "RetroToon World"],
    ["speedapp", "SpeedApp"],
    ["ggn", "GazelleGames"],
    ["iptorrents", "IPTorrents"],
    ["gazelle with enrichment", "Orpheus"],
  ] as const

  it.each(HIDDEN)("hides it for %s", async (_platform, trackerName) => {
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, trackerName)

    expect(screen.queryByLabelText(JOIN_DATE)).not.toBeInTheDocument()
  })

  const SHOWN = [["hawke", "HAWKE-UNO"]] as const

  it.each(SHOWN)("shows it for %s", async (_platform, trackerName) => {
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, trackerName)

    expect(screen.getByLabelText(JOIN_DATE)).toBeInTheDocument()
  })

  it("offers no join date before a tracker is chosen", () => {
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)
    expect(screen.queryByLabelText(JOIN_DATE)).not.toBeInTheDocument()
  })
})

describe("AddTrackerDialog cookie paste errors", () => {
  it("says a bare cookie name is a name, not a malformed cookie string", async () => {
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, "RetroToon World")
    await user.type(screen.getByLabelText("Browser Cookies"), "PHPSESSID")
    await user.click(screen.getByRole("button", { name: "Add Tracker" }))

    expect(await screen.findByText(/you pasted a cookie name \("PHPSESSID"\)/)).toBeInTheDocument()
    // The settings read on open is the only request; nothing goes to a tracker route.
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(["/api/settings"])
  })

  it("quotes the tracker's own cookie example when there is no key=value pair", async () => {
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, "RetroToon World")
    await user.type(screen.getByLabelText("Browser Cookies"), "justastring")
    await user.click(screen.getByRole("button", { name: "Add Tracker" }))

    expect(await screen.findByText(/PHPSESSID=abc123def456/)).toBeInTheDocument()
  })

  it("names the tracker in the AvistaZ network username label", async () => {
    // One platform, several sites. The label has to say which site's account
    // the username belongs to.
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, "CinemaZ")

    expect(screen.getByLabelText("CinemaZ Username")).toBeInTheDocument()
  })
})

describe("AddTrackerDialog AnimeBytes credentials", () => {
  /** The parsed credential blob a request carried, or undefined if none was sent. */
  function sentCredential(target: string): unknown {
    const call = fetchMock.mock.calls.find(([url]) => String(url) === target)
    return call ? JSON.parse(JSON.parse(String(call[1]?.body)).apiToken) : undefined
  }

  it("asks for the username beside the API token and sends both as one blob", async () => {
    // The adapter reads the username from the blob, since the API never reports it.
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, "AnimeBytes")
    await user.type(screen.getByLabelText("AnimeBytes Username"), "someone")
    await user.type(screen.getByLabelText("API Token"), "tok123")
    await user.click(screen.getByRole("button", { name: "Add Tracker" }))

    await waitFor(() => expect(sentCredential("/api/trackers")).toBeDefined())
    for (const target of ["/api/trackers/test-connection", "/api/trackers"]) {
      expect(sentCredential(target)).toEqual({ token: "tok123", username: "someone" })
    }
  })
})

describe("AddTrackerDialog token placeholder", () => {
  const SPEEDAPP_HINT = "Personal API token (Settings > API tokens) with Read basic profile info"

  it("shows a tracker's own token placeholder", async () => {
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, "SpeedApp")

    expect(screen.getByLabelText("API Token")).toHaveAttribute("placeholder", SPEEDAPP_HINT)
  })

  it("keeps the platform's placeholder for a tracker that sets none", async () => {
    const user = userEvent.setup()
    render(<AddTrackerDialog open heldSlugs={NONE_HELD} onClose={vi.fn()} onAdded={vi.fn()} />)

    await pick(user, "RetroFlix")

    expect(screen.getByLabelText("API Token")).toHaveAttribute(
      "placeholder",
      "Your API token from the tracker's settings page"
    )
  })
})
