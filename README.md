# Fleet Tracker

Fleet Tracker is a Next.js API and PostgreSQL application for CNG fleet
operations. The current code provides customer records, company-truck and
company-skid dispatch workflows, plant-status reporting, customer-skid loadings
tracking, HCL Tracker integration, and Green API message intake and parsing.

## Current application state

The root page at `/` currently renders only `Hello`. There is no operator
dashboard or UI for the workflows described below; they are exposed through
API routes.

The `/api/updates` and `/api/models` route files are empty and do not implement
handlers. Although an `ai_configurations` table exists, no AI configuration
workflow is currently exposed by these routes.

## Features

### Company dispatch and pickup

Company dispatches and pickups are stored as movements with outbound or inbound
trip legs.

- A dispatch associates a truck, customer, and outgoing company skid. It
  rejects customer-owned skids, skids in maintenance, and skids that are not
  loaded. A normalized skid number can be assigned to only one active dispatch.
  The customer must have a geofence classified as a customer.
- Live-tracked dispatches also require the truck and skid to be at locations
  classified as plant geofences. A dispatch can instead use manual tracking.
- A pickup associates a truck and customer and can optionally specify the
  returning skid. Without the `forceOverride` option, the truck must be at the
  customer's geofence and a specified skid must be recorded there. The override
  bypasses those location matches.
- Manual dispatch actions record arrival at the customer and the start of the
  return journey. Completing the dispatch records its arrival back at the plant.
- Tracking mode can be changed on an in-progress dispatch. The database guards
  switching back to live tracking when a GPS-observed arrival has not first
  been recorded manually.
- Completing a movement requires the truck to be at `GASTECH PLANT`. A
  dispatch also requires an arrived inbound trip. Completion requires a
  returned skid or a non-empty note. Cancellation closes in-progress trip legs
  and resets relevant truck and skid statuses.
- A database trigger reacts to truck-location updates during active movements:
  for live dispatches it records outbound arrival at the customer, creates the
  inbound trip when the truck leaves, and records the inbound arrival at the
  plant.

Customer-owned skids have a separate loading flow below; the company dispatch
function does not dispatch them.

### Customer skid loadings

Customer-owned skids arriving at the plant to load are recorded separately
from company skids. A loading record starts in the `empty` state and stores the
customer, skid number, state, washing selection, arrival time, first loaded
time, and dispatch time.

- States are `empty`, `loading`, `loaded`, and `on_hold`.
- A loading can be marked for washing only while it is empty or loaded.
- Dispatch is a separate operation and is allowed only after the loading is
  loaded. It records when the skid left and retains the loading record as history.
- The app does not ask for or store a waybill number.
- Only one active loading for a normalized skid number can exist at a time.

### Plant status

Plant status is a single editable record in `plant_status`, not a series of
saved report snapshots. Its officer, notes, and metrics can be updated while
fleet information is assembled live from the truck, skid, movement, trip, and
customer-skid-loading records.

The status response includes:

- The live fleet snapshot: loading, loaded, empty, on-hold, new-loaded, and
  washing skids; trucks on the ground, on standby, in transit, returning, or in
  maintenance; and trucks and skids in maintenance.
- Company skids currently available at the plant and active customer skid
  loadings, including their state and washing selection.
- The current plant-status record and the daily dispatch summary.

Metrics are JSON with supported fields for inlet and loading pressure, landing
gearbox counts, new chassis, compressor states, and extra fields. Updating
metrics merges the submitted top-level fields into the existing metrics.

`POST /api/plant-status` also returns a WhatsApp-ready text rendering of the
current plant status. It does not send a WhatsApp message.

Daily totals use the `Africa/Lagos` day boundary. Customer counts are based on
customer skid loadings dispatched that day; company counts are outbound dispatch
trips recorded as arrived that day. The response includes distinct customers
served and the combined skid total. Company arrival timestamps are recorded by
the database functions and location trigger.

### Customers

Customer records can be listed, created, fetched, updated, and deleted through
the customer API. Records include a name, customer type, optional geofence name
and location, and an active flag. Dispatch flows use the customer's configured
geofence.

### HCL Tracker and truck locations

The HCL Tracker integration authenticates to the configured upstream service,
keeps its session cookies in memory, and retries once after an expired session.
The API exposes paginated vehicle data and address lookup by latitude and
longitude.

The truck-location sync job fetches the first 100 vehicles with coordinates,
updates matching trucks' coordinates, speed, and current location, and ignores
vehicles that are not already registered locally. It first checks learned
geofence zones. For coordinates without a local match, it looks up the address
through HCL Tracker and records observations to refine matching geofences.
Movement-trigger logic uses updated locations to advance live trips.

The truck-seeding job fetches the first 25 vehicles through the app's own
HCL-vehicles endpoint and inserts them into the truck table. Duplicate truck
numbers are ignored by the insert.

