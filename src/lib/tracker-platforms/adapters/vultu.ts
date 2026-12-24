// src/lib/tracker-platforms/adapters/vultu.ts
//
// Functions: vultuClassName, readTotals, countOrNull, VultuAdapter

import { computeBufferBytes, computeRatio } from "@/lib/data-transforms"
import { validateHeaderToken } from "@/lib/tracker-credentials/header-token"
import type { DebugApiCall, FetchOptions, TrackerAdapter, TrackerStats } from "../contract"
import { adapterFetch } from "../helpers/adapter-fetch"
import { requireBytes } from "../helpers/bytes"
import { presentClass } from "../helpers/class-name"
import { pollError } from "../helpers/poll-error"

// ---------------------------------------------------------------------------
// vultu's documented stats endpoint for dashboards. It takes the read-only
// stats key as a Bearer token and refuses the API token, which can upload.
// ---------------------------------------------------------------------------

interface VultuMe {
  username?: string
  joinedAt?: string
  class?: string
  uploaded?: number
  downloaded?: number
  gold?: number
  seeding?: number
  leeching?: number
  /** null while the site has its H&R rule switched off. */
  hitAndRuns?: number | null
  /** Active warnings. */
  warnings?: number
}

/** The API says PowerUser where the site, and so the registry ladder, says Member. */
function vultuClassName(value: unknown): string | null {
  const name = presentClass(value)
  return name === "PowerUser" ? "Member" : name
}

/** `uploaded` includes upload bought in the store, which the site's ratio counts. */
function readTotals(
  data: VultuMe,
  hostname: string
): { uploadedBytes: bigint; downloadedBytes: bigint } {
  return {
    uploadedBytes: requireBytes(data.uploaded, "uploaded", hostname),
    downloadedBytes: requireBytes(data.downloaded, "downloaded", hostname),
  }
}

function countOrNull(value: unknown): number | null {
  return typeof value === "number" ? value : null
}

export class VultuAdapter implements TrackerAdapter {
  async fetchStats(
    baseUrl: string,
    apiToken: string,
    apiPath: string,
    options?: FetchOptions
  ): Promise<TrackerStats> {
    const trimmedToken = validateHeaderToken(apiToken)
    const hostname = new URL(baseUrl).hostname
    const url = new URL(apiPath, baseUrl).toString()

    const data = await adapterFetch<VultuMe>(url, hostname, options, {
      Authorization: `Bearer ${trimmedToken}`,
    })

    const { uploadedBytes, downloadedBytes } = readTotals(data, hostname)

    return {
      username: data.username ?? "",
      group: vultuClassName(data.class),
      uploadedBytes,
      downloadedBytes,
      ratio: computeRatio(uploadedBytes, downloadedBytes),
      bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
      seedingCount: countOrNull(data.seeding),
      leechingCount: countOrNull(data.leeching),
      seedbonus: countOrNull(data.gold),
      hitAndRuns: countOrNull(data.hitAndRuns),
      requiredRatio: null,
      warned: typeof data.warnings === "number" ? data.warnings > 0 : null,
      freeleechTokens: null,
      joinedDate: data.joinedAt,
    }
  }

  async fetchRaw(
    baseUrl: string,
    apiToken: string,
    apiPath: string,
    options?: FetchOptions
  ): Promise<DebugApiCall[]> {
    const trimmedToken = validateHeaderToken(apiToken)
    const hostname = new URL(baseUrl).hostname
    const url = new URL(apiPath, baseUrl).toString()

    try {
      const data = await adapterFetch<VultuMe>(url, hostname, options, {
        Authorization: `Bearer ${trimmedToken}`,
      })
      // A body fetchStats would fail must not read as healthy here (adapter
      // standard 2.6).
      return [
        {
          label: "User Stats",
          endpoint: apiPath,
          data,
          error: pollError(() => readTotals(data, hostname)),
        },
      ]
    } catch (err) {
      return [
        {
          label: "User Stats",
          endpoint: apiPath,
          data: null,
          error: err instanceof Error ? err.message : "Request failed",
        },
      ]
    }
  }
}
