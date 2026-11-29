import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render } from "@testing-library/react"
import { InfiniteScrollSentinel } from "@/components/shared/data-display/list/infinite-scroll-sentinel"

afterEach(() => {
  cleanup()
})

function renderSentinel(hasNextPage: boolean, isFetchingNextPage: boolean) {
  return render(
    <InfiniteScrollSentinel
      sentinelRef={{ current: null }}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
    />
  ).container
}

describe("InfiniteScrollSentinel", () => {
  test("renders nothing without a next page", () => {
    expect(renderSentinel(false, true).innerHTML).toBe("")
  })

  test("spins only while the next page loads", () => {
    const idle = renderSentinel(true, false)
    expect(idle.firstElementChild?.childNodes).toHaveLength(0)
    cleanup()

    const loading = renderSentinel(true, true)
    expect(loading.querySelector(".animate-spin")).not.toBeNull()
  })
})
