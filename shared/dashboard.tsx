import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BusFront,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Clock3,
  Route,
  TicketCheck,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Load, money } from "./session";
import type { Area, Bus, Trip } from "./panel";

type Metrics = {
  customers: number;
  pending: number;
  buses: number;
  trips: number;
  confirmed: number;
};
export type View = "confirmed" | "pending" | "upcoming" | "today";
type Nav = (area: Area, id?: string, view?: View) => void;
const ist = 19800000;
export const localDay = (ms: number) =>
  new Date(ms + ist).toISOString().slice(0, 10);
const clock = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
});
const weekday = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  weekday: "short",
});
const date = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
});

function Metric({
  icon: Icon,
  label,
  value,
  action,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  action?: () => void;
}) {
  const content = (
    <>
      <span className="metric-icon">
        <Icon size={20} />
      </span>
      <span>{label}</span>
      <b>{value.toLocaleString("en-IN")}</b>
      {action && <ArrowUpRight className="metric-more" size={16} />}
    </>
  );
  return action ? (
    <button className="metric" onClick={action}>
      {content}
    </button>
  ) : (
    <div className="metric">{content}</div>
  );
}
export function Dashboard({
  admin,
  navigate,
}: {
  admin: boolean;
  navigate: Nav;
}) {
  const prefix = admin ? "/admin" : "/operator";
  return (
    <Load<{ trips: Trip[] }> path={prefix + "/trips"}>
      {({ trips }) => (
        <>
          {admin ? (
            <Load<Metrics> path="/admin/overview">
              {(metrics) => (
                <div className="metrics">
                  <Metric
                    icon={UsersRound}
                    label="Customers"
                    value={metrics.customers}
                  />
                  <Metric
                    icon={TicketCheck}
                    label="Confirmed bookings"
                    value={metrics.confirmed}
                    action={() => navigate("Bookings", "", "confirmed")}
                  />
                  <Metric
                    icon={BusFront}
                    label="Fleet size"
                    value={metrics.buses}
                    action={() => navigate("Fleet")}
                  />
                  <Metric
                    icon={Route}
                    label="Upcoming trips"
                    value={metrics.trips}
                    action={() => navigate("Trips", "", "upcoming")}
                  />
                  <Metric
                    icon={ClipboardList}
                    label="Pending reviews"
                    value={metrics.pending}
                    action={() => navigate("Operators", "", "pending")}
                  />
                </div>
              )}
            </Load>
          ) : (
            <Load<{ buses: Bus[] }> path="/operator/buses">
              {({ buses }) => {
                const scheduled = trips.filter(
                  (t) =>
                    t.status === "SCHEDULED" &&
                    Date.parse(t.departureAt) > Date.now(),
                );
                return (
                  <>
                    <div className="metrics operator-metrics">
                      <Metric
                        icon={BusFront}
                        label="Fleet size"
                        value={buses.length}
                        action={() => navigate("Fleet")}
                      />
                      <Metric
                        icon={CalendarDays}
                        label="Today's departures"
                        value={
                          scheduled.filter(
                            (t) =>
                              localDay(Date.parse(t.departureAt)) ===
                              localDay(Date.now()),
                          ).length
                        }
                        action={() => navigate("Trips", "", "today")}
                      />
                      <Metric
                        icon={Route}
                        label="Upcoming trips"
                        value={scheduled.length}
                        action={() => navigate("Trips", "", "upcoming")}
                      />
                      <Metric
                        icon={UsersRound}
                        label="Seats in fleet"
                        value={buses.reduce((n, b) => n + b._count.seats, 0)}
                      />
                    </div>
                    {!buses.length && (
                      <div className="first-step">
                        <BusFront />
                        <div>
                          <h3>Start with your first bus</h3>
                          <p>
                            Add a vehicle and its seat layout before scheduling
                            a trip.
                          </p>
                        </div>
                        <button
                          className="primary"
                          onClick={() => navigate("Fleet")}
                        >
                          Open fleet <ArrowRight size={16} />
                        </button>
                      </div>
                    )}
                  </>
                );
              }}
            </Load>
          )}
          <Departures trips={trips} navigate={navigate} />
        </>
      )}
    </Load>
  );
}

