// src/data/__tests__/tracker-home-url.test.ts

import { describe, expect, it } from "vitest"
import { TRACKER_REGISTRY, trackerHomeUrl, trackerSiteFor } from "@/data/tracker-registry"

describe("trackerHomeUrl", () => {
  it("opens the home page where the front page shows nothing, and still polls the url", () => {
    const tracker = { registrySlug: "ilovetorzz", baseUrl: "https://ilovetorzz.net" }
    expect(trackerHomeUrl(tracker)).toBe("https://ilovetorzz.net/lounge-shoutbox.php#bottom")
    expect(trackerSiteFor(tracker)?.url).toBe("https://ilovetorzz.net")
  })

  it("opens the stored address for every other tracker", () => {
    const baseUrl = "https://aither.cc"
    expect(trackerHomeUrl({ registrySlug: "aither", baseUrl })).toBe(baseUrl)
    expect(trackerHomeUrl({ registrySlug: null, baseUrl })).toBe(baseUrl)
  })

  it("keeps every home page on the tracker's own host", () => {
    for (const entry of TRACKER_REGISTRY) {
      if (entry.homeUrl) expect(new URL(entry.homeUrl).host).toBe(new URL(entry.url).host)
    }
  })
})
