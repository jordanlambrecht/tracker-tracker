// src/data/trackers/ilovetorzz.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const ilovetorzz: TrackerRegistryEntry = {
  slug: "ilovetorzz",
  name: "ILoveTorzz",
  abbreviation: "ILT",
  url: "https://ilovetorzz.net",
  description: "Small general TorrentTrader tracker.",
  platform: "torrenttrader",
  apiPath: "/account.php",
  specialty: "General",
  contentCategories: ["Movies", "TV"],
  language: "English",
  color: "#e2457a",
  trackerHubSlug: "",
  statusPageUrl: "",
  userClasses: [],
  releaseGroups: [],
  notableMembers: [],
  rules: {
    minimumRatio: 1,
    seedTimeHours: 72,
    loginIntervalDays: 0,
  },
  warning: true,
  warningNote: "Ratio at least 1.00. H&R: 1:1 or 3 days.",
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
