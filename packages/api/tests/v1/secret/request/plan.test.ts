import { describe, expect, test } from "bun:test"
import { type SecretRow, secretRow } from "@nonete/db/testing"
import type { SecretValues } from "#lib/crypto/cipher"
import {
  loggedUrl,
  type PlanResult,
  planRequest,
  type RequestInput,
  type UsableSecret,
} from "#v1/secret/request/plan"

const vortex = secretRow({
  name: "vortex",
  fieldNames: ["key", "secret"],
  origins: ["https://vortex.acme.lan"],
})
const skylight = secretRow({
  id: "00000000-0000-4000-8000-000000000002",
  name: "skylight",
  fieldNames: ["token"],
  origins: ["http://10.0.0.5:3003"],
})
const wildcard = secretRow({
  id: "00000000-0000-4000-8000-000000000003",
  name: "cloud",
  fieldNames: ["token"],
  origins: ["https://*.example.com"],
})

// Shared by `ana` with `equipo-docs`: same name as the caller's own.
const sharedVortex = secretRow({
  id: "00000000-0000-4000-8000-000000000004",
  userId: "ana",
  name: "vortex",
  fieldNames: ["key", "secret"],
  origins: ["https://vortex.equipo.lan"],
})

const VALUES: Record<string, SecretValues> = {
  vortex: { key: "vortex-key-value", secret: "vortex-secret-value" },
  skylight: { token: "skylight-token" },
  cloud: { token: "cloud-token" },
  "equipo-docs/vortex": { key: "ana-key-value", secret: "ana-secret-value" },
}

function own(row: SecretRow): UsableSecret {
  return { address: row.name, secret: row }
}

function shared(slug: string, row: SecretRow): UsableSecret {
  return { address: `${slug}/${row.name}`, secret: row }
}

function valuesOf(usable: UsableSecret): SecretValues | null {
  return VALUES[usable.address] ?? null
}

const SECRETS = [
  own(vortex),
  own(skylight),
  own(wildcard),
  shared("equipo-docs", sharedVortex),
]

function plan(
  input: RequestInput,
  secrets: UsableSecret[] = SECRETS,
  values: (usable: UsableSecret) => SecretValues | null = valuesOf
): PlanResult {
  return planRequest(input, secrets, values)
}

function refusal(result: PlanResult): string {
  if (result.ok) throw new Error("expected a refusal")
  return result.refusal.reason
}

function rendered(result: PlanResult) {
  if (!result.ok) throw new Error(`refused: ${result.refusal.reason}`)
  const values = new Map<string, SecretValues>()
  for (const usable of result.plan.secrets) {
    const usableValues = valuesOf(usable)
    if (usableValues !== null) values.set(usable.address, usableValues)
  }
  return result.plan.render(values)
}

const vortexHeaders = {
  "X-Api-Key": "{{vortex.key}}",
  "X-Api-Secret": "{{vortex.secret}}",
}

