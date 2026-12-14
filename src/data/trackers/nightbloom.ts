// src/data/trackers/nightbloom.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const nightbloom: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "nightbloom",
  name: "Nightbloom",
  abbreviation: "NBM",
  url: "https://nightbloom.cx",
  description:
    "General tracker for movies, TV, anime, music, games and software, opened in November 2026.",

  // ── Platform & API ──────────────────────────────────────────────────
  platform: "unit3d",
  apiPath: "/api/user",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "General",
  contentCategories: ["Movies", "TV", "Anime", "Music", "Games", "Apps"],
  language: "English",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#7cf5c4",
  logo: "/tracker-logos/nightbloom_logo.svg",
  bonusName: "Dew",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["nightbloom.cx"],

  // ── Community ───────────────────────────────────────────────────────
  // Two roads run side by side, an upload ladder and a seeding branch, and the
  // daily check gives the highest class a member qualifies for on either. The
  // site does not rank one road against the other, so the two are interleaved
  // here by the size each class asks for, as the DarkPeers entry does. Every
  // class above Sprout also needs a ratio of 0.40.
  userClasses: [
    {
      name: "Wilted",
      requirements: "Ratio below 0.40. No downloading, uploading or inviting until it recovers",
      outsideLadder: "below",
    },
    { name: "Sprout", requirements: "Where everyone starts" },
    { name: "Cutting", requirements: "Seeding ≥ 100 GiB" },
    { name: "Seedling", requirements: "Upload ≥ 250 GiB, age ≥ 14 days" },
    { name: "Rootling", requirements: "Seeding ≥ 500 GiB" },
    { name: "Bud", requirements: "Upload ≥ 1 TiB, age ≥ 30 days" },
    { name: "Shoot", requirements: "Seeding ≥ 1 TiB" },
    { name: "Sapling", requirements: "Upload ≥ 2 TiB, age ≥ 60 days" },
    { name: "Sapwood", requirements: "Seeding ≥ 2.5 TiB" },
    { name: "Bloom", requirements: "Upload ≥ 5 TiB, age ≥ 60 days" },
    {
      name: "Rootkeeper",
      requirements:
        "Seeding ≥ 5 TiB, avg seedtime ≥ 14 days, age ≥ 30 days. No hit-and-run warnings, trusted upload",
    },
    { name: "Tender", requirements: "Seeding ≥ 7 TiB. No hit-and-run warnings" },
    {
      name: "Seedkeeper",
      requirements:
        "Seeding ≥ 10 TiB, avg seedtime ≥ 60 days, age ≥ 90 days. Freeleech, no hit-and-run warnings, trusted upload",
    },
    { name: "Curator", requirements: "Seeding ≥ 15 TiB. Freeleech, no hit-and-run warnings" },
    { name: "Moonflower", requirements: "Upload ≥ 20 TiB, age ≥ 90 days" },
    {
      name: "Grandee",
      requirements: "Seeding ≥ 30 TiB. Freeleech, no hit-and-run warnings, trusted upload",
    },
    { name: "Night Queen", requirements: "Upload ≥ 50 TiB, age ≥ 180 days" },
    { name: "Crown", requirements: "Upload ≥ 75 TiB, age ≥ 1 year" },
    { name: "Evergreen", requirements: "Upload ≥ 100 TiB, age ≥ 1 year. Freeleech" },
    {
      name: "Monarch",
      requirements:
        "Upload ≥ 150 TiB, age ≥ 2 years. Freeleech, no hit-and-run warnings, trusted upload",
    },
    // Given by staff, never changed by the daily check
    {
      name: "Greenhouse",
      requirements: "Members of the site's own release groups",
      outsideLadder: "above",
    },
    {
      name: "Gardener",
      requirements: "Members staff trust to bring in releases",
      outsideLadder: "above",
    },
    {
      name: "Grove Keeper",
      requirements: "Long-standing members staff vouch for",
      outsideLadder: "above",
    },
    {
      name: "Botanist",
      requirements: "Staff who keep release pages right",
      outsideLadder: "above",
    },
    {
      name: "Groundskeeper",
      requirements: "Staff who look after the releases",
      outsideLadder: "above",
    },
    {
      name: "Warden",
      requirements: "Staff who approve uploads, answer reports and keep the forums in order",
      outsideLadder: "above",
    },
    {
      name: "Head Gardener",
      requirements: "Staff who also look after the site's settings",
      outsideLadder: "above",
    },
    {
      name: "Moonkeeper",
      requirements: "Keeps the site and its servers running",
      outsideLadder: "above",
    },
    { name: "Firefly", requirements: "The site's own helpers, not people", outsideLadder: "above" },
  ],
  releaseGroups: ["GRiMM", "OnlyWeb"],
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  rules: {
    minimumRatio: 0.4,
    seedTimeHours: 168,
    loginIntervalDays: 0,
    hnrBanLimit: 3,
    fullRulesMarkdown: [
      "## Ratio",
      "- Keep a ratio of 0.40 or better. Below it the account is moved to Wilted and cannot download, upload or invite until it recovers",
      "",
      "## Seeding",
      "- Seed every download for 7 days in total once more than a tenth of it has been taken. The time is cumulative, and freeleech downloads count",
      "- 1 day not seeding brings a reminder, 3 days a warning for that torrent",
      "- 3 active warnings switch downloading off",
      "- A warning ends when the 7 days are finished, or stops counting after 14 days",
      "",
      "## Account",
      "- One account per person for life. No sharing, lending or selling",
      "- VPNs and seedboxes are allowed. No shared boxes, public proxies or free VPNs",
      "- Automation is welcome through RSS and the API, within their limits",
    ],
  },

  // ── Status ──────────────────────────────────────────────────────────
  warning: false,
  warningNote: "",

  // ── Flags ───────────────────────────────────────────────────────────
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
