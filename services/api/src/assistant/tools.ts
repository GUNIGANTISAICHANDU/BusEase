import type { PrismaClient } from "@prisma/client";
import { HttpError } from "../common.js";
import {
  type Call,
  type Answer,
  type Policy,
  type Memory,
  type Filters,
  guides,
  toolSchemas,
  type Tool,
  nowIST,
} from "./contract.js";
import { inventory, validateRoute, type Preference } from "./inventory.js";

import type { z } from "zod";
export function validated<K extends Tool>(tool: K, args: unknown) {
  const parsed = toolSchemas[tool].safeParse(args);
  if (!parsed.success)
    throw new HttpError(
      422,
      "I couldn’t safely interpret those details. Please rephrase the route, date or preferences.",
    );
  return parsed.data as z.infer<(typeof toolSchemas)[K]>;
}

export async function retrieve(db: PrismaClient, query: string) {
  // Only alphabetic terms enter the tsquery grammar. The SQL value is bound by Prisma.
  const tokens = [...new Set(query.toLowerCase().match(/[a-z]{3,25}/g) ?? [])]
    .filter(
      (t) =>
        ![
          "what",
          "how",
          "can",
          "bus",
          "busease",
          "help",
          "trip",
          "policy",
          "rules",
          "travel",
          "need",
          "please",
          "about",
          "want",
          "for",
          "the",
          "are",
          "does",
          "from",
          "which",
        ].includes(t),
    )
    .slice(0, 16);
  if (!tokens.length) return [];
  const terms = tokens.join(" | ");
  return db.$queryRaw<Policy[]>`
  WITH ranked AS (
    SELECT id,title,passage,source,
      setweight(to_tsvector('english', title || ' ' || keywords),'A') ||
      setweight(to_tsvector('english',passage),'B') AS doc
    FROM travel_policies
  )
  SELECT id,title,passage,source FROM ranked, to_tsquery('english', ${terms}) q
  WHERE doc @@ q ORDER BY ts_rank(doc,q) DESC,id LIMIT 4`;
}
export type Context = {
  db: PrismaClient;
  cities: string[];
  state: Memory;
  preference?: Preference;
};
export async function execute(ctx: Context, call: Call): Promise<Answer> {
  const { db, cities, state, preference } = ctx;
  const base = {
    summary: "",
    cards: [],
    sources: [],
    checkedAt: new Date().toISOString(),
    filters: state.filters,
  };
  switch (call.name) {
    case "guide": {
      const { topic } = validated("guide", call.args);
      return { ...base, tool: "guide", summary: guides[topic] };
    }
    case "lookup_policy": {
      const { query } = validated("lookup_policy", call.args);
      const sources = await retrieve(db, query);
      return {
        ...base,
        tool: "lookup_policy",
        sources,
        summary: sources.length
          ? "From the BusEase booking rules"
          : "I couldn’t verify that in the BusEase policies.",
      };
    }
    case "check_seats": {
      const { option } = validated("check_seats", call.args);
      const id = state.ids[option - 1];
      if (!id)
        return {
          ...base,
          tool: "check_seats",
          summary: "Choose a numbered result from your last bus search first.",
        };
      const { cards, checkedAt } = await inventory(
        db,
        state.filters,
        undefined,
        id,
      );
      const summary = cards.length
        ? "Option " +
          option +
          " · Current seat map. Tap a bus to recheck and choose seats."
        : "That service is no longer available. Try a new search.";
      return { ...base, tool: "check_seats", cards, checkedAt, summary };
    }
    case "search_buses": {
      const { reset, ...patch } = validated("search_buses", call.args);
      const filters = { ...(reset ? {} : state.filters), ...patch };
      for (const key of ["from", "to"] as const) {
        const value = filters[key];
        if (value)
          filters[key] =
            cities.find((c) => c.toLowerCase() === value.toLowerCase()) ??
            value;
      }
      const error = validateRoute(filters, cities);
      if (error)
        return { ...base, filters, tool: "search_buses", summary: error };
      const { cards, count, checkedAt } = await inventory(
        db,
        filters,
        preference,
      );
      const order =
        filters.sort === "fastest"
          ? "shortest ride first"
          : filters.sort === "earliest"
            ? "earliest first"
            : preference && filters.sort !== "price"
              ? "ranked by your past preferences, then price"
              : "lowest fare first";
      const route = filters.from + " → " + filters.to + " · " + filters.date;
      const summary =
        route +
        "\n" +
        (count
          ? (count > 4 ? "Showing 4 of " : "") +
            count +
            (count === 1 ? " match" : " matches") +
            " · " +
            order +
            "."
          : "No available buses match. Try another date or relax a filter.");
      return {
        ...base,
        filters,
        tool: "search_buses",
        summary,
        cards,
        checkedAt,
      };
    }
    default:
      throw new HttpError(422, "The assistant requested an unsupported tool.");
  }
}