function Departures({ trips, navigate }: { trips: Trip[]; navigate: Nav }) {
  const [selected, select] = useState<number | null>(null);
  const now = Date.now();
  const future = trips
    .filter((t) => t.status === "SCHEDULED" && Date.parse(t.departureAt) > now)
    .sort((a, b) => Date.parse(a.departureAt) - Date.parse(b.departureAt));
  const days = Array.from({ length: 7 }, (_, i) => {
    const ts = now + i * 86400000;
    return {
      ts,
      label: weekday.format(ts),
      trips: future.filter(
        (t) => localDay(Date.parse(t.departureAt)) === localDay(ts),
      ),
    };
  });
  const max = Math.max(1, ...days.map((d) => d.trips.length));
  const list = selected === null ? future : days[selected].trips;
  const pairs = new Map<string, number>();
  for (const t of future) {
    const name = t.fromCity.name + " → " + t.toCity.name;
    pairs.set(name, (pairs.get(name) ?? 0) + 1);
  }
  const routes = [...pairs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  return (
    <>
      <div className="board-pair">
        <section className="surface">
          <div className="row-head">
            <h2>Departure schedule</h2>
            <span className="date-stamp">
              <CalendarDays size={14} />
              {date.format(days[0].ts)} – {date.format(days[6].ts)}
            </span>
          </div>
          <p className="micro">Select a day to filter upcoming trips</p>
          <div className="chart">
            {days.map(({ ts, label, trips }, i) => (
              <button
                key={localDay(ts)}
                aria-label={
                  date.format(ts) + ", " + trips.length + " upcoming trips"
                }
                aria-pressed={selected === i}
                onClick={() => select(selected === i ? null : i)}
              >
                <span className="bar-space">
                  <span
                    className="bar"
                    style={{
                      height: Math.max(1, (100 * trips.length) / max) + "%",
                      animationDelay: i * 45 + "ms",
                    }}
                  >
                    <b>{trips.length}</b>
                  </span>
                </span>
                <span>{i ? label : "Today"}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="surface route-ranking">
          <div className="row-head">
            <h2>Top routes</h2>
            <Route size={18} />
          </div>
          <p className="micro">By upcoming departures</p>
          {routes.length ? (
            routes.map(([name, n]) => (
              <div key={name}>
                <p>
                  <span>{name}</span>
                  <b>{n}</b>
                </p>
                <div className="gauge">
                  <span style={{ width: (n / routes[0][1]) * 100 + "%" }} />
                </div>
              </div>
            ))
          ) : (
            <p className="no-data">Scheduled routes will appear here.</p>
          )}
        </section>
      </div>
      <section className="surface next-list">
        <div className="row-head">
          <h2>
            {selected === null
              ? "Next departures"
              : "Departures · " + date.format(days[selected].ts)}
          </h2>
          <button
            className="link"
            onClick={() =>
              selected === null ? navigate("Trips") : select(null)
            }
          >
            {selected === null ? "All trips" : "Clear day"}{" "}
            <ArrowRight size={16} />
          </button>
        </div>
        {list.slice(0, 5).map((t) => (
          <button
            className="next-trip"
            key={t.id}
            onClick={() => navigate("Trips", t.id)}
          >
            <span className="clock-icon">
              <Clock3 size={17} />
            </span>
            <span>
              <b>{clock.format(new Date(t.departureAt))}</b>
              <small>{date.format(new Date(t.departureAt))} · IST</small>
            </span>
            <span>
              <b>
                {t.fromCity.name} → {t.toCity.name}
              </b>
              <small>
                {t.bus.operator.name} · {t.bus.registrationNo}
              </small>
            </span>
            <b>{money(t.baseFare)}</b>
            <ChevronRight size={18} />
          </button>
        ))}
        {!list.length && (
          <p className="no-data">
            No upcoming departures {selected === null ? "yet" : "on this day"}.
          </p>
        )}
      </section>
    </>
  );
}
