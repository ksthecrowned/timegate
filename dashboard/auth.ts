import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "@/auth.config";
import { REFRESH_TOKEN_ERROR } from "@/lib/auth/constants";
import { getAccessTokenExpiry } from "@/lib/auth/jwt-utils";
import {
  refreshAccessToken,
  shouldRefreshAccessToken,
} from "@/lib/auth/refresh-access-token";
import { isRefreshEnabled } from "@/lib/auth/env";
import { HttpError } from "@/lib/http/errors";
import {
  companyChoices,
  fetchSubscriptionStatus,
  fetchTimeGateMe,
  loginTimeGate,
  logoutAdmin,
} from "@/lib/auth/timegate-auth";
import { mapSubscriptionSessionFields } from "@/lib/auth/subscription-session";
import { isDashboardRole } from "@/lib/timegate/roles";

/** La page de connexion reconnaît ce code et demande quelle entreprise ouvrir. */
class CompanyChoiceRequired extends CredentialsSignin {
  code = "company_choice";
}

class TooManyAttempts extends CredentialsSignin {
  code = "too_many_attempts";
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      id: "credentials",
      name: "Email et mot de passe",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Mot de passe", type: "password" },
        companyId: { label: "Entreprise", type: "text" },
      },
      async authorize(credentials) {
        const email = credentials?.email;
        const password = credentials?.password;
        const companyId = credentials?.companyId;
        if (typeof email !== "string" || typeof password !== "string") {
          return null;
        }

        try {
          const login = await loginTimeGate({
            email: email.trim(),
            password,
            companyId: typeof companyId === "string" && companyId ? companyId : undefined,
          });

          const accessToken = login.access_token;
          const refreshToken = login.refresh_token;
          if (!refreshToken) {
            console.error("[auth] login missing refresh_token");
            return null;
          }

          const [me, subscription] = await Promise.all([
            fetchTimeGateMe(accessToken),
            fetchSubscriptionStatus(accessToken),
          ]);

          if (!isDashboardRole(me.role)) {
            return null;
          }

          return {
            id: me.id,
            email: me.email,
            firstName: me.firstName,
            lastName: me.lastName,
            role: me.role,
            companyId: me.companyId,
            ...mapSubscriptionSessionFields(subscription),
            accessToken,
            refreshToken,
            accessTokenExpires: getAccessTokenExpiry(accessToken),
          };
        } catch (error) {
          if (companyChoices(error).length) throw new CompanyChoiceRequired();
          if (error instanceof HttpError && error.status === 429) throw new TooManyAttempts();
          console.error("[auth] login failed:", error);
          return null;
        }
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger, session }) {
      if (trigger === "update" && session) {
        return {
          ...token,
          ...session,
          user: session.user ? { ...token.user, ...session.user } : token.user,
        };
      }

      if (user) {
        return {
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            companyId: user.companyId,
            subscriptionActive: user.subscriptionActive,
            subscriptionReadOnly: user.subscriptionReadOnly,
            subscriptionBlocked: user.subscriptionBlocked,
            subscriptionStatus: user.subscriptionStatus,
          },
          accessToken: user.accessToken,
          refreshToken: user.refreshToken,
          accessTokenExpires: user.accessTokenExpires,
        };
      }

      if (
        token.accessTokenExpires &&
        !shouldRefreshAccessToken(token.accessTokenExpires)
      ) {
        return token;
      }

      if (isRefreshEnabled() && token.refreshToken) {
        return refreshAccessToken(token);
      }

      if (token.accessTokenExpires && Date.now() >= token.accessTokenExpires) {
        return { ...token, error: REFRESH_TOKEN_ERROR };
      }

      return token;
    },
  },
  events: {
    async signOut(message) {
      const token = "token" in message ? message.token : undefined;
      const refreshToken =
        token && typeof token === "object" && "refreshToken" in token
          ? (token.refreshToken as string | undefined)
          : undefined;
      await logoutAdmin(refreshToken);
    },
  },
});
