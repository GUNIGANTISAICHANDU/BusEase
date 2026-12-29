"use client";
import Link from "next/link";
import { Suspense, useEffect, useState, useTransition } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Image from "next/image";
import {
  ArrowLeftRight,
  ArrowRight,
  Compass,
  ChevronDown,
  CircleAlert,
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
import { Wordmark, Spinner } from "../../../../shared/identity";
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
const landmarks = [
  "Hyderabad",
  "Bengaluru",
  "Chennai",
  "Mysuru",
  "Vijayawada",
  "Mumbai",
  "Visakhapatnam",
  "Pune",
  "Coimbatore",
  "Tirupati",
];
function CityField({
  cities,
  label,
  value,
  change,
}: {
  cities: string[];
  label: "From" | "To";
  value: string;
  change: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [filter, setFilter] = useState("");
  const name = label.toLowerCase();
  const matches = cities
    .filter((c) => c.toLowerCase().includes(filter.toLowerCase().trim()))
    .slice(0, 7);
  const show = open && !!cities.length;
  const list = name + "-cities";
  const choose = (v: string) => {
    change(v);
    setFilter("");
    setActive(-1);
    setOpen(false);
  };
  const expand = () => {
    setOpen(true);
    setFilter("");
    setActive(-1);
  };
  return (
    <div className={"place " + name}>
      <label htmlFor={name + "-input"}>
        {label === "From" ? <CircleDot /> : <MapPin />}
        <span>
          {label}
          <input
            id={name + "-input"}
            role="combobox"
            aria-controls={list}
            aria-expanded={show}
            aria-autocomplete="list"
            aria-activedescendant={
              show && active >= 0 ? list + active : undefined
            }
            autoComplete="off"
            name={name}
            required
            placeholder={label === "From" ? "Leaving from" : "Going to"}
            value={value}
            onFocus={(e) => {
              expand();
              e.target.select();
            }}
            onClick={(e) => {
              if (!open) {
                expand();
                e.currentTarget.select();
              }
            }}
            onChange={(e) => {
              change(e.target.value);
              setFilter(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setOpen(false);
                setActive(-1);
              }
              if (
                matches.length &&
                (e.key === "ArrowUp" || e.key === "ArrowDown")
              ) {
                e.preventDefault();
                setOpen(true);
                setActive(
                  (active +
                    (e.key === "ArrowDown" ? 1 : active < 0 ? 0 : -1) +
                    matches.length) %
                    matches.length,
                );
              }
              if (
                e.key === "Enter" &&
                show &&
                (active >= 0 || matches.length === 1)
              ) {
                e.preventDefault();
                choose(matches[active < 0 ? 0 : active]);
              }
            }}
            onBlur={() => setOpen(false)}
          />
        </span>
      </label>
      {show && (
        <div
          role="listbox"
          id={list}
          aria-label={label + " cities"}
          className="city-menu"
        >
          {matches.map((city, i) => (
            <div
              role="option"
              id={list + i}
              key={city}
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(city)}
            >
              <MapPin size={16} />
              {city}
              {city === value && <Check size={16} />}
            </div>
          ))}
          {!matches.length && <p>No matching cities</p>}
        </div>
      )}
    </div>
  );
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
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [offline, setOffline] = useState(false);
  const [from, setFrom] = useState(initial.from),
    [to, setTo] = useState(initial.to),
    [date, setDate] = useState(initial.date);
  const [cities, setCities] = useState<{ name: string }[]>([]);
  useEffect(() => {
    let live = true;
    api<{ cities: { name: string }[] }>("/cities")
      .then((d) => {
        if (live) {
          setCities(d.cities);
          setOffline(false);
        }
      })
      .catch(() => {
        if (live) setOffline(true);
      });
    return () => {
      live = false;
    };
  }, [api, attempt]);
  const names = cities.map((c) => c.name);
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const resolve = (s: string) =>
      names.find((n) => n.toLowerCase() === s.trim().toLowerCase()) ?? s.trim();
    const start = resolve(from),
      end = resolve(to);
    if (
      !start ||
      !end ||
      (names.length && (!names.includes(start) || !names.includes(end)))
    )
      return setError(
        "Select your departure and destination from the city list.",
      );
    if (start.toLowerCase() === end.toLowerCase())
      return setError("Choose two different cities.");
    setError("");
    const href = "/?" + new URLSearchParams({ from: start, to: end, date });
    if (window.location.pathname + window.location.search === href) {
      document.getElementById("results")?.scrollIntoView();
      return;
    }
    startTransition(() => router.push(href));
  }
  return (
    <section className="search-wrap" aria-label="Search for buses">
      <form
        className="finder"
        action="/"
        method="get"
        onSubmit={submit}
        onChange={() => setError("")}
      >
        <CityField label="From" cities={names} value={from} change={setFrom} />
        <button
          className="swap"
          type="button"
          aria-label="Swap cities"
          onClick={() => {
            setFrom(to);
            setTo(from);
            setError("");
          }}
        >
          <ArrowLeftRight size={18} />
        </button>
        <CityField label="To" cities={names} value={to} change={setTo} />
        <div className="when">
          <label>
            <CalendarDays />
            <span>
              Departure
              <strong>
                {date
                  ? new Date(date + "T00:00:00Z").toLocaleDateString("en-IN", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      timeZone: "UTC",
                    })
                  : "Select date"}
              </strong>
              <input
                type="date"
                aria-label="Departure date"
                min={today}
                name="date"
                required
                value={date}
                onClick={(e) => {
                  if (e.currentTarget.showPicker)
                    try {
                      e.currentTarget.showPicker();
                    } catch {
                      /* Native date input remains available. */
                    }
                }}
                onChange={(e) => setDate(e.target.value)}
              />
            </span>
          </label>
          <div className="quick">
            {[today, tomorrow].map((d, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={date === d}
                onClick={() => setDate(d)}
              >
                {i ? "Tomorrow" : "Today"}
              </button>
            ))}
          </div>
        </div>
        <button
          className="find"
          disabled={!date || pending}
          aria-busy={pending}
        >
          {pending ? (
            <>
              <Spinner />
              Searching…
            </>
          ) : (
            <>
              <Search size={20} />
              Find buses
            </>
          )}
        </button>
      </form>
      {error && (
        <p className="error" role="alert">
          <CircleAlert size={17} />
          {error}
        </p>
      )}
      {offline && (
        <p className="error" role="alert">
          City list unavailable.{" "}
          <button
            className="link"
            onClick={() => {
              setOffline(false);
              retry((a) => a + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
    </section>
  );
}

function Deals() {
  const [copied, setCopied] = useState("");
  const [hint, setHint] = useState("");
  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(
        () => setCopied((current) => (current === code ? "" : current)),
        2200,
      );
      setHint("");
    } catch {
      setHint("Select " + code + " under Offers at checkout.");
    }
  }
  return (
    <section id="offers" className="block">
      <div className="section-top">
        <h2>Bus ticket offers</h2>
        <span>One code per booking</span>
      </div>
      <Load<{ offers: Offer[] }> publicData path="/offers">
        {({ offers }) => (
          <div className="deals">
            {offers.map((o, i) => {
              const Icon = [TicketPercent, UsersRound, Wallet][i % 3];
              return (
                <article className="deal" key={o.code}>
                  <div className="stamp" aria-hidden="true">
                    <Icon size={50} strokeWidth={1.65} />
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
          <span>
            <Compass size={16} /> Explore by destination
          </span>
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
                        <div className="postcard" aria-hidden="true">
                          <span
                            style={
                              landmarks.includes(r.to)
                                ? {
                                    backgroundPosition:
                                      (landmarks.indexOf(r.to) % 2
                                        ? "100%"
                                        : "0%") +
                                      " " +
                                      Math.floor(landmarks.indexOf(r.to) / 2) *
                                        25 +
                                      "%",
                                  }
                                : {
                                    backgroundImage: "url(/journey.png)",
                                    backgroundSize: "cover",
                                  }
                            }
                          />
                        </div>
                        <div className="route-description">
                          <b>
                            {r.from} <ArrowRight size={15} /> {r.to}
                          </b>
                          <small>
                            {r.count} {r.count === 1 ? "bus" : "buses"} · From{" "}
                            {money(r.fare)}
                          </small>
                        </div>
                        <ArrowRight className="route-arrow" />
                      </Link>
                    ))}
                  </div>
                  {routes.length > 6 && (
                    <button className="link" onClick={() => setAll(!all)}>
                      {all
                        ? "Show fewer routes"
                        : "See all " + routes.length + " routes"}
                      <ChevronDown
                        style={{ transform: all ? "rotate(180deg)" : "" }}
                        size={17}
                      />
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
                Where to{" "}
                <em>
                  next?
                  <svg
                    viewBox="0 0 195 18"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 14Q78 -2 190 9"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                  </svg>
                </em>
              </h1>
              <p>Compare fares, choose your seat and book your bus.</p>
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
          <Wordmark />
        </Link>
        <span>Demo bookings · No real payments</span>
        <Link href="/bookings" prefetch={false}>
          My bookings
        </Link>
        <Link prefetch={false} href="/#help">
          Booking help
        </Link>
      </footer>
    </main>
  );
}
