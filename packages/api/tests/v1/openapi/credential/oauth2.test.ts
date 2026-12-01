import { beforeEach, describe, expect, test } from "bun:test"
import type { FetchInit } from "#lib/http/send"
import {
  accessToken,
  clearTokenCache,
  credentialApplication,
  keptFor,
  type TokenFailure,
  type TokenOptions,
  tokenFailureMessage,
  tokenFailureText,
} from "#v1/openapi/credential/oauth2"
import type { OAuth2Secret } from "#v1/openapi/credential/secret"

const TOKEN_URL =
  "https://sso.acme.lan/realms/master/protocol/openid-connect/token"
const SECRET = "secreto-del-client"

const client: OAuth2Secret = {
  kind: "oauth2",
  tokenUrl: TOKEN_URL,
  clientId: "colofon",
  clientSecret: SECRET,
  scope: null,
  clientAuth: "body",
}

type Asked = { url: string; init: FetchInit; form: URLSearchParams }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

/**
 * Token options whose fetch answers each request with the next of
 * `answers` (the last one repeated), on a clock the test moves.
 */
function tokenServer(...answers: (() => Response)[]) {
  const asked: Asked[] = []
  const clock = { now: 1_000_000 }
  const options: TokenOptions = {
    fetch: async (url, init) => {
      asked.push({ url, init, form: new URLSearchParams(String(init.body)) })
      const answer = answers[Math.min(asked.length, answers.length) - 1]
      if (answer === undefined) throw new Error("no answer")
      return answer()
    },
    unverified: false,
    now: () => clock.now,
  }
  return { options, asked, clock }
}

function granted(token: string, expiresIn: unknown = 60) {
  return () =>
    json({ access_token: token, token_type: "Bearer", expires_in: expiresIn })
}

beforeEach(() => {
  clearTokenCache()
})

describe("asking for the token", () => {
  test("posts the client credentials grant with the client in the form, following no redirect", async () => {
    const { options, asked } = tokenServer(granted("token-1"))

    const result = await accessToken(client, options)

    expect(result).toEqual({ ok: true, token: "token-1" })
    expect(asked).toHaveLength(1)
    expect(asked[0]?.url).toBe(TOKEN_URL)
    expect(asked[0]?.init.method).toBe("POST")
    expect(asked[0]?.init.redirect).toBe("manual")
    expect(new Headers(asked[0]?.init.headers).get("content-type")).toBe(
      "application/x-www-form-urlencoded"
    )
    expect(Object.fromEntries(asked[0]?.form ?? [])).toEqual({
      grant_type: "client_credentials",
      client_id: "colofon",
      client_secret: SECRET,
    })
  })

  test("with basic, the client goes form-encoded in Authorization and the scope in the form", async () => {
    const { options, asked } = tokenServer(granted("token-1"))

    await accessToken(
      {
        ...client,
        clientId: "mi client",
        clientSecret: "a:b+c",
        clientAuth: "basic",
        scope: "openid roles",
      },
      options
    )

    const expected = Buffer.from("mi+client:a%3Ab%2Bc").toString("base64")
    expect(new Headers(asked[0]?.init.headers).get("authorization")).toBe(
      `Basic ${expected}`
    )
    expect(Object.fromEntries(asked[0]?.form ?? [])).toEqual({
      grant_type: "client_credentials",
      scope: "openid roles",
    })
  })

  test("doesn't verify the certificate only when the API allows it", async () => {
    const { options, asked } = tokenServer(granted("token-1"))

    await accessToken(client, { ...options, unverified: true })

    expect(asked[0]?.init.tls).toEqual({ rejectUnauthorized: false })
  })
})

