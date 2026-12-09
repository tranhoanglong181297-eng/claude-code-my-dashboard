import { getAdminDb } from "@/lib/firebase/admin"

import {
  ADMIN_ROLE_ID,
  isAdminIdentifier,
} from "@/lib/auth/permissions"

type UserAuthorization = {
  roles: string[]
  isAdmin: boolean
}

// NextAuth chạy callback `jwt` mỗi lần gọi auth() (proxy, /api/auth/session,
// mỗi request RSC/prefetch). Nếu truy vấn Firestore ở mỗi lần thì mỗi request
// bị chậm hàng giây. Dùng cache trong bộ nhớ theo kiểu stale-while-revalidate:
//  - Còn mới (< FRESH_MS): trả ngay.
//  - Đã cũ: trả ngay giá trị cũ và làm mới ngầm (không chặn request).
//  - Chưa có cache: chờ truy vấn một lần (các request đồng thời dùng chung).
const FRESH_MS = 60_000

type CacheEntry = { value: UserAuthorization; fetchedAt: number }

const globalForAuthz = globalThis as unknown as {
  __authzCache?: Map<string, CacheEntry>
  __authzInflight?: Map<string, Promise<UserAuthorization>>
}
const cache = (globalForAuthz.__authzCache ??= new Map<string, CacheEntry>())
const inflight = (globalForAuthz.__authzInflight ??= new Map<
  string,
  Promise<UserAuthorization>
>())

export async function getUserAuthorization(
  uid: string,
  email?: string | null,
  username?: string | null
): Promise<UserAuthorization> {
  if (isAdminIdentifier(email) || isAdminIdentifier(username)) {
    return { roles: [ADMIN_ROLE_ID], isAdmin: true }
  }

  const cached = cache.get(uid)
  if (cached) {
    if (Date.now() - cached.fetchedAt >= FRESH_MS) {
      void refreshAuthorization(uid)
    }
    return cached.value
  }

  return refreshAuthorization(uid)
}

function refreshAuthorization(uid: string): Promise<UserAuthorization> {
  const existing = inflight.get(uid)
  if (existing) return existing

  const promise = loadUserAuthorization(uid)
    .then((value) => {
      if (value) {
        cache.set(uid, { value, fetchedAt: Date.now() })
        return value
      }
      return cache.get(uid)?.value ?? { roles: [], isAdmin: false }
    })
    .finally(() => {
      inflight.delete(uid)
    })

  inflight.set(uid, promise)
  return promise
}

// Trả về null khi lỗi để không cache kết quả lỗi.
async function loadUserAuthorization(
  uid: string
): Promise<UserAuthorization | null> {
  try {
    const db = getAdminDb()
    const [profileSnapshot, assignmentsSnapshot] = await Promise.all([
      db.collection("users").doc(uid).get(),
      db.collection("users_roles").where("uid", "==", uid).get(),
    ])

    const profile = profileSnapshot.data()
    const roles = assignmentsSnapshot.docs
      .map((document) => document.data().roleId)
      .filter((roleId): roleId is string => typeof roleId === "string")

    const hasAdminIdentifier = [profile?.email, profile?.username, profile?.name]
      .some((value) => typeof value === "string" && isAdminIdentifier(value))
    const isAdmin =
      hasAdminIdentifier || roles.includes(ADMIN_ROLE_ID)

    return { roles, isAdmin }
  } catch (error) {
    console.error("Failed to load user authorization from Firestore:", error)
    return null
  }
}
