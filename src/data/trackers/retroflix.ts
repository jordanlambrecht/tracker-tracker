// src/data/trackers/retroflix.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const retroflix: TrackerRegistryEntry = {
  slug: "retroflix",
  name: "RetroFlix",
  abbreviation: "RFX",
  url: "https://retroflix.club",
  // Description and categories from Prowlarr's RetroFlix.cs definition.
  description: "Private tracker for classic movies, TV and general releases.",

  platform: "speedapp",
  apiPath: "/api/me",

  specialty: "Classic Movies / TV",
  contentCategories: ["Movies", "TV", "Music", "Sports", "Books"],
  language: "English",

  color: "#daa520",
  logo: "/tracker-logos/retroflix_logo.png",

  trackerHubSlug: "",
  statusPageUrl: "",

  // The class ladder is only published to members, so none is recorded.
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
