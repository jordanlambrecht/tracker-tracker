// src/lib/tracker-platforms/adapters/yemapt.ts
import { computeBufferBytes, computeRatio } from "@/lib/data-transforms"
import { validateHeaderToken } from "@/lib/tracker-credentials/header-token"
import type { DebugApiCall, FetchOptions, TrackerAdapter, TrackerStats } from "../contract"
import { adapterRequest } from "../helpers/adapter-fetch"
import { requireBytes } from "../helpers/bytes"

const endpoint = "/openApi/user/fetchBasicInfo.json"

async function profile(base: string, key: string, options?: FetchOptions) {
  const url = new URL(endpoint, base)
  const response = await adapterRequest(
    url.toString(),
    url.hostname,
    options,
    { Authorization: validateHeaderToken(key) },
    { method: "POST" }
  )
  if (!response.ok) throw new Error(`Tracker API error: ${response.status}`)
  const result = await response.json<{ success: boolean; data?: Record<string, unknown> }>()
  const data = result?.data
  if (result?.success !== true || !data || typeof data.name !== "string" || !data.name.trim())
    throw new Error("YemaPT profile unavailable. Check the API Auth Key.")
  const uploadedBytes = requireBytes(data.promotionUploadSize, "promotionUploadSize", url.hostname)
  const downloadedBytes = requireBytes(
    data.promotionDownloadSize,
    "promotionDownloadSize",
    url.hostname
  )
  const stats: TrackerStats = {
    username: data.name,
    group: typeof data.level === "number" ? String(data.level) : null,
    uploadedBytes,
    downloadedBytes,
    ratio: computeRatio(uploadedBytes, downloadedBytes),
    bufferBytes: computeBufferBytes(uploadedBytes, downloadedBytes),
    seedingCount: null,
    leechingCount: null,
    seedbonus: typeof data.bonus === "number" ? data.bonus : null,
    hitAndRuns: null,
    requiredRatio: null,
    warned: null,
    freeleechTokens: null,
    remoteUserId: typeof data.id === "number" ? data.id : undefined,
    joinedDate: typeof data.registerTime === "string" ? data.registerTime : undefined,
    platformMeta: {
      invites: typeof data.availableInviteNum === "number" ? data.availableInviteNum : undefined,
    },
  }
  return { stats, data }
}

export class YemaPTAdapter implements TrackerAdapter {
  async fetchStats(base: string, key: string, _apiPath: string, options?: FetchOptions) {
    return (await profile(base, key, options)).stats
  }
  async fetchRaw(
    base: string,
    key: string,
    _apiPath: string,
    options?: FetchOptions
  ): Promise<DebugApiCall[]> {
    const call = { label: "User Profile", endpoint }
    try {
      const { data } = await profile(base, key, options)
      return [{ ...call, data, error: null }]
    } catch (err) {
      return [{ ...call, data: null, error: err instanceof Error ? err.message : "Request failed" }]
    }
  }
}
