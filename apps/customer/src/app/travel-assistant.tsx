"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  BusFront,
  Check,
  Clock3,
  BookOpen,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import {
  dateTime,
  message,
  money,
  useSession,
} from "../../../../shared/session";
import type {
  Answer,
  Card,
  ChatResult,
} from "../../../../services/api/src/assistant/contract";
import "./travel-assistant.css";

type SessionInfo = Pick<ChatResult, "history" | "revision"> & {
  gemini: boolean;
};
const examples = [
  "Bengaluru to Hyderabad tomorrow",
  "Cancellation fees",
  "How long is a seat hold?",
];
const indianDate = (value: string) =>
  new Date(Date.parse(value) + 19800000).toISOString().slice(0, 10);
const time = (value: string) =>
  new Date(value).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });

function Option({ card: c, index }: { card: Card; index: number }) {
  return (
    <article className="be-option">
      <div>
        <strong>
          {!c.labels && <span>{index + 1}. </span>}
          {c.operator}
        </strong>
        <b>
          {c.fare === null
            ? "Sold out"
            : (c.maxFare !== c.fare ? "From " : "") + money(c.fare)}
        </b>
      </div>
      <p>
        {c.model} · {c.seatsLeft} seats available
      </p>
      <div className="be-line">
        <Clock3 size={14} />
        {dateTime(c.departureAt)} → {time(c.arrivalAt)}
        {indianDate(c.departureAt) !== indianDate(c.arrivalAt)
          ? " (+1 day)"
          : ""}
      </div>
      {c.passengers > 1 && (
        <p>
          {c.groupFare === null
            ? "Too few seats for your group"
            : "From " + money(c.groupFare) + " for " + c.passengers + " seats"}
        </p>
      )}
      {c.reasons.length > 0 && (
        <p className="be-reasons">
          <Check size={14} /> {c.reasons.join(" · ")}
        </p>
      )}
      {c.labels && c.labels.length > 0 && (
        <details open>
          <summary>Available seats & fares</summary>
          <ul>
            {c.labels.map((s) => (
              <li key={s.label}>
                <strong>{s.label}</strong> {money(s.fare)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {c.seatsLeft > 0 && (
        <a
          href={
            "/trip/" +
            encodeURIComponent(c.id) +
            "?" +
            new URLSearchParams({
              from: c.from,
              to: c.to,
              date: indianDate(c.departureAt),
            })
          }
        >
          View seats <ArrowUpRight size={15} />
        </a>
      )}
    </article>
  );
}

function Details({ answer }: { answer: Answer }) {
  const { filters: f } = answer;
  return (
    <>
      {answer.cards.length > 0 && (
        <div className="be-snapshot">
          {answer.tool === "check_seats" && (
            <strong>
              {answer.cards[0].from} → {answer.cards[0].to}
              <br />
            </strong>
          )}
          {[
            f.comfort && f.comfort !== "any" && f.comfort.toUpperCase(),
            f.type !== "any" && f.type,
            f.amenity !== "any" && f.amenity,
            f.maxFare ? money(f.maxFare) + " max per seat" : "",
            f.passengers && f.passengers + " seats",
          ]
            .filter(Boolean)
            .join(" · ")}
          {answer.cards.map((c, i) => (
            <Option key={c.id} card={c} index={i} />
          ))}
          <small>
            Checked {time(answer.checkedAt)} IST · Prices before offers.
            Availability can change.
          </small>
        </div>
      )}
      {answer.sources.map((s) => (
        <article className="be-source" key={s.id}>
          <strong>
            <BookOpen size={15} /> {s.title}
          </strong>
          <p>{s.passage}</p>
          <small>{s.source}</small>
        </article>
      ))}
    </>
  );
}

export function TravelAssistant() {
  const { user, loading } = useSession();
  if (loading || (user && user.role !== "CUSTOMER")) return null;
  return <Chat key={user?.id ?? "guest"} customer={!!user} />;
}

function Chat({ customer }: { customer: boolean }) {
  const { api } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const entry = useRef<HTMLTextAreaElement>(null);
  const current = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<SessionInfo>();
  const [mode, setMode] = useState<ChatResult["mode"]>();
  const [personalize, setPersonalize] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [error, setError] = useState("");

  async function load(reset = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (reset) {
        await api("/assistant/reset", {});
        setDraft("");
        setAnswer(undefined);
        setSession(undefined);
      }
      const info = await api<SessionInfo>("/assistant");
      if (reset || info.revision !== session?.revision) setAnswer(undefined);
      setSession(info);
      setMode((old) => (info.gemini ? (old ?? "gemini") : "local"));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function send(value: string) {
    const question = value.trim();
    if (!question || busy || !session || !mode) return;
    setPending(question);
    setBusy(true);
    setDraft("");
    setError("");
    try {
      const res = await api<ChatResult>("/assistant/chat", {
        message: question,
        revision: session.revision,
        mode,
        personalize,
      });
      setSession({ ...session, history: res.history, revision: res.revision });
      setAnswer(res.answer);
    } catch (e) {
      setError(message(e));
      setDraft(question);
    } finally {
      setBusy(false);
      setPending("");
    }
  }
  useEffect(() => {
    if (!dialog.current?.open) return;
    current.current?.scrollIntoView({ block: "start" });
    if (!busy && window.innerWidth > 600)
      entry.current?.focus({ preventScroll: true });
  }, [session, busy, error]);

  const options =
    answer?.cards.length && answer.tool === "search_buses"
      ? ["Seats on option 1", "AC sleepers under ₹1500", "Fastest", "Any type"]
      : examples;
  return (
    <>
      <button
        type="button"
        className="be-launch"
        aria-label="Ask BusEase"
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          void load();
        }}
      >
        <Sparkles size={19} />
        <span>Ask BusEase</span>
      </button>
      <dialog ref={dialog} className="be-chat" aria-labelledby="be-title">
        <header>
          <span>
            <BusFront size={23} />
          </span>
          <div>
            <strong id="be-title">BusEase Travel Assistant</strong>
            <small>
              {!session
                ? "Connecting…"
                : mode === "gemini"
                  ? "Gemini · Live BusEase data"
                  : "Local search · Live BusEase data"}
            </small>
          </div>
          <button
            disabled={busy || !session?.history.length}
            type="button"
            aria-label="Clear conversation"
            title="Clear conversation"
            onClick={() => void load(true)}
          >
            <RotateCcw size={18} />
          </button>
          <button
            type="button"
            aria-label="Close assistant"
            onClick={() => dialog.current?.close()}
          >
            <X size={21} />
          </button>
        </header>
        <div className="be-settings">
          {session?.gemini ? (
            <select
              aria-label="Assistant mode"
              disabled={busy}
              value={mode}
              onChange={(e) => setMode(e.target.value as ChatResult["mode"])}
            >
              <option value="gemini">Gemini AI</option>
              <option value="local">Local search</option>
            </select>
          ) : (
            session && <span>Gemini isn’t configured</span>
          )}
          {customer && (
            <label>
              <input
                type="checkbox"
                checked={personalize}
                onChange={(e) => setPersonalize(e.target.checked)}
              />{" "}
              Use my booking preferences
            </label>
          )}
        </div>
        <div
          className="be-feed"
          role="log"
          aria-label="Travel conversation"
          aria-live="polite"
        >
          {!session?.history.length && !pending && (
            <div className="be-welcome">
              <Sparkles size={24} />
              <h2>Where are you headed?</h2>
              <p>
                Start with two cities and a date. I can compare fares, check
                seats and explain booking rules.
              </p>
              {examples.map((q) => (
                <button
                  type="button"
                  disabled={!session || busy}
                  key={q}
                  onClick={() => void send(q)}
                >
                  {q}
                  <ArrowUpRight size={16} />
                </button>
              ))}
            </div>
          )}
          {session?.history.map((turn, i) => {
            const last = i === session.history.length - 1;
            return (
              <div
                key={session.revision - session.history.length + i}
                ref={last && !pending ? current : null}
                className="be-turn"
              >
                <div className="be-query">{turn.question}</div>
                <small>
                  {turn.mode === "gemini" ? "Gemini" : "Local search"}
                </small>
                <div className="be-response">{turn.summary}</div>
                {last && answer && <Details answer={answer} />}
              </div>
            );
          })}
          {pending && (
            <div ref={current} className="be-query">
              {pending}
            </div>
          )}
          {busy && (
            <p role="status" className="thinking">
              <span aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {pending ? "Checking BusEase…" : "Loading conversation…"}
            </p>
          )}
        </div>
        <footer>
          {error && (
            <p role="alert">
              {error}{" "}
              <button type="button" onClick={() => void load()}>
                Reload chat
              </button>
            </p>
          )}
          {!!session?.history.length && (
            <div className="be-chips">
              {options.map((q) => (
                <button
                  disabled={busy}
                  key={q}
                  type="button"
                  onClick={() => void send(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            <textarea
              aria-label="Travel question"
              ref={entry}
              rows={2}
              maxLength={650}
              value={draft}
              placeholder="Ask about a route, fare or policy…"
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void send(draft);
                }
              }}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              aria-label="Send travel question"
              disabled={!session || !draft.trim() || busy}
            >
              <ArrowUp size={20} />
            </button>
          </form>
          <small>
            {mode === "gemini"
              ? "Gemini receives this message and recent context. "
              : ""}
            Avoid private details. Last 6 turns saved for 24h after chat.
          </small>
        </footer>
      </dialog>
    </>
  );
}