### Green API messages

`POST /api/messages` accepts the supported Green API incoming-message
structures: text, extended text, quoted text, edits, and deletes. A statically
configured chat allowlist maps chat IDs to customer geofence names. Messages
from unknown chats, unknown customers, or text that is not recognized as a
dispatch-details message are not saved as normal message records. Update
messages are not accepted. Creates and deletes are applied to the stored
dispatch message. Edits to messages without a created dispatch replace the
stored text and are reprocessed. Edits to messages linked to a created dispatch
are held separately for review, preserving the original message and movement.
The `/messages` review page lets an operator reject an edit with a reason or
apply a destination change. Applying an edit is limited to the destination and
requires the dispatch to remain in transit with the same truck and skid. Edit
decisions and before/after message text are retained for review. The active
movement workspace also allows a guarded destination change while a dispatch
is in transit.

`GET /api/cron/process-messages` parses unprocessed saved messages into
`processed_messages` records. Dispatch-details messages are parsed into truck,
skid, driver, customer, date, time, and contact fields with review warnings
when data is missing or unclear. The parsed customer name is matched against
active customer geofences; case/spacing variants and unique token-prefix
matches are accepted, while missing or ambiguous matches need review. The
canonical match is saved separately from the original message fields.
The parsed dispatch date and time are retained only when the date matches the
message's received day in `Africa/Lagos`; otherwise they are cleared and the
record needs review.
Each customer has a WhatsApp dispatch mode that defaults to `manual`.
Selecting `automatic` requires administrator access. Automatic creation runs
only for fully parsed messages with a unique customer-geofence match and exact
truck and skid number matches; the existing `create_dispatch` rules validate
fleet availability before creating a movement. Any validation failure stays
in the review queue with a warning. Authenticated users can review messages at
`/messages`, confirm the truck, customer geofence, skid, and tracking mode,
then create a dispatch through the same fleet rules, or reject the message
with a reason. Review decisions and created movements are linked so retries
cannot create duplicate movements. A valid dispatch time from the message is
used only when it matches the received day in `Africa/Lagos`; otherwise
movement creation uses the current time.
Previously saved pending update messages are ignored by this job.

Parsing a dispatch-details message does not create a movement in `manual`
mode; automatic mode creates one only after all matching and fleet validation
rules pass.

## Feature package configuration

Feature package availability is configured in `features.config.json`. Set
`required` to `true` to fail registry generation when a package is missing, or
`false` to allow it to be absent. An optional package is still enabled when it
is present; if missing, its unavailable fallback is generated so the rest of
the app can run. Dependencies are listed per feature; a feature is also
unavailable when one of its dependencies is unavailable. For example, messages
depends on customers.

The customers feature is currently required. Set it to optional to let the app
run without its package; customer API routes will return HTTP 503, and messages
will also be unavailable. The database package is core infrastructure and is
not optional.

## API routes

| Method                   | Route                                        | Purpose                                                    |
| ------------------------ | -------------------------------------------- | ---------------------------------------------------------- |
| `GET`, `POST`            | `/api/customers`                             | List or create customers                                   |
| `GET`, `PATCH`, `DELETE` | `/api/customers/[id]`                        | Fetch, update, or delete a customer                        |
| `POST`                   | `/api/movements/dispatch`                    | Start a company-skid dispatch                              |
| `POST`                   | `/api/movements/pickup`                      | Start a customer-site pickup                               |
| `POST`                   | `/api/movements/[id]/complete`               | Complete an active dispatch or pickup                      |
| `POST`                   | `/api/movements/[id]/cancel`                 | Cancel an active movement                                  |
| `POST`                   | `/api/movements/[id]/manual-action`          | Advance a manual dispatch                                  |
| `PATCH`                  | `/api/movements/[id]/tracking-mode`          | Change an active dispatch's tracking mode                  |
| `GET`, `POST`            | `/api/plant-status`                          | Read live plant data and update the current status         |
| `GET`, `POST`            | `/api/customer-skid-loadings`                | List active loadings or history, and register a loading    |
| `PATCH`                  | `/api/customer-skid-loadings/[id]`           | Update a customer's loading state                          |
| `POST`                   | `/api/customer-skid-loadings/[id]/dispatch`  | Mark a loaded skid dispatched; no request body is required |
| `POST`                   | `/api/messages`                              | Receive a Green API message webhook                        |
| `GET`                    | `/api/hcltracker/vehicles?page=…&per_page=…` | Fetch upstream vehicle data                                |
| `GET`                    | `/api/hcltracker/address?lat=…&lon=…`        | Resolve an upstream address                                |
| `GET`                    | `/api/cron/seed-trucks`                      | Seed trucks from the upstream vehicle feed                 |
| `GET`                    | `/api/cron/sync-locations`                   | Sync GPS locations for registered trucks                   |
| `GET`                    | `/api/cron/process-messages`                 | Parse pending messages                                     |

