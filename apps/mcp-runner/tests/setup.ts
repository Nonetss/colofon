// Preloaded before every test file (bunfig.toml). The runner's env needs a
// token; the tests build their own pools and apps and never read it.
process.env.MCP_RUNNER_TOKEN = "unit-test-token-at-least-32-characters"
process.env.NODE_ENV = "test"
