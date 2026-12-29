// src/data/trackers/speedapp.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const speedapp: TrackerRegistryEntry = {
  slug: "speedapp",
  name: "SpeedApp",
  abbreviation: "SP",
  url: "https://speedapp.io",
  // Description and categories from Prowlarr's SpeedApp.cs definition.
  description: "Romanian private tracker for movies, TV and general releases.",

  platform: "speedapp",
  apiPath: "/api/me",
  // Only a personal token (Settings > API tokens) with the "Read basic profile
  // info" (profile.basic) scope reaches /api/me. A token from the older
  // /api/login flow only reaches the torrent endpoints and gets a 403.
  tokenPlaceholder: "Personal API token (Settings > API tokens) with Read basic profile info",

  specialty: "General",
  contentCategories: [
    "Movies",
    "TV",
    "Music",
    "Games",
    "Apps",
    "Anime",
    "Books",
    "Sports",
    "Documentaries",
    "Tutorials",
    "XXX",
  ],
  language: "Romanian",

  color: "#f7c60a",
  logo: "/tracker-logos/speedapp_logo.png",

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
