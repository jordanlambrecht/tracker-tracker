// src/data/trackers/executeorder66.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const executeorder66: TrackerRegistryEntry = {
  slug: "executeorder66",
  name: "ExecuteOrder66",
  abbreviation: "EO66",
  url: "https://executeorder66.info",
  description: "General TorrentTrader tracker.",
  platform: "torrenttrader",
  apiPath: "/account.php",
  specialty: "General",
  contentCategories: ["Movies", "TV"],
  language: "English",
  color: "#cc0000",
  trackerHubSlug: "",
  statusPageUrl: "",
  userClasses: [],
  releaseGroups: [],
  notableMembers: [],
  rules: {
    minimumRatio: 0,
    seedTimeHours: 0,
    loginIntervalDays: 0,
  },
  warning: true,
  warningNote: "Rules not recorded yet.",
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
