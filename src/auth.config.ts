import type { NextAuthConfig } from "next-auth"

export const authConfig = {
  pages: {
    signIn: "/sign-in",
  },
  callbacks: {
    // Không truy vấn Firestore ở đây: proxy chạy cho MỌI request nên chỉ được
    // giải mã cookie JWT. Việc làm mới quyền nằm ở auth.ts (có TTL).
    async jwt({ token, user }) {
      if (user) {
        token.uid = user.id
        token.roles = user.roles
        token.isAdmin = user.isAdmin
      }
      return token
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.uid as string
        session.user.roles = token.roles ?? []
        session.user.isAdmin = token.isAdmin ?? false
      }
      return session
    },
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user
      const isAuthPage =
        nextUrl.pathname.startsWith("/sign-in") ||
        nextUrl.pathname.startsWith("/sign-up") ||
        nextUrl.pathname.startsWith("/forgot-password")
      const isLandingPage = nextUrl.pathname.startsWith("/landing")

      if (isAuthPage) {
        if (isLoggedIn) {
          return Response.redirect(new URL("/dashboard", nextUrl))
        }
        return true
      }

      if (isLandingPage) {
        return true
      }

      // For all other pages (including / and dashboard pages), require login
      return isLoggedIn
    },
  },
  providers: [], // Will be populated with actual providers in auth.ts
} satisfies NextAuthConfig
