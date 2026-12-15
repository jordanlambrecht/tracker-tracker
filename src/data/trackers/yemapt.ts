// src/data/trackers/yemapt.ts
import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const yemapt: TrackerRegistryEntry = {
  slug: "yemapt",
  name: "YemaPT",
  abbreviation: "YemaPT",
  url: "https://www.yemapt.org",
  description: "Chinese private general tracker. Transfer totals include promotion adjustments.",
  platform: "yemapt",
  apiPath: "/openApi/user/fetchBasicInfo.json",
  specialty: "General",
  contentCategories: ["Movies", "TV", "Music", "Books"],
  language: "Chinese",
  color: "#1677ff",
  logo: "",
  trackerHubSlug: "",
  statusPageUrl: "",
  userClasses: [],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],
  rules: { minimumRatio: 0, seedTimeHours: 0, loginIntervalDays: 0 },
  warning: false,
  warningNote: "",
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
