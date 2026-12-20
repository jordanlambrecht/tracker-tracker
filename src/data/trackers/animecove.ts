// src/data/trackers/animecove.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const animecove: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "animecove",
  name: "AnimeCove",
  abbreviation: "AC",
  url: "https://animecove.moe",
  description:
    "Anime tracker for series, movies, OVAs, ONAs and specials. Keeps group releases untouched for cross-seeding. UNIT3D. Launched 2026.",

  // ── Platform & API ──────────────────────────────────────────────────
  platform: "unit3d",
  apiPath: "/api/user",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "Anime",
  contentCategories: ["Anime"],
  language: "English",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#fbc473",
  logo: "/tracker-logos/animecove_logo.png",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["animecove.moe"],

  // ── Community ───────────────────────────────────────────────────────
  // From /stats/groups/requirements. The upload road and the seeding road
  // run side by side, interleaved here by account age, as in darkpeers.ts.
  userClasses: [
    {
      name: "Parked",
      requirements: "Paused account. No download slots, immune to automated HnR warnings",
      outsideLadder: "below",
    },
    {
      name: "Leech",
      requirements: "Ratio below 0.6. No download slots",
      outsideLadder: "below",
    },
    { name: "User", requirements: "Ratio ≥ 0.60. 5 download slots" },
    {
      name: "PowerUser",
      requirements: "Upload ≥ 1 TiB, ratio ≥ 0.60, age ≥ 1 month, 5+ uploads. 8 download slots",
    },
    {
      name: "Seedling",
      requirements:
        "Ratio ≥ 0.60, age ≥ 1 month, avg seedtime ≥ 1 month, seed size ≥ 1 TiB. 8 download slots",
    },
    {
      name: "SuperUser",
      requirements: "Upload ≥ 5 TiB, ratio ≥ 0.80, age ≥ 2 months, 15+ uploads. 15 download slots",
    },
    {
      name: "Seeder",
      requirements:
        "Ratio ≥ 0.80, age ≥ 2 months, avg seedtime ≥ 2 months, seed size ≥ 3 TiB. 15 download slots",
    },
    {
      name: "ExtremeUser",
      requirements:
        "Upload ≥ 20 TiB, ratio ≥ 0.80, age ≥ 3 months, 30+ uploads. 25 download slots, invites, torrent moderation bypass",
    },
    {
      name: "Super Seeder",
      requirements:
        "Ratio ≥ 0.80, age ≥ 3 months, avg seedtime ≥ 3 months, seed size ≥ 6 TiB. 25 download slots, invites, torrent moderation bypass",
    },
    {
      name: "InsaneUser",
      requirements:
        "Upload ≥ 50 TiB, ratio ≥ 1.00, age ≥ 6 months, 60+ uploads. 50 download slots, invites, freeleech, torrent moderation bypass",
    },
    {
      name: "Archivist",
      requirements:
        "Ratio ≥ 1.00, age ≥ 6 months, avg seedtime ≥ 2 months, seed size ≥ 10 TiB. 50 download slots, invites, freeleech, torrent moderation bypass",
    },
    {
      name: "Veteran",
      requirements:
        "Upload ≥ 100 TiB, ratio ≥ 1.00, age ≥ 1 year, avg seedtime ≥ 6 months, seed size ≥ 20 TiB, 100+ uploads. Unlimited download slots, freeleech, immune to automated HnR warnings",
    },
    {
      name: "Junior Uploader",
      requirements: "Aspiring uploaders. 25 download slots, freeleech",
      outsideLadder: "above",
    },
    {
      name: "Uploader",
      requirements:
        "Trusted high quality uploaders. 50 download slots, freeleech, immune to automated HnR warnings",
      outsideLadder: "above",
    },
    {
      name: "Trustee",
      requirements:
        "Trusted users from the community. 50 download slots, freeleech, immune to automated HnR warnings",
      outsideLadder: "above",
    },
    {
      name: "Internal",
      requirements:
        "Internal uploaders. Unlimited download slots, freeleech, immune to automated HnR warnings",
      outsideLadder: "above",
    },
  ],
  releaseGroups: [],
  // From /pages/banned-release-groups
  bannedGroups: [
    "4K4U",
    "AROMA",
    "aXXo",
    "BONE",
    "BRrip",
    "CK4",
    "CM8",
    "core",
    "CrEwSaDe",
    "d3g",
    "DNL",
    "EMBER",
    "EVO",
    "FaNGDiNG0",
    "FGT",
    "FooKaS",
    "FRDS",
    "FROZEN",
    "GalaxyRG",
    "Grym",
    "GrymLegacy",
    "HD2DVD",
    "HDTime",
    "ION10",
    "Judas",
    "LAMA",
    "Leffe",
    "LycanHD",
    "MeGusta",
    "MezRips",
    "mHD",
    "msd",
    "NeXus",
    "NhaNc3",
    "nHD",
    "nikt0",
    "nSD",
    "OFT",
    "OsC",
    "PRODJi",
    "ProRes",
    "PYC",
    "QxR",
    "RARBG",
    "RCDiVX",
    "RDN",
    "SAMPA",
    "SANTi",
    "Sicario",
    "Silence",
    "SM737",
    "STUTTERSHIT",
    "Tigole",
    "TSP",
    "TSPxL",
    "UTR",
    "ViSION",
    "WAF",
    "Will1869",
    "x0r",
    "YIFY",
    "YTS",
    "ZMNT",
  ],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  rules: {
    minimumRatio: 0.6,
    // /pages/rules: "Every torrent must be seeded for 48 hours (2 days) after
    // it reaches 100%." No ratio alternative is offered.
    seedTimeHours: 48,
    // "Log in at least once every 90 days." Seeding does not count.
    loginIntervalDays: 90,
    hnrBanLimit: 3,
    fullRulesMarkdown: [
      "## Seeding / Hit & Run",
      "",
      "- Every torrent must be seeded for 48 hours (2 days) after it reaches 100%",
      "- Stop below 30% downloaded and nothing counts against you; at 30% or more you must finish and seed",
      "- Missing the requirement gives a pre-warning first",
      "- Still not seeding 3 days after the warning → hit-and-run (HNR)",
      "- 3 HNRs → download rights lost until they are seeded off",
      "- HNRs cannot be removed once issued; report server or hardware failure to staff beforehand",
      "",
      "## Ratio",
      "",
      "- Keep your ratio above 0.6, or download rights are removed automatically",
      "",
      "## Account Activity",
      "",
      "- New members must upload, download or cross-seed within their first 30 days",
      "- Log in at least once every 90 days. Seeding does not count as activity",
      "",
      "## General",
      "",
      "- One account per person forever, one per household",
      "- English only on the site",
      "- Do not share .torrent files or upload them elsewhere",
      "- Seedboxes are allowed; proxies are discouraged",
      "- Invites cannot be sold, traded or offered publicly",
      "",
      "## Uploading",
      "",
      "- Anime only. Full-series packs with multiple seasons are not permitted",
      "- Original releases must stay untouched: no re-encoding, remuxing, renaming or retagging",
      "- No banned release groups",
    ],
  },

  // ── Status ──────────────────────────────────────────────────────────
  warning: false,
  warningNote: "",

  // ── Flags ───────────────────────────────────────────────────────────
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",

  // ── Stats ───────────────────────────────────────────────────────────
  // From /stats on 2026-12-19: users (all), active users (all), total
  // torrents and seed size.
  stats: {
    userCount: 67,
    activeUsers: 64,
    torrentCount: 307,
    seedSize: "16.95 TiB",
    statsUpdatedAt: "2026-12-19",
  },
}
