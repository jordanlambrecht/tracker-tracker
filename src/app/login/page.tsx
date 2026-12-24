// src/app/login/page.tsx

import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { readSession, STALE_SESSION_MESSAGE } from "@/lib/auth"
import { db } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import { verifyProxyAuth } from "@/lib/proxy-auth"
import { LoginForm } from "./LoginForm"

const PROXY_PASSWORD_NOTICE =
  "Enter your master password once. After that, your single sign-on opens the app by itself."

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ proxy?: string; signedout?: string }>
}) {
  await connection()

  const [settings] = await db
    .select({ id: appSettings.id, username: appSettings.username })
    .from(appSettings)
    .limit(1)

  if (!settings) {
    redirect("/setup")
  }

  const session = await readSession()
  if (session?.status === "valid") {
    redirect("/")
  }

  // An authenticating reverse proxy already signed this visitor in, so skip the form.
  // Not after Log Out, and not when the proxy route itself sent the browser back here.
  const params = await searchParams
  if (!params.proxy && !params.signedout && verifyProxyAuth(await headers()).ok) {
    redirect("/api/auth/proxy")
  }

  const notice =
    session?.status === "stale"
      ? STALE_SESSION_MESSAGE
      : params.proxy === "password"
        ? PROXY_PASSWORD_NOTICE
        : null

  return <LoginForm hasUsername={!!settings.username} notice={notice} />
}
