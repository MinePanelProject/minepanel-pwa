# MinePanel PWA — Development Guide

How to work on the hosted dashboard: environment, commands, tests, build inputs and the validation
expected before claiming a change is done. This documents the **current** workflow and is updated when
the tooling or gates change.

Read first: [`SPEC.md`](./SPEC.md) for behaviour and invariants, [`ARCHITECTURE.md`](./ARCHITECTURE.md)
for the module boundaries, [`ROADMAP.md`](./ROADMAP.md) before assuming scope, and
[`AGENTS.md`](./AGENTS.md) for code rules.

---

## 1. Prerequisites

| Requirement | Version |
|-------------|---------|
| Bun | `>=1.3.14` (pinned by `packageManager`) — package manager and script runner |
| Node.js | 22.x, only if a tool insists on `node` (Vite/Vitest run under Bun) |
| A running MinePanel backend | For anything beyond the shell: unit tests mock nothing, but manual verification needs a real protocol-1 backend |

Install with `bun install --frozen-lockfile`; keep `bun.lock` synchronized when adding dependencies.

---

## 2. Commands

| Purpose | Command |
|---------|---------|
| Development server | `bun run dev` (Vite, `http://localhost:5173`) |
| Production build | `bun run build` (`tsc -b` then `vite build` → `dist/`) |
| Typecheck | `bun run typecheck` |
| Lint (zero warnings) | `bun run lint` |
| Unit tests (Vitest, jsdom, `src/**/*.spec.ts(x)`) | `bun run test` |
| Preview the build | `bun run preview` |
| Documentation integrity | `bun run check:docs` |
| Gate script tests (`node --test`) | `bun run test:scripts` |
| Install the local pre-push hook | `bun run hooks:install` |
| Verify the local pre-push hook | `bun run hooks:check` |

CI (`.github/workflows/ci.yml`) classifies the changed paths first and then runs only what applies:

