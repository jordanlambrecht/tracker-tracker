// src/data/trackers/milkie.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const milkie: TrackerRegistryEntry = {
  slug: "milkie",
  name: "Milkie",
  abbreviation: "MLK",
  url: "https://milkie.cc",
  description: "Ratioless general tracker.",
  platform: "milkie",
  apiPath: "/api/v1/auth",
  specialty: "General",
  contentCategories: ["Movies", "TV"],
  language: "English",
  color: "#f5f0e1",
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
  warningNote: "Ratioless.",
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
