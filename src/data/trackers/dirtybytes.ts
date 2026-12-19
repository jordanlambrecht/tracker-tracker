// src/data/trackers/dirtybytes.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const dirtybytes: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "dirtybytes",
  name: "DirtyBytes",
  abbreviation: "",
  url: "https://dirtybytes.net",
  description:
    "Adult tracker for scenes, movies, photo sets and packs. Sister site of DigitalCore.Club on the same site software. 18+ only.",

  // ── Platform & API ──────────────────────────────────────────────────
  // Same /api/v1/status shape and uid/pass session cookies as DigitalCore.
  platform: "digitalcore",
  apiPath: "/api/v1/status",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "Adult",
  contentCategories: ["XXX"],
  language: "English",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#df8e9f",
  logo: "/tracker-logos/dirtybytes_logo.svg",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["dirtybytes.net"],

  // ── Community ───────────────────────────────────────────────────────
  // From the FAQ, "What are the promotion requirements?". All requirements
  // of a rank must be met.
  userClasses: [
    { name: "Peeker", requirements: "Starting class" },
    {
      name: "Flirt",
      requirements: "Upload ≥ 50 GiB, ratio ≥ 1.05, member > 14 days. Normal member benefits",
    },
    {
      name: "Tease",
      requirements:
        "Upload ≥ 300 GiB, ratio ≥ 1.10, member > 105 days. Toplists, extended stats, stored IP logs cleared",
    },
    {
      name: "Heartbreaker",
      requirements: "Upload ≥ 1,200 GiB, ratio ≥ 1.10, member > 210 days. Extra invites and request slots",
    },
    {
      name: "Afterdark Elite",
      requirements: "Upload ≥ 5,000 GiB, ratio ≥ 20.00, member > 500 days. Extra invites and request slots",
    },
    {
      name: "Afterdark Legend",
      requirements:
        "Upload ≥ 20,000 GiB, ratio ≥ 20.00, member > 730 days. Extra invites and request slots",
    },
    { name: "Uploader", requirements: "Special class, assigned by staff", outsideLadder: "above" },
    { name: "Titan", requirements: "Special class, assigned by staff", outsideLadder: "above" },
    { name: "VIP", requirements: "Special class, assigned by staff", outsideLadder: "above" },
  ],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  rules: {
    minimumRatio: 0.5,
    // /rules: "Normal downloads must reach a torrent ratio of 1:1 OR
    // accumulate at least 5 days of seeding." The 1:1 is per torrent while
    // minimumRatio is the account figure, so satisfactionMode stays unset.
    seedTimeHours: 120,
    // The rules and FAQ state no login interval.
    loginIntervalDays: 0,
    // FAQ: "A completed download can become a full HnR once more than ten
    // days have passed since its recorded completion and its requirement
    // remains unmet."
    fulfillmentPeriodHours: 240,
    fullRulesMarkdown: [
      "## Seeding / Hit & Run",
      "",
      "- Normal downloads: seed to a 1:1 ratio on the torrent OR 120 hours (5 days) of recorded seeding time",
      "- Your own uploads must be seeded for at least 10 days",
      "- Seeding time adds up across sessions; time while stopped or unable to announce does not count",
      "- HnR applies once more than 10% of the torrent's total size has been downloaded",
      "- Pre-HnR: a qualifying download that stopped sharing for over an hour without meeting either requirement",
      "- A completed download becomes a full HnR more than 10 days after completion if the requirement is still unmet",
      "- Pre-HnR and HnR can be bought off with bonus points or upload credit",
      "- More than five unresolved HnRs can trigger a 7-day warning, then a download restriction",
      "- Freeleech and leech bonus do not remove seeding obligations",
      "",
      "## Ratio",
      "",
      "- Required ratio: 0.5",
      "- Below it → 5 days of ratio watch, then leeching privileges revoked until the ratio recovers",
      "",
      "## Leech Bonus",
      "",
      "- Each 10 GiB of average seeded size over the last 7 days gives about 1%, capped at 100%",
      "- Reduces counted download only; upload counts normally",
      "",
      "## General",
      "",
      "- Adults only (18+). Everyone depicted must be an adult and content must be consensual",
      "- One personal account per person. No sharing, selling or trading accounts or invites",
      "- Do not share torrent files or use debrid or rehosting services",
      "- No public trackers, DHT or PEX on DirtyBytes torrents. Cross-seeding is allowed",
      "- No RAR archives in uploads",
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
  // From /statistics (snapshot of 2026-12-18 21:00): users, active users and
  // total shared. It shows torrents only per category, so no total here.
  stats: {
    userCount: 6018,
    activeUsers: 875,
    seedSize: "369.68 TiB",
    statsUpdatedAt: "2026-12-18",
  },
}
