# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`AGENTS.md`** at the repo root. It is the canonical statement of the
  repository's architecture rules, the personal-site feature set, and the
  workflows that must not be bypassed. `CLAUDE.md` includes it.
- **`docs/decisions/`**: design decisions recorded before implementation. Read the
  ones that touch the area you are about to work in. Each is a Goldilocks review
  naming the shape that was chosen and the shapes that were rejected.
- **`docs/plans/`**: feature plans, including `docs/plans/personal-site-cms.md`,
  which is the reference for the fork-specific features.

A root `GLOSSARY.md` and a `docs/adr/` directory do not exist here. Proceed
silently; `/domain-modeling` creates them lazily when terms or decisions actually
get resolved. Until then, `AGENTS.md` supplies the vocabulary.

## File structure

Single-context repo:

```
/
├── AGENTS.md
├── CLAUDE.md
├── docs/
│   ├── decisions/     ← agreed design decisions
│   ├── plans/         ← feature plans
│   └── agents/        ← rules for engineering skills
└── src/
```

## Use the repo's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the terms as `AGENTS.md` defines them. Do not drift to synonyms it explicitly distinguishes. The distinctions that matter most:

- **Item, Page, Site file, media file, attachment, cover image.** An attachment is the one main enclosure; a cover image is item artwork; a standalone media file is neither.
- **Category, series, tag.** Three separate taxonomies with different cardinality and visibility. Never use one word for another.
- **Theme, theme version, bundled theme, preserved theme.** A site pins an installed version; a bundled theme is one this repository ships.
- **Migration, snapshot.** A migration is append-only ledger history; a snapshot is a portable export that restores only from its originating commit.

If the concept you need isn't in `AGENTS.md` yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag conflicts with recorded decisions

If your output contradicts an existing decision under `docs/decisions/`, surface it explicitly rather than silently overriding:

> _Contradicts `docs/decisions/upstream-sync-goldilocks.md` (single layered merge), but worth reopening because…_
