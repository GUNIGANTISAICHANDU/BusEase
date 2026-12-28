import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import { z } from "zod";

// Local, create-only provisioning. Never promote a pre-existing public account.
if (
  process.env.NODE_ENV === "production" ||
  !["127.0.0.1", "localhost", "[::1]"].includes(
    new URL(process.env.DATABASE_URL ?? "").hostname,
  )
) {
  throw new Error("Use a dedicated local development database.");
}
const email = z.email().parse(process.env.ADMIN_EMAIL?.trim().toLowerCase());
const password = z
  .string()
  .min(16)
  .refine((s) => Buffer.byteLength(s) <= 72)
  .parse(process.env.ADMIN_PASSWORD);
const db = new PrismaClient();
try {
  await db.user.create({
    data: {
      name: "BusEase Admin",
      email,
      passwordHash: await hash(password, 12),
      role: "ADMIN",
    },
  });
  console.log("Local administrator created.");
} catch {
  console.error(
    "Could not create administrator. Check the connection and use an unused address.",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
