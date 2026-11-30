// src/lib/tracker-platforms/adapters/milkie.ts
//
// Milkie answers GET /api/v1/auth with the account behind the x-milkie-auth
// key. The body also carries the tracker key, RSS key and API key, so only the
// stat fields ever leave this module.

import { computeBufferBytes, computeRatio } from "@/lib/data-transforms"
import { validateHeaderToken } from "@/lib/tracker-credentials/header-token"
import type { DebugApiCall, FetchOptions, TrackerAdapter, TrackerStats } from "../contract"
import { adapterFetch } from "../helpers/adapter-fetch"
import { requireBytes } from "../helpers/bytes"
import { pollError } from "../helpers/poll-error"

interface MilkieAuth {
  user?: {
    displayName?: string
    createdAt?: string
    uploaded?: number | string
    downloaded?: number | string
  }
}

function parseMilkie(data: MilkieAuth, hostname: string): TrackerStats {
  const user = data.user
  if (!user) throw new Error(`Unexpected response from ${hostname}: no user object`)
  const uploadedBytes = requireBytes(user.uploaded, "uploaded", hostname)
  const downloadedBytes = requireBytes(user.downloaded, "downloaded", hostname)
  const stats: TrackerStats = {
    username: user.displayName ?? "",
    group: null,
    uploadedBytes,
    downloadedBytes,
    ratio: computeRatio(uploadedBytes, downloadedBytes),
    bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
    seedingCount: null,
    leechingCount: null,
    seedbonus: null,
    hitAndRuns: null,
    requiredRatio: null,
    warned: null,
    freeleechTokens: null,
  }
  const joined = user.createdAt?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1]
  if (joined) stats.joinedDate = joined
  return stats
}

function scrub(data: MilkieAuth): Record<string, unknown> {
  const u = data.user ?? {}
  return {
    user: {
      displayName: u.displayName,
      createdAt: u.createdAt,
      uploaded: u.uploaded,
      downloaded: u.downloaded,
    },
  }
}

export class MilkieAdapter implements TrackerAdapter {
  async fetchStats(
    baseUrl: string,
    apiToken: string,
    apiPath: string,
    options?: FetchOptions
  ): Promise<TrackerStats> {
    const key = validateHeaderToken(apiToken)
    const hostname = new URL(baseUrl).hostname
    const data = await adapterFetch<MilkieAuth>(
      new URL(apiPath, baseUrl).toString(),
      hostname,
      options,
      {
        "x-milkie-auth": key,
      }
    )
    return parseMilkie(data, hostname)
  }

  async fetchRaw(
    baseUrl: string,
    apiToken: string,
    apiPath: string,
    options?: FetchOptions
  ): Promise<DebugApiCall[]> {
    const key = validateHeaderToken(apiToken)
    const hostname = new URL(baseUrl).hostname
    try {
      const data = await adapterFetch<MilkieAuth>(
        new URL(apiPath, baseUrl).toString(),
        hostname,
        options,
        {
          "x-milkie-auth": key,
        }
      )
      return [
        {
          label: "Account",
          endpoint: apiPath,
          data: scrub(data),
          error: pollError(() => parseMilkie(data, hostname)),
        },
      ]
    } catch (err) {
      return [
        {
          label: "Account",
          endpoint: apiPath,
          data: null,
          error: err instanceof Error ? err.message : "Request failed",
        },
      ]
    }
  }
}
