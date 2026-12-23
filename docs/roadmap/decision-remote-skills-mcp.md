# Decision: serve Skills over MCP

- **Status:** accepted as an experimental preview and implemented as `agentyx mcp serve`. Not part of the
  1.0 contract.
- **Date:** 2026-12-23, revised the same day. The first version proposed a hosted catalog with three custom
  tools; [the last section](#what-changed-from-the-first-version) says why that changed.

## Context

Agentyx installs Skills as files. That works offline, can be reviewed in a diff and lets a provider find them
by itself. It also means a Skill needed for one session has to be configured, synced, committed or
discarded, and removed again.

The motivating case is a design pass on Volt UI: connect the `ui-ux` Skills for one session, use them, and
leave the project's configuration and lock untouched. The unit of choice is a pack, not a search over
the whole catalog.

MCP now has an official extension for this, `io.modelcontextprotocol/skills`
([SEP-2640](https://modelcontextprotocol.io/seps/2640-skills-extension)). Each Skill file is a resource,
and `skills/list` and `skills/get` describe the Skills with a digest per file. Claude Code
[supports it](https://code.claude.com/docs/en/mcp) from 2.1.331 and shows such Skills as `server:skill`,
next to local ones.

## Decision

It is a local, read-only stdio server in the CLI, limited to the packs named when it starts:

```sh
agentyx mcp serve --pack ui-ux --pack accessibility
```

- It implements the standard extension. It does not invent a protocol for clients that have one.
- At least one `--pack` is required. Listing everything would put the whole catalog in context, which is the
  problem being solved.
- It serves the same bytes `agentyx sync` would write for that CLI version, so the content is as pinned as the
  package is.
- It reads no project file except the lock, and checks that installed Skills exist, only to leave those out.
  Clients name Skills per server, so "the local one wins" cannot be enforced any other way. The server does
  not know which target its client is, so it leaves out only Skills installed for every target.
- It uses the official TypeScript SDK, pinned to an exact version while the extension is in beta. Only this
  command loads it.
- It has no tool that writes, runs or installs, no network access, and no log of requests.
- It is experimental: `docs/stability.md` does not cover it until it says so.

### Clients without the extension

The extension is in beta and a new revision may break it. When this was written no support was found in
Codex, and Kimi Code and Qwen Code were not confirmed. For such a client, `--tools` offers two tools
instead: list the Skills of the selected packs, and read one. It is a flag and not detection, because a
client can use the extension without declaring it.

Skills read through a tool are tool output. The provider will not list them, may shorten them, and will not
count them as Skill use.

### Limits to document

- `claude -p` does not support Skills over MCP, so the current evaluation harnesses cannot measure it.
- Claude Code recommends a plugin for Skills that are the same for every user. The case for Agentyx is
  choosing packs per session, from versioned content, without tying the choice to one provider.

## Before calling it stable

1. Confirm in an interactive Claude Code session that a served pack is listed, opened and approved as expected.
2. Compare the same task with no Skills, local Skills and served Skills. Record what is listed, bytes returned,
   activation, result and time.
3. Keep it only if results are equal with less setup or less context.

## Alternatives

- **Only local files.** Remains the default.
- **`configure --add-pack`, `sync`, and undo.** Works today, but changes the configuration, the lock and
  provider files for something temporary.
- **A hosted server.** Adds an operation to run, a trust boundary, and queries that reveal what someone is
  working on. Reconsider it only if someone needs Skills where the CLI cannot be installed.
- **Installing remote content into a project.** Conflicts with the plan-first model.

## What changed from the first version

- Three custom tools were replaced by the standard extension, which did not come up in the first version.
- Search over 71 Skills was replaced by choosing packs.
- The hosted catalog, with its version negotiation and privacy rules, is no longer the starting point.
