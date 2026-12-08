# Simfluence

Influencer campaign forecasting SaaS. Users build a creator shortlist, input a brief (budget, duration, platform mix), and receive probabilistic campaign forecasts (CTR, CPM, CVR, ROAS with P10/P50/P90 bands). Six subscription tiers (free → diamond) gate features.

---

## Migration context (read before working in this repo)

This repo's `develop` branch is an **in-flight rewrite** of a legacy single-file HTML monolith. The migration shape:

- **`main` branch** = the legacy HTML app (`app.html`, ~21k lines, vibe-coded). Owner edits it directly via the GitHub web UI; commit messages are all "Update app.html" and tell you nothing — real change descriptions arrive via DMs.
- **`develop` branch** = the Angular rewrite (where you are). Becomes the new prod at cutover.
- **Sibling repo** at `../simfluence-backend` holds Supabase migrations, edge functions, env-switching scripts, and sync tooling. Read its `AGENTS.md` for the source-of-truth workflow.

**Working assumptions you must internalize:**
- The owner has no source-control discipline on `main` or on prod's Supabase edge functions (he edits both directly in their respective web UIs). We track those changes by **periodic re-pull + diff + selective port**.
- Creator data lives in `Simfluence/main:app.html` as a static `CREATORS = [...]` JS literal. New creators land there first. Sync to staging Postgres via `simfluence-backend/scripts/sync-creators-from-source.ts`.
- Prod edge function code drifts from our committed source. When something behaves differently between prod and staging, **`supabase functions download --project-ref <prod>`** is the diagnostic move.
- We're tightening as we go. Don't preserve legacy quirks unless they encode actual product behavior users depend on. Simulator math, scoring formulas, and other IP must stay server-side in edge functions — never re-ship coefficients in the JS bundle.

---

## ⚠️ Post-cutover updates (when `develop` becomes the new prod)

When the cutover finally happens — `develop` is promoted to `main`, legacy HTML retired, current staging Supabase becomes the new prod — **the "Migration context" section above must be updated or removed**, along with the matching reminder in `../simfluence-backend/AGENTS.md`. The "track owner's manual edits" model goes away; this codebase becomes the sole source of truth. Several entries under "Next up" below (cutover prep, sync scripts as obsolete) also need refreshing.

If you're a future contributor or coding-agent session reading this and the cutover has already happened, flag this section and offer to revise.

---

## Stack

| Concern   | Choice                                                    |
| --------- | --------------------------------------------------------- |
| Framework | **Angular 21** — standalone components, signals, zoneless |
| Routing   | `@angular/router` with lazy feature routes                |
| State     | Angular signals + services (no NgRx)                      |
| Forms     | Reactive forms                                            |
| HTTP      | `HttpClient` + functional interceptor                     |
| Styling   | Tailwind 4 (CSS-first `@theme` + custom variables)        |
| Testing   | **Vitest** (Angular 21 native) + jsdom                    |
| E2E       | Playwright (wired at cutover prep)                        |
| Supabase  | `@supabase/supabase-js` (browser client, framework-neutral) |

## Backend integration

- **Supabase** provides Auth + Edge Functions. The simulation/scoring IP stays server-side (`score-creator`, `run-simulation`, `youtube-creator-data`, `twitch-live-status`). Account / enterprise / admin endpoints (Phase 9): `upgrade-to-full`, `apply-for-enterprise`, `admin-list-enterprises`, `admin-approve-enterprise`, `admin-reject-enterprise`, `enterprise-invite-user`, `accept-enterprise-invite`. The legacy `validate-password` gate-password flow was retired on develop/staging in May 2026.
- **No new backend work in this repo.** Database tables and RLS policies for campaigns / outreach / creator storage will live in a **separate backend repo** managed independently. Client-side repository interfaces (`CampaignsRepository`, `OutreachRepository`) are wired with in-memory stubs; swapping in a real implementation is a one-line DI change in `app.config.ts`.

---

