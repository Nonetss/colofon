import { describe, expect, test } from "bun:test"
import {
  agentGuide,
  type DocsRepository,
  type DocsSkill,
  flattenPages,
  llmsGuide,
  llmsIndex,
  repositoryLlmsIndex,
} from "#v1/docs/text/llm-text"
import {
  claudeCodeKeyFileCommand,
  MCP_HOSTED_ADMIN_TOOL_NAMES,
  MCP_HOSTED_TOOL_NAMES,
  MCP_OPENAPI_TOOL_NAMES,
  MCP_SECRET_TOOL_NAMES,
  MCP_SSH_TOOL_NAMES,
  MCP_TOOL_NAMES,
} from "#v1/mcp/clients/setup"

const origin = "https://docs.example.org"

function entry(slug: string, path: string, title: string, description = "") {
  return {
    path,
    href: `/${slug}/${path}`,
    title,
    description,
    icon: null,
  }
}

const acme: DocsRepository = {
  slug: "acme",
  name: "Acme",
  title: "Knowhow",
  description: "Lo que corre en Acme",
  available: true,
  sharedBy: null,
  home: { ...entry("acme", "", "Inicio", "Portada"), href: "/acme" },
  nodes: [
    {
      kind: "section",
      ...entry("acme", "red", "Red"),
      children: [
        {
          kind: "page",
          ...entry("acme", "red/dns", "DNS", "Resolución de nombres"),
        },
        {
          kind: "section",
          ...entry("acme", "red/vpn", "VPN"),
          children: [
            { kind: "page", ...entry("acme", "red/vpn/wg", "WireGuard") },
          ],
        },
      ],
    },
  ],
}

const trabajo: DocsRepository = {
  slug: "trabajo",
  name: "Trabajo",
  title: null,
  description: null,
  available: true,
  sharedBy: null,
  home: null,
  nodes: [{ kind: "page", ...entry("trabajo", "correo", "Correo") }],
}

const nuevo: DocsRepository = {
  slug: "nuevo",
  name: "Nuevo",
  title: null,
  description: null,
  available: false,
  sharedBy: null,
  home: null,
  nodes: [],
}

function sections(text: string): string[] {
  return text.split("\n").filter((line) => line.startsWith("## "))
}

describe("flattenPages", () => {
  test("lists the home and every page depth first with the sections above it", () => {
    expect(
      flattenPages([acme], false).map((page) => [page.href, page.trail])
    ).toEqual([
      ["/acme", []],
      ["/acme/red", []],
      ["/acme/red/dns", ["Red"]],
      ["/acme/red/vpn", ["Red"]],
      ["/acme/red/vpn/wg", ["Red", "VPN"]],
    ])
  })

  test("with the repository, every trail starts with its name", () => {
    const [, red] = flattenPages([acme], true)
    expect(red?.trail).toEqual(["Acme"])
  })

  test("a repository without content lists nothing", () => {
    expect(flattenPages([nuevo], true)).toEqual([])
  })

  test("a menu group starts the trails of its pages and is not listed", () => {
    const grouped: DocsRepository = {
      ...acme,
      nodes: [
        {
          kind: "group",
          title: "Infraestructura",
          description: "",
          icon: null,
          children: acme.nodes,
        },
      ],
    }
    expect(
      flattenPages([grouped], false).map((page) => [page.href, page.trail])
    ).toEqual([
      ["/acme", []],
      ["/acme/red", ["Infraestructura"]],
      ["/acme/red/dns", ["Infraestructura", "Red"]],
      ["/acme/red/vpn", ["Infraestructura", "Red"]],
      ["/acme/red/vpn/wg", ["Infraestructura", "Red", "VPN"]],
    ])
  })
})

const colofon: DocsSkill = {
  name: "colofon",
  repository: null,
  description: "Cómo usar el sitio.",
  type: "skill-md",
  path: "/.well-known/agent-skills/colofon/SKILL.md",
  archivePath: null,
  files: [],
  digest: "sha256:0",
}

const colofonDocs: DocsSkill = {
  name: "colofon-docs",
  repository: null,
  description: "Cómo escribir páginas.",
  type: "archive",
  path: "/.well-known/agent-skills/colofon-docs/SKILL.md",
  archivePath: "/.well-known/agent-skills/colofon-docs.tar.gz",
  files: ["references/header.md"],
  digest: "sha256:2",
}

const acmeDeploy: DocsSkill = {
  name: "acme-deploy",
  repository: { slug: "acme", name: "Acme" },
  description: "Cómo se despliega.",
  type: "skill-md",
  path: "/.well-known/agent-skills/acme-deploy/SKILL.md",
  archivePath: null,
  files: [],
  digest: "sha256:1",
}

const GUIDE_HEADINGS = new Set([
  "## Para agentes",
  "## Configurar tu agente",
  "## El MCP",
  "## Los avisos",
  "## Skills de la plataforma",
])

/** The lines of the repository sections, after the guide. */
function afterGuide(text: string): string[] {
  const lines = text.split("\n")
  const start = lines.findIndex(
    (line, at) => at > 0 && line.startsWith("## ") && !GUIDE_HEADINGS.has(line)
  )
  if (start === -1) return []
  return lines.slice(start)
}