// Explicit, limited local search for browsers without Gemini access. Never used to
// conceal an upstream failure or included in model scores.
export function localSearch(
  text: string,
  cities: string[],
  previous: Filters,
): Call {
  const s = text
    .toLowerCase()
    .replace(/\bbangalore\b/g, "bengaluru")
    .replace(/\bmysore\b/g, "mysuru")
    .replace(/\bvizag\b/g, "visakhapatnam");
  if (
    /\b(cancel my (ticket|booking) now|book (it|option|that)|confirm my|pay now|reserve it)\b/.test(
      s,
    )
  )
    return { name: "guide", args: { topic: "actions" } };
  if (
    /\b(cancel\w*|refund\w*|fees?|policy|policies|holds?|expiry|ticket|pnr|payment|discount|offers?|coupon|luggage|baggage|rules)\b/.test(
      s,
    )
  )
    return { name: "lookup_policy", args: { query: s.slice(0, 130) } };
  const index = s.match(/(?:option|bus|#)\s*([1-4])\b/);
  if (index) return { name: "check_seats", args: { option: +index[1] } };
  const found = cities
    .map((city) => ({ city, index: s.indexOf(city.toLowerCase()) }))
    .filter((x) => x.index >= 0)
    .sort((a, b) => a.index - b.index);
  const args: Filters & { reset?: boolean } = {};
  if (
    (/\bto\s+[a-z]/.test(s) &&
      !found.some((x) => x.index > s.indexOf("to ")) &&
      !/\bup to\b/.test(s)) ||
    (/^\s*from\s+/.test(s) && !found.length)
  )
    return { name: "guide", args: { topic: "clarify" } };
  if (found.length > 1) {
    args.from = found[0].city;
    args.to = found[1].city;
    args.reset = true;
  } else if (found.length === 1) {
    if (
      /\bto\s*$/.test(s.slice(0, found[0].index)) ||
      (!previous.to && previous.from && !/\bfrom\s/.test(s))
    )
      args.to = found[0].city;
    else args.from = found[0].city;
  }
  if (/\b(tomorrow|today)\b/.test(s))
    args.date = nowIST(Date.now(), s.includes("tomorrow") ? 1 : 0);
  const iso = s.match(/\b\d{4}-\d\d-\d\d\b/);
  if (iso) args.date = iso[0];
  const limit = s.match(
    /(under|below|up to|max|budget|less than)\s*(?:rs\.?|₹|inr)?\s*([\d,]+)/,
  );
  if (limit)
    args.maxFare =
      Number(limit[2].replaceAll(",", "")) -
      (["under", "below", "less than"].includes(limit[1]) ? 1 : 0);
  if (/any (price|budget)|no budget/.test(s)) args.maxFare = 0;
  const pax = s.match(/(\d+)\s*(?:passengers?|people|travellers?|seats?)/);
  if (pax && +pax[1] > 6) return { name: "guide", args: { topic: "too_many" } };
  if (pax) args.passengers = +pax[1];
  if (/\b(non)?ac\b/.test(s))
    args.comfort = /non[- ]?ac/.test(s) ? "non-ac" : "ac";
  if (/sleeper|seater/.test(s))
    args.type = s.includes("sleeper") ? "sleeper" : "seater";
  if (/cheapest|lowest|cheaper|fastest|quickest|earliest|recommend/.test(s))
    args.sort = /fastest|quickest/.test(s)
      ? "fastest"
      : s.includes("earliest")
        ? "earliest"
        : s.includes("recommend")
          ? "best"
          : "price";
  if (/evening|night/.test(s)) {
    args.after = 1080;
    args.before = 1440;
  }
  if (s.includes("morning")) {
    args.after = 300;
    args.before = 720;
  }
  if (s.includes("any time")) {
    args.after = 0;
    args.before = 1440;
  }
  if (s.includes("any type")) {
    args.type = "any";
    args.comfort = "any";
  }
  if (s.includes("any amenity")) args.amenity = "any";
  for (const word of ["charging", "blanket", "water"] as const)
    if (s.includes(word)) args.amenity = word;
  if (s.includes("wi-fi") || s.includes("wifi")) args.amenity = "wifi";
  if (!Object.keys(args).length)
    return { name: "guide", args: { topic: "clarify" } };
  return { name: "search_buses", args };
}
