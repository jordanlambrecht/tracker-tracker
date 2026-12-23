// src/app/api/auth/proxy/route.ts
//
// Functions: GET
//
// Sign-in through an authenticating reverse proxy (see src/lib/proxy-auth.ts).
// The master key is not derived here, because no password was typed. It is unwrapped
// from the copy the last password login stored for the scheduler, which is the same
// path a restart uses. If that copy is gone (first boot, lockdown, password change,
// restore, or a rotated SESSION_SECRET) the password is needed once, and this route
// sends the browser to the normal login form.

import { NextResponse } from "next/server"
import { createSession } from "@/lib/auth"
import { extractClientIp } from "@/lib/client-ip"
import { masterKeyFingerprint } from "@/lib/crypto"
import { db } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import { errMsg } from "@/lib/error-utils"
import { log } from "@/lib/logger"
import { proxyAuthEnabled, verifyProxyAuth } from "@/lib/proxy-auth"
import { startScheduler } from "@/lib/scheduler"
import { unwrapSchedulerKey } from "@/lib/scheduler-key-store"

// Relative, so the browser stays on the public name whatever host the app sees.
// Never cached: a successful answer carries the session cookie.
function seeOther(location: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  })
}

export async function GET(request: Request) {
  if (!proxyAuthEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const clientIp = extractClientIp(request.headers)
  const verdict = verifyProxyAuth(request.headers)
  if (!verdict.ok) {
    log.warn(
      { event: "proxy_login_refused", reason: verdict.reason, ip: clientIp },
      "Proxy sign-in refused"
    )
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    )
  }

  const [settings] = await db.select().from(appSettings).limit(1)
  if (!settings) return seeOther("/setup")

  // The key comes from the row just read, not from a second query, so it always
  // belongs to the password settings used for the session below.
  const key = unwrapSchedulerKey(settings.encryptedSchedulerKey)
  if (!key) {
    log.info(
      { event: "proxy_login_needs_password", ip: clientIp },
      "Proxy sign-in has no stored key to unwrap, password needed once"
    )
    return seeOther("/login?proxy=password")
  }

  try {
    const fingerprint = masterKeyFingerprint(settings.passwordHash, settings.encryptionSalt)
    await createSession(key.toString("hex"), fingerprint, settings.sessionTimeoutMinutes)
    startScheduler(key)
  } catch (err) {
    log.error(
      { route: "GET /api/auth/proxy", error: errMsg(err) },
      "Session creation failed after proxy sign-in"
    )
    return seeOther("/login?proxy=failed")
  }

  log.info({ event: "proxy_login_success", ip: clientIp }, "Proxy sign-in")
  return seeOther("/")
}
