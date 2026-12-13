// src/data/trackers/crumbs.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const crumbs: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "crumbs",
  name: "Crumbs",
  abbreviation: "",
  url: "https://crumbs.wtf",
  description:
    "Private music tracker on the Gazelle/Orpheus codebase, with strict quality standards and bonus points for long seeding.",

  // ── Platform & API ──────────────────────────────────────────────────
  platform: "gazelle",
  // Crumbs' API guide: `Authorization: token <key>`. Bare legacy tokens still work.
  gazelleAuthStyle: "token",
  gazelleEnrich: true,
  apiPath: "/ajax.php",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "Music",
  contentCategories: ["Music"],
  language: "English",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#a16207",
  logo: "",
  bonusName: "Bonus Points",   // the site's own name for them

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["crumbs.wtf"],

  // ── Community ───────────────────────────────────────────────────────
  // The class ladder lives on the site's wiki and is not in its public API guide.
  userClasses: [],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  // The required-ratio table runs from 0.00 (0-5 GiB) to 0.60 (100+ GiB, and
  // 60+ GiB once seeded), so the account-level figure for the ratio-danger
  // alert is 0.60. No inactivity rule. api_docs: the hit-and-run obligation is
  // the site's "existing 336-hour policy constant" (14 days).
  rules: {
    minimumRatio: 0.6,
    seedTimeHours: 336,
    loginIntervalDays: 0,
  },

  // ── Status ──────────────────────────────────────────────────────────
  warning: false,
  warningNote: "",

  // ── Flags ───────────────────────────────────────────────────────────
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
