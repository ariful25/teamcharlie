# Charlie HQ

An operations platform for Team Charlie / STR Assistance — a short-term-rental
management team. Modules: Tasks, Notices, Properties/Units/Tenancies, Leads,
Attendance/Shift Schedule, the Property Knowledge Base (Airbnb listing data,
synced one-way to a per-client Google Sheet for NotebookLM), and per-client
Google Sheets/Drive integration.

## Architecture

- Next.js 14 App Router. Pages are **async Server Components that call Prisma
  directly** — there is no client-side data-fetching library (no React
  Query/SWR) and none should be added. Mutations go through API routes; after
  a mutation, client components call `router.refresh()` to re-run the
  server component's fetch — never `window.location.reload()` (a full reload
  loses scroll position and flashes white; every prior instance of this in
  the codebase has been replaced).
- Auth: NextAuth v4, JWT sessions, credentials provider only (no social
  login is configured — never add a "Sign in with Google" button or similar
  without actually wiring a real provider). Route protection runs through
  `getCurrentUser()`/`getCurrentUserOrNull()` (`lib/session.ts`) at each
  protected layout/route — there is no `middleware.ts`; don't add a second,
  parallel protection mechanism.
- **Every query must be scoped by `teamId`** (multi-tenant). Never trust a
  `clientId` from the browser alone — always verify
  `client.teamId === session.teamId` server-side before reading or writing.
  See `app/api/clients/[id]/*` routes for the established pattern
  (`prisma.client.findFirst({ where: { id, teamId } })` before touching
  anything client-scoped).
- Database migrations: real Prisma migrations live in `prisma/migrations/`
  and are generated via `prisma migrate diff` (no live DB connection
  required) rather than hand-written. `prisma migrate deploy` runs as part
  of `npm run build`, so a normal Vercel deploy applies pending migrations
  automatically — don't reintroduce `db push`-only workflows.

## Companies and teams

Two walls, both server-side. The `Team` model is the **company** (the
tenant): every query is scoped by `teamId`, and signup creates a company.
Inside it, `Squad` is a **team** (Alfa, Bravo, Charlie, Delta) with its own
people, clients, tasks and notices; listings, reviews, stays, attendance,
leave and payroll follow through their client or person. Roles: Admin and
HR are company-wide (`squadId` null) and pick a team with the switcher
(`squad` cookie); Team lead and Employee belong to one team and only ever
see it. Build every `where` from `lib/scope.ts` (`getScope`, `inSquad`,
`reachable`, `byPeopleIn`, `byClientsIn`, `walls()` in API routes,
`peopleActorReaches` in services); never from `user.teamId` alone for
team data. `readUser()` reads role, team and active from the DB on each
request, so moving or deactivating someone applies immediately. Who may
add, move or promote whom is pure in `lib/people/adding.ts`
(`npm run test:people`): leads add employees to their own team only, HR
never creates or changes an admin. Unmatched guest stays and the review
inbox are shared triage for every team. `npm run test:security` covers
cross-team access inside one company.

## Permissions

Who may do what is per company, set by admins in Settings, Permissions.
The catalog is pure in `lib/permissions/catalog.ts` (`npm run test:permissions`):
each action has today's default and the roles it may ever be given
(`grantable`). Payroll never goes below HR; company settings, AI keys,
integrations, Google Sheets and the teams themselves stay admin-only, and the
Permissions page itself is admin-only, never a box. With nothing saved,
every role has exactly the rules that were hard-coded before (the test pins
this). Check with `can(user, "action")` or `await userCan("action")` from
`lib/session.ts`; `readUser()` resolves the company's grants on every
request, so a change applies on the next click. A box never crosses the team
wall: a lead given "Add and edit clients" adds to their own team and can't
move a client out. Every change is logged in `PermissionChange`.

## Client portal

`/portal` is the property owner's own login (separate `ClientUser` table and
`client-credentials` NextAuth provider, so an owner never appears in staff
lists and a client token has no staff role: every staff page treats it as
signed out). Owners see only their client's listings, listing health,
reviews and property details; every read is an explicit `select` in
`lib/portal/queries.ts`. Never shown: door codes, Wi-Fi passwords, internal
notes, AI notes, staff, tasks, guest private feedback, other clients. Codes
typed into free text are hidden by `hideCodes()` (`lib/portal/rules.ts`,
`npm run test:portal`). Owners never edit data: a request becomes a task
for the client's team (`sourceRef creq:<id>`), assigned to that team's
longest-serving active lead (unassigned if none), posted to the team's
Discord channel and pushed to the lead's phone; completing it marks the
request done. Admin or the client's own team lead invites owners from the
client page (Owner portal card). `lib/portal/session.ts` re-reads the owner
on every request. Streamed pages answer 200 even when they crash, so portal
security tests check rendered content, not status codes.