describe("planRequest", () => {
  test("renders two headers with the stored values", () => {
    const { request } = rendered(
      plan({
        method: "GET",
        url: "https://vortex.acme.lan/read/stacks",
        headers: vortexHeaders,
      })
    )

    expect(request.url).toBe("https://vortex.acme.lan/read/stacks")
    expect(request.headers.get("x-api-key")).toBe("vortex-key-value")
    expect(request.headers.get("x-api-secret")).toBe("vortex-secret-value")
    expect(request.body).toBeUndefined()
  })

  test("sends to a private address its secret lists", () => {
    const result = plan({
      method: "GET",
      url: "http://10.0.0.5:3003/v1/sites",
      headers: { Authorization: "Bearer {{skylight.token}}" },
    })

    expect(rendered(result).request.headers.get("authorization")).toBe(
      "Bearer skylight-token"
    )
  })

  test("refuses an origin the secret doesn't list, naming its origins", () => {
    const reason = refusal(
      plan({
        method: "GET",
        url: "https://evil.example/collect",
        headers: vortexHeaders,
      })
    )

    expect(reason).toContain('"vortex"')
    expect(reason).toContain("https://vortex.acme.lan")
    expect(reason).not.toContain("vortex-key-value")
  })

  test("with two secrets, the origin must be allowed by both", () => {
    const reason = refusal(
      plan({
        method: "GET",
        url: "https://vortex.acme.lan/x",
        headers: { A: "{{vortex.key}}", B: "{{skylight.token}}" },
      })
    )

    expect(reason).toContain('"skylight"')
  })

  test("a wildcard origin covers subdomains, not the bare host", () => {
    const headers = { Authorization: "Bearer {{cloud.token}}" }

    expect(
      plan({ method: "GET", url: "https://api.example.com/x", headers }).ok
    ).toBe(true)
    expect(
      plan({ method: "GET", url: "https://example.com/x", headers }).ok
    ).toBe(false)
  })

  test("refuses a write method on a secret without allowWrite", () => {
    const reason = refusal(
      plan({
        method: "DELETE",
        url: "http://10.0.0.5:3003/v1/sites/1",
        headers: { Authorization: "Bearer {{skylight.token}}" },
      })
    )

    expect(reason).toContain("only allows reading methods")
  })

  test("allows a write method on a secret with allowWrite", () => {
    const writable = { ...vortex, allowWrite: true }

    expect(
      plan(
        {
          method: "POST",
          url: "https://vortex.acme.lan/execute",
          headers: vortexHeaders,
          body: { type: "DeployStack" },
        },
        [own(writable)]
      ).ok
    ).toBe(true)
  })

  test("refuses a placeholder in the body unless the secret allows it", () => {
    const input: RequestInput = {
      method: "POST",
      url: "https://vortex.acme.lan/login",
      body: { secret: "{{vortex.secret}}" },
    }
    const writable = { ...vortex, allowWrite: true }

    expect(refusal(plan(input, [own(writable)]))).toContain(
      "can't be used in the body"
    )
    expect(plan(input, [own({ ...writable, allowInBody: true })]).ok).toBe(true)
  })

  test("refuses a placeholder in the URL unless the secret allows it", () => {
    const input: RequestInput = {
      method: "GET",
      url: "https://vortex.acme.lan/read?token={{vortex.key}}",
    }

    expect(refusal(plan(input))).toContain("can't be used in the URL")
    expect(
      rendered(plan(input, [own({ ...vortex, allowInUrl: true })])).request.url
    ).toBe("https://vortex.acme.lan/read?token=vortex-key-value")
  })

  test("refuses a placeholder in the origin", () => {
    expect(
      refusal(plan({ method: "GET", url: "https://{{vortex.key}}/api" }))
    ).toContain("scheme, host or port")
  })

  test("refuses a request without any placeholder", () => {
    expect(
      refusal(plan({ method: "GET", url: "https://example.com" }))
    ).toContain("only sends requests that use one of your secrets")
  })

  test("refuses an unknown secret or field", () => {
    expect(
      refusal(
        plan({
          method: "GET",
          url: "https://vortex.acme.lan",
          headers: { A: "{{grafana.token}}" },
        })
      )
    ).toContain('no secret named "grafana"')
    expect(
      refusal(
        plan({
          method: "GET",
          url: "https://vortex.acme.lan",
          headers: { A: "{{vortex.token}}" },
        })
      )
    ).toContain('no field "token"')
  })

  test("refuses a secret that can't be decrypted", () => {
    const message = refusal(
      plan(
        {
          method: "GET",
          url: "https://vortex.acme.lan",
          headers: vortexHeaders,
        },
        [own(vortex)],
        () => null
      )
    )
    expect(message).toContain("can't be decrypted")
    expect(message).toContain("/me/secrets")
  })

  test.each(["Host", "content-length", "Transfer-Encoding"])(
    "refuses the %p header",
    (name) => {
      expect(
        refusal(
          plan({
            method: "GET",
            url: "https://vortex.acme.lan",
            headers: { [name]: "intranet.acme.lan", A: "{{vortex.key}}" },
          })
        )
      ).toContain(name.toLowerCase())
    }
  )

  test("refuses a body on a GET", () => {
    expect(
      refusal(
        plan({
          method: "GET",
          url: "https://vortex.acme.lan",
          headers: vortexHeaders,
          body: "x",
        })
      )
    ).toContain("takes no body")
  })

  test("a malformed placeholder is refused, quoted", () => {
    expect(
      refusal(
        plan({
          method: "GET",
          url: "https://vortex.acme.lan",
          headers: { A: "{{vortex}}" },
        })
      )
    ).toContain("{{vortex}}")
  })

  test("a JSON body gets its string leaves substituted, templates kept, and a JSON content type", () => {
    const writable = { ...vortex, allowWrite: true, allowInBody: true }
    const { request } = rendered(
      plan(
        {
          method: "POST",
          url: "https://vortex.acme.lan/execute",
          body: {
            auth: { key: "{{vortex.key}}" },
            list: ["{{vortex.secret}}", 3],
            note: "{{ $labels.instance }}",
          },
        },
        [own(writable)]
      )
    )

    expect(request.headers.get("content-type")).toBe("application/json")
    expect(JSON.parse(request.body ?? "")).toEqual({
      auth: { key: "vortex-key-value" },
      list: ["vortex-secret-value", 3],
      note: "{{ $labels.instance }}",
    })
  })

  test("lists each rendered placeholder for masking", () => {
    const { placeholders } = rendered(
      plan({
        method: "GET",
        url: "https://vortex.acme.lan",
        headers: vortexHeaders,
      })
    )

    expect(placeholders).toEqual([
      { label: "vortex.key", text: "vortex-key-value" },
      { label: "vortex.secret", text: "vortex-secret-value" },
    ])
  })
})

