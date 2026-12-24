// src/data/trackers/sapibr.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const sapibr: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "sapibr",
  name: "SAPIbr",
  abbreviation: "",
  url: "https://sapibr.com",
  description:
    "Brazilian private tracker for courses, e-books, magazines, audiobooks and comics, formerly Toca Share. UNIT3D. Portuguese-language community.",

  // ── Platform & API ──────────────────────────────────────────────────
  platform: "unit3d",
  unit3dAuthStyle: "bearer",
  apiPath: "/api/user",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "Courses & E-books",
  contentCategories: ["Education", "Books", "Audiobooks", "Comics", "Manga"],
  language: "Portuguese",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#22c55e",
  logo: "/tracker-logos/sapibr_logo.png",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  previousHosts: ["tocashare.com", "tocashare.biz"],

  // ── Community ───────────────────────────────────────────────────────
  // From /stats/groups/requirements. A member who stops meeting a class's
  // requirements can drop back.
  userClasses: [
    { name: "Expulso", requirements: "Banned", outsideLadder: "below" },
    { name: "Removido", requirements: "Account removed", outsideLadder: "below" },
    {
      name: "Suspenso",
      requirements: "Suspended, for example after 30 days without a login",
      outsideLadder: "below",
    },
    { name: "Aguardando e-mail", requirements: "E-mail not confirmed", outsideLadder: "below" },
    { name: "Carrapato", requirements: "No download slots", outsideLadder: "below" },
    { name: "Ovinho", requirements: "Starting class. 3 download slots" },
    {
      name: "Girino",
      requirements: "Ratio ≥ 0.60, age ≥ 2 weeks, seed size ≥ 25 GiB. 4 download slots",
    },
    {
      name: "Rãzinha",
      requirements:
        "Ratio ≥ 0.80, age ≥ 1 month, avg seedtime ≥ 3 days, seed size ≥ 100 GiB. 6 download slots",
    },
    {
      name: "Sapinho",
      requirements:
        "Ratio ≥ 1.00, age ≥ 2 months, avg seedtime ≥ 1 week, seed size ≥ 250 GiB, 1 upload. 8 download slots",
    },
    {
      name: "Sapo Cantor",
      requirements:
        "Ratio ≥ 1.00, age ≥ 4 months, avg seedtime ≥ 15 days, seed size ≥ 500 GiB, 5 uploads. 10 download slots, can send invites, immune to HnR warnings",
    },
    {
      name: "Sapo Guardião",
      requirements:
        "Ratio ≥ 1.00, age ≥ 6 months, avg seedtime ≥ 1 month, seed size ≥ 1 TiB, 15 uploads. 14 download slots, can send invites, immune to HnR warnings",
    },
    {
      name: "Sapo Mestre",
      requirements:
        "Ratio ≥ 1.00, age ≥ 9 months, avg seedtime ≥ 1.5 months, seed size ≥ 2 TiB, 30 uploads. 20 download slots, can send invites, immune to HnR warnings",
    },
    {
      name: "Rei Sapão",
      requirements:
        "Ratio ≥ 1.00, age ≥ 1 year, avg seedtime ≥ 2 months, seed size ≥ 4 TiB, 60 uploads. 30 download slots, freeleech, double upload, can send invites, immune to HnR warnings",
    },
    {
      name: "Sapo Branco",
      requirements: "1,000 approved course uploads",
      outsideLadder: "above",
    },
    {
      name: "Lançador",
      requirements: "Official uploader. At least 10 uploads a month",
      outsideLadder: "above",
    },
    { name: "Designer", requirements: "Handles the site's design", outsideLadder: "above" },
    { name: "Equipe Interna", requirements: "Internal release team", outsideLadder: "above" },
  ],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  // /pages/9, sections 3.1 and 1.18. The rules set no minimum ratio, only the
  // ratios each class asks for.
  rules: {
    minimumRatio: 0,
    seedTimeHours: 72,
    loginIntervalDays: 30,
    fullRulesMarkdown: [
      "## Hit & run",
      "",
      "- Seed every torrent for at least 3 days",
      "- Not doing so brings warnings, and repeated warnings can end in a ban",
      "",
      "## Account",
      "",
      "- One account per person, for life; extra or shared accounts are banned",
      "- 30 days without logging in suspends the account; only staff on IRC can reactivate it",
      "- VPNs and proxies are forbidden, and accounts using them are blocked automatically",
      "- Two-factor login must have been on for 24 hours before you can send an invite",
      "- Invites and bonus points may not be sold or traded",
      "",
      "## Torrents",
      "",
      "- Do not add other trackers to the site's torrents",
      "- An upload with no seed 24 hours after it is sent is deleted",
      "- Selling the content is an immediate ban",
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
  // From /stats on 2026-12-24.
  stats: {
    userCount: 6795,
    torrentCount: 11616,
    seedSize: "105.4 TiB",
    statsUpdatedAt: "2026-12-24",
  },
}
