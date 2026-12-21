// src/data/trackers/amigosshareclub.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const amigosshareclub: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "amigosshareclub",
  name: "Amigos Share Club",
  abbreviation: "ASC",
  url: "https://amigos-share.club",
  description:
    "Brazilian general private tracker, in Portuguese: films and series, games, books, comics and manga, software, courses and adult content.",

  // ── Platform & API ──────────────────────────────────────────────────
  // Not UNIT3D: the site's own code serves UNIT3D's /api/user response.
  platform: "unit3d",
  // The key is read from the Authorization header only, never from ?api_token=.
  unit3dAuthStyle: "bearer",
  apiPath: "/api/user",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "General / Brazilian",
  contentCategories: [
    "Movies",
    "TV",
    "Anime",
    "Games",
    "Apps",
    "Books",
    "Audiobooks",
    "Comics",
    "Manga",
    "Education",
    "XXX",
  ],
  language: "Portuguese",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#347ab6",
  logo: "/tracker-logos/amigosshareclub_logo.svg",
  bonusName: "ASC Coins",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["amigos-share.club"],

  // ── Community ───────────────────────────────────────────────────────
  userClasses: [
    { name: "Recruta", requirements: "Entry class" },
    {
      name: "Soldado",
      requirements: "Upload ≥ 500 GiB, age ≥ 1 month, avg seed time ≥ 3 days, ratio ≥ 1.0",
    },
    {
      name: "Cabo",
      requirements: "Upload ≥ 2 TiB, age ≥ 3 months, avg seed time ≥ 7 days, ratio ≥ 1.0",
    },
    {
      name: "Sargento",
      requirements: "Upload ≥ 5 TiB, age ≥ 6 months, avg seed time ≥ 10 days, ratio ≥ 1.0",
    },
    {
      name: "Tenente",
      requirements: "Upload ≥ 10 TiB, age ≥ 9 months, avg seed time ≥ 15 days, ratio ≥ 1.0",
    },
    {
      name: "Capitão",
      requirements: "Upload ≥ 25 TiB, age ≥ 1 year, avg seed time ≥ 20 days, ratio ≥ 1.0",
    },
    {
      name: "Coronel",
      requirements: "Upload ≥ 50 TiB, age ≥ 18 months, avg seed time ≥ 30 days, ratio ≥ 1.0",
    },
    {
      name: "General",
      requirements: "Upload ≥ 100 TiB, age ≥ 2 years, avg seed time ≥ 45 days, ratio ≥ 1.0",
    },
    {
      name: "Sentinela",
      requirements: "Seeding ≥ 10 TiB at once, ratio ≥ 1.0. Shown instead of the ladder class",
      outsideLadder: "above",
    },
    {
      name: "Minhoca",
      requirements: "A hit-and-run left open for 30 days. No new downloads for 30 days",
      outsideLadder: "below",
    },
  ],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  rules: {
    minimumRatio: 1,
    seedTimeHours: 72,
    // "Seed for 72 hours or up to ratio 1 on the torrent, whichever comes first."
    satisfactionMode: "any",
    loginIntervalDays: 90,
  },

  // ── Status ──────────────────────────────────────────────────────────
  warning: false,
  warningNote: "",

  // ── Flags ───────────────────────────────────────────────────────────
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
