// src/data/trackers/samaritano.ts

import type { TrackerRegistryEntry } from "@/data/tracker-registry"

export const samaritano: TrackerRegistryEntry = {
  // ── Identity ────────────────────────────────────────────────────────
  slug: "samaritano",
  name: "SAMARITANO",
  abbreviation: "SAM",
  url: "https://samaritano.cc",
  description:
    "Brazilian general tracker covering movies, TV, anime, games, apps, paid courses and study material. UNIT3D. Portuguese-language community.",

  // ── Platform & API ──────────────────────────────────────────────────
  platform: "unit3d",
  apiPath: "/api/user",

  // ── Content ─────────────────────────────────────────────────────────
  specialty: "General",
  contentCategories: [
    "Movies",
    "TV",
    "Anime",
    "Games",
    "Apps",
    "Music",
    "Books",
    "Comics",
    "Manga",
    "Audiobooks",
    "Education",
  ],
  language: "Portuguese",

  // ── Visual ──────────────────────────────────────────────────────────
  color: "#fff62e",
  logo: "/tracker-logos/samaritano_logo.png",

  // ── External Links ──────────────────────────────────────────────────
  trackerHubSlug: "",
  statusPageUrl: "",
  announceHosts: ["samaritano.cc"],

  // ── Community ───────────────────────────────────────────────────────
  // From /stats/groups/requirements, which is what the promotion job
  // enforces. The rules page lists older figures for some classes.
  userClasses: [
    {
      name: "Leech",
      requirements: "Ratio below 0.40. No download slots",
      outsideLadder: "below",
    },
    { name: "User", requirements: "Ratio ≥ 0.40. 3 + 5 download slots" },
    {
      name: "Habitante",
      requirements:
        "Upload ≥ 1 TiB, ratio ≥ 1.00, age ≥ 1 month, avg seedtime ≥ 1 week. 15 download slots",
    },
    {
      name: "Benfeitor",
      requirements:
        "Upload ≥ 5 TiB, ratio ≥ 1.00, age ≥ 4 months, avg seedtime ≥ 1 week. 25 download slots",
    },
    {
      name: "Protetor",
      requirements:
        "Upload ≥ 10 TiB, ratio ≥ 1.50, age ≥ 5 months, avg seedtime ≥ 1 month. 25 download slots",
    },
    {
      name: "Sentinela",
      requirements:
        "Upload ≥ 25 TiB, ratio ≥ 1.00, age ≥ 6 months, avg seedtime ≥ 1 month. 30 download slots",
    },
    {
      name: "Bom-Samaritano",
      requirements:
        "Upload ≥ 50 TiB, ratio ≥ 1.00, age ≥ 1 year, avg seedtime ≥ 1 month. 60 download slots, freeleech",
    },
    {
      name: "Guardião",
      requirements:
        "Upload ≥ 75 TiB, ratio ≥ 1.00, age ≥ 12 months, avg seedtime ≥ 1.5 months. 80 download slots, freeleech, double upload, immune to HnR warnings",
    },
    {
      name: "Veterano",
      requirements:
        "Upload ≥ 100 TiB, ratio ≥ 1.00, age ≥ 1 year, avg seedtime ≥ 1.5 months. Unlimited download slots, freeleech, double upload, immune to HnR warnings, torrent moderation bypass",
    },
    {
      name: "Cultivador",
      requirements:
        "Upload ≥ 200 TiB, ratio ≥ 1.00, age ≥ 1 month, avg seedtime ≥ 1 month, seed size ≥ 5 TiB. Same perks as Veterano",
    },
    {
      name: "Arquivista",
      requirements:
        "Ratio ≥ 1.00, age ≥ 1 month, avg seedtime ≥ 1 month, seed size ≥ 30 TiB. Same perks as Veterano",
    },
    {
      name: "Colaborador Junior",
      requirements:
        "Chosen by staff. Upload ≥ 5 TiB, ratio ≥ 1.00, 50+ uploads. 40 download slots",
      outsideLadder: "above",
    },
    {
      name: "Colaborador Pleno",
      requirements:
        "Chosen by staff. Upload ≥ 10 TiB, ratio ≥ 1.00, age ≥ 6 months, 150+ uploads. 50 download slots, double upload",
      outsideLadder: "above",
    },
    {
      name: "Colaborador Senior",
      requirements:
        "Chosen by staff. Upload ≥ 25 TiB, ratio ≥ 1.00, age ≥ 12 months, 300+ uploads. 60 download slots, freeleech, double upload",
      outsideLadder: "above",
    },
    {
      name: "Uploader",
      requirements: "Chosen by staff for regular, relevant uploads",
      outsideLadder: "above",
    },
  ],
  releaseGroups: [],
  // From /wikis/32 (Grupos de Lançamento Banidos)
  bannedGroups: [
    "3LTON",
    "4yEo",
    "ADE",
    "AFG",
    "AniHLS",
    "AniURL",
    "AnimeRG",
    "AROMA",
    "aXXo",
    "B3LLUM",
    "BLUDV",
    "CaNNIBal",
    "CHD",
    "CM8",
    "Comando",
    "CrEwSaDe",
    "D3US",
    "d3g",
    "DeadFish",
    "DragsterPS",
    "DNL",
    "DOZITOS",
    "eSc",
    "ELiTE",
    "Emmid",
    "FaNGDiNG0",
    "FGT",
    "Flights",
    "FRDS",
    "FUM",
    "HAiKU",
    "HD2DVD",
    "HDS",
    "HDTime",
    "Hi10",
    "Hiro360",
    "ION10",
    "iPlanet",
    "JIVE",
    "KiNGDOM",
    "Lama",
    "Lapumia",
    "Leffe",
    "LEGi0N",
    "LOAD",
    "MACCAULAY",
    "MeGusta",
    "MezRips",
    "mHD",
    "mRS",
    "mSD",
    "MSD",
    "NeXus",
    "nHD",
    "NhaNc3",
    "nikt0",
    "NOIVTC",
    "nSD",
    "OFT",
    "Oj",
    "PiRaTeS",
    "PlaySD",
    "playXD",
    "PRODJi",
    "Radarr",
    "RAPiDCOWS",
    "RARBG",
    "RCDiVX",
    "RDN",
    "REsuRRecTioN",
    "RetroPeeps",
    "RMTeam",
    "S74Ll10n",
    "SANTi",
    "SicFoI",
    "SILVEIRATeam",
    "SPASM",
    "SPDVD",
    "STARCKFILMES",
    "STUTTERSHIT",
    "Telly",
    "TGx",
    "TM",
    "TRiToN",
    "UPiNSMOKE",
    "URANiME",
    "VXT",
    "WAF",
    "Will1869",
    "x0r",
    "xRed",
    "XS",
    "YIFY",
    "YTS",
    "ZKBL",
    "ZMNT",
    "ZmN",
  ],
  notableMembers: [],

  // ── Rules ───────────────────────────────────────────────────────────
  rules: {
    minimumRatio: 0.4,
    // /pages/1: "Todos os torrents requerem no mínimo 7 dias (604800
    // segundos) de tempo de seed, independentemente da proporção." Seed time
    // alone decides, so satisfactionMode stays unset.
    seedTimeHours: 168,
    // "Após 90 dias de inatividade (ou seja, 90 dias sem login) a mesma terá
    // sua exclusão do tracker." Applies to the User and Leech classes.
    loginIntervalDays: 90,
    hnrBanLimit: 3,
    fullRulesMarkdown: [
      "## Seeding / Hit & Run",
      "",
      "- Every torrent must be seeded for at least 7 days (604800 seconds), regardless of ratio",
      "- Seed time only starts once you have 100% of the torrent",
      "- A 3% buffer applies: downloading less than 3% of a torrent does not count as a H&R",
      "- Seeding rules also apply to freeleech torrents",
      "- 24 hours disconnected before the minimum is met → automatic message, with 48 hours to resume seeding",
      "- 72 consecutive hours without seeding before the minimum is met → H&R warning",
      "- A H&R warning stays active for 14 days; the warning history is permanent",
      "- 3 active H&R warnings → download privileges disabled",
      "",
      "## Ratio",
      "",
      "- Minimum overall ratio: 0.40",
      "- All releases above 6 GB are freeleech",
      "",
      "## Account Inactivity",
      "",
      "- 90 days without logging in → account deleted (User and Leech classes)",
      "",
      "## Invites",
      "",
      "- Invites can be bought with BON; selling or trading them is forbidden",
      "- Sending an invite requires a ratio of at least 1.05",
      "- Unused invites expire after 7 days; invitees have 5 days to confirm",
      "",
      "## General",
      "",
      "- One account per location. Secondary accounts are forbidden",
      "- Sharing your account or the tracker's .torrent files leads to a ban",
      "- No religious, political or football discussion anywhere on the site",
      "- Promotions can take up to 24 hours to apply",
    ],
  },

  // ── Status ──────────────────────────────────────────────────────────
  warning: false,
  warningNote: "",

  // ── Flags ───────────────────────────────────────────────────────────
  draft: false,
  supportsTransitPapers: false,
  profileUrlPattern: "",

  // ── Stats ───────────────────────────────────────────────────────────
  // From /stats on 2026-12-19: users (all), active users (all), total
  // torrents and seed size.
  stats: {
    userCount: 8939,
    activeUsers: 7259,
    torrentCount: 30717,
    seedSize: "745.97 TiB",
    statsUpdatedAt: "2026-12-19",
  },
}
