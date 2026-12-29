"use client";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  SlidersHorizontal,
  RefreshCw,
  BusFront,
} from "lucide-react";
import { Load, money } from "./session";

type Journey = { from: string; to: string; date: string };
type Trip = {
  id: string;
  arrivalAt: string;
  departureAt: string;
  fare: number;
  seatsLeft: number;
  bus: {
    model: string;
    isAc: boolean;
    isSleeper: boolean;
    amenities: string[];
  };
  operator: { name: string };
  stops: { name: string; kind: string; time: string }[];
};
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });
const duration = (trip: Trip) =>
  (Date.parse(trip.arrivalAt) - Date.parse(trip.departureAt)) / 60000;
const periods = ["Morning", "Afternoon", "Evening", "Night"];
function period(iso: string) {
  const h = Number(time(iso).slice(0, 2));
  return h < 6 || h >= 21 ? 3 : h < 12 ? 0 : h < 17 ? 1 : 2;
}
export function Results({
  journey,
  today,
}: {
  journey: Journey;
  today: string;
}) {
  const { from, to, date } = journey;
  const day = new Date(date + "T00:00:00Z");
  const move = (n: number) =>
    new Date(day.getTime() + n * 86400000).toISOString().slice(0, 10);
  const url = (n: number) =>
    "/?" + new URLSearchParams({ from, to, date: move(n) });
  if (Number.isNaN(day.getTime()))
    return <p className="error">Select a valid date.</p>;
  return (
    <section className="block" id="results">
      <div className="section-top">
        <h1>
          {from} → {to}
        </h1>
        <div className="date-nav">
          {date > today && (
            <Link prefetch={false} aria-label="Previous day" href={url(-1)}>
              <ChevronLeft size={17} />
            </Link>
          )}
          {day.toLocaleDateString("en-IN", {
            timeZone: "UTC",
            weekday: "short",
            month: "short",
            day: "numeric",
          })}
          <Link prefetch={false} aria-label="Next day" href={url(1)}>
            <ChevronRight size={17} />
          </Link>
        </div>
      </div>
      <Load<{ trips: Trip[] }>
        publicData
        path={"/buses/search?" + new URLSearchParams(journey)}
      >
        {({ trips }, refresh) =>
          trips.length ? (
            <Choices list={trips} journey={journey} refresh={refresh} />
          ) : (
            <div className="empty">
              <p>No buses scheduled for this search.</p>
              <Link prefetch={false} className="link" href={url(1)}>
                Try the next day →
              </Link>
              <Link prefetch={false} className="link" href="/#routes">
                Browse routes
              </Link>
            </div>
          )
        }
      </Load>
    </section>
  );
}
function Choices({
  list,
  journey,
  refresh,
}: {
  list: Trip[];
  journey: Journey;
  refresh: () => void;
}) {
  const max = Math.max(...list.map((t) => t.fare));
  const [budget, setBudget] = useState(max);
  const [type, setType] = useState("");
  const [ac, setAc] = useState("");
  const [slot, setSlot] = useState("");
  const [sort, setSort] = useState("departure");
  const [available, setAvailable] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [operator, setOperator] = useState("");
  function clear() {
    setBudget(max);
    setAc("");
    setType("");
    setSlot("");
    setOperator("");
    setAvailable(false);
  }
  const count = [type, ac, slot, operator, available, budget < max].filter(
    Boolean,
  ).length;
  const cheapest = Math.min(
    ...list.filter((t) => t.seatsLeft > 0).map((t) => t.fare),
  );
  const shown = list.filter(
    (t) =>
      t.fare <= budget &&
      (!type || t.bus.isSleeper === (type === "Sleeper")) &&
      (!ac || t.bus.isAc === (ac === "AC")) &&
      (!slot || periods[period(t.departureAt)] === slot) &&
      (!operator || operator === t.operator.name) &&
      (!available || t.seatsLeft > 0),
  );
  shown.sort((a, b) =>
    sort === "price"
      ? a.fare - b.fare
      : sort === "fast"
        ? duration(a) - duration(b)
        : sort === "seats"
          ? b.seatsLeft - a.seatsLeft
          : Date.parse(a.departureAt) - Date.parse(b.departureAt),
  );
  return (
    <>
      <button
        className="filter-toggle"
        aria-expanded={expanded}
        aria-controls="trip-filters"
        onClick={() => setExpanded(!expanded)}
      >
        <SlidersHorizontal size={17} />
        Filters{count > 0 ? " (" + count + ")" : ""}
      </button>
      <div id="trip-filters" className={"filters" + (expanded ? " open" : "")}>
        <SlidersHorizontal size={18} />
        <select
          aria-label="Seat type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All seat types</option>
          <option>Sleeper</option>
          <option>Seater</option>
        </select>
        <select
          aria-label="AC preference"
          value={ac}
          onChange={(e) => setAc(e.target.value)}
        >
          <option value="">AC / Non-AC</option>
          <option>AC</option>
          <option>Non-AC</option>
        </select>
        <select
          aria-label="Departure time"
          value={slot}
          onChange={(e) => setSlot(e.target.value)}
        >
          <option value="">Any time</option>
          {periods.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select
          aria-label="Operator"
          value={operator}
          onChange={(e) => setOperator(e.target.value)}
        >
          <option value="">All operators</option>
          {[...new Set(list.map((t) => t.operator.name))].map((op) => (
            <option key={op}>{op}</option>
          ))}
        </select>
        <label>
          Up to {money(budget)}{" "}
          <input
            type="range"
            min={0}
            max={max}
            value={budget}
            onChange={(e) => setBudget(+e.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={available}
            onChange={(e) => setAvailable(e.target.checked)}
          />{" "}
          Seats available
        </label>
        <button className="link" onClick={clear}>
          Reset
        </button>
      </div>
      <div className="result-bar">
        <span aria-live="polite">
          {shown.length} of {list.length} buses · IST
        </span>
        <button className="link" onClick={refresh}>
          <RefreshCw size={14} /> Refresh
        </button>
        <select
          aria-label="Sort buses"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="departure">Earliest departure</option>
          <option value="price">Lowest fare</option>
          <option value="fast">Shortest ride</option>
          <option value="seats">Most seats</option>
        </select>
      </div>
      {!shown.length && (
        <div className="empty">
          No buses match those filters.{" "}
          <button className="link" onClick={clear}>
            Show all buses
          </button>
        </div>
      )}
      {shown.map((t) => {
        const mins = duration(t);
        const next =
          new Date(Date.parse(t.arrivalAt) + 19800000)
            .toISOString()
            .slice(0, 10) > journey.date;
        return (
          <article key={t.id} className="ride">
            <div className="ride-main">
              <div className="vehicle">
                <span className="vehicle-icon">
                  <BusFront size={20} />
                </span>
                <h3>{t.operator.name}</h3>
                <small>{t.bus.model}</small>
              </div>
              <div className="schedule">
                <div>
                  <strong>{time(t.departureAt)}</strong>
                  <small>{journey.from}</small>
                </div>
                <div className="duration">
                  <Clock3 size={13} />
                  {Math.floor(mins / 60)}h {mins % 60 ? (mins % 60) + "m" : ""}
                </div>
                <div>
                  <strong>
                    {time(t.arrivalAt)}
                    {next && <sup>+1 day</sup>}
                  </strong>
                  <small>{journey.to}</small>
                </div>
              </div>
              <div className="fare">
                {t.fare === cheapest && list.length > 1 && t.seatsLeft > 0 && (
                  <span className="best">Lowest fare</span>
                )}
                <strong>{money(t.fare)}</strong>
                <small className={t.seatsLeft < 6 ? "few" : ""}>
                  {t.seatsLeft} seats left
                </small>
              </div>
              {t.seatsLeft ? (
                <Link
                  prefetch={false}
                  className="primary"
                  href={
                    "/trip/" +
                    encodeURIComponent(t.id) +
                    "?" +
                    new URLSearchParams(journey)
                  }
                >
                  Select seats <ArrowRight size={16} />
                </Link>
              ) : (
                <b>Sold out</b>
              )}
            </div>
            <div className="ride-meta">
              {t.bus.amenities.map((item) => (
                <span key={item}>{item}</span>
              ))}
              {t.stops.length > 0 && (
                <details>
                  <summary>Pickup & drop</summary>
                  {t.stops.map((s) => (
                    <p key={s.name + s.time}>
                      {time(s.time)} · {s.kind === "BOARD" ? "Board" : "Drop"} ·{" "}
                      {s.name}
                    </p>
                  ))}
                </details>
              )}
            </div>
          </article>
        );
      })}
      <Link prefetch={false} href="/" className="back">
        <ArrowLeft size={16} /> Back to routes
      </Link>
    </>
  );
}
