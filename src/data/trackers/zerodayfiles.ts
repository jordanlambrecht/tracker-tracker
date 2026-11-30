// src/data/trackers/zerodayfiles.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const zerodayfiles: TrackerRegistryEntry = {
  slug: "zerodayfiles",
  name: "0DayFiles",
  abbreviation: "0DF",
  url: "https://0dayfiles.net",
  description: "General UNIT3D tracker.",
  platform: "unit3d",
  apiPath: "/api/user",
  specialty: "General",
  contentCategories: ["Movies", "TV", "Music", "Games", "Apps"],
  language: "English",
  color: "#e0a030",
  trackerHubSlug: "",
  statusPageUrl: "",
  userClasses: [
    { name: "User", requirements: "Starting class" },
    {
      name: "PowerUser",
      requirements: "Upload ≥ 1 TiB, ratio ≥ 0.40, age ≥ 1 month",
    },
  ],
  releaseGroups: [],
  notableMembers: [],
  rules: {
    minimumRatio: 0,
    seedTimeHours: 168,
    loginIntervalDays: 0,
  },
  warning: true,
  warningNote: "H&R: 7 days seeding or ratio 1.00 per torrent.",
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
