import { type KeyboardEvent, type SyntheticEvent, useState } from "react"
import { Hint } from "@/components/shared/feedback/hint"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useNoticeReply } from "@/features/profile/notices/hooks/use-notices"
import type { ConversationMessage } from "@/features/profile/notices/model/types"
import { getIcon } from "@/lib/icons/registry"

const SendIcon = getIcon("actions", "send")

/**
 * The box at the bottom of a conversation that replies to `target`: the
 * reply goes to its sender alone, and shows in the conversation once sent.
 * Enter sends it; Shift+Enter breaks the line.
 */
export function ReplyComposer({ target }: { target: ConversationMessage }) {
  const reply = useNoticeReply()
  const [draft, setDraft] = useState("")
  const message = draft.trim()
  const canSend = message !== "" && !reply.isPending

  const send = async () => {
    if (!canSend) return
    await reply.mutateAsync({ id: target.id, message })
    setDraft("")
  }

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    void send()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Shift+Enter keeps the line break; an IME's Enter confirms its text.
    if (event.key !== "Enter" || event.shiftKey) return
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    void send()
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-end gap-2 border-t px-4 py-3"
    >
      <Textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={`Responder a ${target.sender.name}…`}
        aria-label={`Respuesta a ${target.sender.name}`}
        maxLength={2000}
        rows={1}
        className="max-h-40 min-h-10 resize-none"
      />
      <Hint label="Enviar (Enter)">
        <Button
          type="submit"
          size="icon"
          aria-label="Enviar respuesta"
          disabled={!canSend}
        >
          <SendIcon />
        </Button>
      </Hint>
    </form>
  )
}
