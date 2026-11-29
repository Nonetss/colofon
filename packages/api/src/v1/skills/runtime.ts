import path from "node:path"
import { repositoryStore } from "#v1/content/repositories/store"
import { contentReader } from "#v1/content/runtime"
import { createSkillsHandler } from "#v1/skills/handler"

// The skills handler the running app uses, over the content reader; tests
// build their own with the factory.

// The platform's skills live in `packages/api/skills/` (`colofon` and the
// `colofon-*` writing skills), found from the backend's working directory
// (`apps/backend`, also in its image) as the migrations are.
export const skillsHandler = createSkillsHandler({
  reader: contentReader,
  repositories: repositoryStore,
  platformRoots: [path.resolve(process.cwd(), "../../packages/api")],
})
