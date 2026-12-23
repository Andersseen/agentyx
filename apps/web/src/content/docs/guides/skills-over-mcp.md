---
title: Skills for one session
description: Serve the Skills of chosen packs over MCP for a single session, without changing the project's configuration or lock.
group: Guides
order: 31
---

`agentyx sync` installs Skills a project always wants. For a pack you need once, such as `ui-ux` for a
design pass, `agentyx mcp serve` offers its Skills to your agent while a session lasts:

```sh
agentyx mcp serve --pack ui-ux --pack accessibility
```

It is an MCP server over stdio, so your agent starts it, not you. It writes no file, runs no command, uses
no network and stops when the session ends. `.agentyx.json`, the lock and provider directories stay as they
were.

**This command is experimental.** The MCP Skills extension it uses is in beta, and neither is covered by the
[stability promise](https://github.com/Andersseen/agentyx/blob/main/docs/stability.md) yet.

## Claude Code

Requires Claude Code 2.1.331 or later, with `@agentyx/cli` installed in the project. Save this outside the
files you commit, for example as `ui-session.json`:

```json
{
  "mcpServers": {
    "agentyx": {
      "command": "node_modules/.bin/agentyx",
      "args": ["mcp", "serve", "--pack", "ui-ux"]
    }
  }
}
```

Then start a session with it:

```sh
claude --mcp-config ui-session.json
```

The Skills appear in `/skills` as `agentyx:<skill>`, next to the installed ones. Start the next session without
the flag and they are gone.

- Use the installed binary, not `npx`. A server that takes longer than three seconds to start can be treated as
  an older one, and its Skills are then not listed.
- On Windows, use `"command": "cmd"` and put `"/c", "node_modules\\.bin\\agentyx"` first in `args`.
- Claude Code may ask before it loads a served Skill.
- `claude -p` does not support Skills over MCP.

## Clients without the extension

`--tools` offers two read-only tools instead, `list_skills` and `read_skill`:

```sh
agentyx mcp serve --pack ui-ux --tools
```

What a tool returns is tool output, not a Skill: the client does not list it, may shorten it, and opens it only
if the model decides to call the tool. Ask for it in your prompt.

## What is served

- Only built-in packs, and only the ones you name. At least one `--pack` is required.
- The same bytes `agentyx sync` would write for that CLI version, including `references/`.
- Not the Skills the project already has. When the lock records a Skill for every target and its files are
  present, it is left out, because a client would list both copies. If you want `ui-ux` on demand only, remove
  the pack from `.agentyx.json` and run `agentyx sync`.
- Skills only. A pack's MCP servers, tools, hooks and agents are not included.

`audit` and `doctor` measure installed files, so they do not count served Skills.
