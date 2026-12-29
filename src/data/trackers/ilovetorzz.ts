// src/data/trackers/ilovetorzz.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const ilovetorzz: TrackerRegistryEntry = {
  slug: "ilovetorzz",
  name: "ILoveTorzz",
  abbreviation: "ILT",
  url: "https://ilovetorzz.net",
  // The front page is the default nginx page.
  homeUrl: "https://ilovetorzz.net/lounge-shoutbox.php#bottom",
  description: "General tracker on TorrentTrader.",
  platform: "torrenttrader",
  apiPath: "/account.php",
  specialty: "General",
  // faq.php covers movie releases (CAM/TS/TC/SCR). No public page lists the
  // other categories.
  contentCategories: ["Movies"],
  language: "English",
  color: "#e2457a",
  logo: "",
  trackerHubSlug: "",
  statusPageUrl: "",
  userClasses: [],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],
  // ilovetorzz.net/rules.php: "Keep your overall ratio at or above 1.00 at all
  // times!" No public page states a seed time or an inactivity limit.
  rules: {
    minimumRatio: 1,
    seedTimeHours: 0,
    loginIntervalDays: 0,
  },
  warning: false,
  warningNote: "",
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