## Project layout

```
src/app/
  core/                # App-wide singletons — providedIn: 'root'
    api/               # EdgeClient, RestClient (typed Supabase wrappers)
    auth/              # AuthService, interceptor, guard, tier guard
    context/           # CampaignContextService — shared genre / subMode
    creators/          # CreatorsService (in-memory filter/sort)
    data/              # Typed constants + JSON data bundled at build time
    personas/          # PersonasService (listFor, autoSelect)
    score/             # ScoreCreatorService (score-creator edge fn + caches)
    selection/         # SelectionService (shared creator selection Set)
    storage/           # StorageService (localStorage → sessionStorage → memory)
    supabase/          # SupabaseService (session/user signals)
    theme/             # ThemeService (dark/light, body.light class)
    types/             # Tier union + tierRank()
    upgrade/           # UpgradePromptService (tier-lock overlay state)
  shared/              # Reusable UI — no feature dependencies
    creator-card/
    filter-panel/
    pagination/
    ui/upgrade-prompt/
  features/            # Pages; each loaded lazily at /app/<feature>
    auth/              # SIGN UP / SIGN IN / recover
    shell/             # MainShell + TopNav + SideNav + ProfileDropdown
    dashboard/ discovery/ scoring/ personas/ simulator/ campaigns/ outreach/
  environments/        # environment.ts + environment.prod.ts (Supabase config)

scripts/
  extract-data.mjs     # One-shot extractor from reference/app.html → JSON

reference/             # Legacy HTML app (source of truth for data + behavior).
                       # Deleted at cutover.
```

## Data model

The **source of truth** for creator data, rate tables, and persona definitions is currently `reference/app.html`. The extraction script pulls it into typed JSON.

- **`creators.data.json`** — 6233 creators. Typed via `Creator` in `core/data/creator.types.ts`.
- **`cpm-tables.data.ts`** — `NICHE_SPONSOR_CPM`, `DEFAULT_CPM`, `PLATFORM_MULT`.
- **`personas.data.json`** — 12 genres, 48 personas. Typed via `Persona` in `core/data/persona.types.ts`.

When `reference/app.html` changes:

```bash
node scripts/extract-data.mjs
```

All three data files regenerate. The service layer imports them directly — no runtime fetching.

## Edge function surface

| Endpoint                            | Used by              | Wrapper                        |
| ----------------------------------- | -------------------- | ------------------------------ |
| `POST /functions/v1/score-creator`  | Scoring              | `ScoreCreatorService`          |
| `POST /functions/v1/run-simulation` | Simulator (sole math source) | `RunSimulationService` |
| `POST /functions/v1/youtube-creator-data` | Creator profile modal — YouTube section | `YoutubeCreatorService` |
| `POST /functions/v1/twitch-live-status`   | Creator profile modal — Twitch section + inactivity | `TwitchLiveService` |
| `POST /functions/v1/upgrade-to-full`        | Account → "Upgrade to Full" CTA                    | `EnterpriseService.upgradeToFull()`    |
| `POST /functions/v1/apply-for-enterprise`   | Account → "Apply for Enterprise" form              | `EnterpriseService.applyForEnterprise()` |
| `GET /functions/v1/admin-list-enterprises`  | Admin tab → enterprise queue                       | `EnterpriseService.adminListEnterprises()` |
| `POST /functions/v1/admin-approve-enterprise` | Admin enterprise detail → Approve                 | `EnterpriseService.adminApprove()`     |
| `POST /functions/v1/admin-reject-enterprise`  | Admin enterprise detail → Reject                  | `EnterpriseService.adminReject()`      |
| `POST /functions/v1/enterprise-invite-user`   | Account (owner) → Invite                          | `EnterpriseService.inviteUser()`       |
| `POST /functions/v1/accept-enterprise-invite` | Signup completion with `?invite_token=`           | `EnterpriseService.acceptInvite()`     |

