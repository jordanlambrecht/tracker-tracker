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
  // Index is the class id /api/me sends. The names are in the translations the
  // public login page loads.
  speedappClassNames: [
    "Peasant",
    "User",
    "Power User",
    "Elite User",
    "Xtreme User",
    "Super User",
    "Legend User",
    "VIP",
    "Legend VIP",
    "Hyper Seeder",
    "Hall of Fame",
    "Helper",
    "Junior Uploader",
    "Uploader",
    "Elite Uploader",
    "Encoder",
    "Junior Moderator",
    "Moderator",
    "Administrator",
    "Supervisor",
    "Owner",
    "Coder",
  ],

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

  // The class requirements are only published to members, so none are recorded.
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
