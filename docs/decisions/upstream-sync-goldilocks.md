---
title: Goldilocks review — upstream sync to microfeed 1.1.0
description: Design comparison for bringing upstream microfeed 1.1.0 into this fork while preserving the personal-site features.
---

# Goldilocks review: upstream sync to microfeed 1.1.0

Status: approved

## Problem and constraints

**Problem.** Bring upstream `microfeed/microfeed` — 27 commits, 22 of them
non-merge — into a fork carrying 118 divergent commits, so that upstream's six
new capabilities work and every personal-site feature still works, without
invalidating any D1 migration already applied to a deployed database or
breaking the bundled-theme release registry.

**Constraints that cannot change.**

- **Applied migrations are immutable.** A database records each migration it has
  run by filename. Renaming a file that a deployed database has already applied
  makes that ledger unverifiable, and the management CLI refuses to continue.
- **Released theme versions are immutable.** Each bundled theme keeps a release
  registry of version-to-checksum pairs. Re-recording an existing version with
  different content is refused by design.
- **The fork's feature set is contractual.** `AGENTS.md` enumerates the
  personal-site features that must survive a sync and names the tests that prove
  it: categories, series, contact form, media library, AI assistant, pre-publish
  checklist, house style, proofreading, second reader, and the personal theme.
- **History is published.** Thirty branches carry this repository's history, so a
  rebase is not available; the sync must be a merge.
- **No new operational machinery.** Cloudflare Workers, D1, and R2, with no
  queue, cron, or background-job facility. This repository does not add one for a
  sync.
- **The public JSON feed and the versioned API contract may only gain fields.**
  Nothing existing may change shape.

## Required complexity

Complexity the design cannot remove:

- **Two append-only ledgers.** The D1 migration ledger and the bundled-theme
  release registry both record history that later entries must extend rather than
  rewrite. Reconciling two divergent histories is irreducible work.
- **Three genuinely new upstream subsystems.** Public tags, an OAuth-backed
  remote MCP server, and incremental content sync with approved API apps. These
  are not refactors of existing behaviour; they arrive as new tables, new routes,
  new auth surfaces, and new theme context.
- **A structural refactor on the API path.** Upstream dissolved the single API
  handler module into an operation registry. The fork's one addition to that
  module has to move with it.
- **Taxonomy coexistence.** Upstream's tags and the fork's categories and series
  are three taxonomies with different cardinality, visibility, and addressing.
  Nothing conflates them without breaking one.
- **A generated theme artifact layer.** Bundled theme root assets are build
  outputs, so the merge must reach the sources, not the artifacts.

## Candidates

### Candidate 1 — single layered merge

One `git merge of upstream/main`, resolving 84 conflicts in layers, followed by
small independent slices as separate branches.

- **Coupling.** Low. One merge advances the merge base once, so every future sync
  starts from upstream's head instead of this one.
- **State.** One atomic transition: the repository is either pre-sync or
  post-sync, never partly both.
- **Operational path.** One deploy event, one snapshot, one rollback point.
- **Change cost.** Front-loaded into one large, highly repetitive resolution —
  62 of the 84 conflicts are theme assets, and 26 of those are regenerated from
  source rather than merged by hand.

### Candidate 2 — sequenced upstream waves

Merge upstream in waves — tags first, then MCP, then sync — each wave its own
deployable branch.

- **Coupling.** Low per wave, but the waves stack: each later wave is a merge on
  top of an already-resolved earlier one.
- **State.** Intermediate states are reachable: the site would run upstream's tags
  before upstream's tag-placement fixes from the following wave.
- **Operational path.** Three deploys, three snapshots, three rollback points, and
  three migration waves.
- **Change cost.** Measured with a tree-only merge at each candidate boundary:

  | Boundary | Conflicted files |
  | --- | --- |
  | `3f3ae9d` Add public tags | 72 |
  | `af734a4` plus CI streamlining | 75 |
  | `921b7e3` plus MCP server | 81 |
  | `9d1bfee` upstream head | 84 |

  The tags wave alone is 86% of the conflict mass, and the remaining 21 commits
  add 12 conflicts between them. Splitting into waves saves no conflict work; it
  relocates it.

### Candidate 3 — adopt and re-apply

Take upstream's tree wholesale, then replay the fork's deltas on top as a
sequence of patches.

- **Coupling.** High and hidden. The replay order is implicit in 69 commits, and
  nothing detects a delta that was silently dropped.
