import { apiKey } from "@better-auth/api-key"
import { db } from "@nonete/db"
import * as schema from "@nonete/db/schema/auth"
import { env } from "@nonete/env/server"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { admin, organization } from "better-auth/plugins"
import { buildGenericOAuthPlugin } from "#auth/oauth"
import { ac, roles } from "#auth/permissions"

export function createAuth() {
  const oauthPlugin = buildGenericOAuthPlugin()
  const oauthEnabled = oauthPlugin !== null

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: schema,
    }),
    trustedOrigins: [env.CORS_ORIGIN],
    emailAndPassword: {
      enabled: true,
    },
    session: {
      cookieCache: {
        enabled: true,
        maxAge: 60,
      },
    },
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    advanced: {
      defaultCookieAttributes: {
        sameSite: "lax",
        secure: true,
        httpOnly: true,
      },
    },
    plugins: [
      admin(),
      // No per-key rate limit: agents read many pages (`llms.txt`, `llm.txt`)
      // and each one validates the key twice (frontend and backend).
      // `metadata` holds the key's scope (organizations and permissions).
      apiKey({
        enableSessionForAPIKeys: true,
        enableMetadata: true,
        rateLimit: { enabled: false },
      }),
      organization({
        teams: {
          enabled: true,
        },
        ac,
        roles,
        dynamicAccessControl: {
          enabled: true,
        },
      }),
      ...(oauthEnabled ? [oauthPlugin] : []),
    ],
  })
}

export const auth = createAuth()