| Changed paths | Jobs |
|---------------|------|
| Documentation only (`README.md`, `SPEC.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `DEVELOPMENT.md`, `AGENTS.md`, `LICENSE`, `docs/**`, `.github/FUNDING.yml`, `.vscode/**`) | `docs` — `bun run check:docs` (inline, reference-style, angle-bracket and root-absolute Markdown links, repository paths quoted in the docs including `path:line`, `roadmap.json` structure) and `bun run test:scripts` |
| Anything else | `test` — `bun install --frozen-lockfile`, `typecheck`, `lint`, `test`, `build`, `check:docs`, `test:scripts` |

`roadmap.json` is deliberately not documentation-only for CI: it is the machine-readable projection
consumed by `minepanel-site`, so a change to it runs the full gate. An empty diff never leaves every
job skipped: the classifier falls back to `code=true` when neither selector matched, and the `gate`
job rejects a run where no gate was selected (`code` and `docs` both false), a selected job that did
not succeed, and an unselected job that was not `skipped`. Unknown or unclassifiable diffs (tag
pushes, missing base commit, diff failure) fall back to running both jobs. Pull-request runs cancel
superseded runs of the same ref; pushes to `master` serialize so an in-flight validation is never
cancelled. The Bun install cache (`~/.bun/install/cache`) is cached by `bun.lock` hash in the `test`
job. The `gate` job is the single always-run aggregate status for branch protection.

---

## 3. Build inputs

| Variable | Required for | Effect when unset |
|----------|--------------|-------------------|
| `VITE_GOOGLE_CLIENT_ID` | Google sign-in | The Google button is not rendered, even when the backend advertises `googleOAuth` |

`.env.example` documents the variable; copy it to `.env` for local development and supply the same
value in the Cloudflare Pages build environment. It is a public OAuth client identifier compiled into
the bundle by design — never put a secret here.

Google sign-in additionally requires `GOOGLE_CLIENT_ID` on the backend side, with the dashboard origin
registered as an authorized JavaScript origin.

---

## 4. Local development against a backend

1. Start a backend (see
   [`minepanel-backend/DEVELOPMENT.md`](https://github.com/MinePanelProject/minepanel-backend/blob/master/DEVELOPMENT.md)).
2. Set that backend's `CORS_ORIGIN` to the **exact** Vite origin, e.g. `http://localhost:5173`. The
   backend accepts one exact origin: no wildcard, no list. A mismatch surfaces as
   `CsrfOriginForbidden` on mutations or a CORS failure — not as a generic network error.
3. Open `http://localhost:5173`, add the backend origin, and sign in.

Notes:

* Development builds prepend one pinned in-memory mock panel (`Stonepine Survival`) backed by the
  in-browser mock fetch shim in `src/dev/`. It is not written to IndexedDB, is hidden in production and
  test builds, and real panels added through the form are stored normally after it.
* `localhost` is the only non-HTTPS origin accepted, and only in development builds
  (`import.meta.env.DEV`). Production validation rejects it.
* A backend on a plain HTTP LAN address cannot be added from a production build of the dashboard,
  because a secure context and a browser-trusted HTTPS origin are required
  ([`SPEC.md`](./SPEC.md) §3.2).
* Web Locks and partitioned-cookie support are required for the session to work; a browser missing
  either produces an explicit incompatibility screen rather than a broken session.

---

## 5. Tests

`bun run test` runs Vitest in jsdom with `fake-indexeddb` installed by `src/test/setup.ts`. Suites are
colocated as `*.spec.ts` / `*.spec.tsx`.

| Area | What the suites pin |
|------|---------------------|
| `api/` | Origin validation, backend-client behaviour (including the 401 → single refresh → single replay path), query-key scoping, DTO validators |
| `auth/` | Session-controller state transitions, refresh-broker single-flight and lock refusal, session channel, Google identity |
| `instances/` | Registry CRUD and origin validation |
| `realtime/` | Host-metrics hook gating and payload handling |
| `pages/`, `components/` | Shell rendering per session state, page-level flows, requestable discovery gating |

When changing client behaviour, prefer extending the suite that already covers the surface. Assert
observable behaviour — rendered state, calls made, cache outcomes — not implementation structure.

---

## 6. What to run before claiming completion

| Change | Minimum validation |
|--------|--------------------|
| Documentation only | Internal link and path sanity; verify every `src/...` reference still exists |
| Any `src/**` change | `bun run typecheck`, `bun run lint`, `bun run test`, `bun run build` |
| Session, refresh or query-scope change | Above + manual verification against a real backend: sign in, reload, switch panels, sign out, sign out all |
| Cache, service worker or header change | Above + inspect the built `dist/` and the emitted `_headers` behaviour |
| Capability-gated surface | Above + verification against a backend that does and does not advertise the flag |

For UI changes, verify against the actual running application rather than trusting type checks: start
`bun run dev` with a backend configured and exercise the changed surface.

---

## 6.5 Local pre-push gate

`.githooks/pre-push` (tracked, executable) runs `scripts/pre-push.mjs`. Install the shared dispatcher
once per clone or worktree tree with `bun run hooks:install` (same as
`node scripts/install-git-hooks.mjs --install`); `bun run hooks:check` verifies it. The dispatcher
lives in the repository's common hooks directory, is shared by every linked worktree, resolves the
active worktree at push time and never modifies `core.hooksPath` (local or global). One existing
legacy `pre-push` hook is preserved as `pre-push.pre-minepanel-legacy` and chained; older preserved
hooks are archived as `pre-push.pre-minepanel-legacy-<hash>` and never run. Never bypass the hook
with `--no-verify`: CI remains the authority.

The hook validates the outgoing OID(s) reported by git on stdin, materialised in a temporary
detached worktree, so a dirty checkout or `HEAD != tip` is fine. The pushed tree's own
`scripts/check-docs.mjs` runs against the pushed tree; a target tree that lacks the tracked hook or
the checker fails closed instead of skipping validation:

| Classified change | Hook tier |
|-------------------|-----------|
| Documentation only (same list as CI) | `check:docs` (coverage `docs`) |
| Anything else, new branches, tags, multiple refs, unknown base | `bun install --frozen-lockfile`, `check:docs`, `typecheck`, `lint`, `test`, `build` |

The per-repository lock is only reclaimed when its recorded pid is no longer alive (a live pid is
respected however long it runs); a corrupt lock without a usable pid is reclaimed after 15 minutes.
Successful runs are cached per commit under
`${XDG_CACHE_HOME:-~/.cache}/minepanel-pre-push/pwa-<repo-key>/cache/<tier>/`; the key covers the OID,
the changed paths, the hook and checker files read from the pushed OID tree (not the working tree)
and the local Node/Bun versions. Failures are never cached. The Playwright-free gates above are the
whole local gate for this repository: there is no browser or network dependency in `minepanel-pwa`.

---

## 7. Cross-repository compatibility

The client is a consumer of the backend contract; it must never invent one.

1. **Branch on capability flags, never on version strings** ([`SPEC.md`](./SPEC.md) §7). A new
   feature that needs new backend behaviour requires an advertised flag on the backend side; the
   client must degrade gracefully when the flag is absent.
2. **Keep `src/api/types.ts` and the runtime validators in step with the backend DTOs.** The client
   validates every response; a backend projection change surfaces as an "invalid response" screen
   rather than as silent corruption. When the backend changes a projection, update the type, the
   validator and the consuming page in one change.
3. **Never call `POST /auth/refresh` outside the session controller**, and never add a second HTTP
   layer: all requests go through `BackendClient`, which owns the origin rules, credentials policy,
   401 coordination and response validation.
4. **Update the other repositories in the same session** when a shared fact changes (panel origin,
   capability flag, backend route or error code): `minepanel-backend` (`SPEC.md`,
   `docs/*`), and `minepanel-site` when public copy or links change.
5. **Roadmap changes are two files in one commit**: [`ROADMAP.md`](./ROADMAP.md) plus
   [`roadmap.json`](./roadmap.json).

---

## 8. Deployment settings

Cloudflare Pages serves the repository as a static site connected to the `master` branch.

| Setting | Value |
|---------|-------|
| Build command | `bun run build` |
| Output directory | `dist` |
| SPA fallback | `public/_redirects` → `/* /index.html 200` |
| Headers | `public/_headers` (CSP, security, per-path cache policy) |

These settings live in the Cloudflare dashboard, not in the repository (see
[`ROADMAP.md`](./ROADMAP.md) §7, PWA-B-1). `public/_headers` and `public/_redirects` are the only
reviewable deployment artefacts in git; changing them changes production behaviour.

---

## 9. Documentation maintenance

| File | Update when |
|------|-------------|
| [`SPEC.md`](./SPEC.md) | Observable behaviour, supported-environment claims or invariants change |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Module boundaries, session/query model or client↔backend flows change |
| [`ROADMAP.md`](./ROADMAP.md) + [`roadmap.json`](./roadmap.json) | Planned work changes state, scope or dependencies |
| `DEVELOPMENT.md` (this file) | Commands, build inputs, test layout or validation gates change |
| [`README.md`](./README.md) | Orientation, links or quick start change |

Put durable detail in the document that owns it and link from `README.md` instead of duplicating it.
Do not add a new Markdown file when an existing canonical document can hold the content.