## Attendance & overtime

The rules (auto-stop after 10h, lead approval for missed punches, the
next-check-in lock, overtime only via approved requests, no self-approval)
are written down in `docs/attendance-rules.md`. Pure logic lives in
`lib/attendance/rules.ts` — run `npm run test:attendance` after touching it.
Raw punches (`actualCheckIn/Out`) are never overwritten; approved times go in
`effectiveCheckIn/Out` and every decision is audited (`AttendanceAudit`).

## Listing Health

`/listing-health` scores every Knowledge Base listing from its public Airbnb
page (rating, category scores, star distribution, photos, amenities) — see
`lib/listing-health/`. Review texts aren't on the public page: they come from
CSV import or manual entry (`ListingReview`), never from Airbnb's private
APIs. Without a PMS API, reviews also arrive by **paste** (text copied from
Airbnb's Reviews page → preview → save) and **review email sync** (a Google
Apps Script in the team's Gmail posts Airbnb review emails to
`/api/inbound/reviews` with a per-team token; only its hash is stored).
Readers are in `lib/listing-health/review-text.ts` (pure, tested); anything
they can't read with confidence waits in the Review inbox for a person —
ratings are never guessed. Scoring, review-theme analysis and CSV parsing are pure functions —
run `npm run test:listing-health` after touching them. Health checks are
throttled to one fetch per listing per 10 minutes.

## AI, leave and payroll

- AI: every call goes through `runAi()` (`lib/ai/client.ts`) — team's own
  Anthropic/OpenAI key (encrypted via `lib/crypto.ts`), on/off switch, daily
  limit, `AiUsage` log. Never send door codes, Wi-Fi details or internal notes
  to a provider (`redactCodes`, `{{DOOR_CODE}}` placeholders in
  `lib/listing-health/ai.ts`).
- Leave (`lib/leave/service.ts`): approval writes leave statuses onto
  `ShiftAssignment` and stores what it replaced so revoking restores it.
- Payroll (`lib/payroll/`): pure maths in `calc.ts` (`npm run test:payroll`);
  a month can't be finalized while shifts still need review.

## Reviews pipeline

`/reviews` tracks every Airbnb guest from booking to review (`lib/reviews/`,
`npm run test:reviews`). Airbnb's emails (via the Gmail Apps Script →
`/api/inbound/reviews`) create and update `GuestStay` rows: confirmed /
altered / cancelled / "write a review for…" / "… left a review". Guest
message threads are never ingested (OTHER emails keep no body). Stages and
rules are pure in `pipeline.ts`; each stage gets at most one open task
(`sourceRef stay:<id>:<step>`), and completing that task on the Tasks board
advances the stay (`onStayTaskCompleted`). Messages are sent by people in
Airbnb/Akia — the app never messages guests. The raw email text
(`ReviewInboxItem.body`) is cleared after 90 days by the retention cron
(`lib/reviews/retention.ts`, `npm run test:retention-e2e`), except while an
item waits in the Review inbox; `/privacy` promises this, so change both
together. Templates must stay inside
Airbnb's Reviews Policy (no incentives, pressure or review swaps —
`policyWarnings()` flags them).

The email reader is tested against **real** Airbnb layouts
(`scripts/fixtures/airbnb-emails.ts`, anonymized). Facts that shaped it:
review emails have no confirmation code (matched by listing title + checkout
day, since low ratings arrive as "A recent guest"); "Reservation updated" has
no dates (they come from the earlier "wants to change" request); "wrote you a
review" means reviewed-but-hidden (task: review the guest to reveal it).
`npm run test:reviews-e2e` replays them through the service on a local DB
(also in CI). When Airbnb changes a layout, add the new real email as a
fixture first.

## PMS connections (Guesty, Hostaway, Hospitable)

Each client can connect its own PMS account on the client page (Tools card,
Connect PMS; `manageIntegrations`, admin by default). It is **read only**:
Charlie HQ never writes to the PMS and never messages guests. Keys are
encrypted in `ClientIntegration.credentialsEnc` (tokens in `accessTokenEnc`)
and never sent to the browser. Readers are pure in `lib/pms/read.ts`
(`npm run test:pms`), HTTP in `lib/pms/clients.ts`, the sync in
`lib/pms/sync.ts`; a daily cron (`/api/cron/pms-sync`) plus "Sync now".
What lands, always on that client only:
- Listings link to Knowledge Base items by Airbnb listing id (or create one
  as Needs review). PMS details only fill **empty** fields, never overwrite.
- Only **Airbnb** reservations and reviews are used for now; other channels
  are counted and skipped. Stays go into the Reviews pipeline by HM code.
