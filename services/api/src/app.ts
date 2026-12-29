import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import { Prisma, PrismaClient, type Role } from "@prisma/client";
import { ZodError } from "zod";
import { HttpError, sessionCookies } from "./common.js";
import { catalog } from "./catalog.js";
import { bookings } from "./bookings.js";
import { authentication } from "./auth.js";
import { management } from "./management.js";
import { assistant } from "./assistant/index.js";

export async function buildApp(client?: PrismaClient, logger = true) {
  const secret = process.env.JWT_SECRET;
  if (
    !secret ||
    secret.length < 32 ||
    secret.startsWith("replace-with-") ||
    new Set(secret).size < 12
  ) {
    throw new Error(
      "Set JWT_SECRET to a private, randomly generated secret of at least 32 characters.",
    );
  }
  const portals = new Map<string, Role>([
    [process.env.CUSTOMER_ORIGIN ?? "http://localhost:3000", "CUSTOMER"],
    [process.env.ADMIN_ORIGIN ?? "http://localhost:5173", "ADMIN"],
    [process.env.OPERATOR_ORIGIN ?? "http://localhost:5174", "OPERATOR"],
  ]);
  if (portals.size !== 3)
    throw new Error("Configure distinct customer, admin and operator origins.");
  const db = client ?? new PrismaClient();
  const app = Fastify({ logger, bodyLimit: 32768 });
  app.decorateRequest("portal", "CUSTOMER");
  await app.register(cors, { origin: [...portals.keys()], credentials: true });
  await app.register(cookie);
  await app.register(jwt, {
    secret,
    verify: {
      extractToken: (req) => req.cookies[sessionCookies[req.portal]],
    },
    sign: { expiresIn: "8h" },
  });
  app.addHook("onRequest", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    // Browser requests must use their own portal, even when all cookies arrive.
    const origin = req.headers.origin;
    const requested = req.headers["x-busease-portal"];
    if (origin !== undefined) {
      const portal = portals.get(origin);
      if (!portal || (requested !== undefined && requested !== portal))
        throw new HttpError(403, "Origin denied.");
      req.portal = portal;
    } else if (requested !== undefined) {
      // Same-origin GETs and non-browser clients can omit Origin.
      if (
        requested !== "CUSTOMER" &&
        requested !== "ADMIN" &&
        requested !== "OPERATOR"
      )
        throw new HttpError(400, "Unknown portal.");
      req.portal = requested;
    }
  });
  app.addHook("onClose", async () => db.$disconnect());
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof HttpError)
      return reply.code(error.status).send({ message: error.message });
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      return reply.code(400).send({
        message: [issue.path.join("."), issue.message]
          .filter(Boolean)
          .join(" — "),
      });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (["P2002", "P2034"].includes(error.code))
        return reply.code(409).send({
          message: "Already taken or changed. Refresh and try again.",
        });
      if (["P2003", "P2025"].includes(error.code))
        return reply.code(404).send({ message: "Record not found." });
    }
    if (
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode < 500
    ) {
      return reply.code(error.statusCode).send({ message: "Invalid request." });
    }
    req.log.error(
      { type: error instanceof Error ? error.name : "unknown" },
      "Request failed",
    );
    return reply.code(500).send({
      message: "Could not complete the request. Check the API and database.",
    });
  });

  app.get("/health", async () => ({ status: "ok", service: "busease-api" }));
  await authentication(app, db);
  catalog(app, db);
  bookings(app, db);
  management(app, db);
  assistant(app, db, secret);
  return app;
}
