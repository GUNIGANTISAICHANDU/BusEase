# Development

Use PowerShell and npm.cmd in the repository root. [Database setup](DATABASE_SETUP.md) covers the private cluster and account provisioning.

- Run all apps with `npm.cmd run dev`, or use dev:api, dev:customer, and dev:admin in separate terminals.
- Use localhost for all frontends. The dev servers bind to loopback. The API reads services/api/.env. The API development command uses Node with the tsx loader. Restart it after server changes. Customer development and builds use Webpack.
- NEXT_PUBLIC_API_URL configures the customer endpoint. Set VITE_API_URL for the admin panel if necessary. Never add database credentials or signing keys to a browser variable.
- Shared TSX and CSS live in shared/. Keep role checks and seat pricing in services/api/src. Run db:generate after schema edits and create a new forward migration for subsequent changes.
- Run npm.cmd test, npm.cmd run test:db, npm.cmd run build and npm.cmd run test:browser as appropriate. The database and browser suites create and remove temporary clusters under services/api. They require PostgreSQL tools. Chrome must be installed for the browser suite.
