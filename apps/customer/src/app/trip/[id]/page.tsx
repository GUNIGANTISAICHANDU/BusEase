"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { savings, type Offer } from "../../offers";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Armchair, ArrowLeft, ArrowDown, Check, Clock3 } from "lucide-react";
import {
  Access,
  dateTime,
  Load,
  message,
  money,
  useSession,
} from "../../session";

import { Spinner } from "../../../../../../shared/identity";
type Seat = {
  id: string;
  label: string;
  row: number;
  col: number;
  fare: number;
  status: string;
  seatType: string;
};
type Trip = {
  id: string;
  departureAt: string;
  arrivalAt: string;
  baseFare: number;
  fromCity: { name: string };
  toCity: { name: string };
  bus: { model: string; operator: { name: string }; amenities: string[] };
  stops: { id: string; kind: string; name: string; time: string }[];
};

type Data = { trip: Trip; seats: Seat[] };

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams().toString();
  const back = search ? "/?" + search : "/";
  return (
    <main className="booking-page">
      <Link prefetch={false} className="back" href={back}>
        <ArrowLeft size={15} /> Back to search
      </Link>
      <ol className="steps" aria-label="Booking progress">
        <li className="done">
          <Check size={15} />
          Find a bus
        </li>
        <li aria-current="step">
          <span>2</span>Seats & details
        </li>
        <li>
          <span>3</span>Review
        </li>
      </ol>
      <Load<Data> publicData path={"/buses/trips/" + id}>
        {(data, reload) => <Journey {...data} reload={reload} />}
      </Load>
    </main>
  );
}
function Journey({ trip, seats, reload }: Data & { reload: () => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [atCheckout, setAtCheckout] = useState(false);
  useEffect(() => {
    const panel = document.getElementById("traveller");
    if (!panel || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => setAtCheckout(entry.isIntersecting),
      { rootMargin: "0px 0px -90px" },
    );
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);
  function toggle(s: Seat) {
    if (s.status !== "AVAILABLE") return;
    setSelected((cur) =>
      cur.includes(s.label)
        ? cur.filter((x) => x !== s.label)
        : cur.length < 6
          ? [...cur, s.label]
          : cur,
    );
  }
  const total = seats
    .filter((s) => selected.includes(s.label))
    .reduce((sum, s) => sum + s.fare, 0);
  return (
    <>
      <section className="journey-card">
        <span className="eyebrow">YOUR JOURNEY</span>
        <h1>
          {trip.fromCity.name} <i>→</i> {trip.toCity.name}
        </h1>
        <p>
          {trip.bus.operator.name} · {trip.bus.model}
        </p>
        <div className="trip-perks">
          {trip.bus.amenities.map((a) => (
            <span key={a}>{a}</span>
          ))}
          <span>{money(trip.baseFare)} per seat</span>
        </div>
        <div className="times">
          <div>
            <b>{dateTime(trip.departureAt)}</b>
            <small>Departure</small>
          </div>
          <span />
          <div>
            <b>{dateTime(trip.arrivalAt)}</b>
            <small>Arrival</small>
          </div>
        </div>
      </section>
      <div className="booking-grid">
        <section className="seats-panel">
          <div className="panel-title">
            <div>
              <span className="eyebrow">PICK YOUR PLACE</span>
              <h2>Select up to 6 seats</h2>
            </div>
            <span>{selected.length} selected</span>
          </div>
          <div className="seat-legend">
            <span>
              <i />
              Available
            </span>
            <span>
              <i className="picked" />
              Selected
            </span>
            <span>
              <i className="taken" />
              Unavailable
            </span>
          </div>
          <div className="seat-map">
            <div className="driver">
              <Armchair size={18} /> DRIVER
            </div>
            <div className="seat-grid">
              {seats.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => toggle(s)}
                  aria-pressed={selected.includes(s.label)}
                  disabled={
                    s.status !== "AVAILABLE" ||
                    (selected.length >= 6 && !selected.includes(s.label))
                  }
                  className={`seat ${selected.includes(s.label) ? "selected" : ""} ${s.status !== "AVAILABLE" ? "unavailable" : ""}`}
                  title={`${s.label} · ₹${s.fare}`}
                  aria-label={`Seat ${s.label}, ${selected.includes(s.label) ? "selected" : s.status.toLowerCase()}`}
                >
                  {selected.includes(s.label) ? (
                    <Check size={17} />
                  ) : (
                    <Armchair size={17} />
                  )}
                  <small>{s.label}</small>
                </button>
              ))}
            </div>
          </div>
        </section>
        <div className="checkout-side" id="traveller">
          {selected.length > 0 && (
            <div className="picked-summary" aria-live="polite">
              <span>Seats {selected.join(", ")}</span>
              <b>{money(total)}</b>
            </div>
          )}
          <Access role="CUSTOMER">
            <Checkout
              tripId={trip.id}
              stops={trip.stops}
              seatLabels={selected}
              total={total}
              reload={reload}
            />
          </Access>
        </div>
        {!!selected.length && !atCheckout && (
          <a href="#traveller" className="jump-checkout">
            {selected.length} selected · {money(total)}{" "}
            <span>
              Continue <ArrowDown size={16} />
            </span>
          </a>
        )}
      </div>
    </>
  );
}
function Checkout({
  tripId,
  stops,
  seatLabels,
  total,
  reload,
}: {
  tripId: string;
  stops: Trip["stops"];
  seatLabels: string[];
  total: number;
  reload: () => void;
}) {
  const { user, api } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offers, setOffers] = useState<Offer[]>([]);
  const [code, setCode] = useState("");
  useEffect(() => {
    api<{ offers: Offer[] }>("/offers")
      .then((data) => setOffers(data.offers))
      .catch(() => setOffers([]));
  }, [api]);
  const active = offers.find((o) => o.code === code && total >= o.minimum);
  const discount = active ? savings(active, total) : 0;
  const boarding = stops.filter((s) => s.kind === "BOARD"),
    dropping = stops.filter((s) => s.kind === "DROP");
  async function hold(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const { booking } = await api<{ booking: { id: string } }>(
        "/bookings/holds",
        { ...fields, tripId, seatLabels },
      );
      router.push("/bookings/" + booking.id);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <form className="passenger" onSubmit={hold} key={user?.id}>
      <span className="eyebrow">PASSENGER DETAILS</span>
      <h2>Who’s travelling?</h2>
      <label>
        Lead passenger
        <input name="name" required minLength={2} defaultValue={user?.name} />
      </label>
      <label>
        Email address
        <input name="email" required type="email" defaultValue={user?.email} />
      </label>
      <label>
        Phone number
        <input name="phone" required type="tel" placeholder="8 to 15 digits" />
      </label>
      {boarding.length > 0 && (
        <label>
          Boarding point
          <select name="boardId">
            {boarding.map((s) => (
              <option value={s.id} key={s.id}>
                {s.name} · {dateTime(s.time)}
              </option>
            ))}
          </select>
        </label>
      )}
      {dropping.length > 0 && (
        <label>
          Drop-off point
          <select name="dropId" defaultValue={dropping[dropping.length - 1].id}>
            {dropping.map((s) => (
              <option value={s.id} key={s.id}>
                {s.name} · {dateTime(s.time)}
              </option>
            ))}
          </select>
        </label>
      )}
      {offers.length > 0 && (
        <label>
          Offers
          <select
            name="promoCode"
            value={active?.code ?? ""}
            onChange={(e) => setCode(e.target.value)}
          >
            <option value="">No discount</option>
            {offers.map((o) => (
              <option key={o.code} value={o.code} disabled={total < o.minimum}>
                {o.code} ·{" "}
                {total < o.minimum
                  ? "Min. " + money(o.minimum)
                  : "Save " + money(savings(o, total))}
              </option>
            ))}
          </select>
        </label>
      )}
      {discount > 0 && (
        <p className="discount">
          You save {money(discount)} on {money(total)}
        </p>
      )}
      <div className="total">
        <span>{seatLabels.join(", ") || "Choose seats"} · Demo fare</span>
        <b>{money(total - discount)}</b>
      </div>
      <button className="search-button" disabled={busy || !seatLabels.length}>
        {busy ? (
          <>
            <Spinner />
            Holding seats…
          </>
        ) : (
          "Hold seats and review →"
        )}
      </button>
      <p>
        <Clock3 size={15} /> Seats are held for up to 10 minutes. Confirm on the
        next screen. No payment is collected.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          <button className="link" type="button" onClick={reload}>
            Refresh seats
          </button>
        </p>
      )}
    </form>
  );
}
