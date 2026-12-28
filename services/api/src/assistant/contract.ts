import { z } from "zod";

export const nowIST = (now = Date.now(), days = 0) =>
  new Date(now + 19800000 + days * 86400000).toISOString().slice(0, 10);
export function redact(s: string) {
  return s
    .replace(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/g, "[email]")
    .replace(/\b\d{4}-\d{2}-\d{2}\b|(?:\+?\d[ ()-]?){9,19}/g, (part) =>
      /^\d{4}-\d\d-\d\d$/.test(part) ? part : "[private number] ",
    )
    .replace(/\b(?:AIza|AQ\.|ghp_|github_pat_|sk-)[\w.-]{10,}/g, "[secret]")
    .replace(
      /\b(?:password|passcode|otp|pnr|token|api[_ ]?key)\b(?:\s+is)?\s*[:=]?\s*\S+/gi,
      "[private]",
    );
}

const city = z.string().trim().min(1).max(70);
export const filters = z.strictObject({
  from: city.optional(),
  to: city.optional(),
  date: z.iso.date().optional(),
  maxFare: z.number().int().min(0).max(1000000).optional(),
  passengers: z.number().int().min(1).max(6).optional(),
  comfort: z.enum(["ac", "non-ac", "any"]).optional(),
  type: z.enum(["sleeper", "seater", "any"]).optional(),
  sort: z.enum(["price", "fastest", "earliest", "best"]).optional(),
  after: z.number().int().min(0).max(1439).optional(),
  before: z.number().int().min(1).max(1440).optional(),
  amenity: z.enum(["wifi", "charging", "blanket", "water", "any"]).optional(),
});
export type Filters = z.infer<typeof filters>;
export const toolSchemas = {
  search_buses: filters.extend({ reset: z.boolean().optional() }),
  check_seats: z.strictObject({ option: z.number().int().min(1).max(4) }),
  lookup_policy: z.strictObject({ query: z.string().trim().min(2).max(130) }),
  guide: z.strictObject({
    topic: z.enum(["intro", "unsupported", "actions", "too_many", "clarify"]),
  }),
};
export type Tool = keyof typeof toolSchemas;
export type Call = { name: string; args: unknown };
export const guides = {
  intro:
    "Tell me where you’re leaving from, your destination and a date. I can compare buses, check seats and look up BusEase rules.",
  unsupported:
    "I can only check BusEase schedules, fares, seats and published booking rules. I don’t have verified information for that request.",
  actions:
    "I can help you compare options. Only you can confirm a hold, booking or cancellation on the seat or ticket page.",
  too_many:
    "You can select up to six seats per booking. How many seats should I check?",
  clarify: "Which bus journey or booking rule would you like me to check?",
};

const turn = z.object({
  question: z.string(),
  summary: z.string(),
  tool: z.string(),
  mode: z.enum(["gemini", "local"]),
});
export const memory = z.object({
  filters,
  ids: z.array(z.string()).max(4),
  history: z.array(turn).max(6),
});
export type Memory = z.infer<typeof memory>;
export const fresh = (): Memory => ({ filters: {}, ids: [], history: [] });
export type Policy = {
  id: string;
  title: string;
  source: string;
  passage: string;
};
export type Card = {
  id: string;
  operator: string;
  model: string;
  from: string;
  to: string;
  departureAt: string;
  arrivalAt: string;
  amenities: string[];
  seatsLeft: number;
  fare: number | null;
  maxFare: number | null;
  groupFare: number | null;
  passengers: number;
  labels?: { label: string; fare: number }[];
  reasons: string[];
};
export type Answer = {
  tool: Tool;
  summary: string;
  cards: Card[];
  sources: Policy[];
  checkedAt: string;
  filters: Filters;
};
export type ChatResult = {
  answer: Answer;
  mode: "gemini" | "local";
  revision: number;
  history: Memory["history"];
};

export function cardIds(state: Memory) {
  return state.ids.map((_, i) => i + 1);
}
