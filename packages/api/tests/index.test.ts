import { beforeEach, describe, expect, mock, test } from "bun:test"
import { type AppResource, appStatements } from "@nonete/auth/permissions"
import { type AnyProcedure, call, ORPCError } from "@orpc/server"

import type { Context } from "#context"
import {
  adminContext,
  anonymousContext,
  apiKeyContext,
  cronContext,
  limitedScope,
  userContext,
} from "#tests/fixtures/context"

const hasOrganizationPermission = mock(async (_: unknown) => false)

// Replaced before `#index` loads so the builders bind to the mock instead of
// the Better Auth call.
mock.module("#lib/auth/permissions", () => ({
  userHasOrganizationPermission: hasOrganizationPermission,
}))

const {
  adminProcedure,
  adminSessionProcedure,
  cronProcedure,
  keyAccess,
  permissionProcedure,
  protectedProcedure,
  publicProcedure,
  sessionProcedure,
} = await import("#index")

// Any declared app permission works; the builder's logic doesn't depend on it.
const resource = Object.keys(appStatements)[0] as AppResource
const action = appStatements[resource][0]

const ok = () => "ok" as const

const procedures = {
  public: publicProcedure.handler(ok),
  protected: protectedProcedure.handler(ok),
  session: sessionProcedure.handler(ok),
  admin: adminProcedure.handler(ok),
  adminSession: adminSessionProcedure.handler(ok),
  permission: permissionProcedure(resource, action).handler(ok),
  cron: cronProcedure.handler(ok),
}

function run(procedure: AnyProcedure, context: Context) {
  return call(procedure, undefined, { context })
}

async function expectCode(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown
  )
  expect(error).toBeInstanceOf(ORPCError)
  expect((error as ORPCError<string, unknown>).code).toBe(code)
}

beforeEach(() => {
  hasOrganizationPermission.mockReset()
  hasOrganizationPermission.mockResolvedValue(false)
})

const keyed = {
  untagged: protectedProcedure.handler(ok),
  docs: protectedProcedure.meta(keyAccess("docs")).handler(ok),
  ssh: protectedProcedure.meta(keyAccess("ssh:run")).handler(ok),
  admin: adminProcedure.meta(keyAccess("docs")).handler(ok),
}

describe("API key scope on the builders", () => {
  const sshOnly = apiKeyContext(limitedScope({ permissions: ["ssh:run"] }))
  const noPermissions = apiKeyContext(limitedScope())

  test("an unlimited key and a browser session pass any procedure", async () => {
    expect(await run(keyed.untagged, apiKeyContext())).toBe("ok")
    expect(await run(keyed.ssh, userContext())).toBe("ok")
  })

  test("a limited key reads the documentation", async () => {
    expect(await run(keyed.docs, noPermissions)).toBe("ok")
  })

  test("a limited key passes with the permission and is FORBIDDEN without it", async () => {
    expect(await run(keyed.ssh, sshOnly)).toBe("ok")
    await expectCode(run(keyed.ssh, noPermissions), "FORBIDDEN")
  })

  test("a limited key is FORBIDDEN by a procedure that declares nothing", async () => {
    const allPermissions = apiKeyContext(limitedScope({ permissions: null }))
    await expectCode(run(keyed.untagged, allPermissions), "FORBIDDEN")
  })

  test("an admin's limited key needs the admin permission", async () => {
    await expectCode(
      run(keyed.admin, apiKeyContext(limitedScope(), adminContext())),
      "FORBIDDEN"
    )
    expect(
      await run(
        keyed.admin,
        apiKeyContext(limitedScope({ permissions: ["admin"] }), adminContext())
      )
    ).toBe("ok")
  })
})

describe("publicProcedure", () => {
  test("lets an anonymous caller through", async () => {
    expect(await run(procedures.public, anonymousContext())).toBe("ok")
  })
})

describe("protectedProcedure", () => {
  test("rejects an anonymous caller with UNAUTHORIZED", async () => {
    await expectCode(
      run(procedures.protected, anonymousContext()),
      "UNAUTHORIZED"
    )
  })

  test("lets a signed-in user through", async () => {
    expect(await run(procedures.protected, userContext())).toBe("ok")
  })
})

describe("sessionProcedure", () => {
  test("rejects an anonymous caller with UNAUTHORIZED", async () => {
    await expectCode(
      run(procedures.session, anonymousContext()),
      "UNAUTHORIZED"
    )
  })

  test("lets a user signed in with a cookie through", async () => {
    expect(await run(procedures.session, userContext())).toBe("ok")
  })

  test("rejects a request with an API key with FORBIDDEN", async () => {
    await expectCode(run(procedures.session, apiKeyContext()), "FORBIDDEN")
  })

  test("rejects a request with both a cookie and an API key", async () => {
    const context = userContext()
    context.headers.set("x-api-key", "colofon_test-key")

    await expectCode(run(procedures.session, context), "FORBIDDEN")
  })
})

