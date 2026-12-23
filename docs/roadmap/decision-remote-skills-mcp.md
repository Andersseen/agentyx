# Decision: a remote Skills MCP server

- **Status:** proposed for a 0.30 preview. Nothing in 0.29 implements it.
- **Date:** 2026-12-23

## Context

Agentyx installs Skills as files. That works offline, can be reviewed in a diff and lets a provider find
them by itself. It also means every selected Skill has a file in the project and an entry in the
provider's list.

A remote catalog could let an agent look for a Skill only when it needs one. That would help projects that
rarely need most of the catalog. It would also add a network dependency, a new trust boundary and tool
definitions that take up context themselves.

## Decision

If it is built, it is an optional, read-only MCP server with three tools. Local installation stays the
default and never depends on it.

| Tool | Input | Output |
| --- | --- | --- |
| `search_skills` | `query`, optional `packs`, `limit` (default 5, maximum 10) | `id`, `description`, `packs`, body and reference sizes |
| `get_skill` | `id`, optional `catalogVersion` | `SKILL.md` text, its digest, and paths, sizes and digests of its references |
| `get_skill_asset` | `id`, `path`, optional `catalogVersion` | one reference file and its digest |

Every answer includes `catalogVersion`. Unknown ids, paths and versions are errors with a stable code.

### Catalog versions and integrity

- A catalog version is a published `@agentyx/core` version. It never changes after publication. "Latest" is
  resolved to an exact version in the answer.
- `get_skill` returns the same bytes `agentyx sync` would write for that version, and the digest already
  recorded in the lock. Local and remote content can be compared directly.
- A client that pins a version and digest must reject other content. A digest from the same server proves
  consistency, not origin; origin needs the package's npm provenance or a digest that was committed
  earlier.

### Read-only and small

The server has no tool that writes, runs or installs. It never proposes changes to a project. Three tools
is the limit for the preview, because each definition may be listed in every session. A list-everything
tool is left out for that reason.

### Local and remote together

- A Skill installed in the project always wins. Search results should mark ids that are already local when
  the client says which ones are.
- Agentyx does not write remote Skills into provider directories or the lock.
- Enabling it is an ordinary optional MCP entry in `.agentyx.json`, off by default.

### Privacy

A search query can reveal what someone is working on. The preview must not log queries or responses, needs
no account, and accepts no project files, paths or configuration. Ordinary connection data still reaches
the host, and the documentation must say so.

### Offline

Without a network, local Skills work as before and the remote tools return an error. No fallback pretends to
have looked. Running the same server locally over stdio from the installed package should be
supported, since it uses the same content.

### Provider limits

Skills delivered by a tool are tool output, not native Skills. A provider will not list them, may shorten
long results, may ask for approval, and will not count them as Skill use. MCP trust differs per provider; see
[compatibility](../compatibility.md). The effect on activation is unknown.

## What 0.29 already provides

No new API was added for this. The server can be built on what exists in `@agentyx/core`:

- list and look up: `builtInSkillRegistry.names` and `.get(id)`;
- deterministic content: `formatSkillMarkdown`, and `references` on the definition, kept byte for byte;
- pack membership: `builtInPacks`;
- sizes: `measureText`;
- relevance fixtures for judging search quality: [`evals/skill-relevance`](../../evals/skill-relevance/README.md).

## Before building it

1. Run the relevance suite with local Skills on at least one signed-in provider. That is the baseline.
2. Compare three conditions on the same tasks: no Skills, local Skills, remote tools only. Record tool
   definition size, calls, bytes returned, activation, task result and time.
3. Continue only if remote access gives equal results with less context, or makes a real case possible that
   local files cannot.

## Alternatives

- **Only local files.** Remains the default. It lacks discovery of Skills that were not selected.
- **One tool returning the whole catalog.** Simple, but it puts every description into context.
- **Remote installation.** Writes unreviewed remote content into a project; conflicts with the plan-first
  model.
- **A search service with embeddings.** More moving parts, results that are harder to reproduce, and queries
  sent to another party. Plain text search over 71 short descriptions should be tried first.

## Consequences

Easier: trying a Skill without installing it. Harder: a hosted service to run, a second way to deliver the
same content, and proof that it reduces context instead of moving it.
