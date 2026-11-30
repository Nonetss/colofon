import { describe, expect, test } from "bun:test"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { ranResult } from "#tests/fixtures/ssh"
import { maintenance, noticesAbout } from "#tests/v1/mcp/tools/helpers"
import type { SshExecutor } from "#v1/mcp/tools/ssh"
import {
  type SshAccess,
  sshCredentialsTool,
  sshDeleteServerTool,
  sshSaveGroupTool,
  sshSaveServerTool,
  sshServersTool,
  sshTool,
} from "#v1/mcp/tools/ssh"

const origin = "https://docs.example.org"
const FINGERPRINT = "SHA256:I520qRN87MRSrUtwVFKCqMuJFs9m1UzuW8O2DcReEE8"
const NOW = "2026-01-01T00:00:00.000Z"

type ServersList = Awaited<ReturnType<SshAccess["servers"]>>
type OwnServer = ServersList["servers"][number]
type SharedServer = ServersList["shared"][number]
type Group = Awaited<ReturnType<SshAccess["groups"]>>["groups"][number]

const web: OwnServer = {
  id: "server-1",
  name: "web-1",
  description: "El servidor web",
  host: "10.0.0.12",
  port: 22,
  hostKeyFingerprint: FINGERPRINT,
  hostKeyAlgorithm: "ssh-ed25519",
  status: "usable",
  credential: {
    id: "cred-1",
    name: "deploy",
    reference: "deploy",
    username: "deploy",
  },
  groups: [{ id: "group-1", name: "web" }],
  lastUsedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
}

const db: SharedServer = {
  id: "server-2",
  name: "db-1",
  description: null,
  host: "10.0.0.20",
  port: 2222,
  hostKeyFingerprint: FINGERPRINT,
  hostKeyAlgorithm: null,
  status: "credential-unavailable",
  username: null,
  organization: { id: "org-1", name: "Infra", slug: "infra" },
  group: { id: "group-9", name: "datos" },
  ownerName: "Luis",
  address: "infra/datos/db-1",
}

const webGroup: Group = {
  id: "group-1",
  name: "web",
  description: null,
  servers: [{ id: "server-1", name: "web-1" }],
  organizations: [],
  createdAt: NOW,
  updatedAt: NOW,
}

function unused(): never {
  throw new Error("not used")
}

function executor(overrides: Partial<SshExecutor> = {}): SshExecutor {
  return {
    run: async () => unused(),
    saveServer: async () => unused(),
    deleteServer: async () => unused(),
    saveGroup: async () => unused(),
    deleteGroup: async () => unused(),
    ...overrides,
  }
}

function access(overrides: Partial<SshAccess> = {}): SshAccess {
  return {
    servers: async () => ({ enabled: true, servers: [web], shared: [db] }),
    groups: async () => ({ enabled: true, groups: [webGroup] }),
    credentials: async () => ({
      enabled: true,
      credentials: [],
      shared: [],
    }),
    executor: executor(),
    ...overrides,
  }
}

function text(result: CallToolResult): string {
  const [first] = result.content
  if (first?.type !== "text") throw new Error("no text content")
  return first.text
}

describe("ssh_servers", () => {
  test("lists own servers, then shared ones by address, then the groups", async () => {
    const result = await sshServersTool({ ssh: access(), origin })
    const body = text(result)

    expect(body.indexOf("## web-1")).toBeLessThan(
      body.indexOf("## infra/datos/db-1")
    )
    expect(body.indexOf("## infra/datos/db-1")).toBeLessThan(
      body.indexOf("## Group web")
    )
    expect(body).toContain("- Host: 10.0.0.12:22")
    expect(body).toContain("- Logs in as: deploy")
    expect(body).toContain("- Credential: deploy")
    expect(body).toContain("no longer shared with its owner")
    expect(body).toContain("Shared with you by Luis through the group datos")
    expect(result.structuredContent).toMatchObject({
      servers: [
        { address: "web-1", credential: "deploy", groups: ["web"] },
        { address: "infra/datos/db-1", group: "datos", ownerName: "Luis" },
      ],
      groups: [{ name: "web", servers: ["web-1"], organizations: [] }],
    })
  })

  test("with none, says where to add them, without an error", async () => {
    const result = await sshServersTool({
      ssh: access({
        servers: async () => ({ enabled: true, servers: [], shared: [] }),
        groups: async () => ({ enabled: true, groups: [] }),
      }),
      origin,
    })

    expect(result.isError).toBeUndefined()
    expect(text(result)).toContain(`${origin}/me/ssh`)
  })
})

describe("ssh_credentials", () => {
  test("lists own and shared credentials by reference, without secrets", async () => {
    const result = await sshCredentialsTool({
      ssh: access({
        credentials: async () => ({
          enabled: true,
          credentials: [
            {
              id: "cred-1",
              name: "deploy",
              description: null,
              username: "deploy",
              kind: "password",
              hasPassphrase: false,
              publicKeyFingerprint: null,
              unreadable: false,
              organizations: [],
              servers: [],
              createdAt: NOW,
              updatedAt: NOW,
            },
          ],
          shared: [
            {
              id: "cred-2",
              name: "root-key",
              description: "Root de infra",
              username: "root",
              kind: "key",
              hasPassphrase: true,
              publicKeyFingerprint: FINGERPRINT,
              unreadable: false,
              organization: { id: "org-1", name: "Infra", slug: "infra" },
              ownerName: "Ana",
              reference: "infra/root-key",
            },
          ],
        }),
      }),
      origin,
    })

    expect(text(result)).toContain("- deploy — deploy, password")
    expect(text(result)).toContain(
      "- infra/root-key — root, private key, shared by Ana: Root de infra"
    )
  })

  test("with none, says the user creates them on the profile page", async () => {
    const result = await sshCredentialsTool({ ssh: access(), origin })

    expect(text(result)).toContain(`${origin}/me/ssh`)
    expect(text(result)).toContain("you can't")
  })
})

