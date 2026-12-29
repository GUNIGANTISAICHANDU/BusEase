import type { FastifyInstance, FastifyReply } from "fastify";
import type { PrismaClient, Role } from "@prisma/client";
import { compare, hash } from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  account,
  email,
  HttpError,
  name,
  profile,
  sessionCookies,
} from "./common.js";

const password = z
  .string()
  .min(10)
  .refine((p) => Buffer.byteLength(p) <= 72, "Use at most 72 bytes.");
const credentials = z.strictObject({ email, password });
const customer = credentials.extend({ name });
const application = customer.extend({ company: name });

const cookieSettings = {
  path: "/",
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;

async function session(reply: FastifyReply, user: { id: string; role: Role }) {
  const token = await reply.jwtSign({ sub: user.id, aud: user.role });
  reply.setCookie(sessionCookies[user.role], token, {
    ...cookieSettings,
    maxAge: 8 * 3600,
  });
}

export async function authentication(app: FastifyInstance, db: PrismaClient) {
  // Use the same bcrypt cost for unknown email addresses.
  const dummy = await hash(randomBytes(32).toString("hex"), 12);
  const attempts = new Map<string, number>();
  const reset = setInterval(() => attempts.clear(), 60000);
  reset.unref();
  app.addHook("onClose", async () => {
    clearInterval(reset);
  });
  const limited = {
    onRequest: async (req: import("fastify").FastifyRequest) => {
      const count = (attempts.get(req.ip) ?? 0) + 1;
      if (count > 20)
        throw new HttpError(429, "Too many attempts. Try again in a minute.");
      attempts.set(req.ip, count);
    },
  };

  for (const role of ["CUSTOMER", "OPERATOR"] as const) {
    const operator = role === "OPERATOR";
    app.post(
      operator ? "/auth/operator-application" : "/auth/register",
      limited,
      async (req, reply) => {
        if (req.portal !== role) throw new HttpError(403, "Access denied.");
        const body = operator
          ? application.parse(req.body)
          : customer.parse(req.body);
        const user = await db.user.create({
          data: {
            email: body.email,
            name: body.name,
            passwordHash: await hash(body.password, 12),
            role,
            ...(operator && {
              operator: {
                create: {
                  name: application.parse(body).company,
                  email: body.email,
                },
              },
            }),
          },
          select: profile,
        });
        await session(reply, user);
        return reply.code(201).send({ user });
      },
    );
  }

  app.post("/auth/login", limited, async (req, reply) => {
    const body = credentials.parse(req.body);
    const record = await db.user.findUnique({
      where: { email: body.email },
      select: { ...profile, passwordHash: true },
    });
    const valid = await compare(body.password, record?.passwordHash ?? dummy);
    if (!record || !valid || record.role !== req.portal)
      throw new HttpError(401, "Invalid email or password for this portal.");
    const { passwordHash, ...user } = record;
    await session(reply, user);
    return { user };
  });
  app.get("/auth/me", async (req) => ({ user: await account(req, db) }));
  app.post("/auth/logout", async (req, reply) => {
    reply.clearCookie(sessionCookies[req.portal], cookieSettings);
    return { signedOut: true };
  });
}
