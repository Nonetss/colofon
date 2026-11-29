import { describe, expect, test } from "bun:test"
import { maskedServers, restoreMasked } from "#v1/mcp-server/mcp/masking"
import type { ConfiguredServer } from "#v1/mcp-server/runner/config"

const tickets: ConfiguredServer = {
  name: "tickets",
  command: "uvx",
  args: ["tickets-mcp"],
  env: { TICKETS_TOKEN: "s3cret", TICKETS_URL: "https://tickets.example" },
}

function withEnv(env: Record<string, string>): ConfiguredServer {
  return { ...tickets, env }
}

describe("maskedServers", () => {
  test("hides every env value and keeps the rest", () => {
    expect(maskedServers([tickets])).toEqual([
      withEnv({ TICKETS_TOKEN: "***", TICKETS_URL: "***" }),
    ])
    expect(tickets.env.TICKETS_TOKEN).toBe("s3cret")
  })
})

describe("restoreMasked", () => {
  test("a masked value keeps what is stored for that server and variable", () => {
    const sent = withEnv({ TICKETS_TOKEN: "***", TICKETS_URL: "https://new" })

    expect(restoreMasked([sent], [tickets])).toEqual({
      ok: true,
      servers: [
        withEnv({ TICKETS_TOKEN: "s3cret", TICKETS_URL: "https://new" }),
      ],
    })
  })

  test("a real value replaces the stored one", () => {
    const sent = withEnv({ TICKETS_TOKEN: "other" })

    expect(restoreMasked([sent], [tickets])).toEqual({
      ok: true,
      servers: [sent],
    })
  })

  test("a masked value of a new server is refused naming both", () => {
    const sent = { ...withEnv({ TOKEN: "***" }), name: "nuevo" }

    expect(restoreMasked([sent], [tickets])).toEqual({
      ok: false,
      problem:
        "«nuevo»: «env.TOKEN» es «***» y no hay un valor guardado: escribe el valor",
    })
  })

  test("a masked value of a new variable is refused, inherited names included", () => {
    for (const variable of ["OTHER", "constructor"]) {
      const reading = restoreMasked([withEnv({ [variable]: "***" })], [tickets])

      expect(reading).toMatchObject({
        ok: false,
        problem: expect.stringContaining(`env.${variable}`),
      })
    }
  })
})
