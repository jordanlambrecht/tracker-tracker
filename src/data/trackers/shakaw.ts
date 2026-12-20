// src/data/trackers/shakaw.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const shakaw: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "shakaw",
  name: "ShaKaw",
  abbreviation: "",
  url: "https://tracker.shakaw.com.br",
  description:
    "Brazilian anime tracker, home to many Portuguese-language fansubs. Also carries manga, doramas, tokusatsu and live action. Portuguese-language community.",

  // ── Platform & API ──────────────────────────────────────────────────
  // Custom PHP codebase with no API; Prowlarr and Jackett log in with the
  // form. The adapter scrapes the logged-in profile with browser cookies.
  platform: "shakaw",
  apiPath: "/perfil.php",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "Anime",
  // From the torrents.php category filter: Completo, Série, OVA, Especial,
  // Filme and Promo are anime; Dorama, Live Action, Tokusatsu and Show are
  // live-action TV; Manga; 18+.
  contentCategories: ["Anime", "TV", "Manga", "XXX"],
  language: "Portuguese",

  // ── Visual ──────────────────────────────────────────────────────────
  // The site's nav bar grey. The logo itself is black on white.
  color: "#778899",
  logo: "/tracker-logos/shakaw_logo.png",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",

  // ── Community ───────────────────────────────────────────────────────
  // faq.php, "Quais são as classes?". Upload Real excludes bonus; Download
  // Considerado excludes golden torrents. User never drops back to Leecher;
  // Power User falls to User below ratio 1.0 and Elite User to Power User
  // below 1.5.
  userClasses: [
    { name: "Leecher", requirements: "Starting class. Cannot download torrents over 15 GB" },
    { name: "User", requirements: "Ratio 1.0, 20 GB real upload" },
    {
      name: "Power User",
      requirements: "30 days registered, ratio 1.5, 50 GB real upload, 30 GB counted download",
    },
    {
      name: "Elite User",
      requirements: "60 days registered, ratio 2.0, 250 GB real upload, 100 GB counted download",
    },
    {
      name: "Fansubber",
      requirements: "Member of a fansub registered on the site",
      outsideLadder: "above",
    },
    { name: "Moderador", requirements: "Staff", outsideLadder: "above" },
    { name: "Administrador", requirements: "Staff", outsideLadder: "above" },
  ],
  releaseGroups: [],
  bannedGroups: [],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  // faq.php: "O ratio mínimo é atualmente 0,6." Below it downloads stop, and
  // after 5 GB downloaded on an account older than 7 days a ratio warn follows.
  // The FAQ sets no seeding minimum per torrent and no inactivity rule.
  rules: {
    minimumRatio: 0.6,
    seedTimeHours: 0,
    loginIntervalDays: 0,
    fullRulesMarkdown: [
      "## Ratio",
      "",
      "- Minimum ratio 0.6; below it you cannot download",
      "- A low-ratio icon appears below 0.8, as a reminder only",
      "- Ratio warn: below 0.6 after 5 GB downloaded on an account older than 7 days; lifted after at least a week back above 0.6",
      "- Golden torrents do not count toward download",
      "- Seeding earns bonus credited as upload (up to 512 MB a day); torrents with 2 seeders or fewer earn 10 times more",
      "",
      "## Conduct",
      "",
      "- No cheats or exploits; anything used to fake ratio is a ban",
      "- Ask for reseeds with the torrent's own link, not in comments",
      "- Misusing Flush Torrents leads to a warn, then a ban",
      "- Infraction warns last 3, 5, 7 or 10 days",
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
