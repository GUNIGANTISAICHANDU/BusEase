"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import {
  ArrowLeftRight,
  ArrowRight,
  BusFront,
  CalendarDays,
  Check,
  CircleDot,
  Copy,
  History,
  MapPin,
  Search,
  TicketPercent,
  UsersRound,
  Wallet,
} from "lucide-react";
import { Load, money, useSession } from "./session";
import { Results } from "./results";
import type { Offer } from "./offers";
import "./home.css";

type Route = { from: string; to: string };
type Journey = Route & { date: string };
const day = (n = 0) =>
  new Date(Date.now() + 19800000 + n * 86400000).toISOString().slice(0, 10);
const defaultRoute = { from: "Bengaluru", to: "Hyderabad" };
const key = "busease.recentRoutes";

function recentRoutes(): Route[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(stored)
      ? stored
          .filter(
            (r) => r && typeof r.from === "string" && typeof r.to === "string",
          )
          .slice(0, 3)
      : [];
  } catch {
    return [];
  }
}
function SearchForm({
  initial,
  today,
  tomorrow,
}: {
  initial: Journey;
  today: string;
  tomorrow: string;
}) {
  const { api } = useSession();
  const [from, setFrom] = useState(initial.from),
    [to, setTo] = useState(initial.to),
    [date, setDate] = useState(initial.date);
  const [cities, setCities] = useState<{ name: string }[]>([]);
  useEffect(() => {
    api<{ cities: { name: string }[] }>("/cities")
      .then((d) => setCities(d.cities))
      .catch(() => setCities([]));
  }, [api]);
  return (
    <form className="finder" action="/" method="get">
      <datalist id="cities">
        {cities.map((c) => (
          <option key={c.name} value={c.name} />
        ))}
      </datalist>
      <label className="place">
        <CircleDot />
        <span>
          From
          <input
            autoComplete="off"
            list="cities"
            name="from"
            required
            placeholder="Leaving from"
            value={from}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setFrom(e.target.value)}
          />
        </span>
      </label>
      <button
        className="swap"
        aria-label="Swap cities"
        type="button"
        onClick={() => {
          setFrom(to);
          setTo(from);
        }}
      >
        <ArrowLeftRight size={18} />
      </button>
      <label className="place destination">
        <MapPin />
        <span>
          To
          <input
            autoComplete="off"
            list="cities"
            name="to"
            required
            placeholder="Going to"
            value={to}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setTo(e.target.value)}
          />
        </span>
      </label>
      <div className="when">
        <label>
          <CalendarDays />
          <span>
            Departure
            <input
              type="date"
              name="date"
              min={today}
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </span>
        </label>
        <div className="quick">
          {[today, tomorrow].map((d, i) => (
            <button
              type="button"
              aria-pressed={d === date}
              key={i}
              onClick={() => setDate(d)}
            >
              {i ? "Tomorrow" : "Today"}
            </button>
          ))}
        </div>
      </div>
      <button className="find" disabled={!date}>
        <Search size={19} />
        Find buses
      </button>
    </form>
  );
}

