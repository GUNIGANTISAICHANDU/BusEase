# Security and deployment limits

Use synthetic passenger data. This project only simulates bookings and refunds. No card details, payment gateway or provider credentials are used.

- A random JWT_SECRET is required. Each portal has a separate eight-hour session in a host-only HttpOnly SameSite=Lax cookie with Secure enabled in production. The API checks the portal against the browser origin, signed token audience and current database role. Logout clears only that portal's cookie. A copied token remains valid until expiry. The old shared cookie is ignored.
- Passwords use bcrypt cost 12. Public payloads cannot assign roles. Local administrator creation is create-only and refuses existing accounts. Operators need admin approval before accessing their own fleet. Auth routes limit attempts per source IP per minute within one process.
- Browser origins are allowlisted. Cross-origin writes from unlisted browser origins are rejected. Non-browser requests without Origin still require the relevant session. Requests have a 32 KiB body limit. Restricted reads use the current database identity, with fleet or ownership filters.
- Keep local environment files and the private database directory out of Git. The development cluster uses its own bootstrap user. Restrict filesystem access and use separate least-privilege runtime and migration roles in a deployment.
- Before public use, add verification and account recovery, shared rate limiting, server-side revocation, MFA for staff, audit history, data retention controls, pagination, monitoring, HTTPS and a security review. Keep demo actions off public production systems.

The local `npm.cmd audit --omit=dev` reported four high-severity findings through Prisma and @prisma/config. The installed config package pins deepmerge-ts 7.1.5 and effect 3.21.0. The audit suggests Prisma 8.0.1 with a breaking change. No forced upgrade or dependency override was applied. Track a compatible fix or separately test a Prisma migration before deployment.
