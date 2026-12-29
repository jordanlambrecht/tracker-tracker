// src/data/trackers/executeorder66.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const executeorder66: TrackerRegistryEntry = {
  slug: "executeorder66",
  name: "ExecuteOrder66",
  abbreviation: "EO66",
  url: "https://executeorder66.info",
  description: "Movies, TV and general tracker on TorrentTrader.",
  platform: "torrenttrader",
  apiPath: "/account.php",
  specialty: "General",
  // Categories from Prowlarr's order66.yml definition.
  contentCategories: ["Movies", "TV", "Music", "Games", "Apps"],
  language: "English",
  color: "#cc0000",
  logo: "",
  trackerHubSlug: "",
  statusPageUrl: "",
  userClasses: [],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],
  // executeorder66.info/rules.php: "Keep your overall ratio at or above 0.5 at
  // all times!" No public page states a seed time or an inactivity limit.
  rules: {
    minimumRatio: 0.5,
    seedTimeHours: 0,
    loginIntervalDays: 0,
  },
  warning: false,
  warningNote: "",
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
