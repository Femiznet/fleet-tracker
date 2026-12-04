# Cloudflare Workers deployment

This Next.js application is server-rendered and uses API routes, Server Actions,
Supabase Auth, and PostgreSQL. Deploy it as a **Cloudflare Worker** with the
OpenNext adapter, not as a static Pages site.

## One-time setup in Cloudflare

1. In `dash.cloudflare.com`, create a **Hyperdrive** configuration connected to
   the PostgreSQL database used by this app. Hyperdrive is available on
   Cloudflare's Free plan, but it connects to an existing database; it does not
   host the database itself. Use a least-privilege database user and TLS.
2. Confirm that the `HYPERDRIVE.id` field in `wrangler.jsonc` matches the
   Hyperdrive configuration you created. Replace it if you chose a different
   configuration.
3. In **Workers & Pages**, create a Worker named `fleet-tracker` (or change the
   name in `wrangler.jsonc`) and connect this Git repository using Workers
   Builds. Use the repository root, `pnpm install --frozen-lockfile` as the
   install command, `pnpm cf:build` as the build command, and
   `pnpm exec wrangler deploy` as the deploy command. For non-production
   branches, enable Preview Builds and use `pnpm exec wrangler preview` as the
   Preview command (this is separate from the local `pnpm cf:preview` script).
   Alternatively, deploy from this checkout with `pnpm cf:deploy` after
   logging in with Wrangler.
4. Add the public Supabase settings as **build variables** under Workers Builds
   **Settings > Build** so Next.js can include them in the client bundle:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
     Add the remaining values under the Worker **Settings > Variables and
     Secrets** for runtime use. Use variables for `ADMIN_EMAILS` and
     `HCL_BASE_URL`; use secrets for `CRON_SECRET`, `HCL_USER`, and `HCL_PASS`
     (the HCL values are needed only if that integration is used). Never put
     server secrets in `NEXT_PUBLIC_` variables.
5. Apply the committed Drizzle migrations to the database connected to
   Hyperdrive before using the app:

   ```powershell
   $env:MODE = "production"
   pnpm db:migrate
   ```

   `drizzle.config.ts` reads `.env.local`; point `DATABASE_URL` there to the
   same database and set `MODE=production` before migrating. Do not run
   `pnpm db:push` in the deployment build.

6. In Supabase Auth, keep public sign-ups disabled, invite an administrator
   listed in `ADMIN_EMAILS`, set the Site URL to the deployed Worker URL, and
   allow its `/auth/confirm` redirect URL.

## Local checks and operations

- `pnpm cf:preview` builds the OpenNext Worker and runs it locally through
  Wrangler. In this checkout, the ignored `.dev.vars` file was initialized from
  `DEV_DATABASE_URL` in `.env.local` for the local Hyperdrive binding. If you
  change the development database URL or set up another machine, update that
  local-only value; never commit it.
- Build and deploy from Linux/WSL or through Workers Builds. OpenNext warns that
  Windows is not fully supported; a local build on Windows may fail when it
  tries to create symlinks for the Node middleware bundle.
- Run `pnpm cf:types` after changing Wrangler bindings if you need generated
  Cloudflare types.
- The cron endpoints are not automatically scheduled. Use an external
  scheduler to call `/api/cron/sync-locations` every five minutes with
  `Authorization: Bearer <CRON_SECRET>`. Do not schedule
  `/api/cron/process-messages` until that workflow is in use.
- Cloudflare Free allows 64 MiB of uncompressed Worker code and 10 ms of CPU
  time per invocation. Monitor CPU usage; server-rendered pages, authentication,
  and heavier routes may exceed the free CPU limit.
- The app's `proxy.ts` uses Next.js 16 Node middleware. The OpenNext adapter
  currently treats Node middleware support as experimental, and its build
  warns that Cache Components are not fully supported yet. Validate
  authentication, redirects, and dynamic pages in `pnpm cf:preview` before
  exposing the app.
