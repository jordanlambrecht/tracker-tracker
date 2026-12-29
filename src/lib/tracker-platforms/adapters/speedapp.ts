// src/lib/tracker-platforms/adapters/speedapp.ts
//
// Functions: stringOrNull, numeric, className, parseSpeedAppUser, fetchUser,
//            SpeedAppAdapter
//
// SpeedApp's own software. RetroFlix has run on it since 2026-12-21, and both
// sites answer GET /api/me with the same account object. It needs a personal
// token with the profile.basic scope: anything less gets a 403.

import { computeBufferBytes, computeRatio } from "@/lib/data-transforms"
import { validateHeaderToken } from "@/lib/tracker-credentials/header-token"
import type { DebugApiCall, FetchOptions, TrackerAdapter, TrackerStats } from "../contract"
import { adapterFetch } from "../helpers/adapter-fetch"
import { requireBytes } from "../helpers/bytes"
import { pollError } from "../helpers/poll-error"

interface SpeedAppUser {
  id?: number
  username?: string
  class?: number
  uploaded?: number
  downloaded?: number
  credits?: number | string | null
  created_at?: string | null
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

/** A number, also when sent as a numeric string. Anything else is unknown, never 0. */
function numeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** The class id's name on this site, or the id as sent when the list has none. */
function className(value: unknown, names: readonly string[] = []): string | null {
  const id = numeric(value)
  return id === null ? null : (names[id] ?? String(id))
}

function parseSpeedAppUser(
  user: SpeedAppUser,
  hostname: string,
  classNames?: readonly string[]
): TrackerStats {
  const uploadedBytes = requireBytes(user.uploaded, "uploaded", hostname)
  const downloadedBytes = requireBytes(user.downloaded, "downloaded", hostname)
  const userId = numeric(user.id)

  return {
    username: stringOrNull(user.username) ?? "",
    group: className(user.class, classNames),
    uploadedBytes,
    downloadedBytes,
    ratio: computeRatio(uploadedBytes, downloadedBytes),
    bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
    seedingCount: numeric(user.seeding_count),
    leechingCount: null,
    seedbonus: numeric(user.credits),
    hitAndRuns: numeric(user.hit_and_run_count),
    requiredRatio: null,
    warned: typeof user.warned === "boolean" ? user.warned : null,
    freeleechTokens: numeric(user.free_leech_tokens),
    remoteUserId: userId !== null && Number.isInteger(userId) ? userId : undefined,
    joinedDate: stringOrNull(user.created_at) ?? undefined,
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
    return parseSpeedAppUser(data, hostname, options?.speedappClassNames)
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
