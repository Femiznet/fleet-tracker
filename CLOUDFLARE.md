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
4. Choose the authentication mode for the Worker:
   - For Supabase Auth, add `NEXT_PUBLIC_SUPABASE_URL` and
     `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as Workers Builds **Settings >
     Build** variables. Add `ADMIN_EMAILS` and `HCL_BASE_URL` as Worker runtime
     variables, and `CRON_SECRET`, `HCL_USER`, `HCL_PASS`, and
     `AI_CONFIG_ENCRYPTION_KEY` as Worker runtime secrets. The HCL values are
     needed only if that integration is used. Set the AI encryption secret to
     a random value of at least 32 bytes before saving provider API keys.
   - For the fixed test account, set these Worker runtime variables:
     `LOCAL_TEST_AUTH_ENABLED=true`,
     `LOCAL_TEST_AUTH_ENVIRONMENT=cloudflare`, and
     `LOCAL_TEST_AUTH_ALLOWED_HOST=<worker hostname>` (hostname only, without
     scheme or port). For the default Worker URL, use its exact `workers.dev`
     hostname. Set `LOCAL_TEST_AUTH_EMAIL` as a variable and
     `LOCAL_TEST_AUTH_PASSWORD` and `LOCAL_TEST_AUTH_SECRET` as secrets. Use a
     dedicated, strong password of at least 12 characters and a random secret
     of at least 32 characters. Add the test account email to `ADMIN_EMAILS`
     if it needs administrator access. In this mode, non-allowlisted hosts
     return 404, Supabase auth routes are disabled, and server auth does not
     fall back to Supabase. The `workers.dev` URL is public, so anyone can
     attempt to sign in; use only an isolated test database with non-sensitive
     data. Cloudflare Access can provide an additional gate if you later add a
     custom hostname.

   Never put server secrets in `NEXT_PUBLIC_` variables.

5. Apply the committed Drizzle migrations to the database connected to
   Hyperdrive before using the app:

   ```powershell
   $env:MODE = "production"
   pnpm db:migrate
   ```

   `drizzle.config.ts` reads `.env.local`; point `DATABASE_URL` there to the
   same database and set `MODE=production` before migrating. Do not run
   `pnpm db:push` in the deployment build.

6. For Supabase Auth, keep public sign-ups disabled, invite an administrator
   listed in `ADMIN_EMAILS`, set the Site URL to the deployed Worker URL, and
   allow its `/auth/confirm` redirect URL. For the fixed test account, Access is optional when using
   the public `workers.dev` hostname; use only an isolated test database with
   non-sensitive data.

## Local checks and operations

- `pnpm cf:preview` builds the OpenNext Worker and runs it locally through
  Wrangler. In this checkout, the ignored `.dev.vars` file was initialized from
  `DEV_DATABASE_URL` in `.env.local` for the local Hyperdrive binding. If you
  change the development database URL or set up another machine, update that
  local-only value; never commit it.
- Build and deploy from Linux/WSL or through Workers Builds. OpenNext warns that
  Windows is not fully supported; a local build on Windows may fail when it
  tries to create symlinks for the Node middleware bundle.
- OpenNext may fail on Windows while bundling pnpm-linked dependencies. This
  repository patches `@opennextjs/aws` to copy traced directory links as
  junctions; `pnpm install --frozen-lockfile` applies the patch. If a local
  build still fails or behaves unpredictably, use WSL2 with the checkout in
  the Linux filesystem, or build through Cloudflare Workers Builds (Linux).
  Never preview or deploy after a failed build because `.open-next` may be
  incomplete.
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