describe("planRequest with shared secrets", () => {
  test("an own secret and a shared one with the same name stay apart", () => {
    const { request } = rendered(
      plan({
        method: "GET",
        url: "https://vortex.equipo.lan/read",
        headers: { "X-Api-Key": "{{equipo-docs/vortex.key}}" },
      })
    )
    expect(request.headers.get("x-api-key")).toBe("ana-key-value")

    const ownRequest = rendered(
      plan({
        method: "GET",
        url: "https://vortex.acme.lan/read",
        headers: { "X-Api-Key": "{{vortex.key}}" },
      })
    ).request
    expect(ownRequest.headers.get("x-api-key")).toBe("vortex-key-value")
  })

  test("the plan lists the shared secret by its address", () => {
    const result = plan({
      method: "GET",
      url: "https://vortex.equipo.lan/read",
      headers: { "X-Api-Key": "{{equipo-docs/vortex.key}}" },
    })
    if (!result.ok) throw new Error(result.refusal.reason)
    expect(result.plan.secrets.map((each) => each.address)).toEqual([
      "equipo-docs/vortex",
    ])
  })

  test("a shared secret keeps its own rules, named by its address", () => {
    expect(
      refusal(
        plan({
          method: "POST",
          url: "https://vortex.equipo.lan/write",
          headers: { "X-Api-Key": "{{equipo-docs/vortex.key}}" },
        })
      )
    ).toContain('Secret "equipo-docs/vortex" only allows reading methods')
  })

  test("a prefix the secret doesn't come through is refused, naming both", () => {
    const message = refusal(
      plan({
        method: "GET",
        url: "https://vortex.equipo.lan/read",
        headers: { "X-Api-Key": "{{acme/vortex.key}}" },
      })
    )
    expect(message).toContain('No secret "vortex"')
    expect(message).toContain('through "acme"')
  })

  test("a malformed prefixed placeholder is refused, quoted", () => {
    expect(
      refusal(
        plan({
          method: "GET",
          url: "https://vortex.equipo.lan/read",
          headers: { "X-Api-Key": "{{equipo-docs/vortex}}" },
        })
      )
    ).toContain("{{equipo-docs/vortex}}")
  })

  test("an unreadable shared secret is refused saying only its owner can fix it", () => {
    expect(
      refusal(
        plan(
          {
            method: "GET",
            url: "https://vortex.equipo.lan/read",
            headers: { "X-Api-Key": "{{equipo-docs/vortex.key}}" },
          },
          SECRETS,
          () => null
        )
      )
    ).toContain("only its owner can save its values again")
  })

  test("an address two shared secrets answer to is refused as ambiguous", () => {
    const other = secretRow({ ...sharedVortex, id: "x", userId: "marta" })
    expect(
      refusal(
        plan(
          {
            method: "GET",
            url: "https://vortex.equipo.lan/read",
            headers: { "X-Api-Key": "{{equipo-docs/vortex.key}}" },
          },
          [shared("equipo-docs", sharedVortex), shared("equipo-docs", other)]
        )
      )
    ).toContain('Two secrets are shared with you as "equipo-docs/vortex"')
  })

  test("masks a shared value under its address", () => {
    const { placeholders } = rendered(
      plan({
        method: "GET",
        url: "https://vortex.equipo.lan/read",
        headers: { "X-Api-Key": "{{equipo-docs/vortex.key}}" },
      })
    )
    expect(placeholders).toEqual([
      { label: "equipo-docs/vortex.key", text: "ana-key-value" },
    ])
  })
})

describe("loggedUrl", () => {
  test("drops the query and fragment and keeps placeholders as written", () => {
    expect(
      loggedUrl("https://vortex.acme.lan/read/stacks?token={{vortex.key}}")
    ).toBe("https://vortex.acme.lan/read/stacks")
    expect(loggedUrl("https://a.b/{{x.y}}#frag")).toBe("https://a.b/{{x.y}}")
  })
})
