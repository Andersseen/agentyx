# Independent operator pilot package

This is for one person who did not implement the Agentyx version under test. The repository owner
qualifies: the implementer is the coding agent. It takes about 30 minutes and needs Node 22+,
pnpm, Git and one signed-in provider among Codex, Claude Code, Kimi Code and Qwen Code.

What this pilot measures is whether a person can understand and control the workflow: reading the
output, feeling confident before anything is written, and recovering. It does not measure whether
the agent writes better code.

## What you test

- Repository: `https://github.com/Andersseen/remove-local-branches`, commit `39bed61`, on a local
  branch that is never pushed.
- Agentyx: the published `@agentyx/cli@0.28.1`, run through `pnpm dlx`. Nothing is built from
  source.

Work only in a temporary directory. Do not push, open pull requests or deploy anything.

## Setup

```sh
export PILOT=$(mktemp -d)
git clone https://github.com/Andersseen/remove-local-branches "$PILOT/project"
cd "$PILOT/project" && git switch -c pilot 39bed61 && pnpm install --frozen-lockfile
alias agentyx="pnpm dlx @agentyx/cli@0.28.1"
agentyx --version   # expect 0.28.1
```

## The workflows

Before each command that writes, note how confident you are about what it will change:
**high**, **medium** or **low**.

1. **Fresh setup.** Run `agentyx recommend`, then `agentyx init` (choose packs and your provider),
   then `agentyx sync --dry-run`, `agentyx sync`, `agentyx doctor` and `agentyx resolve --explain`.
   Note why one selected pack fits, and whether any optional MCP server was enabled without you
   selecting it.
2. **Inspect.** Run `agentyx audit` and `agentyx report`, then open `agentyx-report.html` in a
   browser. Note anything you could not interpret.
3. **Adjustment.** Exclude one Skill you do not need with
   `agentyx configure --exclude skill:<name> --yes`, then run `agentyx sync --dry-run` and
   `agentyx sync`. Check that the other Skills remain.
4. **Reproduction (optional).** Commit `.agentyx.json` and `.agentyx.lock.json`. Delete one file
   that Agentyx wrote under `.claude/skills`, `.agents/skills` or `.qwen/skills`. Run
   `agentyx install --frozen`, then `git status` (the lock must be unchanged), then
   `agentyx doctor --locked --check`.
5. **Removal.** Before uninstalling, add a Skill of your own (for example
   `.claude/skills/mine/SKILL.md`). Then run `agentyx uninstall` and confirm that your Skill is
   still there and `git status` shows only what you expect.

## Share only this

Do not share prompts, transcripts, source code, tokens or anything from your home directory.

```text
Operator (name or handle):            Date:
OS / Node / pnpm:                     Agentyx version: 0.28.1
Provider and version used:
Packs and targets chosen:
1 Fresh setup:   pass / fail   confidence before `sync`: high / medium / low
2 Inspect:       understood doctor? yes / partly / no   understood audit/report? yes / partly / no
3 Adjustment:    pass / fail   other Skills kept? yes / no
4 Reproduction:  skipped / restored? lock unchanged? locked Doctor exit code:
5 Removal:       your Skill kept? yes / no   any unexpected change in git status? yes / no
Where did you need help (step and why)?
Which terms or messages were confusing?
Did anything change that you did not expect?
Would you use this workflow again on a real project? yes / maybe / no — why:
```

Send the filled block back to the maintainer. It is recorded as sanitized evidence in
`docs/pilots/`.
