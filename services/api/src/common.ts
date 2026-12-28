import { z } from "zod";
import type { FastifyRequest } from "fastify";
import type { PrismaClient, Role } from "@prisma/client";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const id = z.string().min(1).max(100);
export const params = z.object({ id });
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const name = z.string().trim().min(2).max(100);

export const profile = {
  id: true,
  name: true,
  email: true,
  role: true,
  operatorId: true,
  operator: { select: { name: true, status: true } },
} as const;

export async function account(
  req: FastifyRequest,
  db: PrismaClient,
  ...roles: Role[]
) {
  const token = await req
    .jwtVerify<{ sub: string }>({ onlyCookie: true })
    .catch(() => null);
  if (!token?.sub) throw new HttpError(401, "Please sign in.");
  const user = await db.user.findUnique({
    where: { id: token.sub },
    select: profile,
  });
  if (!user) throw new HttpError(401, "Please sign in.");
  if (roles.length && !roles.includes(user.role))
    throw new HttpError(403, "Access denied.");
  return user;
}
