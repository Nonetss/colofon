import type { McpServer } from "@modelcontextprotocol/server"
import { docsInput } from "#v1/docs/input"
import { annotations } from "#v1/mcp/server/annotations"
import type { McpScope } from "#v1/mcp/server/server"
import {
  entityInput,
  entityTool,
  indexInput,
  indexTool,
  readInput,
  readTool,
  repositoriesOutput,
  repositoriesTool,
  searchOutput,
  searchTool,
} from "#v1/mcp/tools/docs"
import {
  skillInput,
  skillsOutput,
  skillsTool,
  skillTool,
} from "#v1/mcp/tools/skills"

// The documentation tools: repositories, the llms.txt index, a page, search,
// catalog entities and the Agent Skills, on every user's server.

/** The documentation tools, which only read. */
export function registerDocsTools(server: McpServer, scope: McpScope): void {
  server.registerTool(
    "repositories",
    {
      title: "Repositories",
      description:
        "List the documentation repositories you can read: slug, name, description, whether they have content and the address of their llms.txt index.",
      outputSchema: repositoriesOutput,
      annotations,
    },
    () => repositoriesTool(scope)
  )

  server.registerTool(
    "index",
    {
      title: "Index",
      description:
        "The llms.txt index: every page of every repository (or of one, by slug) as a Markdown link to its text, with its sections and description, in the order of the site's navigation.",
      inputSchema: indexInput,
      annotations,
    },
    (input) => indexTool({ ...scope, input })
  )

  server.registerTool(
    "search",
    {
      title: "Search",
      description:
        "Search the documentation pages and catalog entities by their words, ranked by relevance (title, headings, description, body). Every word must match; prefixes and one-letter typos in long words also match. When no page holds every word, the pages holding some are returned, marked partial, with the words each lacks. Each result has the route to pass to read and, for a match in the body, an excerpt plus other matching sections. Matching entities come after the pages, with the repository, type and id to pass to entity. Pass repository to search only one; an unknown one is an error.",
      inputSchema: docsInput.search,
      outputSchema: searchOutput,
      annotations,
    },
    (input) => searchTool({ ...scope, input })
  )

  server.registerTool(
    "read",
    {
      title: "Read page",
      description:
        "Read one documentation page as Markdown: a first line with where it is (repository, sections and address), then its title, description and body, with links as full addresses. Diagrams come as their caption and lists of zones and connections. A route ending in #section (as search returns them) gives only that section and its subsections; an unknown section is an error listing the page's sections.",
      inputSchema: readInput,
      annotations,
    },
    (input) => readTool({ ...scope, input })
  )

  server.registerTool(
    "entity",
    {
      title: "Entity",
      description:
        "Read one catalog entity of a repository as Markdown, by its type and id: its fields (with the entities they name, linked), its source and its own page, the pages that cite it, the entities of other types that point at it and the diagrams it is in, under the same location line as read. An unknown repository, type or id is an error that says where to list the valid ones.",
      inputSchema: entityInput,
      annotations,
    },
    (input) => entityTool({ ...scope, input })
  )

  server.registerTool(
    "skills",
    {
      title: "Skills",
      description:
        "List the Agent Skills you can install from this site: the platform's own (colofon, how to work with the site, and the colofon-* skills for writing a content repository) and each project's, named <repository>-<name>, each with its description, the full address of its SKILL.md and the paths of its other files.",
      outputSchema: skillsOutput,
      annotations,
    },
    () => skillsTool(scope)
  )

  server.registerTool(
    "skill",
    {
      title: "Skill",
      description:
        "Read one Agent Skill's SKILL.md by the name skills lists, or, with path, one of its files (a reference its SKILL.md points at), exactly as the site serves it. An unknown name is an error; an unknown path is an error listing the skill's files.",
      inputSchema: skillInput,
      annotations,
    },
    (input) => skillTool({ ...scope, input })
  )
}