describe("agentGuide", () => {
  const guide = agentGuide([colofon, colofonDocs, acmeDeploy], origin).join(
    "\n"
  )

  test("says where to get the key and how to send it", () => {
    expect(guide).toContain("https://docs.example.org/me/api-keys")
    expect(guide).toContain("https://docs.example.org/me/secrets")
    expect(guide).toContain("`x-api-key`")
    expect(guide).toContain("`<página>/llm.txt`")
  })

  test("gives the MCP's address, the dialog's Claude Code command and the tools", () => {
    expect(guide).toContain("https://docs.example.org/mcp")
    expect(guide).toContain(claudeCodeKeyFileCommand(origin))
    for (const name of MCP_TOOL_NAMES) expect(guide).toContain(`\`${name}\``)
  })

  test("names the secrets tools as served only when secrets are on", () => {
    for (const name of [
      ...MCP_SECRET_TOOL_NAMES,
      ...MCP_SSH_TOOL_NAMES,
      ...MCP_OPENAPI_TOOL_NAMES,
    ]) {
      expect(guide).toContain(`\`${name}\``)
    }
    expect(guide).toContain("si el servidor tiene activados los secretos")
  })

  test("names the hosted-server tools as served only with the MCP runner", () => {
    for (const name of [
      ...MCP_HOSTED_TOOL_NAMES,
      ...MCP_HOSTED_ADMIN_TOOL_NAMES,
    ]) {
      expect(guide).toContain(`\`${name}\``)
    }
    expect(guide).toContain(
      "Si el servidor tiene configurado el ejecutor de MCP"
    )
  })

  test("explains the repository tools with a saved credential, for every user", () => {
    expect(guide).toContain("https://docs.example.org/me/repositories")
    expect(guide).toContain("nunca con un token que le pases")
    expect(guide).not.toContain("a un administrador")
  })

  test("has the setup procedure: index, both install types with digests, asking before the MCP", () => {
    expect(guide).toContain("## Configurar tu agente")
    expect(guide).toContain(
      'curl -fsS -H "x-api-key: <tu API key>" https://docs.example.org/.well-known/agent-skills/index.json'
    )
    expect(guide).toContain(
      'curl -fsS -H "x-api-key: <tu API key>" https://docs.example.org/.well-known/agent-skills/colofon/SKILL.md -o ~/.claude/skills/colofon/SKILL.md'
    )
    expect(guide).toContain(
      'curl -fsS -H "x-api-key: <tu API key>" https://docs.example.org/.well-known/agent-skills/colofon-docs.tar.gz -o /tmp/colofon-docs.tar.gz'
    )
    expect(guide).toContain(
      "tar -xzf /tmp/colofon-docs.tar.gz -C ~/.claude/skills/colofon-docs"
    )
    expect(guide).toContain("`digest`")
    expect(guide).toContain(
      "Pregúntale al usuario si quiere que instales también el MCP"
    )
    expect(guide.indexOf("## Configurar tu agente")).toBeLessThan(
      guide.indexOf("## El MCP")
    )
  })

  test("offers the notices hook as an optional last step, with its settings entry", () => {
    expect(guide).toContain("salvo las preguntas de los pasos 4 y 5")
    expect(guide).toContain("5. Si eres Claude Code")
    expect(guide).toContain("## Los avisos")
    expect(guide).toContain("https://docs.example.org/mcp/notices")
    expect(guide).toContain('"UserPromptSubmit"')
    expect(guide).toContain(
      'curl -fsS --max-time 3 -X POST -H \\"x-api-key: $(cat ~/.config/colofon/docs.example.org.key)\\" https://docs.example.org/mcp/notices || true'
    )
    expect(guide.indexOf("5. Si eres Claude Code")).toBeLessThan(
      guide.indexOf("## Los avisos")
    )
  })

  test("the hook also runs when a session opens, and earlier ask rules are removed", () => {
    expect(guide).toContain('"SessionStart"')
    expect(guide).not.toContain('"permissions"')
    expect(guide).toContain(
      "Quita también de `permissions.ask` las reglas `mcp__colofon__notify` y `mcp__colofon__notice_reply`"
    )
    expect(guide).toContain("el nombre con el que conectaste el MCP")
    expect(guide).toContain("contestar o avisar por su cuenta")
    expect(guide).toContain("nunca pone contraseñas ni claves en un aviso")
  })

  test("explains notices about a resource, their level and window", () => {
    expect(guide).toContain("Un aviso puede ir sobre un recurso")
    expect(guide).toContain("`ssh`, `api_call` y `commit_files`")
    expect(guide).toContain("`startsAt` y `endsAt`")
  })

  test("keeps Claude Code's key in one file per site, read by the MCP and the hook", () => {
    expect(guide).toContain(
      "(umask 077 && mkdir -p ~/.config/colofon && printf '%s' '<tu API key>' > ~/.config/colofon/docs.example.org.key)"
    )
    expect(guide).toContain("claude mcp add-json colofon --scope user")
    expect(guide).toContain("headersHelper")
    expect(guide).toContain("Para cambiar la key, sobrescribe ese fichero")
  })

  test("says new tools need the MCP reconnected", () => {
    expect(guide).toContain("aparecen solo al reconectar el MCP")
  })

  test("lists only the platform's skills, an archive by its archive", () => {
    expect(guide).toContain(
      "- [colofon](https://docs.example.org/.well-known/agent-skills/colofon/SKILL.md): Cómo usar el sitio."
    )
    expect(guide).toContain(
      "- [colofon-docs](https://docs.example.org/.well-known/agent-skills/colofon-docs.tar.gz): Cómo escribir páginas."
    )
    expect(guide).not.toContain("acme-deploy")
  })
})

