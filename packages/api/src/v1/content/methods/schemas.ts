import {
  CONFIG_SCHEMA,
  DIAGRAM_SCHEMA,
  ENTITY_SCHEMA_PREFIX,
  editorSchemas,
  MENU_SCHEMA,
  schemaCatalog,
  TYPE_SCHEMA,
} from "@nonete/content"
import type { z } from "zod"
import { errors } from "#errors"
import type { contentInput } from "#v1/content/input"
import type { ContentMethodsDeps } from "#v1/content/methods/deps"
import type { contentOutput } from "#v1/content/output"
import { catalogUrlOf } from "#v1/content/repositories/mapping"

// The editor schemas of a platform repository: its catalog and each schema
// by name, served at the public schema URLs.

export function createSchemaMethods({ reader }: ContentMethodsDeps) {
  async function schemasOf(slug: string) {
    const content = await reader.content(slug, "platform")
    if (content === undefined) {
      throw errors.NOT_FOUND({ message: `No content repository named ${slug}` })
    }
    if (content.declarations === undefined) return []
    return editorSchemas(content.declarations)
  }

  async function schemaNamed(slug: string, name: string) {
    const schema = (await schemasOf(slug)).find((each) => each.name === name)
    if (schema === undefined) {
      throw errors.NOT_FOUND({ message: `No content schema named ${name}` })
    }
    return schema.schema
  }

  return {
    async schemaCatalog({
      input,
    }: {
      input: z.infer<typeof contentInput.schemaCatalog>
    }): Promise<z.infer<typeof contentOutput.schemaCatalog>> {
      return schemaCatalog(
        await schemasOf(input.repository),
        catalogUrlOf(input.repository)
      )
    },
    configSchema({
      input,
    }: {
      input: z.infer<typeof contentInput.configSchema>
    }): Promise<z.infer<typeof contentOutput.configSchema>> {
      return schemaNamed(input.repository, CONFIG_SCHEMA)
    },
    menuSchema({
      input,
    }: {
      input: z.infer<typeof contentInput.menuSchema>
    }): Promise<z.infer<typeof contentOutput.menuSchema>> {
      return schemaNamed(input.repository, MENU_SCHEMA)
    },
    diagramSchema({
      input,
    }: {
      input: z.infer<typeof contentInput.diagramSchema>
    }): Promise<z.infer<typeof contentOutput.diagramSchema>> {
      return schemaNamed(input.repository, DIAGRAM_SCHEMA)
    },
    typeSchema({
      input,
    }: {
      input: z.infer<typeof contentInput.typeSchema>
    }): Promise<z.infer<typeof contentOutput.typeSchema>> {
      return schemaNamed(input.repository, TYPE_SCHEMA)
    },
    entitySchema({
      input,
    }: {
      input: z.infer<typeof contentInput.entitySchema>
    }): Promise<z.infer<typeof contentOutput.entitySchema>> {
      return schemaNamed(
        input.repository,
        `${ENTITY_SCHEMA_PREFIX}${input.type}`
      )
    },
  }
}