The `authInterceptor` attaches `apikey` only to requests matching the exact Supabase origin. A signed-in session also supplies `Authorization: Bearer <user-jwt>`; signed-out requests carry no bearer. The staging environments already use a publishable API key. The coordinated backend migration and legacy-key retirement are described in `../simfluence-backend/docs/platform/technical-documentation/API_KEY_MIGRATION.md` (prepared 2026-12-08, staging deployment pending).

---

## Sharing security (prepared 2026-12-08)

The `feature/pre-sharing-security` branch updates Angular 21 security patches,
adds Netlify Content Security Policy / HSTS / Permissions Policy headers, disables
critical CSS inlining so scripts can remain same-origin-only, and reads explicit
invite metadata columns rather than exposing invitation tokens. It depends on the
matching backend grants and the API-key migration. Review/deployment instructions
and remaining signup/session/privacy decisions are in the backend handbook's
`docs/platform/technical-documentation/SHARING_READINESS.md`.

Production dependency audit is clean as tested; the full audit still reports
11 Angular CLI tooling findings (1 high, 10 moderate). Do not use forced transitive
major overrides as a substitute for a tested CLI/framework upgrade.

## Branching & deploy

- **`develop` is an orphan branch** — no shared history with the legacy `main` (the old HTML monolith). Work happens here.
- **`reference/` holds `app.html` + the three static marketing pages**. Used during development for reference lookups and data extraction; deleted at cutover.
- **Promotion to `main`** is owner-driven. When the Angular app is ready, `develop` gets promoted; old history is pruned. Mechanics are out of scope for this codebase.
- **Deploy target**: Netlify static host. Angular builds to `dist/simfluence/browser/`.

---

## Environment

Three env files in `src/environments/`. **Anon keys are designed to be public** — Supabase's security model puts real protection in RLS policies, not in hiding the anon key. Do not rotate them "for safety"; do not move to process env.

| File                     | Used by                                       | Supabase target |
| ------------------------ | --------------------------------------------- | --------------- |
| `environment.ts`         | `ng serve` (default), local dev               | **staging**     |
| `environment.staging.ts` | `ng build --configuration staging` → Netlify `develop` branch | **staging**     |
| `environment.prod.ts`    | `ng build` (default = production) → Netlify `main` branch     | **prod**        |

`angular.json` `fileReplacements` swaps `environment.ts` for the env-specific file at build time.

**Branch convention**: `develop` → staging, `main` → prod. Local `ng serve` always hits staging regardless of branch — to smoke-test against prod, use `npm run start:prod`.

---

## Dev

```bash
npm install
npm start                 # ng serve → http://localhost:4200 → STAGING Supabase
npm run start:prod        # ng serve --configuration production → PROD Supabase (rare)
npm test                  # vitest, runs once
npm run build             # production build → dist/simfluence/ → PROD bundle
npm run build:staging     # staging build → dist/simfluence/ → STAGING bundle
node scripts/extract-data.mjs  # refresh creators + cpm + personas from reference/app.html
```

### IntelliJ run configurations

`.idea/` is gitignored, so create these locally:

1. Run → Edit Configurations → `+` → npm
2. Add two configs (both with `package.json: package.json`, `command: run`):
   - **Serve (Staging)** — script: `start`
   - **Serve (Prod)** — script: `start:prod`

---

## Testing strategy

- **Unit tests** live next to code (`*.spec.ts`). Vitest + Angular TestBed. Use signals (not plain class properties) in host components for signal-input bindings under zoneless.
- **Services**: mock HTTP via `EdgeClient` / `SupabaseService` stubs; assert payload shape + response handling + cache behavior.
- **Components**: interaction tests through `data-testid` selectors; keep tests resilient to markup tweaks.
- **Coverage target**: ≥80% for `core/`, ≥70% for components. Enforced by convention, not tooling.
- **E2E** (Playwright) lands at cutover prep — smoke covering the full auth → discovery → score → simulate → save → outreach flow.

### Known zoneless gotchas

