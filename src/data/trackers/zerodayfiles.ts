// src/data/trackers/zerodayfiles.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const zerodayfiles: TrackerRegistryEntry = {
  slug: "zerodayfiles",
  name: "0DayFiles",
  abbreviation: "0DF",
  url: "https://0dayfiles.net",
  description: "0day and general tracker on UNIT3D.",
  platform: "unit3d",
  apiPath: "/api/user",
  specialty: "General",
  // Categories from Prowlarr's 0dayfiles-api.yml definition.
  contentCategories: ["Movies", "TV", "Music", "Games", "Apps", "Anime", "Books", "Audiobooks", "Documentaries", "Education", "XXX"],
  language: "English",
  color: "#e0a030",
  logo: "",
  trackerHubSlug: "",
  statusPageUrl: "",
  userClasses: [],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],
  // No public rules page could be read for this entry, so no rule is recorded.
  rules: {
    minimumRatio: 0,
    seedTimeHours: 0,
    loginIntervalDays: 0,
  },
  warning: false,
  warningNote: "",
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