describe("keeping the token", () => {
  test("is kept until shortly before it expires, then asked for again", async () => {
    const { options, asked, clock } = tokenServer(
      granted("token-1"),
      granted("token-2")
    )

    await accessToken(client, options)
    clock.now += 47_000
    const kept = await accessToken(client, options)
    clock.now += 2000
    const renewed = await accessToken(client, options)

    expect(kept).toEqual({ ok: true, token: "token-1" })
    expect(renewed).toEqual({ ok: true, token: "token-2" })
    expect(asked).toHaveLength(2)
  })

  test("renews 30 s before at most, or a fifth of a short lifetime", () => {
    expect(keptFor(60)).toBe(48_000)
    expect(keptFor(300)).toBe(270_000)
    expect(keptFor(5)).toBe(4000)
    expect(keptFor(null)).toBe(60_000)
  })

  test("reads expires_in written as text, and keeps one without it a minute", async () => {
    const { options, clock } = tokenServer(
      granted("token-1", "300"),
      granted("token-2", null),
      granted("token-3")
    )

    await accessToken(client, options)
    clock.now += 269_000
    expect(await accessToken(client, options)).toEqual({
      ok: true,
      token: "token-1",
    })
    clock.now += 2000
    expect(await accessToken(client, options)).toEqual({
      ok: true,
      token: "token-2",
    })
    clock.now += 59_000
    expect(await accessToken(client, options)).toEqual({
      ok: true,
      token: "token-2",
    })
  })

  test("fresh forgets the kept one", async () => {
    const { options, asked } = tokenServer(
      granted("token-1"),
      granted("token-2")
    )

    await accessToken(client, options)
    const fresh = await accessToken(client, options, true)

    expect(fresh).toEqual({ ok: true, token: "token-2" })
    expect(asked).toHaveLength(2)
  })

  test("an edited credential asks for its own token", async () => {
    const { options, asked } = tokenServer(
      granted("token-1"),
      granted("token-2")
    )

    await accessToken(client, options)
    const edited = await accessToken({ ...client, scope: "roles" }, options)

    expect(edited).toEqual({ ok: true, token: "token-2" })
    expect(asked).toHaveLength(2)
  })

  test("concurrent calls share one request", async () => {
    const { options, asked } = tokenServer(granted("token-1"))

    const both = await Promise.all([
      accessToken(client, options),
      accessToken(client, options),
    ])

    expect(both).toEqual([
      { ok: true, token: "token-1" },
      { ok: true, token: "token-1" },
    ])
    expect(asked).toHaveLength(1)
  })

  test("a failure isn't kept", async () => {
    const { options, asked } = tokenServer(
      () => json({ error: "temporarily_unavailable" }, 503),
      granted("token-1")
    )

    expect((await accessToken(client, options)).ok).toBe(false)
    expect(await accessToken(client, options)).toEqual({
      ok: true,
      token: "token-1",
    })
    expect(asked).toHaveLength(2)
  })
})

describe("failures", () => {
  async function failureOf(answer: () => Response): Promise<TokenFailure> {
    const { options } = tokenServer(answer)
    const result = await accessToken(client, options)
    if (result.ok) throw new Error("expected a failure")
    return result.failure
  }

  test("a redirect is refused, not followed", async () => {
    const { options, asked } = tokenServer(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://otro.example/token" },
        })
    )

    const result = await accessToken(client, options)

    expect(result).toEqual({
      ok: false,
      failure: { kind: "redirect", status: 302 },
    })
    expect(asked).toHaveLength(1)
  })

  test("a refusal keeps the OAuth2 error, the secret masked", async () => {
    const failure = await failureOf(() =>
      json(
        {
          error: "unauthorized_client",
          error_description: `Invalid client secret ${SECRET}`,
        },
        401
      )
    )

    expect(failure).toEqual({
      kind: "refused",
      status: 401,
      error: "unauthorized_client",
      description: "Invalid client secret [credential]",
    })
    expect(tokenFailureText(failure, "keycloak")).toBe(
      "keycloak's token URL refused the client credentials (401: unauthorized_client - Invalid client secret [credential])"
    )
    expect(tokenFailureMessage(failure)).toBe(
      "La URL del token rechazó el client (401: unauthorized_client - Invalid client secret [credential])"
    )
  })

  test("an answer without access_token, or not JSON, is invalid", async () => {
    expect(await failureOf(() => json({ token_type: "Bearer" }))).toEqual({
      kind: "invalid",
    })
    expect(await failureOf(() => new Response("<html>"))).toEqual({
      kind: "invalid",
    })
  })

  test("only bearer tokens are sent", async () => {
    expect(
      await failureOf(() => json({ access_token: "t", token_type: "mac" }))
    ).toEqual({ kind: "token-type", tokenType: "mac" })
  })

  test("an unreachable token URL is described without the secret", async () => {
    const options: TokenOptions = {
      fetch: async () => {
        throw new Error(`connect failed for ${SECRET}`)
      },
      unverified: false,
    }

    const result = await accessToken(client, options)

    if (result.ok) throw new Error("expected a failure")
    expect(tokenFailureText(result.failure, "keycloak")).toBe(
      "Couldn't get keycloak's access token: The request failed: connect failed for [credential]"
    )
  })
})

describe("credentialApplication", () => {
  test("an oauth2 credential sends its token as bearer and masks the token and the secret", async () => {
    const { options } = tokenServer(granted("token-largo"))

    const applied = await credentialApplication(client, "keycloak", options)

    if (!applied.ok) throw new Error("expected an application")
    expect(applied.application.headers).toEqual([
      { name: "authorization", value: "Bearer token-largo" },
    ])
    const masked = applied.application.masked.map((each) => each.text)
    expect(masked).toContain("token-largo")
    expect(masked).toContain(SECRET)
  })

  test("another kind goes as it is, asking for nothing", async () => {
    const { options, asked } = tokenServer(granted("token-largo"))

    const applied = await credentialApplication(
      { kind: "bearer", token: "token-fijo" },
      "grafana",
      options
    )

    expect(applied.ok).toBe(true)
    expect(asked).toHaveLength(0)
  })
})
