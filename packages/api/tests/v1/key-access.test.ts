import { describe, expect, test } from "bun:test"
import { type AnyProcedure, walkProcedureContractsSync } from "@orpc/server"
import { getAccessMeta, getKeyAccessMeta, type KeyAccess } from "#index"
import { appRouter } from "#v1/router"

// What a limited API key needs to call each procedure an agent reaches
// through the documentation MCP or the Markdown routes. A procedure with no
// `keyAccess` is refused to every limited key.

const expected: [AnyProcedure, KeyAccess][] = [
  [appRouter.docs.page, "docs"],
  [appRouter.docs.nav, "docs"],
  [appRouter.docs.search, "docs"],
  [appRouter.docs.file, "docs"],
  [appRouter.notice.about, "docs"],
  [appRouter.content.listMyRepositories, "repositories:manage"],
  [appRouter.content.createMyRepository, "repositories:manage"],
  [appRouter.content.syncRepository, "repositories:manage"],
  [appRouter.gitCredential.list, "repositories:manage"],
  [appRouter.contentEditing.listSourceFiles, "content:edit"],
  [appRouter.contentEditing.readSourceFiles, "content:edit"],
  [appRouter.contentEditing.commitChanges, "content:edit"],
  [appRouter.notice.take, "notices:read"],
  [appRouter.notice.listSent, "notices:read"],
  [appRouter.notice.send, "notices:send"],
  [appRouter.notice.reply, "notices:send"],
  [appRouter.notice.withdraw, "notices:send"],
  [appRouter.secret.list, "secrets:use"],
  [appRouter.sshServer.list, "ssh:run"],
  [appRouter.sshGroup.list, "ssh:run"],
  [appRouter.sshCredential.list, "ssh:run"],
  [appRouter.openApi.list, "apis:call"],
  [appRouter.mcpServer.available, "mcp:call"],
]

describe("keyAccess", () => {
  test("each procedure the MCP's tools call declares what a key needs", () => {
    for (const [procedure, access] of expected) {
      expect(getKeyAccessMeta(procedure)).toBe(access)
    }
  })

  test("only procedures a key can reach declare it", () => {
    const keyReachable = new Set(["protected", "admin", "public"])
    walkProcedureContractsSync(appRouter, (procedure) => {
      if (getKeyAccessMeta(procedure) === undefined) return
      expect(keyReachable.has(getAccessMeta(procedure) ?? "")).toBe(true)
    })
  })
})
