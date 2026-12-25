// src/data/trackers/capybarabr.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const capybarabr: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "capybarabr",
  name: "CapybaraBR",
  abbreviation: "CBR",
  url: "https://capybarabr.com",
  description:
    "Brazilian general tracker covering movies, TV, anime, books, courses, games, apps and sports. UNIT3D. Portuguese-language community with no hit and run rule.",

  // ── Platform & API ──────────────────────────────────────────────────
  platform: "unit3d",
  unit3dAuthStyle: "bearer",
  apiPath: "/api/user",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "General",
  contentCategories: [
    "Movies",
    "TV",
    "Anime",
    "Books",
    "Education",
    "Games",
    "Apps",
    "Comics",
    "Manga",
    "Sports",
  ],
  language: "Portuguese",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#feb100",
  logo: "/tracker-logos/capybarabr_logo.png",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["capybarabr.com"],

  // ── Community ───────────────────────────────────────────────────────
  // From /stats/groups/requirements.
  userClasses: [
    { name: "Banned", requirements: "Banned account", outsideLadder: "below" },
    { name: "Pruned", requirements: "Pruned account", outsideLadder: "below" },
    { name: "Disabled", requirements: "Disabled account", outsideLadder: "below" },
    { name: "Validating", requirements: "Account not validated yet", outsideLadder: "below" },
    { name: "Morcego", requirements: "No download slots", outsideLadder: "below" },
    { name: "Lesma", requirements: "No download slots", outsideLadder: "below" },
    { name: "Capivarinha", requirements: "Ratio ≥ 1.00. 5 download slots" },
    {
      name: "Arara",
      requirements:
        "Upload ≥ 1 TiB, ratio ≥ 1.00, age ≥ 1 month, avg seedtime ≥ 3 days. 25 download slots, can send invites",
    },
    {
      name: "Mico-Leao",
      requirements:
        "Upload ≥ 5 TiB, ratio ≥ 1.00, age ≥ 3 months, avg seedtime ≥ 1 week. 25 download slots, can send invites",
    },
    {
      name: "Onça",
      requirements:
        "Upload ≥ 25 TiB, ratio ≥ 1.00, age ≥ 6 months, avg seedtime ≥ 20 days. 25 download slots, can send invites",
    },
    {
      name: "Tatu",
      requirements:
        "Upload ≥ 50 TiB, ratio ≥ 1.00, age ≥ 9 months, avg seedtime ≥ 1 month. 25 download slots, can send invites",
    },
    {
      name: "Caramelo",
      requirements:
        "Upload ≥ 70 TiB, ratio ≥ 1.00, age ≥ 12 months, avg seedtime ≥ 2 months. 30 download slots, can send invites",
    },
    {
      name: "Lobo-Guara",
      requirements:
        "Upload ≥ 100 TiB, ratio ≥ 1.00, age ≥ 1 year 5 months 25 days, avg seedtime ≥ 3 months. 30 download slots, double upload, can send invites",
    },
    {
      name: "Capivara-Master",
      requirements:
        "Upload ≥ 200 TiB, ratio ≥ 1.00, age ≥ 1 year 11 months 25 days, avg seedtime ≥ 6 months. 50 download slots, double upload, can send invites",
    },
    {
      name: "Tartaruga",
      requirements:
        "Ratio ≥ 1.00, age ≥ 3 months, seed size ≥ 20 TiB. Unlimited download slots, freeleech, double upload, can send invites",
    },
    { name: "Internal", requirements: "Staff assigned", outsideLadder: "above" },
    { name: "Uploader", requirements: "Staff assigned", outsideLadder: "above" },
    { name: "Trustee", requirements: "Staff assigned", outsideLadder: "above" },
    { name: "Designer", requirements: "Staff assigned", outsideLadder: "above" },
    { name: "Editor", requirements: "Staff", outsideLadder: "above" },
    { name: "Torrent Moderator", requirements: "Staff", outsideLadder: "above" },
  ],
  releaseGroups: [],
  // From /wikis/28 (Grupos de lançamento banidos)
  bannedGroups: [
    "4K4U",
    "afm72",
    "Alcaide_Kira",
    "AROMA",
    "ASM",
    "Bandi",
    "BiTOR",
    "BLUDV",
    "Bluespots",
    "BOLS",
    "CaNNIBal",
    "Comando",
    "d3g",
    "DepraveD",
    "Emmid",
    "EMBER",
    "FGT",
    "FreetheFish",
    "G4R4Nh40",
    "Garshasp",
    "Ghost",
    "Grym",
    "GuyZo",
    "HDS",
    "Hi10",
    "HiQVE",
    "Hiro360",
    "ImE",
    "ION10",
    "iVy",
    "Judas",
    "LAMA",
    "Langbard",
    "Lapumia",
    "LION",
    "MeGusta",
    "Memoriadatv",
    "MONOLITH",
    "MRCS",
    "NaNi",
    "Natty",
    "nikt0",
    "OEPlus",
    "OFT",
    "OsC",
    "Panda",
    "PANDEMONiUM",
    "PHOCiS",
    "PiRaTeS",
    "PYC",
    "QxR",
    "r00t",
    "Ralphy",
    "RARBG",
    "RetroPeeps",
    "RZeroX",
    "S74Ll10n",
    "SAMPA",
    "Sicario",
    "SiCFoI",
    "Silence",
    "SkipTT",
    "SM737",
    "SPDVD",
    "STUTTERSHIT",
    "SWTYBLZ",
    "t3nzin",
    "TAoE",
    "TEKNO3D",
    "Telly",
    "TGx",
    "Tigole",
    "TSP",
    "TSPxL",
    "TWA",
    "UnKn0wn",
    "VXT",
    "Vyndros",
    "Will1869",
    "x0r",
    "YIFY",
    "YTS",
    "YTS.MX",
  ],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  rules: {
    // /pages/1: "É obrigatório manter um ratio global igual ou superior a 1.0."
    minimumRatio: 1.0,
    // /wikis/31: "Sem hit-run."
    seedTimeHours: 0,
    // /wikis/21: 90 days without a login makes the account inactive.
    loginIntervalDays: 90,
    fullRulesMarkdown: [
      "## Ratio & seeding",
      "",
      "- Keep an overall ratio of at least 1.0; below it you can lose download privileges and, if it persists, the account",
      "- No hit and run rule",
      "- Check for other active seeders before you remove a torrent",
      "- Seed your own uploads for at least 24 hours, and until 3 other seeders have finished",
      "",
      "## Freeleech",
      "",
      "- Always: torrents over 6 GB, internal releases and courses",
      "- TV for 1 week after upload, movies for 48 hours",
      "",
      "## Account",
      "",
      "- One account per person, for life",
      "- 90 days without logging in makes the account inactive",
      "- VPNs are fine once registered, but not while signing up",
      "- Selling, buying or trading invites is forbidden, and you answer for the people you invite",
      "- Sharing .torrent files is a ban",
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
  // From /stats on 2026-12-25: users (all), active users (all), total
  // torrents and total size.
  stats: {
    userCount: 6750,
    activeUsers: 4621,
    torrentCount: 77106,
    seedSize: "878.37 TiB",
    statsUpdatedAt: "2026-12-25",
  },
}
