import path from "node:path"
import { readCatalog } from "#contract/catalog/read"
import { loadContent } from "#contract/read/declarations"
import { CONFIG_FILE, readText } from "#contract/read/files"
import type { PageProblem } from "#contract/read/problems"
import { readSite, type SiteRoutes } from "#pages/site"

// Validates a content folder before it is published: what the platform would
// report on it, and whether a change makes it worse.

export type ContentCheck = {
  /** Whether the folder has a `doc.config.yaml`. */
  configured: boolean
  /** Whether the declarations load, so the site can be built. */
  valid: boolean
  /** The declarations' problems when invalid; every other one when valid. */
  problems: PageProblem[]
}

export type ChangeCheck =
  /** The change leaves no site where there was one, or none to start with. */
  | { ok: false; problems: PageProblem[] }
  /** `introduced` holds the problems the change adds. */
  | { ok: true; introduced: PageProblem[] }

// Problems name files, never routes, so any routes do.
const ROUTES: SiteRoutes = {
  routeOf: (pagePath) => `/${pagePath}`,
  fileUrlOf: (docsPath) => `/files/${docsPath}`,
}

/** Checks the content folder at `root`, which may not exist yet. */
export async function checkContent(root: string): Promise<ContentCheck> {
  const config = await readText(path.join(root, CONFIG_FILE))
  const configured = config !== undefined
  const loaded = await loadContent(root)
  if (!loaded.ok) {
    const problems = loaded.problems.map((problem) => ({
      ...problem,
      line: null,
    }))
    return { configured, valid: false, problems }
  }
  const catalog = await readCatalog(root, loaded.content)
  const site = await readSite(root, loaded.content, catalog, ROUTES, new Map())
  const problems: PageProblem[] = []
  for (const type of catalog.values()) {
    for (const problem of type.problems) {
      problems.push({ ...problem, line: null })
    }
  }
  problems.push(...site.problems)
  return { configured, valid: true, problems }
}

// Without the line, which moves when the text above it changes.
function keyOf(problem: PageProblem): string {
  return `${problem.file}\0${problem.message}`
}

/** The problems of `after` that `before` didn't have, repeats counted. */
function introducedBy(
  before: PageProblem[],
  after: PageProblem[]
): PageProblem[] {
  const known = new Map<string, number>()
  for (const problem of before) {
    const key = keyOf(problem)
    known.set(key, (known.get(key) ?? 0) + 1)
  }
  return after.filter((problem) => {
    const key = keyOf(problem)
    const left = known.get(key) ?? 0
    if (left === 0) return true
    known.set(key, left - 1)
    return false
  })
}

/**
 * Whether a change that turns `before` into `after` may be published. A
 * folder already broken stays open to being fixed one commit at a time.
 */
export function checkChange(
  before: ContentCheck,
  after: ContentCheck
): ChangeCheck {
  const breaks = !after.valid && (before.valid || !before.configured)
  if (breaks) return { ok: false, problems: after.problems }
  return { ok: true, introduced: introducedBy(before.problems, after.problems) }
}