describe("ssh_save_server", () => {
  test("shows the trusted fingerprint, the groups and where groups are shared", async () => {
    const result = await sshSaveServerTool({
      ssh: access({
        executor: executor({
          saveServer: async () => ({
            ok: true,
            value: { server: web, created: true, scanned: true },
          }),
        }),
      }),
      origin,
      input: { name: "web-1", host: "10.0.0.12", credential: "deploy" },
    })

    expect(text(result)).toContain("Created the server web-1 (10.0.0.12:22)")
    expect(text(result)).toContain(
      `Trusted the key the server presented: ssh-ed25519 ${FINGERPRINT}`
    )
    expect(text(result)).toContain("In your groups: web.")
    expect(text(result)).toContain(`${origin}/me/ssh`)
  })

  test("a refusal is a tool error with its message", async () => {
    const result = await sshSaveServerTool({
      ssh: access({
        executor: executor({
          saveServer: async () => ({ ok: false, message: "No responde" }),
        }),
      }),
      origin,
      input: { name: "web-1" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toBe("No responde")
  })
})

describe("ssh_delete_server", () => {
  test("a shared server is a tool error", async () => {
    const result = await sshDeleteServerTool({
      ssh: access({
        executor: executor({
          deleteServer: async () => ({
            ok: false,
            message: "infra/datos/db-1 isn't one of your SSH servers",
          }),
        }),
      }),
      origin,
      input: { name: "infra/datos/db-1" },
    })

    expect(result.isError).toBe(true)
  })
})

describe("ssh_save_group", () => {
  test("names its servers and where groups are shared", async () => {
    const result = await sshSaveGroupTool({
      ssh: access({
        executor: executor({
          saveGroup: async () => ({
            ok: true,
            value: { group: webGroup, created: true },
          }),
        }),
      }),
      origin,
      input: { name: "web", servers: ["web-1"] },
    })

    expect(text(result)).toContain("Created the group web with web-1.")
    expect(text(result)).toContain("Shared with: no organization.")
    expect(text(result)).toContain(`${origin}/me/ssh`)
  })
})

describe("ssh", () => {
  test("shows the exit code and both streams", async () => {
    const result = await sshTool({
      ssh: access({
        executor: executor({
          run: async () => ({
            ok: true,
            result: ranResult({ exitCode: 2, stderr: "no such file\n" }),
          }),
        }),
      }),
      origin,
      notice: noticesAbout().notice,
      input: { server: "web-1", command: "ls /x" },
    })

    expect(result.isError).toBeUndefined()
    expect(text(result)).toContain("Exit code 2 after 40 ms.")
    expect(text(result)).toContain("[stdout: empty]")
    expect(text(result)).toContain("[stderr]\nno such file")
  })

  test("says when the command timed out or its output was cut", async () => {
    const result = await sshTool({
      ssh: access({
        executor: executor({
          run: async () => ({
            ok: true,
            result: ranResult({
              exitCode: null,
              timedOut: true,
              stdout: "a",
              stdoutTruncated: true,
            }),
          }),
        }),
      }),
      origin,
      notice: noticesAbout().notice,
      input: { server: "web-1", command: "yes" },
    })

    expect(text(result)).toContain("Timed out")
    expect(text(result)).toContain("[stdout cut at 64 KB]")
  })

  test("adds the notices in force about the server after the output", async () => {
    const about = noticesAbout([maintenance])

    const result = await sshTool({
      ssh: access({
        executor: executor({
          run: async () => ({ ok: true, result: ranResult({}) }),
        }),
      }),
      origin,
      notice: about.notice,
      input: { server: "acme/infra/web-1", command: "uptime" },
    })

    expect(about.asked).toEqual([
      { kind: "ssh_server", name: "acme/infra/web-1" },
    ])
    expect(text(result)).toContain("Exit code 0")
    expect(text(result)).toContain(
      "- URGENT: From Ana, about server web-1, sent 2026-11-30 09:42 UTC: Cambiando la red"
    )
  })

  test("a failure reading the notices doesn't fail the command", async () => {
    const result = await sshTool({
      ssh: access({
        executor: executor({
          run: async () => ({ ok: true, result: ranResult({}) }),
        }),
      }),
      origin,
      notice: {
        about: async () => {
          throw new Error("db down")
        },
      },
      input: { server: "web-1", command: "uptime" },
    })

    expect(result.isError).toBeUndefined()
    expect(text(result)).not.toContain("Notices in force")
  })

  test("a refusal is a tool error", async () => {
    const result = await sshTool({
      ssh: access({
        executor: executor({
          run: async () => ({ ok: false, message: "You have no SSH server x" }),
        }),
      }),
      origin,
      notice: noticesAbout().notice,
      input: { server: "x", command: "uptime" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toBe("You have no SSH server x")
  })
})
