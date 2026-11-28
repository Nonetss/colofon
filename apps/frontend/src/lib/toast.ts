import { toast } from "sonner"

/** Sonner's options for a toast: none without a description. */
function toastOptions(description: string | undefined) {
  if (!description) return undefined
  return { description }
}

export function notifySuccess(message: string, description?: string) {
  toast.success(message, toastOptions(description))
}

export function notifyError(message: string, description?: string) {
  toast.error(message, toastOptions(description))
}

export function notifyInfo(message: string, description?: string) {
  toast.info(message, toastOptions(description))
}
