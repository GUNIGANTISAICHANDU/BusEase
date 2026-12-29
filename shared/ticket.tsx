"use client";
import { useEffect, useState } from "react";
import { dateTime, Load, message, money, useSession } from "./session";

import { Search, TicketCheck } from "lucide-react";
import { Spinner } from "./identity";
export type Passenger = {
  pnr: string;
  passengerData: {
    name: string;
    email: string;
    phone: string;
    board?: { name: string; time: string } | null;
    drop?: { name: string; time: string } | null;
  };
  seatLabels: string[];
};
export type Booking = Passenger & {
  id: string;
  status: string;
  expiresAt: string | null;
  totalFare: number;
  promoCode: string | null;
  discount: number;
  cancelReason: string | null;
  cancellationFee: number | null;
  refund: { id: string; amount: number } | null;
  trip: {
    departureAt: string;
    arrivalAt: string;
    fromCity: { name: string };
    toCity: { name: string };
    bus: { model: string; registrationNo: string; operator: { name: string } };
  };
};
type Quote = { cancellationFee: number; refundAmount: number };

export function BookingList({
  open,
  confirmedOnly = false,
}: {
  open: (id: string) => void;
  confirmedOnly?: boolean;
}) {
  const { user } = useSession();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(confirmedOnly ? "CONFIRMED" : "");
  const [limit, setLimit] = useState(15);
  return (
    <Load<{ bookings: Booking[] }>
      path={user?.role === "ADMIN" ? "/admin/bookings" : "/bookings"}
    >
      {({ bookings }) => {
        const shown = bookings.filter(
          (b) =>
            (!status || status === b.status) &&
            [
              b.pnr,
              b.passengerData.name,
              b.trip.fromCity.name,
              b.trip.toCity.name,
              b.trip.bus.operator.name,
              b.trip.bus.registrationNo,
            ]
              .join(" ")
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        );
        return bookings.length ? (
          <div className="ticket-list">
            <div className="booking-tools">
              <span className="input-with-icon">
                <Search />
                <input
                  aria-label="Search bookings"
                  placeholder="PNR, passenger, route or bus"
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setLimit(15);
                  }}
                />
              </span>
              <select
                aria-label="Booking status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setLimit(15);
                }}
              >
                <option value="">All statuses</option>
                {["HELD", "CONFIRMED", "CANCELLED", "EXPIRED"].map((k) => (
                  <option key={k} value={k}>
                    {k[0] + k.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </div>
            <p className="ticket-count" aria-live="polite">
              {shown.length} of {bookings.length} bookings
            </p>
            {shown.slice(0, limit).map((b) => (
              <button
                key={b.id}
                className="ticket-row"
                onClick={() => open(b.id)}
              >
                <span>
                  <strong>
                    {b.trip.fromCity.name} → {b.trip.toCity.name}
                  </strong>
                  <small>{dateTime(b.trip.departureAt)}</small>
                </span>
                <span>
                  {b.pnr}
                  <small>Seats · {b.seatLabels.join(", ")}</small>
                </span>
                <span className={"kicker " + b.status}>{b.status}</span>
                <b>{money(b.totalFare)} →</b>
              </button>
            ))}
            {shown.length === 0 && (
              <button
                className="link"
                onClick={() => {
                  setQuery("");
                  setStatus("");
                }}
              >
                No matches · Clear filters
              </button>
            )}
            {shown.length > limit && (
              <button className="link" onClick={() => setLimit((n) => n + 15)}>
                Show more bookings
              </button>
            )}
          </div>
        ) : (
          <div className="no-tickets">
            <TicketCheck />
            <h3>No bookings yet</h3>
            <p>New reservations will appear here.</p>
          </div>
        );
      }}
    </Load>
  );
}
export function Ticket({ id }: { id: string }) {
  return (
    <Load<{ booking: Booking }> path={"/bookings/" + id}>
      {({ booking }, reload) => <Details b={booking} reload={reload} />}
    </Load>
  );
}

