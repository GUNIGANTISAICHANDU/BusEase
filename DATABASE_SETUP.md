# Database setup

Use only a dedicated BusEase database. Choose one of the following configurations. Commands run from the repository root. The Prisma CLI, seed, API and provisioning commands use `services/api/.env`.

## Private development cluster

`npm.cmd run db:local` uses PostgreSQL binaries from PG_BIN, the installed Windows PostgreSQL 19 bin directory, or PATH. On first run it creates an ignored `services/api/.busease-pg-local` directory, a random database password and JWT secret in `services/api/.env`, and a private loopback cluster. The cluster uses its own default postgres database. It never registers a system service. Set BUSEASE_PG_PORT before the first run to override 55432.

The command refuses to overwrite unrelated configuration. Run it again after a restart or to seed the next day’s demo trip. Existing bookings and departures stay intact. Stop it with `npm.cmd run db:stop`. Keep the directory and .env together and private.

## Browse the database in pgAdmin 4

Register a local PostgreSQL connection in pgAdmin using the private host, port, username, database and password from DATABASE_URL. Keep credentials private. Expand the database schema public and Tables, or open the Query Tool and load [browse.sql](services/api/prisma/browse.sql).

## Separately managed local PostgreSQL

For a new environment without the private cluster, create a dedicated database and login on your own development server. Copy `.env.example` to `services/api/.env`, set DATABASE_URL to that new database and set JWT_SECRET to a private random value. One way to generate the secret locally is `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. Do not share the output.

```powershell
npm.cmd run db:generate
npm.cmd run db:migrate
npm.cmd run db:seed
```

The migration command uses Prisma migrate deploy. The development seed and local administrator script reject production mode and non-loopback URLs.

## Local administrator

Start the private cluster or your dedicated database. Use a new email address and a private password of at least 16 characters and at most 72 UTF-8 bytes. This PowerShell example prompts for the password without placing it in command history.

```powershell
$env:ADMIN_EMAIL = Read-Host "New admin email"
$secret = Read-Host "New admin password" -AsSecureString
try {
  $env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", $secret).Password
  npm.cmd run db:admin
} finally {
  Remove-Item Env:ADMIN_PASSWORD, Env:ADMIN_EMAIL -ErrorAction SilentlyContinue
  $secret.Dispose()
}
```

The command creates an administrator once. Existing users cannot be promoted or overwritten through this command. No administrator password is seeded by default. Sign in to the admin panel and open Operators to approve or reject applications. Seeded operators have no login. A newly approved operator starts with an empty fleet.
