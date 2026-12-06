#!/usr/bin/env bash

# Exit immediately if any command fails
set -e

echo "🔄 Starting full database and migration reset..."

# Capture CLI MODE override before loading .env.local (supports MODE='' too)
HAS_CLI_MODE=false
if [ -n "${MODE+x}" ]; then
  CLI_MODE="$MODE"
  HAS_CLI_MODE=true
fi

# 1. Safely load environment variables from .env.local (handles spaces & Windows CRLF)
if [ -f .env.local ]; then
  set -a
  source <(tr -d '\r' < .env.local)
  set +a
  echo "✅ Loaded environment variables from .env.local"
else
  echo "❌ Error: .env.local file not found!"
  exit 1
fi

# Restore CLI MODE if it was provided
if [ "$HAS_CLI_MODE" = true ]; then
  export MODE="$CLI_MODE"
fi

# 2. Choose the same database target as Drizzle
if [ "${MODE:-}" = "dev" ]; then
  RESET_DATABASE_URL="${DEV_DATABASE_URL:-}"
  RESET_DATABASE_ENV="DEV_DATABASE_URL"
else
  RESET_DATABASE_URL="${DATABASE_URL:-}"
  RESET_DATABASE_ENV="DATABASE_URL"
fi

if [ -z "$RESET_DATABASE_URL" ]; then
  echo "❌ Error: $RESET_DATABASE_ENV is not set in your .env.local file!"
  exit 1
fi

echo "Reset target selected from $RESET_DATABASE_ENV (MODE=${MODE:-unset})"

# 3. Wipe the local Drizzle migration files
echo "🗑️  Deleting local Drizzle migration artifacts..."
rm -rf drizzle/

# 4. Clear the PostgreSQL database schema
echo "💥 Wiping the PostgreSQL public schema..."
psql "$RESET_DATABASE_URL" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO public;"

# 5. Generate and apply a clean, fresh Drizzle state
echo "🏗️  Generating fresh Drizzle migration snapshots and 🧩 Appending custom database functions..."
pnpm db:generate

echo "🚀 Applying migrations to the fresh database..."
pnpm db:migrate

echo "🎉 Database and migrations have been reset successfully!"