- Tests binding to `input()` signal inputs need the host's backing state to be a `signal<T>`, not a plain class property — otherwise `ExpressionChangedAfterItHasBeenCheckedError`.
- Templates reading from signals auto-track; templates reading plain properties don't trigger change detection.
- Supabase `onAuthStateChange` callbacks can fire outside Angular's awareness under zoneless — signals in `SupabaseService` handle this without `NgZone.run`.

---

## Phase log

Append one entry per phase. Keep it one or two lines — details belong in commit messages. ✓ = done. ⏳ = in progress / partial.

- ✓ **Phase 0** — Angular 21 scaffold, Tailwind 4, Vitest, Supabase client, core services (auth/storage/theme/interceptor/guards/api clients), feature route placeholders.
- ✓ **Phase 1** — Auth shell with SIGN UP / SIGN IN / recover tabs, `AuthService` backed by `@supabase/supabase-js`, profile lookup from `profiles` table, session rehydration on boot.
- ✓ **Phase 2** — Main shell (`TopNav` + `SideNav` + `ProfileDropdown`), theme toggle, `UpgradePromptService` + overlay; tier-locked sidebar tabs open the overlay inline, `?upgrade=<tier>` query param also triggers it (defense in depth with `tierGuard`).
- ✓ **Phase 3** — Discovery: 6233 creators extracted from `app.html` → `creators.data.json`, `CreatorsService` (filter/sort/paginate), `SelectionService`, `FilterPanelComponent`, `CreatorCardComponent`, `PaginationComponent`. Discovery page orchestrates; rate column blurred for sub-silver tier. **Subsequently refactored** to server-side filtering — see *Backend migration* below.
- ✓ **Phase 3.5** — Profile modal enrichment (`CreatorProfileModalComponent` opens on card "ⓘ"):
  - ✓ **YouTube section**: `YoutubeCreatorService` reads from `youtube_creators` table via PostgREST (no on-demand YouTube API calls — all data is nightly-refreshed by the `refresh-youtube-cache` edge fn via pg_cron). Renders subs / avg views / sponsor freq / engagement rate / avg days between uploads / last upload (relative) / recent videos with **PAID PROMO** pill on flagged titles. Header shows "Updated Nh ago" from `stats_refreshed_at`. Legacy `youtube-creator-data` edge fn is deprecated (TODO: delete).
  - ✓ **Twitch section**: `TwitchLiveService.fetchEnrichment(creator)` hits `twitch-live-status` with `with_activity: true`. Renders live/offline state + viewer count + game + the **inactivity badge** (`> 90 days` red / `30–90` amber / `≤ 30` green). Silent-fail to "Twitch live info unavailable — API not configured" when keys aren't set. The earlier Live Channels sidebar feed was retired to mirror prod.