describe("adminProcedure", () => {
  test("rejects an anonymous caller with UNAUTHORIZED", async () => {
    await expectCode(run(procedures.admin, anonymousContext()), "UNAUTHORIZED")
  })

  test("rejects a non-admin user with FORBIDDEN", async () => {
    await expectCode(run(procedures.admin, userContext()), "FORBIDDEN")
  })

  test("lets an admin through", async () => {
    expect(await run(procedures.admin, adminContext())).toBe("ok")
  })
})

describe("adminSessionProcedure", () => {
  test("rejects an anonymous caller with UNAUTHORIZED", async () => {
    await expectCode(
      run(procedures.adminSession, anonymousContext()),
      "UNAUTHORIZED"
    )
  })

  test("rejects a non-admin user with FORBIDDEN", async () => {
    await expectCode(run(procedures.adminSession, userContext()), "FORBIDDEN")
  })

  test("rejects an admin's API key with FORBIDDEN", async () => {
    const context = adminContext()
    context.headers.set("x-api-key", "colofon_test-key")

    await expectCode(run(procedures.adminSession, context), "FORBIDDEN")
  })

  test("lets an admin signed in with a cookie through", async () => {
    expect(await run(procedures.adminSession, adminContext())).toBe("ok")
  })
})

describe("permissionProcedure", () => {
  test("rejects a caller without user or session with UNAUTHORIZED", async () => {
    await expectCode(
      run(procedures.permission, anonymousContext()),
      "UNAUTHORIZED"
    )
    await expectCode(
      run(procedures.permission, { ...userContext("org-id"), session: null }),
      "UNAUTHORIZED"
    )
    expect(hasOrganizationPermission).not.toHaveBeenCalled()
  })

  test("rejects a non-admin without an active organization with FORBIDDEN", async () => {
    await expectCode(run(procedures.permission, userContext()), "FORBIDDEN")
    expect(hasOrganizationPermission).not.toHaveBeenCalled()
  })

  test("rejects a non-admin the organization check denies with FORBIDDEN", async () => {
    await expectCode(
      run(procedures.permission, userContext("org-id")),
      "FORBIDDEN"
    )
    expect(hasOrganizationPermission).toHaveBeenCalledTimes(1)
  })

  test("asks for the requested permission in the active organization", async () => {
    hasOrganizationPermission.mockResolvedValue(true)
    const context = userContext("org-id")

    expect(await run(procedures.permission, context)).toBe("ok")
    expect(hasOrganizationPermission).toHaveBeenCalledWith({
      organizationId: "org-id",
      headers: context.headers,
      resource,
      action,
    })
  })

  test("lets an admin through without consulting the organization check", async () => {
    expect(await run(procedures.permission, adminContext())).toBe("ok")
    expect(hasOrganizationPermission).not.toHaveBeenCalled()
  })
})

describe("cronProcedure", () => {
  test("rejects an admin without the scheduler marker with FORBIDDEN", async () => {
    await expectCode(run(procedures.cron, adminContext()), "FORBIDDEN")
  })

  test("lets a scheduler-marked context through", async () => {
    expect(await run(procedures.cron, cronContext())).toBe("ok")
    expect(await run(procedures.cron, cronContext(anonymousContext()))).toBe(
      "ok"
    )
  })
})

describe("access meta", () => {
  test.each([
    ["public", "public"],
    ["protected", "protected"],
    ["session", "session"],
    ["admin", "admin"],
    ["adminSession", "admin-session"],
    ["permission", "admin"],
    ["cron", "cron"],
  ] as const)("%s builder stamps access %p", (builder, access) => {
    expect(procedures[builder]["~orpc"].meta.access).toBe(access)
  })
})

describe("middleware names", () => {
  // A named function shows in an error's stack trace; an anonymous arrow
  // leaves it unnamed.
  test("each access builder's middleware is a named function", () => {
    const names = (builder: {
      "~orpc": {
        orderedMiddlewares: readonly { middleware: { name: string } }[]
      }
    }) =>
      builder["~orpc"].orderedMiddlewares.map(
        ({ middleware }) => middleware.name
      )

    expect(names(protectedProcedure)).toEqual(["requireAuth"])
    expect(names(sessionProcedure)).toEqual(["requireSignInSession"])
    expect(names(adminProcedure)).toEqual(["requireAdmin"])
    expect(names(adminSessionProcedure)).toEqual(["requireAdminSession"])
    expect(names(permissionProcedure(resource, action))).toEqual([
      "requirePermission",
    ])
    expect(names(cronProcedure)).toEqual(["requireCron"])
  })
})
