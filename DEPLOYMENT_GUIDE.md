# Deployment guide

This development demo is unsuitable for public ticket sales. Review SECURITY.md and remove or isolate every simulated payment endpoint before any public deployment.

For a private staging environment, build the workspaces, serve the admin Vite dist directory, and deploy the Next standalone server including its static assets. Run the compiled Fastify service with a private PostgreSQL URL, a new random JWT_SECRET, NODE_ENV=production, explicit HTTPS origins and a suitable API_HOST behind a reverse proxy. Keep the frontends and API on the same site for cookie delivery. Set the API URLs before building the frontends.

Use a dedicated database with backups and a separate migration role. Apply reviewed migrations with prisma migrate deploy. Exclude development seeds, local administrator scripts, test data, local clusters and secrets from deployment artifacts. The repository provides no production account provisioning or payment integration.
