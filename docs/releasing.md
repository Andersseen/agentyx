# Releasing

How the three `@agentyx/*` packages reach npm, what broke in late 2026, and how to check a release
after it is published. Nothing here is run from a feature branch or a workstation.

## How a release happens

1. A change lands on `main` with a Changeset. `@agentyx/core`, `@agentyx/adapters` and
   `@agentyx/cli` are a fixed group, so they always share one version.
2. [`release.yml`](../.github/workflows/release.yml) runs on every push to `main`. While Changesets
   are pending it opens or updates the **`chore: release`** pull request, which bumps the versions
   and changelogs.
3. A maintainer reviews and merges that pull request. The same workflow then finds no pending
   Changesets, runs `pnpm check` and `pnpm smoke:pack`, and publishes whichever of the three
   versions the registry does not have yet.

Versions are never bumped by hand, a published version is never republished, and dist-tags are not
edited outside this flow.

## Authentication: npm Trusted Publishing

The workflow publishes with [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers). npm
exchanges the job's GitHub OIDC token for a short-lived credential, so there is no long-lived
`NPM_TOKEN` in the repository to expire, leak or be over-scoped. Provenance attestations are
generated automatically for a public package published from a public repository.

What the repository provides, and the workflow enforces:

- `id-token: write`, granted to the release job only.
- npm CLI 11.5.1 or later on Node 22.14.0 or later. The npm bundled with Node 22 is 10.x, so the
  job installs a newer one and `scripts/assert-release-toolchain.mjs` stops the job before anything
  else if the versions are too old. `pnpm publish`, which Changesets runs, hands the upload to the
  npm on `PATH`.
- No `NPM_TOKEN` or `NODE_AUTH_TOKEN` in the publish step, and no `registry-url` in `setup-node`
  (which would write an `.npmrc` that authenticates with a placeholder token).
- `repository.url` in each package is `git+https://github.com/Andersseen/agentyx.git`, which npm
  requires to match the publishing repository, and `publishConfig.access` is `public`.

### Maintainer action required on npmjs.com

Repository code cannot create the trust relationship. A maintainer with publish rights has to add a
Trusted Publisher to **each** of the three packages — `@agentyx/core`, `@agentyx/adapters` and
`@agentyx/cli` — under *Settings → Trusted Publisher → GitHub Actions*:

| Field | Value |
| --- | --- |
| Organization or user | `Andersseen` |
| Repository | `agentyx` |
| Workflow filename | `release.yml` |
| Environment name | *(leave empty)* |
| Allowed actions | tick **npm publish** |

Three things to know, all from npm's documentation:

- The fields are case-sensitive and npm does not validate them when you save. A mistake only shows
  up as a failed publish.
- A Trusted Publisher created now allows only `npm stage publish` unless **npm publish** is ticked.
  This workflow runs a plain publish, so it needs that box.
- A new Trusted Publisher expires if it has not completed a successful publish within two days. Set
  it up shortly before merging the `chore: release` pull request, not weeks ahead.

After the first successful OIDC publish, npm recommends switching each package's *Publishing access*
to "Require two-factor authentication and disallow tokens", and the `NPM_TOKEN` repository secret
can be deleted. Until the Trusted Publishers exist, the release job still opens the version pull
request; only its publish step fails.

## The 2026-11 / 2026-12 publish failure

Source reached `0.27.0` while npm stayed at `0.24.0` for all three packages.

What the logs show (run `47321156683`, 2026-12-04, and the earlier runs back to 2026-11-23):

- The release pull request had been merged, no Changesets remained, and `changeset publish` found
  `@agentyx/core@0.27.0`, `@agentyx/adapters@0.27.0` and `@agentyx/cli@0.27.0` unpublished.
- Publishing stopped at the first package with
  `E404: Not Found - PUT https://registry.npmjs.org/@agentyx%2fcore`.
- The job ran npm `10.9.9` and authenticated with the `NPM_TOKEN` secret through an `.npmrc`
  written by `changesets/action`.

What that means. The package exists on the registry, so this `404` is not a missing package: it is
how the registry answers a write it will not authorize. The same workflow published successfully up
to `0.24.0` on 2026-10-26, and every publish attempt from 2026-11-23 on failed the same way, with a
secret last updated on 2026-08-09. That pattern fits a token that expired or lost its rights. The
token itself was not inspected, so the exact reason it stopped working is an inference, not an
observation. `id-token: write` was already granted, but npm `10.9.9` cannot use OIDC, so the job had
no other way to authenticate.

The repository-side correction is the Trusted Publishing design above. On 2026-12-08 the Trusted
Publishers were added to the three packages and run `48088019070` published `0.28.0` over OIDC. Its
first two attempts, made before the Trusted Publishers existed, failed with `ENEEDAUTH`, which is
what a missing or mismatched Trusted Publisher looks like from the job.

A version published this way is not installable at once: npm lists it as *Validating* until its
automated review finishes, and the registry answers `version not found` meanwhile. `0.28.0` took a
few minutes. Wait for that before running the checks under "After a release is published".

## Git tags and GitHub releases

The last tags and GitHub releases the workflow created were for `0.13.0` (2026-10-09). The same day
`@changesets/cli` moved to v3 while the workflow stayed on `changesets/action@v1`. v1 learns what
was published by reading `New tag:` lines from the CLI's output; CLI v3 does not print them, so
every later release published to npm without a pushed tag or a GitHub release, and without failing.

The workflow now uses `changesets/action@v2`, the major that pairs with CLI v3 and reads the
published packages from the `CHANGESETS_OUTPUT` file instead. The `0.28.0` tags and releases were
created by hand on the merge commit of its release pull request. `0.14.0` to `0.24.0` are on npm
without them, and `0.25.0` to `0.27.0` were never published.

## Before handing a release candidate over

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm smoke:pack
```

`pnpm smoke:pack` packs the three packages, installs the tarballs into a temporary project outside
the workspace, refuses to continue if that project resolves a workspace package, runs the lifecycle
across providers, and finishes with the regression checks in
`packages/cli/scripts/release-regression.mjs` against the packed CLI.

## After a release is published

Run this only once the release workflow has succeeded. It reads the registry and writes nothing to
it.

```sh
npm view @agentyx/core version
npm view @agentyx/adapters version
npm view @agentyx/cli version
```

All three must print the same, intended version. Then check the published artifacts themselves:

```sh
node packages/cli/scripts/release-regression.mjs --from-npm <version>
```

It refuses to start unless that exact version of all three packages is on the registry, installs it
with npm into a new temporary project, and re-runs the checks for shared targeted uninstall, graph
JSON output, the UTF-8 observation cap and report generation. Against `0.24.0` it fails at the first
of them, which is the expected result for a release that predates the fixes.

A release is verified when the three versions agree and that script passes. Until then the source
tree and the registry are different products, and the documentation describes the source tree.