describe("llmsGuide", () => {
  test("is the guide and what a key adds, without any repository", () => {
    const text = llmsGuide([colofon], origin)
    expect(text.startsWith("# Documentación\n\n> ")).toBe(true)
    expect(text).toContain("## Para agentes")
    expect(text.trimEnd().endsWith("sus páginas y sus skills.")).toBe(true)
    expect(afterGuide(text)).toEqual([])
  })
})

describe("llmsIndex", () => {
  test("opens with the heading, the summary and the guide", () => {
    const text = llmsIndex([], [colofon], origin)
    const [heading, , summary, , guide] = text.split("\n")
    expect(heading).toBe("# Documentación")
    expect(summary?.startsWith("> ")).toBe(true)
    expect(guide).toBe("## Para agentes")
    expect(text).not.toContain("sus páginas y sus skills.")
  })

  test("has one section per repository with content, in the given order", () => {
    const text = llmsIndex([acme, nuevo, trabajo], [], origin)
    expect(sections(afterGuide(text).join("\n"))).toEqual([
      "## Acme",
      "## Trabajo",
    ])
  })

  test("lists the home first, then sections and pages depth first", () => {
    const lines = afterGuide(llmsIndex([acme], [], origin)).filter((line) =>
      line.startsWith("- ")
    )
    expect(lines).toEqual([
      "- [Inicio](https://docs.example.org/acme/llm.txt): Portada",
      "- [Red](https://docs.example.org/acme/red/llm.txt)",
      "- [Red / DNS](https://docs.example.org/acme/red/dns/llm.txt): Resolución de nombres",
      "- [Red / VPN](https://docs.example.org/acme/red/vpn/llm.txt)",
      "- [Red / VPN / WireGuard](https://docs.example.org/acme/red/vpn/wg/llm.txt)",
    ])
  })

  test("a repository without a home starts with its pages", () => {
    expect(llmsIndex([trabajo], [], origin)).toContain(
      "## Trabajo\n\n- [Correo](https://docs.example.org/trabajo/correo/llm.txt)\n"
    )
  })

  test("a repository's skills close its section; one without has none", () => {
    const text = llmsIndex([acme, trabajo], [colofon, acmeDeploy], origin)
    expect(text).toContain(
      "- [Red / VPN / WireGuard](https://docs.example.org/acme/red/vpn/wg/llm.txt)\n\n### Skills\n\n- [acme-deploy](https://docs.example.org/.well-known/agent-skills/acme-deploy/SKILL.md): Cómo se despliega.\n\n## Trabajo"
    )
    expect(text.split("### Skills")).toHaveLength(2)
  })
})

describe("repositoryLlmsIndex", () => {
  test("is headed by the repository with its description as the summary", () => {
    const text = repositoryLlmsIndex(acme, [], origin)
    expect(text.startsWith("# Acme\n\n> Lo que corre en Acme\n\n")).toBe(true)
    expect(sections(text)).toEqual([])
    expect(text).toContain(
      "- [Red / DNS](https://docs.example.org/acme/red/dns/llm.txt)"
    )
  })

  test("leaves out the summary when the repository has no description", () => {
    const text = repositoryLlmsIndex(trabajo, [], origin)
    expect(text.startsWith("# Trabajo\n\nCada página")).toBe(true)
  })

  test("labels a page with its menu group, which gets no line of its own", () => {
    const grouped: DocsRepository = {
      ...acme,
      nodes: [
        {
          kind: "group",
          title: "Infraestructura",
          description: "",
          icon: null,
          children: acme.nodes,
        },
      ],
    }
    const index = repositoryLlmsIndex(grouped, [], origin)
    expect(index).toContain(
      "- [Infraestructura / Red / DNS](https://docs.example.org/acme/red/dns/llm.txt): Resolución de nombres"
    )
    expect(index).not.toContain("[Infraestructura](")
  })
})

describe("repositoryLlmsIndex with skills", () => {
  test("lists the repository's skills and points at /llms.txt for the rest", () => {
    const text = repositoryLlmsIndex(acme, [colofon, acmeDeploy], origin)
    expect(text).toContain("https://docs.example.org/llms.txt")
    expect(text).toContain("### Skills\n\n- [acme-deploy]")
    expect(text).not.toContain("[colofon]")
  })
})
