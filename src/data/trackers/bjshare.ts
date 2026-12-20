// src/data/trackers/bjshare.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const bjshare: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "bjshare",
  name: "BJ-Share",
  abbreviation: "BJ",
  url: "https://bj-share.info",
  description:
    "Large Brazilian general tracker covering movies, TV, anime, games, apps, courses, books and adult content. Gazelle. Portuguese-language community.",

  // ── Platform & API ──────────────────────────────────────────────────
  // API keys are scoped to Download or IRC and neither reads ajax.php, so the
  // index is read with the logged-in session cookie. Enrichment is a no-op:
  // the index carries no user id and profiles are addressed by username.
  platform: "gazelle",
  gazelleAuthStyle: "cookie",
  gazelleEnrich: true,
  apiPath: "/ajax.php",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "General",
  contentCategories: [
    "Movies",
    "TV",
    "Anime",
    "Games",
    "Apps",
    "Sports",
    "Books",
    "Comics",
    "Manga",
    "Audiobooks",
    "Education",
    "XXX",
  ],
  language: "Portuguese",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#e20303",
  logo: "/tracker-logos/bjshare_logo.png",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["bj-share.info"],

  // ── Community ───────────────────────────────────────────────────────
  // From the wiki's "Classes de Usuário" page. Promotion is automatic at
  // midnight; any class drops to Membro below ratio 0.95 and to Usuário
  // below 0.65.
  userClasses: [
    { name: "Usuário", requirements: "Default class for new accounts. Cannot upload" },
    {
      name: "Membro",
      requirements: "1 month, ratio above 1.0, 50 GB seeded. Uploading unlocked",
    },
    {
      name: "Power User",
      requirements:
        "3 months, ratio ≥ 1.5, 500 GB seeded, and 25 uploads or 2 months average seed time with 100 years total seed time",
    },
    {
      name: "Elite",
      requirements:
        "6 months, ratio ≥ 2.0, 1 TB seeded, and 100 uploads or 4 months average seed time with 200 years total seed time",
    },
    {
      name: "Lord",
      requirements:
        "1 year, ratio ≥ 5.0, 2 TB seeded, and 200 uploads or 5 months average seed time with 300 years total seed time. Custom title",
    },
    {
      name: "Overlord",
      requirements:
        "2 years, ratio ≥ 10.0, 10 TB seeded, and 300 uploads or 7 months average seed time with 370 years total seed time",
    },
    {
      name: "Master",
      requirements:
        "3 years, ratio ≥ 15.0, 50 TB seeded, and 1000 uploads or 8 months average seed time with 420 years total seed time. VPN with a fixed IP on approval",
    },
    {
      name: "Grandmaster",
      requirements:
        "4 years, ratio ≥ 20.0, 100 TB seeded, and 1500 unique groups uploaded or 1 year average seed time with 500 years total seed time. VPN with a fixed IP on approval",
    },
  ],
  releaseGroups: [],
  // The rules ban kinds of release (CAM/TS, upscales, re-encodes of TV,
  // YouTube rips), not named groups.
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  rules: {
    // Rule 1.1: after a 30-day trial "será exigido o Ratio ... maior ou igual
    // a 1,0", with 45 days to fix it once warned.
    minimumRatio: 1.0,
    // The rules set no per-torrent seeding minimum or H&R system.
    seedTimeHours: 0,
    // Rule 1.6: at least 3 completed downloads and 1 login "a cada 90
    // (noventa) dias", otherwise the account is disabled.
    loginIntervalDays: 90,
    fullRulesMarkdown: [
      "## Ratio",
      "",
      "- New accounts have a 30-day trial; after it the overall ratio must be at least 1.0",
      "- Below 1.0 → warned, with 45 days to fix it or the account is disabled",
      "- From the fifth low-ratio warning on, the account is disabled at once",
      "- Donors are not warned or disabled while their plan lasts",
      "",
      "## Inactivity",
      "",
      "- At least 1 login and 3 completed downloads every 90 days, or the account is disabled",
      "- Freeleech torrents count towards the 3 downloads but not towards the downloaded total",
      "- Accounts can be parked for 30 to 180 days; unparking takes 30 days",
      "",
      "## General",
      "",
      "- One account per person for life; accounts and .torrent files may not be shared",
      "- Use your real IP on the site. VPNs and proxies are allowed only in the torrent client",
      "- No trading, requesting or offering invites or BJ-Pontos",
      "- No promoting the site anywhere on the internet",
      "- No scrapers or HTTP request tools on the site",
      "- 10 negative points (PNs) → automatic ban",
    ],
  },

  // ── Status ──────────────────────────────────────────────────────────
  warning: false,
  warningNote: "",

  // ── Flags ───────────────────────────────────────────────────────────
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",
}
