// src/lib/scheduler-key-store.ts
import "server-only"

import { eq } from "drizzle-orm"

import { decrypt, deriveWrappingKey, encrypt } from "@/lib/crypto"
import { db } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import { log } from "@/lib/logger"

/**
 * Encrypt the scheduler key with the HKDF-derived wrapping key
 * and store it in appSettings. Called after successful login.
 */
export async function persistSchedulerKey(key: Buffer, settingsId: number): Promise<void> {
  try {
    const wrappingKey = deriveWrappingKey()
    const wrapped = encrypt(key.toString("hex"), wrappingKey)
    await db
      .update(appSettings)
      .set({ encryptedSchedulerKey: wrapped })
      .where(eq(appSettings.id, settingsId))
  } catch (err) {
    log.warn({ err }, "Failed to persist scheduler key, so polling will not survive restart")
  }
}

/**
 * Read and decrypt the stored scheduler key. Returns null if:
 * - No settings row exists
 * - No key is stored (first boot or post-nuke/lockdown)
 * - Decryption fails (SESSION_SECRET rotated or corrupt data)
 */
export async function loadSchedulerKey(): Promise<Buffer | null> {
  try {
    const [settings] = await db
      .select({
        encryptedSchedulerKey: appSettings.encryptedSchedulerKey,
      })
      .from(appSettings)
      .limit(1)

    return unwrapSchedulerKey(settings?.encryptedSchedulerKey ?? null)
  } catch (err) {
    log.warn({ err }, "Could not unwrap scheduler key, will start after next login")
    return null
  }
}

/**
 * Decrypt a stored scheduler key the caller already read. Lets a caller take
 * the key and the password settings from the SAME settings row, so the two
 * always belong together. Returns null for no key, a wrong length, or a value
 * that does not decrypt.
 */
export function unwrapSchedulerKey(wrapped: string | null | undefined): Buffer | null {
  if (!wrapped) return null
  try {
    const keyHex = decrypt(wrapped, deriveWrappingKey())
    const key = Buffer.from(keyHex, "hex")
    // The key is always 32 bytes. Any other length would fail every decrypt, so the
    // scheduler waits for the next login, as it does when the key can't be unwrapped.
    if (key.length !== 32) {
      log.error("Stored scheduler key is not 32 bytes, will start after next login")
      return null
    }
    return key
  } catch (err) {
    log.warn({ err }, "Could not unwrap scheduler key, will start after next login")
    return null
  }
}

/**
 * Clear the stored key from the DB. Called on lockdown, nuke,
 * password change, and restore. NOT called on logout. Scheduler
 * persists through logout.
 */
export async function clearSchedulerKey(settingsId: number): Promise<void> {
  try {
    await db
      .update(appSettings)
      .set({ encryptedSchedulerKey: null })
      .where(eq(appSettings.id, settingsId))
  } catch (err) {
    log.error(
      { err, settingsId },
      "SECURITY: Failed to clear scheduler key from DB. Old key may persist."
    )
  }
}
