import { afterEach, describe, expect, mock, spyOn, test } from "bun:test"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { toast } from "sonner"
import {
  type OrpcMutationOptions,
  useOrpcMutation,
} from "@/hooks/mutation/use-orpc-mutation"

const spies: { mockRestore: () => void }[] = []

afterEach(() => {
  cleanup()
  for (const spy of spies.splice(0)) spy.mockRestore()
})

function successToasts() {
  const spy = spyOn(toast, "success").mockImplementation(() => 1)
  spies.push(spy)
  return spy
}

async function run(options: OrpcMutationOptions<string, string>) {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useOrpcMutation(options), { wrapper })
  await act(async () => {
    await result.current.mutateAsync("entrada")
  })
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
}

const mutationFn = async (variables: string) => `${variables} hecha`

describe("useOrpcMutation success toast", () => {
  test("shows a fixed title", async () => {
    const spy = successToasts()

    await run({ mutationFn, success: "Guardado", error: "Falló" })

    expect(spy.mock.calls).toEqual([["Guardado", undefined]])
  })

  test("builds the title from the result and the input", async () => {
    const spy = successToasts()
    const success = mock(
      (data: string, variables: string) => `${data} (${variables})`
    )

    await run({ mutationFn, success, error: "Falló" })

    expect(success).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls).toEqual([["entrada hecha (entrada)", undefined]])
  })

  test("stays silent without a title", async () => {
    const spy = successToasts()

    await run({ mutationFn, error: "Falló" })

    expect(spy).not.toHaveBeenCalled()
  })
})
