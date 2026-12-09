import { getAuth, type Auth } from "firebase-admin/auth"

import { getAdminApp } from "@/lib/firebase/admin"

// Kept separate from admin.ts on purpose: "firebase-admin/auth" pulls in
// jwks-rsa -> jose (ESM-only), which fails to load in the middleware (proxy)
// bundle. Only API routes that really need Firebase Auth import this file.
let cachedAuth: Auth | null = null

export function getAdminAuth(): Auth {
  if (!cachedAuth) {
    cachedAuth = getAuth(getAdminApp())
  }
  return cachedAuth
}
