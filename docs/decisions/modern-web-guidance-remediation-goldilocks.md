# Modern web guidance remediation — Goldilocks review

**Status:** proposed
**Spec:** [kiran-brahma/microfeed#17 — Modern web guidance audit remediation](https://github.com/kiran-brahma/microfeed/issues/17)
**Scope owner:** kiran-brahma/microfeed only. No reference in this document may be opened, linked, or cross-posted on microfeed/microfeed.

## Problem and constraints

Reduce user-visible web-platform defects across public themes, the admin dashboard, and Worker responses without changing the theme package format or adding deployment services.

What must be true after this work:

- A visitor sees the first meaningful image load promptly, sees no layout jump while images arrive, and never hears a filename or MIME type in place of content.
- Keyboard and screen-reader users can bypass navigation, know when admin navigation completed, and can read and scroll the items table.
- A contact submission that fails validation comes back with a comprehensible, announced explanation.
- The contact endpoint resists obvious bots and short bursts.
- Colour-scheme preference is honoured; the personal theme meets AA contrast.
- Enter during IME composition never navigates the settings sidebar.
- Public search never shifts the page behind it.
- Every response carries baseline security headers; stored rich text is sanitised where it is written.

What cannot change:

- **Installed theme packages keep working.** The render context stays additive; no existing key changes meaning and no new key is required. Bundled templates may use new optional keys, and the theme-kit starter mirrors them.
- **Operator-authored custom code remains a product feature.** The code editor injects arbitrary inline scripts and styles per site, so a nonce-based script policy cannot be enforced without breaking that feature.
- **Cloudflare Free stays sufficient.** No new binding, queue, cron, or paid service is introduced; D1 and Workers only.
- **Fork-only delivery.** Issues, branches, and commits stay on the fork.

### Required complexity

- **Two rendering surfaces.** Server-rendered fixes (attributes, landmarks, contact state) only reach sites whose active theme contains the updated template; runtime fixes (dialog behaviour, focus) reach every site through shared assets. Both must be handled explicitly, and bundled themes plus the starter must stay in sync.
- **An unauthenticated mutation endpoint.** Contact submissions have no account, so abuse control needs identity-free throttling and a way to reject bots without an accessibility trade-off.
- **Stored HTML rendered to anonymous visitors.** Rich text is authored by an administrator but executed for everyone, so sanitisation belongs at the write boundary, and the existing legacy video embeds must survive it.
- **Immutable design tokens per site.** Theme colours are site-configured, so contrast corrections are limited to tokens the theme itself owns (the personal theme), never to operator-supplied values.

## Candidates

### A. Boundary remediation (chosen)

Fix each defect at the boundary that already owns it: theme templates for server-rendered markup, the public page render context for contact state, the contact service for throttling and spam rejection, the middleware for headers, the item/page write services for sanitisation, and the specific admin components for interaction behaviour. One new primitive: a Workers-native allowlist sanitiser built on `HTMLRewriter`.

- **Coupling:** low. No new layer, no shared component runtime, no theme contract change. Each boundary stays independently changeable.
- **State:** one nullable `client_hash` column on existing contact rows for throttling; everything else is stateless.
- **Operational:** one additive migration, no new bindings, no new service. Rollback is a revert plus leaving the nullable column in place.
- **Change cost:** 13 small slices, two of them touching the same theme header file in sequence. Installed custom themes inherit the runtime fixes but not the template fixes until their authors update, which is the same contract they already live under.

### B. Shared web-component layer for themes

Ship platform-provided custom elements (skip link, search trigger, theme switcher, contact enhancement) that every theme includes once, so installed themes inherit fixes without template edits.

- **Coupling:** high. Themes become dependent on a platform runtime and its upgrade path; every bundled theme's markup changes; the immutable theme package contract gains an implicit runtime version.
- **State:** element internals plus a platform registry; failure modes move into upgrade timing.
- **Operational:** assets and caching now participate in correctness; a bad runtime breaks every site at once.
- **Change cost:** broad, and it still does not fix the defects that are inherently server-rendered: `alt`, image priority, reserved dimensions, table semantics, skip-link targets. It converts two file edits into a runtime for the rest.

### C. Platform-enforced hardening

Adopt a sanitizer dependency, a nonce-based content policy, and a headless component kit for themes, treating enforcement as the primary mechanism.

- **Coupling:** highest. Nonces conflict with operator-authored inline scripts; a component kit replaces theme-owned markup; a sanitizer dependency adds supply-chain and bundle-size surface.
- **State:** nonce per request plus a report endpoint or collector that does not exist today.
- **Operational:** a report pipeline becomes necessary to know what enforcement broke, which is new machinery for a single-operator CMS.
- **Change cost:** the largest, and it removes a documented product capability (custom code) to satisfy a hardening goal.

## Decision

**Candidate A**, with the sanitiser as the only new primitive.

The smallest plausible solution is not "do less"; it is "put each fix where the defect already lives". Candidate B spends a runtime to avoid template edits it cannot avoid anyway, and Candidate C trades a product feature for enforcement the deployment cannot express. Boundary remediation keeps each fix independently verifiable, keeps installed themes on their existing contract, and keeps the operational path explainable in one sequence: migration, deploy, revert.

Two decisions narrow the spec deliberately:

- **Personal-theme dark mode is system-following only.** No toggle, no stored preference. It adds a dark token set and a colour-scheme declaration, not a control. The writing-first design is untouched.
- **Image space reservation is bounded, not exact for operator-supplied URLs.** Bundled themes reserve space with aspect-ratio boxes for thumbnails and covers; exact intrinsic dimensions are used where the media library already knows them. Chasing dimensions for arbitrary remote URLs would add a lookup per item to two render paths for a marginal CLS gain.

## Rejected alternatives

- **B — shared web components:** rejected because it adds a runtime and a theme-contract dependency while leaving the server-rendered defects (`alt`, priority, dimensions, table semantics) to template edits anyway. It moves incidental complexity into a new layer instead of deleting it.
- **C — platform enforcement:** rejected because nonce-based script policy is incompatible with the operator code editor, a report pipeline does not exist, and no dependency is needed to sanitise the small, known tag set the rich editor can produce.
- **Contact state via query string:** rejected because it puts message content and personal data in history, logs, and referrer chains. **Via a flash cookie:** rejected because it adds state with size limits and a second storage path for data the POST already holds. Rendering the failure at the POST boundary is smaller and leaks nothing.
- **A new throttle table:** rejected in favour of a nullable `client_hash` on the existing contact rows; the rows are the thing being counted, so a second store would only need reconciling.
- **Deleting legacy iframe embeds to simplify sanitisation:** rejected because existing published items would silently lose media. The allowlist keeps `iframe` limited to credential-free https sources with no inline document.

## Interfaces and seams

- **Theme render context** gains two optional keys for the contact page: an error message and the previous values. Nothing else in the context changes, and no key becomes required. Theme templates own the markup that renders them.
- **Public page renderer** owns assembling that state for the contact page; the submission route owns validation, the redirect-after-post success path, and the failure response. Neither knows the other's internals.
- **Contact service** owns validation, the honeypot rejection, and the per-client window count. It knows about hashing and the contact table; it does not know about themes, HTML, or redirects.
- **Security headers** live in one shared responder helper and are applied by the middleware to every response class (public page, admin page, API, static file). Routes do not set them individually.
- **Rich-text sanitiser** is a shared write-boundary function used by item and page persistence. It owns the tag and attribute allowlist, URL-scheme rules, and iframe restrictions. Render paths keep trusting stored HTML and stay free of sanitisation logic.
- **Theme templates** own the skip link, the main-content target, the honeypot field, and image attributes. **Admin components** own skip link and post-navigation focus (shell), IME guard (settings sidebar), table semantics (items table), confirmations (existing alert dialog), and dialog containment (public search). No module imports another's internals across these boundaries.

## Operational path

- **Deploy:** one additive migration (nullable column) then normal deploy. No new binding, queue, cron, or environment variable.
- **Observe:** sanitisation is silent by design (write-boundary transformation); no new telemetry. Header rollout is verifiable with a single response check.
- **Recover:** revert the deploy. The nullable column is inert for older code and needs no down migration. Header and template changes roll back with code.
- **Theme support:** the theme-kit starter and bundled themes carry the same markup, and the theme reference gains one sentence about the skip-link target. Installed themes without the target keep working; the link becomes a no-op rather than an error.

## Ticket boundaries

Vertical slices, blockers first. Each is independently demoable and fits one context window.

1. **Contact failure rendering** — route, render context, both bundled contact templates, tests. No blockers.
2. **Contact abuse controls** — honeypot field and server rejection, hashed client window, migration, theme field, tests. Blocked by 1.
3. **Theme image correctness** — first-visible-image priority, `alt`, reserved space, video poster and dimensions, delete the custom loader, starter parity, template-render tests. No blockers.
4. **Colour-scheme defaults and AA accent** — admin bootstrap, default theme, personal theme tokens and meta, contrast check. No blockers.
5. **Public skip link and main targets** — shared shell link, target ids in bundled themes and starter, template-render tests. Blocked by 4 (same header template).
6. **Admin skip link and post-navigation focus** — shell link, focus handler, helper test. No blockers.
7. **Items table semantics and narrow layout** — caption, scope, focusable region, container-query stacking, labelling helper test. No blockers.
8. **Admin interaction correctness** — IME-safe Enter, destructive confirmations move to the in-app alert dialog, passkey name becomes a dialog field. No blockers.
9. **Reduced-motion scoping** — per-animation guards, keep colour transitions. No blockers.
10. **Public search dialog containment** — overscroll containment, light dismiss with fallback, remove body-fixing lock. No blockers.
11. **Baseline security headers** — one fixed set for all response classes, conservative enforced policy plus a stricter report-only policy, middleware test. No blockers.
12. **Rich-text sanitisation** — `HTMLRewriter` allowlist at the item and page write boundary, iframe restrictions, unit tests against stored-shape fixtures. No blockers.
13. **Legacy JavaScript swaps** — copying sorts, structured clone, abort timeout, search-element wrappers. No blockers.

## Open questions

1. **Iframe sources in the sanitiser allowlist.** Proposal: allow `iframe` only with a credential-free `https:` source, no `srcdoc`, no inline event attributes, and strip `allowfullscreen`. Stricter alternative: allow only known video hosts, which would break unknown legacy embeds. Approval of the proposal unblocks ticket 12; the rest of the effort is unaffected either way.
