import {
  CATALOG_DIR,
  CONFIG_FILE,
  DIAGRAMS_DIR,
  DOCS_DIR,
  MENU_FILE,
  SKILLS_DIR,
  STYLES_DIR,
} from "#contract/read/files"

// Which files of a content folder an agent may read and write through the
// platform: the ones the contract names and the notes of the writing skills,
// never the rest of the git repository, which may hold code and CI.

/** The questions of a question round, at the content root. */
const QUESTIONS_FILE = "questions.md"

const WRITABLE_FILES: readonly string[] = [
  CONFIG_FILE,
  MENU_FILE,
  QUESTIONS_FILE,
]

/** Instructions for agents: readable, so they can be followed, never written. */
const READ_ONLY_FILES: readonly string[] = ["AGENTS.md", "CLAUDE.md"]

const FOLDERS: readonly string[] = [
  DOCS_DIR,
  CATALOG_DIR,
  DIAGRAMS_DIR,
  STYLES_DIR,
  SKILLS_DIR,
]

const MAX_PATH = 1024

export type ContentFileAccess = "write" | "read" | "none"

/** Whether `segment` is a plain name: not hidden, no climbing, printable. */
function isPlainSegment(segment: string): boolean {
  if (segment === "" || segment.startsWith(".")) return false
  if (segment.includes("\\")) return false
  return [...segment].every((char) => char >= " " && char !== "\u007f")
}

/**
 * What may be done with `file`, a path from the content root with `/`
 * separators: written, only read, or nothing.
 */
export function contentFileAccess(file: string): ContentFileAccess {
  if (file.length > MAX_PATH) return "none"
  const segments = file.split("/")
  if (!segments.every(isPlainSegment)) return "none"
  if (segments.length > 1) {
    const folder = segments[0]
    if (folder !== undefined && FOLDERS.includes(folder)) return "write"
    return "none"
  }
  if (WRITABLE_FILES.includes(file)) return "write"
  if (READ_ONLY_FILES.includes(file)) return "read"
  return "none"
}
