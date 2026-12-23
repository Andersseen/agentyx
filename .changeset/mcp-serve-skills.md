---
"@agentyx/core": minor
"@agentyx/adapters": minor
"@agentyx/cli": minor
---

Experimental: `agentyx mcp serve --pack <name>` offers the Skills of chosen built-in packs to an MCP client over stdio, for one session and without changing the configuration, the lock or provider files. It uses the official MCP Skills extension, which Claude Code supports from 2.1.331. `--tools` offers two read-only tools for clients that do not support it. Skills already installed for every target are left out. `@agentyx/cli` now depends on the MCP TypeScript SDK.
