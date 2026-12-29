// src/data/trackers/retroflix.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const retroflix: TrackerRegistryEntry = {
  slug: "retroflix",
  name: "RetroFlix",
  abbreviation: "RFX",
  url: "https://retroflix.net",
  // Description and categories from Prowlarr's RetroFlix.cs definition.
  description: "Private tracker for classic movies, TV and general releases.",

  platform: "speedapp",
  apiPath: "/api/me",
  // Index is the class id /api/me sends. The names are in the site config on the
  // public login page.
  speedappClassNames: [
    "Film Dummy",
    "Film Stunt",
    "Movie Lover",
    "Cinema Addicted",
    "Film Critic",
    "Film Buff",
    "Cinephile",
    "VIP",
    "Movie Star",
    "Projectionist",
    "Retiree",
    "Usher",
    "Scout",
    "Assistant",
    "Manager",
    "Film Editor",
    "Assistant Director",
    "Director",
    "Producer",
    "Studio Head",
    "Executive Producer",
    "Special Effects",
  ],

  specialty: "Classic Movies / TV",
  contentCategories: ["Movies", "TV", "Music", "Sports", "Books"],
  language: "English",

  color: "#daa520",
  logo: "/tracker-logos/retroflix_logo.png",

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