- ✓ **Phase 4** — Scoring: `ScoreCreatorService` wraps `score-creator` edge fn (caches gfi + cpiBreakdown by creator id), `CampaignContextService` holds shared campaign genre, scoring page shows summary stats + sortable table + genre benchmark panel, re-scores reactively on genre change.
- ✓ **Phase 5** — Personas: 48 personas across 12 genres extracted, `PersonasService.listFor` with sub-mode → genre default fallback, auto-select shortlist (5–250 top creators by CPI), persona cards with recommendation banner + "Simulate this campaign" CTA.
- ✓ **Phase 6** — Simulator: `RunSimulationService` is the sole math source — wraps the `run-simulation` edge fn (proprietary formulas stay server-side). Simulator page shows budget/format/genre controls, 12 objective chips, P10/P50/P90 band cards, and a 6-column metrics grid with ROAS rendered as an **indicative range** (`roasP10×–roasP90×`). `RateLimitService` (sessionStorage counter, 3 free / 10 silver / ∞ gold+). Edge fn math: greedy budget-fit for reachable creators, creator-driven reach blended 60/40 with CPM reach, tiered budget-quality premium, creator-quality premium `0.75 + avgCPI*0.35`, ROAS as range × `budgetQuality × creatorQuality`. Local `SimulationService` fallback was deleted in May 2026 to keep coefficients out of the JS bundle; button shows "Running…" via `pending` signal while the server is in flight.
- ✓ **Phase 7** — Campaigns: abstract `CampaignsRepository` token + `InMemoryCampaignsRepository` default binding (wired in `app.config.ts`), `CampaignsService` with optimistic-update signals, campaigns grid page with create/edit/delete + form modal, `BriefPdfService` (Platinum+) builds print-ready HTML and opens a window for the browser's Save-as-PDF. Simulator gained a "Save to Campaigns" button that navigates with a seed object via router state.
- ✓ **Phase 8** — Outreach: abstract `OutreachRepository` token + `InMemoryOutreachRepository` (same DI pattern as Campaigns), `OutreachService` with `byStatus` count + `filtered` (campaign × status) signals. Full CRM table with inline status/contact/notes edits, 5 counter tiles, campaign + status filter bar, `AddOutreachComponent` modal with creator search autocomplete.
- ⏳ **Phase 9** — Account upgrades + Enterprise + Admin UI. Migration `20260515120000_enterprises_and_admin.sql` adds `enterprises` and `enterprise_invites` tables plus `is_admin` + `enterprise_id` columns on `profiles`. Seven new edge functions (`upgrade-to-full`, `apply-for-enterprise`, `admin-list-enterprises`, `admin-approve-enterprise`, `admin-reject-enterprise`, `enterprise-invite-user`, `accept-enterprise-invite`). `AccountComponent` provides settings + upgrade CTAs (Full / Apply for Enterprise) + enterprise-owner invite UI. `AdminComponent` is a four-tab panel hidden behind `adminGuard` (RLS-enforced via `current_user_is_admin()` SECURITY DEFINER helper): Enterprises (approval queue), Add creators (2026-07-11 — YouTube discovery search / review queue / background sweeps / manual add form; see `../simfluence-backend/ARCHITECTURE.md` §12 "Admin creator discovery"), Creators (added-creator status + offline lists + per-row "Add platform" linking), and Usage (YouTube/Twitch API quota). Signup flow accepts `?invite_token=` to redeem an invite. Legacy `validate-password` edge fn retired. See `../simfluence-backend/ARCHITECTURE.md` for the full account/admin/enterprise model.

## Backend migration (not a phase — cross-cutting infra)

These are infrastructure efforts threaded across the feature phases above. They aren't sequential, but they materially change how the app talks to Supabase.

- ✓ **Dual Supabase envs** — staging project (`Simfluence-Staging`) stood up alongside prod. `develop` branch points at staging, `main` at prod. Backend has `scripts/sb <prod|staging> <args>` wrapper for safe env-switching. Netlify `[context.develop]` builds with `npm run build:staging` (uses `environment.staging.ts` via `fileReplacements`).
- ✓ **Signup notification refactor** — Make.com webhook moved from a write-nothing `signups` table to a `profiles` INSERT trigger. URL stored per-env in Supabase Vault, read by `notify_new_profile()` trigger function. Staging has its own Make scenario.
- ✓ **Server-side creator filtering** — `CreatorsService` rewritten from bundled JSON loader to PostgREST queries. Filter dropdowns populated via RPCs (`get_creator_genres/platforms/languages`). All consumers (Discovery, Scoring, Simulator, Outreach, AddOutreach, FilterPanel) migrated to Angular's `resource()` for reactive async data.
- ✓ **Creator data sync from `main`'s app.html** — `scripts/sync-creators-from-source.ts` reads `git show origin/main:app.html`, extracts the `CREATORS` JS literal, transforms camelCase→snake_case + CSV→array, upserts on `id` (non-destructive) to staging. Staging at 5,746 creators after MENA/UAE Warriors port from main.
- ✓ **Edge functions synced from prod** — `supabase functions download --project-ref <prod>` pulled the source-of-truth versions of all four prod edge functions (`youtube-creator-data`, `validate-password`, `score-creator`, `run-simulation`). Re-applied local `apikey` CORS patches needed by the Angular authInterceptor. `twitch-live-status` doesn't exist on prod — staging is now its source of truth. Source-truth flow going forward: owner edits prod fn in dashboard → we re-pull → diff → re-deploy to staging.
- ✓ **Discovery sort wiring fix** — `FilterPanelComponent` output renamed `change` → `queryChange` to avoid colliding with the native DOM `change` event on its inner `<select>` elements (the parent was receiving the bubbled native event instead of the typed `DiscoveryQuery`).
- ✓ **Edge function type-cleanup** — all 5 functions pass `deno check` cleanly with explicit types on lookup tables + lambda params.