`GET /api/plant-status?date=YYYY-MM-DD` accepts an optional date for the
dispatch summary. `GET /api/customer-skid-loadings?includeHistory=true` includes
dispatched loadings; without that query, it returns active loadings. Customer
loading records retain arrival, state, first-loaded, and dispatch times.
Dispatched records remain available in history and are excluded from the live
plant snapshot.

For the Green API webhook, both validation and processing failures are returned
as JSON with HTTP 200 so the provider does not retry automatically. Check the
response's `ok` field to distinguish success from failure.

## UI server actions

UI components can call the feature actions directly instead of making fetch
requests to the app's own API routes. Actions live under `src/actions/<feature>`
and return a consistent `{ success, data }` or `{ success, error }` result.
Errors include a message and status; validation failures also include field
details.

```ts
import { createDispatchAction } from '@/actions/movements';

const result = await createDispatchAction(formValues);
if (!result.success) {
  setError(result.error.error);
}
```

Customer, movement, customer skid-loading, and plant-status API routes call
these same actions and return the same JSON result; action failures also set
the corresponding HTTP status. Webhooks, cron jobs, and external integrations
remain separate API routes.

## Authentication and access

The operator UI, Server Actions, and application API routes require a Supabase
Auth session. Accounts are invitation-only: disable public sign-ups in Supabase
Auth and invite operators through the Supabase dashboard. The invitation link
should verify through `/auth/confirm`; the operator then sets a password in the
app and signs in at `/login`.

The app uses Supabase Auth only for identity. Fleet data and migrations remain
in PostgreSQL and continue to use Drizzle. Keep `DATABASE_URL` server-side and
use a pooled connection URL for Vercel. Do not put a Supabase service-role key
in the app; the public publishable key is used only for the Auth SDK. Server
Actions and data API routes verify the Supabase user before accessing Drizzle.

Set `ADMIN_EMAILS` to a comma-separated list of invited operator emails. Only
those users can change cron settings or seed trucks from `/admin/cron`.
Configure the Supabase Auth email "Invite user" template to link to:

```text
{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite
```

Set the Supabase Auth Site URL to the deployed app origin and allow that
origin's `/auth/confirm` URL in the redirect URL configuration. Public
self-registration must remain disabled; otherwise any newly registered
Supabase account can access the app.

For testing without Supabase accounts, `LOCAL_TEST_AUTH_ENABLED` can enable a
temporary login locally or in a Vercel Preview deployment. It requires a
password of at least 12 characters and a random signing secret of at least 32
characters. In Vercel, configure these variables for **Preview only**; the
login is restricted to that deployment's exact `VERCEL_URL`. For local tunnel
testing, set `LOCAL_TEST_AUTH_ALLOWED_HOST` to the exact tunnel hostname.
Add the test email to `ADMIN_EMAILS` only if testing admin controls. This login
is rejected in Production.

## Data model

The current Drizzle schema defines:

- `customers`, `trucks`, and `skids` for company fleet assets. A skid with a
  `customer_id` is customer-owned; Plant Status yard updates target only
  company-owned skids, and the database prevents customer-owned skids from
  being marked for washing.
- `movements` and `trips` for dispatch and pickup lifecycles.
- `customer_skid_loadings` for customer loading visits and their history.
- `plant_status` for the one current plant-status record.
- `geofence_zones` for plant/customer classifications and learned location
  areas.
- `messages` and `processed_messages` for incoming and parsed message data.
- `drivers`, `motormates`, and `ai_configurations` tables. These tables exist in
  the schema, but the current API route list does not expose CRUD workflows for
  them.
- `cron_jobs` stores the enabled/disabled state of scheduled job runners.

The schema and database functions enforce key rules such as one active movement
per truck, at most one trip per direction on a movement, loaded-only company
dispatch, loaded-only customer-skid-loading dispatch, and empty-or-loaded-only
washing selection.

## Technology

- Next.js 16 App Router and React 19
- TypeScript
- Supabase Auth for invitation-only operator sessions
- PostgreSQL with Drizzle ORM and Drizzle Kit
- Zod request validation
- HCL Tracker as the vehicle/location source
- Green API webhook message format

## Development setup

Requirements: Node.js, pnpm, PostgreSQL, and (for reset scripts) Bash and the
PostgreSQL `psql` command-line client.

1. Install dependencies:

   ```sh
   pnpm install
   ```

2. Format the code with Prettier:

   ```sh
   pnpm format
   ```

   Check formatting without changing files:

   ```sh
   pnpm format:check
   ```

