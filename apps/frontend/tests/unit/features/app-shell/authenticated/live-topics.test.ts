import { describe, expect, test } from "bun:test"
import {
  LIVE_TOPICS,
  liveTopicKeys,
} from "@/features/app-shell/authenticated/model/live-topics"
import { orpc } from "@/lib/orpc/client"

describe("liveTopicKeys", () => {
  test("a notice change refreshes every notice read", () => {
    expect(liveTopicKeys(["notices"])).toEqual([orpc.v1.notice.key()])
  })

  test("an SSH change refreshes servers, groups and credentials", () => {
    expect(liveTopicKeys(["ssh"])).toEqual([
      orpc.v1.sshServer.key(),
      orpc.v1.sshGroup.key(),
      orpc.v1.sshCredential.key(),
    ])
  })

  test("a repository change also refreshes the documentation's navigation", () => {
    expect(liveTopicKeys(["repositories"])).toContainEqual(orpc.v1.docs.key())
  })

  test("a topic named twice is refreshed once", () => {
    expect(liveTopicKeys(["apis", "apis"])).toEqual([orpc.v1.openApi.key()])
  })

  test("every topic of the stream has its reads", () => {
    expect(LIVE_TOPICS).toEqual([
      "notices",
      "ssh",
      "apis",
      "secrets",
      "repositories",
      "mcp-servers",
      "organizations",
    ])
    expect(liveTopicKeys(LIVE_TOPICS)).toHaveLength(14)
  })
})
