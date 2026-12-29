// src/lib/tracker-platforms/adapters/speedapp.ts
//
// Functions: stringOrNull, numeric, className, parseSpeedAppUser, fetchUser,
//            SpeedAppAdapter
//
// RetroFlix and SpeedApp answer GET /api/me with the same account object and
// the same {"error":true,"message":...} envelope on a refusal, behind a Bearer
// token. It is neither UNIT3D (/api/user, api_token) nor TR4KER (X-Api-Key), so
// it gets its own platform, named after SpeedApp, whose software RetroFlix runs.
// The two sites spell the bonus differently (SpeedApp `credits`, RetroFlix
// `seed_bonus`), and only SpeedApp sends seeding, H&R and freeleech token counts
// and the warned flag. SpeedApp sends the member id as `id`, RetroFlix as `user_id`.

import { computeBufferBytes, computeRatio } from "@/lib/data-transforms"
import { validateHeaderToken } from "@/lib/tracker-credentials/header-token"
import type { DebugApiCall, FetchOptions, TrackerAdapter, TrackerStats } from "../contract"
import { adapterFetch } from "../helpers/adapter-fetch"
import { requireBytes } from "../helpers/bytes"
import { pollError } from "../helpers/poll-error"

interface SpeedAppUser {
  username?: string
  user_id?: number
  id?: number
  class?: string | number
  uploaded?: number
  downloaded?: number
  credits?: number | string | null
  seed_bonus?: number | string | null
  created_at?: string | null
  avatar_url?: string | null
  seeding_count?: number | null
  warned?: boolean | null
  hit_and_run_count?: number | null
  free_leech_tokens?: number | null
}

/** A trimmed string, or null for anything else including an empty one. */
function stringOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed === "" ? null : trimmed
}

/**
 * A count or a decimal the API reports as a number, or as the numeric string a
 * Laravel decimal cast produces. Anything else is unknown, never 0.
 */
function numeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** Both sites send the class as a numeric id. It is shown as sent. */
function className(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return stringOrNull(value)
}

function parseSpeedAppUser(user: SpeedAppUser, hostname: string): TrackerStats {
  const uploadedBytes = requireBytes(user.uploaded, "uploaded", hostname)
  const downloadedBytes = requireBytes(user.downloaded, "downloaded", hostname)
  const userId = numeric(user.user_id) ?? numeric(user.id)

  return {
    username: stringOrNull(user.username) ?? "",
    group: className(user.class),
    uploadedBytes,
    downloadedBytes,
    // RetroFlix also sends a ratio, but it renders a zero-download account as a
    // glyph, so the ratio is derived from the totals.
    ratio: computeRatio(uploadedBytes, downloadedBytes),
    bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
    seedingCount: numeric(user.seeding_count),
    leechingCount: null,
    seedbonus: numeric(user.credits) ?? numeric(user.seed_bonus),
    hitAndRuns: numeric(user.hit_and_run_count),
    requiredRatio: null,
    warned: typeof user.warned === "boolean" ? user.warned : null,
    freeleechTokens: numeric(user.free_leech_tokens),
    remoteUserId: userId !== null && Number.isInteger(userId) ? userId : undefined,
    joinedDate: stringOrNull(user.created_at) ?? undefined,
    avatarUrl: stringOrNull(user.avatar_url) ?? undefined,
  }
}

function fetchUser(
  url: string,
  hostname: string,
  token: string,
  options?: FetchOptions
): Promise<SpeedAppUser> {
  return adapterFetch<SpeedAppUser>(url, hostname, options, { Authorization: `Bearer ${token}` })
}

export class SpeedAppAdapter implements TrackerAdapter {
  async fetchStats(
    baseUrl: string,
    apiToken: string,
    apiPath: string,
    options?: FetchOptions
  ): Promise<TrackerStats> {
    const token = validateHeaderToken(apiToken)
    const hostname = new URL(baseUrl).hostname
    const data = await fetchUser(new URL(apiPath, baseUrl).toString(), hostname, token, options)
    return parseSpeedAppUser(data, hostname)
  }

  async fetchRaw(
    baseUrl: string,
    apiToken: string,
    apiPath: string,
    options?: FetchOptions
  ): Promise<DebugApiCall[]> {
    const token = validateHeaderToken(apiToken)
    const hostname = new URL(baseUrl).hostname
    const endpoint = apiPath
    try {
      const data = await fetchUser(new URL(endpoint, baseUrl).toString(), hostname, token, options)
      return [
        {
          label: "User Stats",
          endpoint,
          data,
          error: pollError(() => parseSpeedAppUser(data, hostname)),
        },
      ]
    } catch (err) {
      return [
        {
          label: "User Stats",
          endpoint,
          data: null,
          error: err instanceof Error ? err.message : "Request failed",
        },
      ]
    }
  }
}
