import { describe, expect, it } from "vitest"

describe("OpenCode dependency compatibility", () => {
  it("loads the SDK and process spawner with the resolved cross-spawn version", async () => {
    const sdk = await import("@opencode-ai/sdk")
    const spawner = await import("@opencode/util/cross-spawn-spawner")
    expect(sdk).toBeDefined()
    expect(spawner).toBeDefined()
  })
})

it("loads the SDK v2 server entry point", async () => {
  const server = await import("@opencode-ai/sdk/v2/server")
  expect(server.createOpencodeServer).toBeTypeOf("function")
})