3. Copy `.env.example` to `.env.local` and set `DATABASE_URL` to a PostgreSQL
   database, `NEXT_PUBLIC_SUPABASE_URL`, and
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Set `ADMIN_EMAILS` to one or more
   invited administrator email addresses.
4. For HCL Tracker routes and location jobs, also configure:
   - `HCL_BASE_URL`
   - `HCL_USER`
   - `HCL_PASS`
5. Apply the committed Drizzle migrations and database functions:

   ```sh
   pnpm db:migrate
   ```

6. Configure `CRON_SECRET` for scheduled jobs; all cron endpoints require it.
   The test runner also uses this value when it calls the local app.
7. Start the development server:

   ```sh
   pnpm dev
   ```

Available code checks/build:

```sh
pnpm lint
pnpm typecheck
pnpm build
```

The schema reset/generation scripts do not seed customer, truck, skid, or
geofence records. Customer creation is available through the API; this route
list does not include CRUD APIs for geofences, trucks, or skids. Live dispatch
requires appropriate customer and plant geofence records to be present.

## Database commands

| Command            | Effect                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm db:generate` | Generate a Drizzle migration and append SQL files from `db-functions/`                                                                           |
| `pnpm db:migrate`  | Apply generated Drizzle migrations                                                                                                               |
| `pnpm db:push`     | Generate and then apply migrations                                                                                                               |
| `pnpm db:force`    | Run `drizzle-kit push --force` directly                                                                                                          |
| `pnpm db:reset`    | **Destructive:** drops the PostgreSQL `public` schema, deletes local `drizzle/` migrations, regenerates schema and functions, and reapplies them |

Custom PostgreSQL functions are maintained in `db-functions/`; the
`scripts/append-functions.ts` script appends them to the generated migration.
`pnpm db:reset` selects `DEV_DATABASE_URL` only when `MODE=dev`; otherwise it
selects `DATABASE_URL`. It drops the selected database's `public` schema and
regenerates local migration files, so confirm the mode and target before
running it. Do not use it against a database whose data must be retained.

## Vercel deployment

Use the repository root as the Vercel project root and the Next.js framework
preset. Configure these server-side environment variables for Production and
Preview (use a separate non-production database for Preview):

- `DATABASE_URL` — a PostgreSQL pooled connection URL suitable for Vercel.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- `ADMIN_EMAILS` — comma-separated administrator email addresses.
- `CRON_SECRET` — a long random bearer token.
- `HCL_BASE_URL`, `HCL_USER`, and `HCL_PASS` when using HCL Tracker features.

Apply committed migrations to the target database before sending traffic:

```sh
pnpm db:migrate
```

Do not run `pnpm db:push` in the Vercel build. Disable public sign-ups in
Supabase Auth, configure the invite email and redirect URLs described above,
and invite at least one administrator listed in `ADMIN_EMAILS`.

## Cloudflare deployment

The app can run on Cloudflare Workers through the OpenNext adapter, with
PostgreSQL connected through Hyperdrive. See [CLOUDFLARE.md](./CLOUDFLARE.md)
for dashboard setup, secrets, database migrations, and Free-plan limits. A
static Cloudflare Pages deployment is not supported because the app requires a
server runtime.

## Scheduled jobs and test scripts

The cron routes are HTTP endpoints; no Vercel cron schedule is included. For a
free five-minute location sync, configure cron-job.org to request
`https://<your-app>/api/cron/sync-locations` every five minutes with the header
`Authorization: Bearer <CRON_SECRET>`. Turn location sync on or off from
`/admin/cron`; when disabled, the endpoint responds successfully without
calling HCL Tracker or changing fleet data. The job starts disabled after
migrations are applied. Vercel function execution limits still apply even
when the scheduler is external; monitor the first runs for timeout responses.

Message processing is also disabled by default and has no external schedule.
Do not schedule `/api/cron/process-messages` until the message workflow is in
use. Truck seeding is intentionally not a scheduled job: an administrator can
run it on demand from `/admin/cron`. The insert ignores existing truck
identifiers, so it can safely be run again when new trucks need to be added.
Vercel serverless functions do not have a reliable one-time startup hook.

`pnpm test:cron` makes one local HTTP request to the location sync endpoint;
set `CRON_SECRET` and optionally `BASE_URL` first. Use
`pnpm test:cron process-messages` to call the message processor manually.
`test/run-seeds.sh` seeds sample customers and skids and requires a disposable
database. `test/plant-status.sh` still targets the removed per-report API and
is not a current integration test. No unit-test runner is configured.

## Security and operational notes

- All cron routes require a configured `CRON_SECRET`; they fail closed if it is
  missing.
- The application API routes and Server Actions require a verified Supabase
  Auth session. Admin cron controls also require the user's email to be in
  `ADMIN_EMAILS`.
- HCL Tracker credentials belong in `.env.local` or deployment secrets, not in
  committed files.