- Reviews dedupe by PMS id, or by the same text on the same listing (so an
  emailed review isn't added twice). A rating we can't read goes to the
  Review inbox, never guessed. A review already answered in the PMS gets no
  "respond" task (`RESPONDED` stay event).
Provider facts that shaped it: Guesty allows 5 logins a day per key (the
token is kept and reused; `tokenRequestedAt` enforces it); Hostaway rates
Airbnb reviews out of 10; Hospitable needs a paid plan and one reservations
call per property. Guesty's review layout is undocumented: that fixture is
an assumption until a real one is seen. `npm run test:pms-sync` runs every
provider end to end against a fake PMS (`PMS_FAKE_BASE_URL`, localhost
only, ignored on Vercel) on a local DB (also in CI).

## Task board visibility

`lib/tasks/visibility.ts` decides what's on the board (`npm run test:tasks`):
completed tasks stay 5 minutes (undo window) then move to History;
recurring tasks that belong to a shift appear when that shift starts and
are never marked overdue before then; one-off tasks and shift-less
recurring tasks are there from the start of the team's day. The dashboard's
operations table uses the same rules; its stats still count the whole day.
Tasks dated after today, and recurring tasks not due today, are listed under
"Coming up" on the board so a saved task never seems to vanish.

Recurring tasks belong to a shift, never one person: each day's copy goes to
whoever works that shift (`seriesProblem()` in `lib/tasks/recurrence.ts`,
enforced by `taskSchema`). They're created, edited and deleted on
`/tasks/recurring` (`/api/tasks/series/[id]`), gated by the
`manageRecurringTasks` permission. Older person-based ones keep running and
show under "Needs a shift" until edited. Editing changes future copies and
today's unfinished copy; deleting stops the series and, if asked, takes
today's unfinished copy off the board. Past copies are never touched.

## Discord notifications

Each team (Squad) has its own Discord channel, set by an admin in Settings,
Discord: a channel link (posted by the bot, keeps the Complete buttons) or a
webhook URL (stored encrypted, never sent to the browser). Every message goes
to the channel of the team it belongs to (the task's, the person's, the
client's) and nowhere else: there is no company-wide channel and no
fallback, so a team without a channel gets nothing. Routing is in
`lib/notifications.ts` (`squadTarget` checks the team belongs to the
company); pasted links are read by `lib/discord-destination.ts`
(`npm run test:discord`); `npm run test:discord-routing` proves it end to
end against a fake Discord on a local DB (also in CI). Slack is unchanged
(home team only).

## Phone app (installable web app)

There is no native app: Charlie HQ installs from the browser ("Add to Home
Screen") via `app/manifest.ts`, icons from `app/app-icon/[size]` and
`public/sw.js`. The service worker never caches pages or API responses
(per-user data must not survive sign-out on a shared phone), only
`/_next/static` files, plus `public/offline.html`. Below `md` the bottom
nav has Home, Tasks, Time (attendance and leave), Notices and More.
Push notifications (Web Push, `lib/push/`): who gets what is pure in
`messages.ts` (`npm run test:push`, which also runs the real `sw.js`);
notice text never goes in a notification because lock screens are public.
Sign-out unsubscribes the device (`signOutOfDevice`). Needs
`NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`; without them the
toggle hides and nothing is sent. iPhones only get pushes once the app is
on the home screen.

## People

`/people` is the directory (cards + org chart) and `/people/[userId]` the
profile (job, about, personal, emergency contacts, document links, time &
leave, history). Who sees/edits what is one pure function,
`profileAccess()` in `lib/people/access.ts` — run `npm run test:people` after
touching it. Hidden fields are omitted server-side in `lib/people/queries.ts`,
never just hidden in the UI. Job-field changes are logged as
`EmployeeEvent`s automatically.

## Design language — don't reinvent it per page

- Type: IBM Plex Sans for UI text, Archivo (slightly expanded via
  `font-stretch`) for headings and big figures — never Inter/Geist. Sizes
  are golden-ratio steps in `tailwind.config.ts`; two-pane layouts split
  1 : 1.618. Labels are sentence case, never tracked all-caps.
- Golden-ratio rhythm (`tailwind.config.ts`): spacing steps 2/3/5/8/14 are
  8/13/21/34/55px (Fibonacci). Page sections `space-y-8` (34), cards and
  sections `space-y-5`/`p-5` (21), content inside them `gap-3` (13). Don't
  use the off-rhythm 4 and 6 for spacing. Main + aside layouts use
  `grid-cols-golden` / `grid-cols-golden-r`; radii nest 2xl 21 → xl 13 →
  lg 8. Stat tiles are `px-5 py-3` so they sit near a 1.618 rectangle.
  Wide tables go full width below a golden split, not inside its narrow side.
- Shifts are shown as a 24-hour dial (`components/attendance/shift-dial.tsx`),
  people as a ringed avatar (`components/people/person-avatar.tsx`) — reuse
  these rather than adding progress bars.
- Copy style: no em/en dashes in user-facing text (use a full stop, comma
  or colon), "·" for an empty value, "to" for ranges ("08:00 to 17:00"),
  no Oxford comma. AI output passes through `undash()`
  (`lib/listing-health/ai.ts`) for the same reason.

Charlie HQ already has an established visual identity in `app/globals.css`
and `tailwind.config.ts`. Reuse these tokens; don't hardcode new colors.

- Primary color is a **cyan/sky accent** (`hsl(189 94% 55%)`), dark navy
  background (`hsl(222 47% 6%)`). Not blue, not any color from a design
  reference image — this app's actual brand.
- The `.glass` (frosted, translucent panels) and `.glow-border` (soft accent
  glow) utility classes are the core aesthetic — used on every card, modal,
  and the login page. New UI should use them, not introduce a competing
  style.
- No stock photography anywhere in the product today — the look is dark,
  gradient/glow-driven, abstract. If a page genuinely calls for a real photo
  (e.g. a marketing/landing surface), that's a deliberate exception to
  discuss, not a default.
- Feel: premium, operational, enterprise SaaS — closer to Linear/Notion than
  a consumer app. Prioritize clarity over decoration.
- Icon-only buttons always need both an `aria-label` and a wrapped
  `IconTooltip` (`components/ui/tooltip.tsx`) — see
  `components/knowledge-base/knowledge-base-manager.tsx` for the pattern.
  Primary actions keep visible text ("+ Add Client"); secondary actions can
  be icon-only, never bare.
- Loading states use `loading.tsx` per route (Next.js's own Suspense
  fallback) with the shared skeleton primitives in `components/ui/skeleton.tsx`
  shaped to match the real layout — not a generic spinner or gray blocks.
- For any non-trivial UI build or redesign, follow the `production-ui-workflow`
  skill (installed globally): real assets over placeholders, test at
  mobile/tablet/desktop widths, screenshot via the Playwright or Chrome
  DevTools MCP server and self-critique before calling it done.

## Optimistic UI

Only for actions that are safe and reversible: status toggles, task
completion, issue status changes (see `components/tasks/task-card.tsx`,
`components/issues/issue-status-button.tsx` for the pattern — local state
update, then rollback on a failed request). Never optimistic: deletes,
client creation, financial actions, integration/sync operations, permission
changes.

## Security, CI and monitoring

- `lib/prisma.ts` omits `User.passwordHash` globally; only sign-in opts back
  in (`omit: { passwordHash: false }`). Never return it any other way.
- `readUser()` (`lib/session.ts`) rejects sessions missing id, teamId or
  role. Prisma treats `teamId: undefined` as "no filter", so this matters.
- Sign-in lockout and rate limits are DB-backed (`lib/rate-limit.ts`,
  `RateLimit` table) because serverless memory doesn't persist. In raw SQL,
  pass times as ISO strings with `CAST(... AS timestamp)`, never `now()` or a
  JS Date (both shift by the session timezone).
- A team can't lose its last active admin (`app/api/users/[id]`).
- `npm run test:unit` runs every pure-logic suite. `npm run test:security`
  needs `BASE_URL` + `DATABASE_URL` of a **local** server and DB (it refuses
  anything else) and checks cross-team access, escalation, hash leaks,
  lockout and the inbound sync key. CI (`.github/workflows/ci.yml`) runs
  both against a Postgres service.
- Sentry stays off unless `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` are set;
  `beforeSend` strips cookies, headers and bodies.

## Credentials

Never put real secrets in `.env.example` — it's tracked by git. Real values
go in `.env` only (gitignored). Google Sheets sync
(`lib/google-sheets/`) supports both OAuth2-as-a-real-account and a service
account; a bare service account cannot create Drive files without a Google
Workspace Shared Drive (confirmed by testing — fails with
`storageQuotaExceeded` otherwise), so this team's setup uses OAuth2.
Each company connects its own Google account in Settings, Integrations,
Google (`/api/integrations/google/*`; refresh token encrypted in
`TeamSettings.googleRefreshTokenEnc`, never sent to the browser);
`GOOGLE_OAUTH_REFRESH_TOKEN` is only the fallback. Every exported function
in `lib/google-sheets` runs inside `withGoogleForTeam()` so two companies
never share a login. Google's `invalid_grant` means the login expired or was
revoked (in "Testing" mode Google ends it after 7 days): it is shown as
"Login expired" with a Reconnect button, never as the raw code
(`npm run test:google`).

## Before considering a change done

- `npx tsc --noEmit`, `npm run lint`, and `npx next build` should all pass.
- For anything touching real external state (production DB, Google APIs,
  auth), prefer verifying against a live dev server or a real API call over
  trusting the build alone — this project's history has repeatedly found
  real bugs (a session-expiry gap, a storage-quota architecture problem)
  that only showed up under actual execution, not static checks.
