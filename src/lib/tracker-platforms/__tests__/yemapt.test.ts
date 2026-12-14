// src/lib/tracker-platforms/__tests__/yemapt.test.ts
import { afterEach, expect, it, vi } from "vitest"
import { YemaPTAdapter } from "../adapters/yemapt"

const adapter = new YemaPTAdapter()
const args = ["https://tracker.example", "example-key", ""] as const
afterEach(() => {
  vi.unstubAllGlobals()
})
it("posts the raw key and maps credited bytes without inventing peer counts", async () => {
  const mock = vi
    .fn()
    .mockResolvedValue(
      Response.json({
        success: true,
        data: {
          name: "demo",
          promotionUploadSize: 90,
          promotionDownloadSize: 30,
          bonus: 0,
          availableInviteNum: 2,
        },
      })
    )
  vi.stubGlobal("fetch", mock)
  expect(await adapter.fetchStats(...args)).toMatchObject({
    ratio: 3,
    uploadedBytes: 90n,
    seedbonus: 0,
    seedingCount: null,
    platformMeta: { invites: 2 },
  })
  const [url, init] = mock.mock.calls[0]
  expect(String(url)).toBe(`${args[0]}/openApi/user/fetchBasicInfo.json`)
  expect(init.method).toBe("POST")
  expect(new Headers(init.headers).get("authorization")).toBe(args[1])
})
it.each([
  { success: false, errorMessage: "private" },
  { success: true, data: { name: "demo" } },
])("rejects failed or incomplete profiles", async (body) => {
  vi.stubGlobal("fetch", async () => Response.json(body))
  await expect(adapter.fetchStats(...args)).rejects.toThrow()
  const [call] = await adapter.fetchRaw(...args)
  expect(call.error).toBeTruthy()
  expect(JSON.stringify(call)).not.toContain("private")
})