function Deals() {
  const [copied, setCopied] = useState("");
  const [hint, setHint] = useState("");
  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setHint("");
    } catch {
      setHint("Select " + code + " under Offers at checkout.");
    }
  }
  return (
    <section id="offers" className="block">
      <div className="section-top">
        <h2>Bus ticket offers</h2>
        <span>One code per demo booking</span>
      </div>
      <Load<{ offers: Offer[] }> publicData path="/offers">
        {({ offers }) => (
          <div className="deals">
            {offers.map((o, i) => {
              const Icon = [TicketPercent, UsersRound, Wallet][i % 3];
              return (
                <article className="deal" key={o.code}>
                  <div className="stamp">
                    <Icon size={31} strokeWidth={1.7} />
                  </div>
                  <div>
                    <strong>{o.title}</strong>
                    <p>On fares of {money(o.minimum)} or more</p>
                    <button
                      type="button"
                      onClick={() => copy(o.code)}
                      aria-label={"Copy " + o.code}
                    >
                      {copied === o.code ? (
                        <>
                          <Check size={14} /> Copied
                        </>
                      ) : (
                        <>
                          <Copy size={13} />
                          {o.code}
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Load>
      {hint && <p role="status">{hint}</p>}
    </section>
  );
}
function Explore({ tomorrow }: { tomorrow: string }) {
  const [recent, setRecent] = useState<Route[]>(() =>
    tomorrow ? recentRoutes() : [],
  );
  const [all, setAll] = useState(false);
  const url = (r: Route) =>
    "/?" + new URLSearchParams({ from: r.from, to: r.to, date: tomorrow });
  return (
    <>
      {recent.length > 0 && (
        <div className="recent">
          <History size={17} /> Recent routes
          {recent.map((r) => (
            <Link prefetch={false} key={url(r)} href={url(r)}>
              {r.from} → {r.to}
            </Link>
          ))}
          <button
            onClick={() => {
              try {
                localStorage.removeItem(key);
              } finally {
                setRecent([]);
              }
            }}
          >
            Clear
          </button>
        </div>
      )}
      <Deals />
      <section className="block" id="routes">
        <div className="section-top">
          <h2>Routes for tomorrow</h2>
          <span>Starting fares · IST</span>
        </div>
        {tomorrow && (
          <Load<{ routes: (Route & { count: number; fare: number })[] }>
            publicData
            path={"/buses/routes?date=" + tomorrow}
          >
            {({ routes }) => {
              if (!routes.length)
                return (
                  <p>
                    No services scheduled for tomorrow. Try another date above.
                  </p>
                );
              return (
                <>
                  <div className="routes">
                    {routes.slice(0, all ? routes.length : 6).map((r) => (
                      <Link prefetch={false} key={url(r)} href={url(r)}>
                        <div>
                          <b>
                            {r.from} <ArrowRight size={15} /> {r.to}
                          </b>
                          <small>
                            {r.count} {r.count === 1 ? "bus" : "buses"} · From{" "}
                            {money(r.fare)}
                          </small>
                        </div>
                        <ArrowRight />
                      </Link>
                    ))}
                  </div>
                  {routes.length > 6 && (
                    <button className="link" onClick={() => setAll(!all)}>
                      {all
                        ? "Show fewer routes"
                        : "See all " + routes.length + " routes"}
                    </button>
                  )}
                </>
              );
            }}
          </Load>
        )}
      </section>
      <section className="block faq" id="help">
        <h2>Booking help</h2>
        <details>
          <summary>How do I book a bus?</summary>
          <p>
            Choose a route and date, select up to six seats and sign in. Enter
            the lead passenger’s details, choose your stops and hold the seats.
            Confirm before the timer runs out.
          </p>
        </details>
        <details>
          <summary>Where can I find my ticket?</summary>
          <p>
            Open{" "}
            <Link prefetch={false} href="/bookings">
              My bookings
            </Link>{" "}
            to finish a hold or print a confirmed ticket. Schedules use Indian
            Standard Time.
          </p>
        </details>
        <details>
          <summary>What happens if I cancel?</summary>
          <p>
            Review the quote before departure in My bookings. The fee is 10%
            rounded up to a whole rupee. A cancelled service receives a full
            demo refund. No actual payment is taken.
          </p>
        </details>
      </section>
    </>
  );
}
export default function Home() {
  return (
    <Suspense fallback={<HomeContent today="" tomorrow="" journey={null} />}>
      <JourneyFromUrl />
    </Suspense>
  );
}
function JourneyFromUrl() {
  const params = useSearchParams();
  const from = params.get("from")?.trim(),
    to = params.get("to")?.trim(),
    date = params.get("date");
  const journey =
    from && to && date && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? { from, to, date }
      : null;
  useEffect(() => {
    if (from && to && date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const recent = [
        { from, to },
        ...recentRoutes().filter((r) => r.from !== from || r.to !== to),
      ].slice(0, 3);
      try {
        localStorage.setItem(key, JSON.stringify(recent));
      } catch {
        /* Browsing works without storage. */
      }
    }
  }, [from, to, date]);
  return (
    <HomeContent
      key={params.toString()}
      today={day()}
      tomorrow={day(1)}
      journey={journey}
    />
  );
}
function HomeContent({
  today,
  tomorrow,
  journey,
}: {
  today: string;
  tomorrow: string;
  journey: Journey | null;
}) {
  return (
    <main className={"home" + (journey ? " searching" : "")}>
      {!journey && (
        <section className="landscape">
          <Image src="/journey.png" alt="" fill sizes="100vw" preload />
          <div className="container">
            <div className="headline">
              <h1>
                Your journey,
                <br />
                <em>made easy.</em>
              </h1>
              <p>Compare fares, pick your seat and book a bus.</p>
            </div>
          </div>
        </section>
      )}
      <div className="container content">
        <SearchForm
          key={tomorrow}
          initial={journey ?? { ...defaultRoute, date: tomorrow }}
          today={today}
          tomorrow={tomorrow}
        />
        {journey ? (
          <Results journey={journey} today={today} />
        ) : (
          <Explore tomorrow={tomorrow} />
        )}
      </div>
      <footer>
        <Link prefetch={false} className="brand" href="/">
          <BusFront /> BusEase
        </Link>
        <span>Demo bookings · No real payments</span>
        <Link prefetch={false} href="/#help">
          Booking help
        </Link>
      </footer>
    </main>
  );
}
