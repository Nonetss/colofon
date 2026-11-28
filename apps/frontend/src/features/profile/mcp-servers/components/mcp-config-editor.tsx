import { type SyntheticEvent, useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useMcpConfigSave } from "@/features/profile/mcp-servers/hooks/use-mcp-servers"

const PLACEHOLDER = `{
  "mcpServers": {
    "tickets": {
      "command": "uvx",
      "args": ["tickets-mcp"],
      "env": { "TICKETS_TOKEN": "..." }
    }
  }
}`

/** What the editor shows: the admin's draft, else what is saved. */
function editorText(draft: string | null, saved: string): string {
  if (draft !== null) return draft
  return saved
}

/**
 * The hosted servers' configuration as JSON, in VS Code's or Cursor's
 * format. Saving replaces every server; a refusal names the server and the
 * key at fault, under the editor.
 */
export function McpConfigEditor({ saved }: { saved: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const save = useMcpConfigSave()
  const text = editorText(draft, saved)
  const changed = draft !== null && draft !== saved
  const helpTone = save.isError ? "destructive" : "muted"

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    try {
      await save.mutateAsync(text)
      setDraft(null)
    } catch {
      // The mutation toasted it; the message also stays under the editor.
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label htmlFor="mcp-config" className="sr-only">
        Configuración de los servidores MCP
      </label>
      <Textarea
        id="mcp-config"
        value={text}
        onChange={(event) => {
          setDraft(event.target.value)
          save.reset()
        }}
        placeholder={PLACEHOLDER}
        rows={16}
        className="font-mono text-xs"
        spellCheck={false}
        autoComplete="off"
        aria-invalid={save.isError ? true : undefined}
        aria-describedby="mcp-config-help"
      />
      <div className="flex flex-wrap items-start gap-3">
        <Text
          as="p"
          id="mcp-config-help"
          variant="compact"
          tone={helpTone}
          className="mr-auto max-w-prose"
        >
          {helpText(save.isError, save.error?.message)}
        </Text>
        <Button type="submit" disabled={!changed || save.isPending}>
          Guardar
        </Button>
      </div>
    </form>
  )
}

function helpText(failed: boolean, message: string | undefined): string {
  if (failed && message !== undefined) return message
  return "El mismo formato que VS Code o Cursor: «mcpServers» (o «servers») con «command», «args» y «env». Al guardar se reemplazan todos tus servidores; uno que cambie se reinicia en su próximo uso."
}
