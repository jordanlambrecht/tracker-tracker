---
title: Stats Explained
description: Plain-language explanations of every stat Tracker Tracker collects from your private tracker accounts.
---

# Stats Explained

Tracker Tracker saves a snapshot on every poll. Here's what each stat means.

---

## Upload and Download

### Uploaded

Total data you've contributed since signup. It only goes up. Upload is the main currency on private trackers, and it drives ratio and buffer.

### Downloaded

Total data you've received since signup. Like upload, it's a lifetime counter. Some trackers run rare "download forgiveness" events that reduce it.

A large download isn't a problem; your ratio relative to it is what matters.

---

## Ratio

### Ratio

Upload divided by download. Upload 400 GiB and download 200 GiB, you get 2.00.

Most trackers enforce a minimum. Fall below it and you lose download access or get warned.

A ratio of `∞` means you uploaded but never downloaded, i.e. you seeded your own uploads.

### Required Ratio

The minimum ratio you must maintain. A requirement of `0.60` means you must upload at least 60% of your download.

Some trackers give new members grace, with no requirement for the first few GiB.

**Availability:** Not on UNIT3D. Available on Gazelle, GGn, and Luminance.

---

## Buffer

How far below the required minimum you could fall. A bigger buffer means you can grab more without hitting your ratio floor.

Calculation varies:

- UNIT3D: server-side calculation. Most accurate.
- HAWKE-UNO: reported by the tracker, and it can be negative.
- Gazelle, GGn, AnimeBytes, C411, DigitalCore, FileList, IPTorrents, Luminance, Nebulance, RetroToon World, TorrentLeech, TR4KER, and vultu: upload minus download (net surplus). Doesn't account for your required ratio.

A negative buffer means you're already in deficit.

---

## Seeding and Leeching

### Seeding Count

How many torrents you're currently uploading. Seeding builds upload credit. Some trackers require minimum seeding, i.e. seed each download for a set period.

**Availability:** On UNIT3D. On some Gazelle forks. On GGn, it depends on your paranoia setting; high paranoia hides it from the API. Also on AnimeBytes, DigitalCore, FileList, HAWKE-UNO, IPTorrents, Luminance, Nebulance, RetroToon World, TorrentLeech, and vultu. Not on C411 or TR4KER.

### Leeching Count

How many torrents you're currently downloading. Usually zero when you're not grabbing.

**Availability:** Same as seeding, except FileList, Luminance, Nebulance, and RetroToon World, which do not report it.

---

## Seedbonus / Gold

A site currency earned by seeding. Earn rate depends on seed time, torrent size, and how many other seeders are active. Spend it on freeleech tokens, upload credit, or store items.

**Platform notes:**

- UNIT3D: called "seedbonus" or "Bonus Points".
- Gazelle: called "Bonus Points" or "BP".
- GGn: uses a separate `gold` currency, spent in GGn's economy (achievements, buffs, store).
- HAWKE-UNO: called "hunos".
- Nebulance and Anthelion: called "orbs". Anthelion sends them. Nebulance may not.
- FileList: called "FLCoins".
- Luminance: called "credits".
- TorrentLeech: called "TL Points".
- vultu: called "gold".

---

## Hit & Runs

A hit-and-run is downloading and bailing before seeding to 1:1 or meeting minimum seed time. Trackers penalize members who consume without contributing.

Too many H&Rs lead to warnings or download loss.

**Availability:**

- UNIT3D: available. Shows 0 when you have none.
- Gazelle: not available.
- GGn: available, but may be `null` if the tracker doesn't expose it.
- AnimeBytes, DigitalCore, HAWKE-UNO, and TorrentLeech: available.
- vultu: available, but unknown while the site has its H&R rule switched off.
- RetroToon World: partial (0 when none are pending; a count isn't read).
- Nebulance: available. Anthelion does not send it.
- C411, FileList, IPTorrents, Luminance, and TR4KER: not available.

---

## Account Status

### Warned

Whether you're under a staff warning. Warnings come from H&Rs, ratio drops, or conduct. Warned accounts may lose download.

**Availability:**

- UNIT3D: not exposed via API.
- Gazelle: available on sites that support the extended user profile call. Otherwise defaults to no warning.
- GGn: available from your profile.
- DigitalCore: available.
- vultu: available. Any active warning counts.
- HAWKE-UNO: reports a warning count, not a yes or no flag, so the flag stays unknown.
- AnimeBytes, C411, FileList, IPTorrents, Luminance, Nebulance, RetroToon World, TorrentLeech, and TR4KER: not available.

### Username

Your tracker username. Visibility depends on the "Store Tracker Usernames" setting. See [Settings Reference](./settings.md).

### Class / Rank

Your member class, such as "Member", "Power User", "Elite", "VIP", or "Donor". Promotion is based on ratio, upload, seedbonus, age, and contributions.

Tracker Tracker records what the tracker returns and does not compare classes across trackers.

---

## Freeleech Tokens

Apply these to torrents so downloads don't count against ratio.

**Availability:**

- UNIT3D: not available.
- Gazelle: available on some forks. Not all expose it.
- GGn: not available. Uses the gold economy instead.
- FileList, Luminance, and RetroToon World: available.

---

## Share Score

A GGn-specific score combining upload activity, seeding time, and other factors.
