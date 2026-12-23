// src/data/trackers/sportscult.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const sportscult: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "sportscult",
  name: "SportsCult",
  abbreviation: "SCult",
  url: "https://sportscult.org",
  announceHosts: ["sportscult-announce.org"],
  description:
    "Private tracker for full games, races and events in most sports, with occasional open signups.",

  // ── Platform & API ──────────────────────────────────────────────────
  platform: "sportscult",
  apiPath: "/index.php",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "Sports",
  contentCategories: ["Sports"],
  language: "English",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#ff5722",
  logo: "/tracker-logos/sportscult_logo.png",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",

  // ── Community ───────────────────────────────────────────────────────
  userClasses: [
    { name: "Validating", requirements: "Unconfirmed or disabled account", outsideLadder: "below" },
    { name: "Sportsman", requirements: "Default class" },
    { name: "Athlete", requirements: "50 GB upload, ratio > 0.90" },
    { name: "ProAthlete", requirements: "250 GB upload, ratio > 1.80" },
    { name: "VIP", requirements: "Donating members", outsideLadder: "above" },
    { name: "Uploader", requirements: "By application", outsideLadder: "above" },
  ],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  // https://sportscult.org/index.php?page=rules (members only)
  rules: {
    // Main Rules ask for 0.90 "at all times"; the ratio section warns below 0.40.
    minimumRatio: 0.9,
    // NHL and MLB need 150 hours, everything else 36. The stricter one is used.
    seedTimeHours: 150,
    loginIntervalDays: 365,
    fullRulesMarkdown: [
      "## Seeding",
      "",
      "- Seed each torrent for 36 hours or to 1:1, within a week of finishing it",
      "- NHL and MLB: seed to ratio 2.00 or for 150 hours",
      "- A torrent under 24 hours old with fewer than 15 seeders must be seeded for 24 hours straight",
      "",
      "## Ratio",
      "",
      "- Keep an overall ratio of at least 0.90",
      "- Below 0.40 brings warnings once 20 GB is downloaded; the third disables the account",
      "",
      "## Inactivity",
      "",
      "- Log in or seed at least once a year",
    ],
  },

  // ── Status ──────────────────────────────────────────────────────────
  warning: true,
  warningNote: "Unverified. Not tested against a live account.",

  // ── Flags ───────────────────────────────────────────────────────────
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
