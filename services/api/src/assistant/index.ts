import { createHmac, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import type { PrismaClient, Prisma } from "@prisma/client";
import { z } from "zod";
import { account, HttpError, sessionCookies } from "../common.js";
import {
  fresh,
  memory,
  redact,
  type Memory,
  type ChatResult,
} from "./contract.js";
import { contextFor, plan, settings, synthesize } from "./gemini.js";
import { execute, localSearch } from "./tools.js";
import { recentPreferences } from "./inventory.js";

const input = z.strictObject({
  message: z.string().trim().min(1).max(650),
  mode: z.enum(["gemini", "local"]),
  personalize: z.boolean().default(false),
  revision: z.number().int().nonnegative(),
});
const ttl = 86400000;
const cookie = "busease_chat";
const options = {
  path: "/assistant",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
} as const;

export function assistant(
  app: FastifyInstance,
  db: PrismaClient,
  secret: string,
) {
  const quotas = new Map<string, number>();
  const busy = new Set<string>();
  const reset = setInterval(() => quotas.clear(), 60000);
  const cleanup = setInterval(() => {
    void db.assistantThread
      .deleteMany({ where: { expiresAt: { lte: new Date() } } })
      .catch(() => app.log.warn("Chat cleanup failed"));
  }, 3600000);
  reset.unref();
  cleanup.unref();
  app.addHook("onClose", async () => {
    clearInterval(reset);
    clearInterval(cleanup);
  });
  async function identity(req: FastifyRequest, reply: FastifyReply) {
    if (req.portal !== "CUSTOMER") throw new HttpError(403, "Access denied.");
    const customer = req.cookies[sessionCookies.CUSTOMER]
      ? await account(req, db, "CUSTOMER").catch((error) => {
          if (error instanceof HttpError && error.status === 401) return null;
          throw error;
        })
      : null;
    let token = req.cookies[cookie];
    if (!token || !/^\w{64}$/.test(token))
      token = randomBytes(32).toString("hex");
    reply.setCookie(cookie, token, { ...options, maxAge: ttl / 1000 });
    const key = createHmac("sha256", secret)
      .update("chat:" + token + ":" + (customer?.id ?? "guest"))
      .digest("hex");
    return { key, userId: customer?.id };
  }
  async function load(key: string) {
    const row = await db.assistantThread.findUnique({ where: { key } });
    if (!row) return { state: fresh(), revision: 0 };
    if (row.expiresAt <= new Date()) {
      await db.assistantThread.deleteMany({
        where: { key, revision: row.revision, expiresAt: { lte: new Date() } },
      });
      return { state: fresh(), revision: 0 };
    }
    return { state: memory.parse(row.state), revision: row.revision };
  }
  app.get("/assistant", async (req, reply) => {
    const { key } = await identity(req, reply);
    const { state, revision } = await load(key);
    return { history: state.history, revision, gemini: !!settings().key };
  });
  app.post("/assistant/reset", async (req, reply) => {
    const { key } = await identity(req, reply);
    if (busy.has(key))
      throw new HttpError(409, "Wait for the current answer first.");
    await db.assistantThread.deleteMany({ where: { key } });
    reply.clearCookie(cookie, options);
    return { cleared: true };
  });
  app.post("/assistant/chat", async (req, reply): Promise<ChatResult> => {
    const { mode, message, personalize, revision } = input.parse(req.body);
    const hits = (quotas.get(req.ip) ?? 0) + 1;
    if (hits > 15)
      throw new HttpError(
        429,
        "Please wait a minute before sending more messages.",
      );
    quotas.set(req.ip, hits);
    const { key, userId } = await identity(req, reply);
    if (busy.has(key))
      throw new HttpError(409, "Wait for the previous answer.");
    if (mode === "gemini" && !settings().key)
      throw new HttpError(
        503,
        "Gemini is not configured. Choose local search.",
      );
    busy.add(key);
    try {
      const current = await load(key);
      if (revision !== current.revision)
        throw new HttpError(
          409,
          "This conversation changed. Reopen the assistant.",
        );
      const state = current.state;
      const question = redact(message);
      const cities = (
        await db.city.findMany({
          select: { name: true },
          orderBy: { name: "asc" },
        })
      ).map((c) => c.name);
      const context = contextFor(state, cities, question);
      const call =
        mode === "gemini"
          ? await plan(context)
          : localSearch(question, cities, state.filters);
      const preference =
        personalize && userId && call.name === "search_buses"
          ? await recentPreferences(db, userId)
          : undefined;
      const result = await execute({ db, cities, state, preference }, call);
      const answer =
        mode === "gemini"
          ? await synthesize(context, result)
          : { ...result, sources: result.sources.slice(0, 2) };
      const entry = {
        question,
        summary: answer.summary,
        tool: answer.tool,
        mode,
      };
      const next: Memory = {
        filters: answer.filters,
        ids:
          answer.tool === "search_buses"
            ? answer.cards.map((c) => c.id)
            : state.ids,
        history: [...state.history.slice(-5), entry],
      };
      const data = {
        state: next as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + ttl),
      };
      if (revision === 0)
        await db.assistantThread.create({ data: { key, ...data } });
      else {
        const changed = await db.assistantThread.updateMany({
          where: { key, revision },
          data: { ...data, revision: { increment: 1 } },
        });
        if (!changed.count)
          throw new HttpError(
            409,
            "Reopen the assistant to load the latest messages.",
          );
      }
      return { answer, history: next.history, mode, revision: revision + 1 };
    } finally {
      busy.delete(key);
    }
  });
}
