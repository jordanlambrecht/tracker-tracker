// src/data/trackers/hdspace.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const hdspace: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "hdspace",
  name: "HD-Space",
  abbreviation: "HDS",
  url: "https://hd-space.org",
  description:
    "HD movie and TV tracker on a customised xbtit codebase. It has no API and sits behind a Cloudflare challenge, so stats are read from the user panel with your browser's cookies.",

  // ── Platform & API ──────────────────────────────────────────────────
  platform: "hdspace",
  apiPath: "/index.php?page=usercp",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "HD Movies & TV",
  contentCategories: ["Movies", "TV", "Music", "Apps"],
  language: "English",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#1e6fb8",
  logo: "/tracker-logos/hdspace_logo.png",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["hd-space.pw"],

  // ── Community ───────────────────────────────────────────────────────
  // From the site's FAQ, which gives upload and ratio figures for the three
  // automatic promotions and for Elite Uploader.
  userClasses: [
    {
      name: "Leecher",
      requirements:
        "Ratio below 0.40 with over 20 GB downloaded, after a two-week warning. View only",
      outsideLadder: "below",
    },
    { name: "Members", requirements: "Default class for new members" },
    {
      name: "HD Spacer",
      requirements: "100 GB up, ratio ≥ 1.05. Demoted if ratio drops below 0.95",
    },
    {
      name: "HD Astronaut",
      requirements: "500 GB up, ratio ≥ 2.25. Demoted if ratio drops below 2.05",
      perks: [{ type: "custom", label: "Requests page" }],
    },
    { name: "HD Alien", requirements: "2 TB up, ratio ≥ 4.25" },
    {
      name: "HD Internal",
      requirements: "Members who post their own releases",
      outsideLadder: "above",
    },
    {
      name: "V.I.P.",
      requirements: "Given on donation",
      perks: [
        { type: "hnr-immune", label: "Immune to the hit-and-run and low-ratio systems" },
        { type: "custom", label: "Immune to automatic demotion" },
      ],
      outsideLadder: "above",
    },
    {
      name: "Uploader",
      requirements: "Appointed by staff. Ask after 20 uploads",
      perks: [{ type: "upload", label: "Upload rights" }],
      outsideLadder: "above",
    },
    {
      name: "Elite Uploader",
      requirements: "100 uploads, 20 TB up, ratio ≥ 7",
      outsideLadder: "above",
    },
    { name: "Forum Moderator", requirements: "Appointed by staff", outsideLadder: "above" },
    { name: "Moderator", requirements: "Appointed by staff", outsideLadder: "above" },
    { name: "Administrator", requirements: "Staff", outsideLadder: "above" },
    { name: "Owner", requirements: "Staff", outsideLadder: "above" },
  ],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  // Rules page, last updated 2021-10-18: an overall ratio of 1.0 at all times
  // (rule 2) and every download seeded for 48 hours straight after it
  // completes (rule 5). Neither the rules nor the FAQ set a login interval.
  rules: {
    minimumRatio: 1.0,
    seedTimeHours: 48,
    loginIntervalDays: 0,
  },

  // ── Status ──────────────────────────────────────────────────────────
  warning: false,
  warningNote: "",

  // ── Flags ───────────────────────────────────────────────────────────
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "/index.php?page=usercp&uid={id}",
}