## Next up

- ✓ **Twitch + YouTube secrets in staging** — `TWITCH_CLIENT_ID/SECRET` and `YOUTUBE_API_KEY` are set in staging (Edge Functions → Secrets). Confirmed live on 2026-06-18: Twitch profile refresh resolved 4,888 / 5,005 creators, live CCV sweeps running every 5 min. `yt_cpi` and `tw_cpi` pipelines both active.
- ⏳ **Budget slider with debounce** — replace the `<input type="number">` in the Simulator with a slider. Needs ~250–300ms debounce on input → run-simulation call so dragging fires one request when the user lands, not 50 during the drag.
- ⏳ **Sub-mode bio-keyword alignment** — `run-simulation/index.ts` currently uses a flat `subMode ? 1.08 : 1.0` multiplier. Legacy app.html computed `0.85 + (alignmentRatio * 0.40)` from creator bios matched against `SUBMODE_KEYWORDS`. Port `SUBMODE_KEYWORDS` into the edge fn (or extract it shared via score-creator) and replace the flat multiplier.
- ✓ **Discovery platform-filtered redesign** — done. Discovery now filters by one platform at a time via a single dropdown (YouTube / Twitch / … / "All platforms" CPI-only view) and reads live stats from the per-platform tables (`youtube_creators`/`twitch_creators`), with an "Updated Xh ago" freshness badge. The stale app.html `subs`/`avg_views` are no longer surfaced.
- ✓ **III.E.4h visual remediation** — done. Derived metrics (CPI / GFI / Estimated Budget Range / Category Benchmarking) are now source-labelled and separated from "YouTube Data", with an always-visible disclaimer footer on every in-app page and CPI relabelled so it never reads as a YouTube metric. Shipped 2026-06-30 to `develop`. Remaining action is external: re-submit Discovery + profile-modal screenshots to YouTube's compliance team.
- ✓ **`sponsor_freq_pct` regex tuning** — done. Promo detection now matches a curated list of sponsorship phrases (`PROMO_PATTERNS` in `refresh-youtube-cache` — e.g. "paid promotion", "sponsored by", "#ad", "use code …", "link in description") instead of a bare `https?://` URL match, so the ~100% false-positive rate is gone.
- ⏳ **Delete legacy `youtube-creator-data` edge fn** — deprecated; replaced by `refresh-youtube-cache` (nightly cron) + `youtube_creators` (PostgREST reads). Delete from staging (`supabase functions delete`) + remove from repo once frontend verification confirms no callers remain.
- ⏳ **Cleanup**:
  - Delete `src/app/core/data/creators.data.json` (no longer imported; ~2 MB orphan).
  - Update `src/app/core/personas/personas.service.spec.ts` — `autoSelect` is now async; tests still call it synchronously.
- ⏳ **Cutover prep**: when develop reaches parity with prod's user-facing behavior, promote develop → main. Migrations applied to staging need data-archival considerations (e.g. export `prod.signups` before applying the drop). One-day operation, owner-driven.
- ⏳ **E2E** (Playwright) smoke covering auth → discovery → score → simulate → save → outreach. Lands at cutover prep.