- **State.** The tree passes through a state that is upstream-only — every
  personal-site feature absent at once.
- **Operational path.** One deploy, but no ancestry to prove the result equals
  the fork plus upstream rather than approximating it.
- **Change cost.** Highest risk against the one requirement that matters most:
  preserving the fork's features.

## Decision

**Candidate 1.** The conflict mass is concentrated in a single upstream commit
that cannot be subdivided, so wave sequencing buys deploy ceremony without
reducing work, and leaves the site half-synced in between. Adopting upstream's
tree and replaying the fork's deltas puts 69 commits of preserved behaviour
behind a hand-checked replay with no mechanical evidence that it held.

The single merge keeps the two properties that matter: the merge base advances
once, and the repository is never in a state where both halves are half-present.

## Rejected alternatives

- **Candidate 2, sequenced waves.** Same total conflict work, three deploys
  instead of one, and intermediate states that carry upstream's tag markup
  without upstream's tag-layout fixes.
- **Candidate 3, adopt and re-apply.** Places the fork's contractual feature set
  behind an unverifiable replay, and discards the ancestry that makes the next
  sync cheap.

## Interfaces and seams

- **Tags, categories, and series are sibling modules.** Upstream's tag service and
  the fork's category and series services share no imports. Each hydrates items
  through the feed database layer and each surfaces through the feed builder. No
  module may reach into another's tables.
- **The API handler module becomes an adapter.** Operation registration is the
  single extension point; the handler module only wires operations to routes. The
  fork's checklist capability registers as an operation like every other.
- **Theme navigation has one source.** Every public route obtains its theme
  context from the same navigation helper and then layers its own extras on top.
  A route that assembles theme context by hand is a defect.
- **The theme contract has one source.** Theme context is declared once in the
  shared contract, and the JSON schema a theme author reads is generated from it.
  The generated schema is never edited.
- **Theme sources are the truth.** Bundled theme root assets are build outputs.
  A change to a built asset that is not present in its source is a defect.
- **Migrations are append-only.** The fork owns all numbering above upstream's
  current head; upstream migrations are renumbered into that space on arrival.

## Operational path

- **Deploy.** Six upstream migrations arrive renumbered into the fork's numbering
  space, so they append to any existing ledger. They are additive: two new table
  groups, two data-only `UPDATE` migrations, and one table rebuild that preserves
  every row and only widens a constraint to accept a new value.
- **Observe.** The management CLI's status check reports whether the remote
  ledger is at the checkout's head. Tag routes, the contact form, and the AI
  settings page are the three surfaces that prove both halves are live.
- **Recover.** Because the six migrations are additive and nothing outside the new
  features reads their tables, reverting the application code while leaving the
  schema ahead is safe for the site. It is not safe for the management CLI: a
  ledger ahead of the checkout blocks management operations until the checkout
  advances again. Rollback is therefore revert **plus** restore of the pre-sync
  snapshot, not revert alone.
- **Roll back.** A snapshot taken before the sync restores only from a checkout at
  the commit that produced it, which is why the pre-sync snapshot is taken before
  any merge work begins.

## Ticket boundaries

One branch per issue. Blockers are published as native issue dependencies.

| Slice | Boundary | Blocked by |
| --- | --- | --- |
| Pre-flight | Deployed ledger verified against the checkout and a pre-sync snapshot taken | None |
| Merge | Upstream 1.1.0 merged, migrations renumbered, themes regenerated and released, every fork feature still green | Pre-flight |
| Checklist operation | The checklist endpoint served through the operation layer with an unchanged contract | Merge |
| Taxonomy navigation | Category and series landing pages expose the same tag navigation as the rest of the site | Merge |
| Editor taxonomies | Tags, categories, and series assigned in one save without clobbering each other | Merge |
| Search results | Tag results appear in the public search dialog alongside items and pages | Merge |
| Personal theme tags | Tag links on items and a styled tag directory in the personal theme | Merge |
| Sync gap | The content-sync taxonomy gap documented where sync is described | Merge |
| Sync rules | The sync rules recorded in agent guidance for future sessions | Merge |

## Open questions

**Does the deployed database's migration ledger match this checkout's sorted
filenames today?** The fork already carries duplicate numeric prefixes from an
earlier sync. If the ledger is already out of positional order, the management
CLI's status check will say so, and the pre-flight slice must include a
remediation step before the merge lands. This changes the sequencing of the merge
slice, not the design.