function Details({ b, reload }: { b: Booking; reload: () => void }) {
  const { api, user } = useSession();
  const [error, setError] = useState("");
  const [quote, setQuote] = useState<Quote>();
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState<number>();
  const trip = b.trip;
  const held = b.status === "HELD";
  useEffect(() => {
    if (!held || !b.expiresAt) return;
    const end = Date.parse(b.expiresAt);
    const tick = () =>
      setSeconds(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [held, b.expiresAt]);
  async function act(action: string, body = {}) {
    setBusy(true);
    setError("");
    const path = "/bookings/" + b.id + "/" + action;
    try {
      if (action === "quote") setQuote(await api<Quote>(path));
      else {
        await api(path, body);
        reload();
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="ticket-card" aria-busy={busy}>
      {busy && (
        <div className="processing" role="status">
          <Spinner /> Updating ticket…
        </div>
      )}
      <div className="ticket-top">
        <span className={"status " + b.status}>DEMO · {b.status}</span>
        <strong>PNR {b.pnr}</strong>
      </div>
      <h2>
        {trip.fromCity.name} → {trip.toCity.name}
      </h2>
      <p>
        {trip.bus.operator.name} · {trip.bus.model} · {trip.bus.registrationNo}
      </p>
      <dl>
        <div>
          <dt>
            Boarding · {b.passengerData.board?.name ?? trip.fromCity.name}
          </dt>
          <dd>{dateTime(b.passengerData.board?.time ?? trip.departureAt)}</dd>
        </div>
        <div>
          <dt>Drop-off · {b.passengerData.drop?.name ?? trip.toCity.name}</dt>
          <dd>{dateTime(b.passengerData.drop?.time ?? trip.arrivalAt)}</dd>
        </div>
        <div>
          <dt>Lead passenger</dt>
          <dd>{b.passengerData.name}</dd>
        </div>
        <div>
          <dt>Seats</dt>
          <dd>{b.seatLabels.join(", ")}</dd>
        </div>
        <div>
          <dt>Contact</dt>
          <dd>
            {b.passengerData.email}
            <br />
            {b.passengerData.phone}
          </dd>
        </div>
        <div>
          <dt>Demo fare</dt>
          <dd>
            {money(b.totalFare)}
            {b.promoCode && (
              <small>
                {" "}
                · Saved {money(b.discount)} with {b.promoCode}
              </small>
            )}
          </dd>
        </div>
      </dl>
      {b.cancelReason && <p>{b.cancelReason}</p>}
      {b.refund && (
        <p>
          Demo refund <strong>{money(b.refund.amount)}</strong> · Fee{" "}
          {money(b.cancellationFee ?? 0)}
          <br />
          <small>Refund reference {b.refund.id}</small>
        </p>
      )}
      <p>No money is charged or transferred.</p>
      {held &&
        (seconds === 0 ? (
          <button className="link" onClick={reload}>
            Hold expired · Refresh
          </button>
        ) : (
          <>
            <h3>
              Time left ·{" "}
              {seconds === undefined
                ? "…"
                : Math.floor(seconds / 60) +
                  ":" +
                  String(seconds % 60).padStart(2, "0")}
            </h3>
            {user?.role === "CUSTOMER" && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => act("confirm")}
              >
                Confirm demo booking
              </button>
            )}
            <button
              className="link"
              disabled={busy}
              onClick={() => act("release")}
            >
              Release seats
            </button>
          </>
        ))}
      {b.status === "CONFIRMED" && (
        <>
          <button className="primary" onClick={() => window.print()}>
            Print ticket
          </button>
          {!quote && Date.parse(trip.departureAt) > Date.now() && (
            <button
              className="link"
              disabled={busy}
              onClick={() => act("quote")}
            >
              Review cancellation
            </button>
          )}
          {quote && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act("cancel", {
                  reason: new FormData(e.currentTarget).get("reason"),
                });
              }}
            >
              <p>
                Cancellation fee {money(quote.cancellationFee)} · Demo refund{" "}
                <b>{money(quote.refundAmount)}</b>
              </p>
              <label>
                Cancellation reason
                <input name="reason" required minLength={2} maxLength={250} />
              </label>
              <button className="primary danger" disabled={busy}>
                Confirm cancellation
              </button>
              <button
                className="link"
                type="button"
                onClick={() => setQuote(undefined)}
              >
                Keep booking
              </button>
            </form>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="notice">
          {error}{" "}
          <button className="link" onClick={reload}>
            Refresh
          </button>
        </p>
      )}
    </article>
  );
}
