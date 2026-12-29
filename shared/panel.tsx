import { useState, type ReactNode } from "react";
import {
  BusFront,
  Building2,
  LayoutDashboard,
  LogOut,
  Route,
  TicketCheck,
} from "lucide-react";
import {
  Access,
  dateTime,
  Load,
  message,
  money,
  SessionProvider,
  useSession,
} from "./session";
import { BookingList, Ticket, type Passenger } from "./ticket";

type City = { id: string; name: string };
type Operator = City & { status: string; email: string };
type Bus = {
  id: string;
  registrationNo: string;
  model: string;
  operator: { name: string };
  _count: { seats: number };
  isAc: boolean;
  isSleeper: boolean;
};
type Trip = {
  id: string;
  bus: Bus;
  departureAt: string;
  arrivalAt: string;
  fromCity: City;
  toCity: City;
  baseFare: number;
  status: string;
};
type PanelRole = "ADMIN" | "OPERATOR";
const areas = {
  Overview: LayoutDashboard,
  Operators: Building2,
  Fleet: BusFront,
  Trips: Route,
  Bookings: TicketCheck,
};
type Area = keyof typeof areas;
export function Panel({ role, base }: { role: PanelRole; base: string }) {
  return (
    <SessionProvider base={base}>
      <div className="shell">
        <Workspace role={role} />
      </div>
    </SessionProvider>
  );
}

function Workspace({ role }: { role: PanelRole }) {
  const { user, signOut } = useSession();
  const admin = role === "ADMIN";
  const [area, setArea] = useState<Area>(admin ? "Overview" : "Fleet");
  const [detail, setDetail] = useState("");
  const prefix = admin ? "/admin" : "/operator";
  const allowed =
    user?.role === role && (admin || user.operator?.status === "APPROVED");
  function navigate(page: Area) {
    setArea(page);
    setDetail("");
  }
  return (
    <>
      <aside>
        <div className="logo">
          <BusFront />
          BusEase
        </div>
        <span className="kicker">{role} DESK</span>
        {allowed && (
          <>
            <nav>
              {(Object.keys(areas) as Area[])
                .filter((key) => admin || key === "Fleet" || key === "Trips")
                .map((key) => {
                  const Icon = areas[key];
                  return (
                    <button
                      key={key}
                      className={area === key ? "active" : ""}
                      onClick={() => navigate(key)}
                    >
                      <Icon size={18} />
                      {key}
                    </button>
                  );
                })}
            </nav>
            <div className="identity">
              <strong>{user.operator?.name ?? user.name}</strong>
              <small>{user.email}</small>
              <button onClick={signOut}>
                <LogOut size={16} />
                Sign out
              </button>
            </div>
          </>
        )}
      </aside>
      <main>
        {!allowed && (
          <div className="intro">
            <span className="kicker">BusEase · Your Journey, Made Easy.</span>
            <h1>{admin ? "Administration" : "Operator workspace"}</h1>
          </div>
        )}
        <Access role={role}>
          <header>
            <span className="kicker">
              {admin ? "Platform administration" : "Trip operations"}
            </span>
            <h1>
              {detail
                ? area === "Trips"
                  ? "Passenger manifest"
                  : "Booking details"
                : area}
            </h1>
            {detail && (
              <button className="link" onClick={() => setDetail("")}>
                ← Back to {area.toLowerCase()}
              </button>
            )}
          </header>
          {area === "Overview" && (
            <Load<Record<string, number>> path="/admin/overview">
              {(metrics, reload) => (
                <>
                  <div className="banner">
                    <div>
                      <h2>Service overview</h2>
                      <p>Review operator applications and upcoming journeys.</p>
                    </div>
                    <button className="primary" onClick={reload}>
                      Refresh
                    </button>
                  </div>
                  <div className="metrics">
                    {(
                      [
                        "customers",
                        "pending",
                        "buses",
                        "trips",
                        "confirmed",
                      ] as const
                    ).map((key, i) => (
                      <div className="box" key={key}>
                        <span>
                          {
                            [
                              "Customers",
                              "Pending applications",
                              "Buses",
                              "Upcoming trips",
                              "Confirmed bookings",
                            ][i]
                          }
                        </span>
                        <b>{metrics[key]}</b>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </Load>
          )}
          {area === "Operators" && <Operators />}
          {area === "Fleet" && <Fleet prefix={prefix} />}
          {area === "Trips" &&
            (detail ? (
              <Manifest path={prefix + "/trips/" + detail + "/manifest"} />
            ) : (
              <Trips prefix={prefix} open={setDetail} />
            ))}
          {area === "Bookings" &&
            (detail ? (
              <Ticket id={detail} />
            ) : (
              <BookingList open={setDetail} />
            ))}
        </Access>
      </main>
    </>
  );
}

function Action({
  path,
  body,
  label,
  done,
  prompt,
}: {
  path: string;
  body: object;
  label: string;
  done: () => void;
  prompt?: string;
}) {
  const { api } = useSession();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (prompt && !window.confirm(prompt)) return;
    setBusy(true);
    try {
      await api(path, body);
      done();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }
  return (
    <span>
      <button
        disabled={busy}
        onClick={submit}
        className={label === "Approve" ? "primary" : "link"}
      >
        {label}
      </button>
      {error && (
        <span className="notice" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

function Operators() {
  return (
    <Load<{ operators: Operator[] }> path="/admin/operators">
      {({ operators }, reload) =>
        operators.length ? (
          operators.map((o) => (
            <div className="box line" key={o.id}>
              <div>
                <h3>{o.name}</h3>
                <small>{o.email}</small>
              </div>
              <span className="kicker">{o.status}</span>
              {o.status === "PENDING" && (
                <div>
                  <Action
                    label="Approve"
                    path={"/admin/operators/" + o.id + "/status"}
                    body={{ status: "APPROVED" }}
                    done={reload}
                  />
                  <Action
                    label="Reject"
                    path={"/admin/operators/" + o.id + "/status"}
                    body={{ status: "REJECTED" }}
                    prompt="Reject this application?"
                    done={reload}
                  />
                </div>
              )}
            </div>
          ))
        ) : (
          <p>No applications yet.</p>
        )
      }
    </Load>
  );
}

function Editor({
  path,
  label,
  done,
  convert,
  children,
}: {
  path: string;
  label: string;
  done: () => void;
  convert: (f: Record<string, string>) => object;
  children: ReactNode;
}) {
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(
        new FormData(e.currentTarget),
      ) as Record<string, string>;
      await api(path, convert(fields));
      done();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <details className="box">
      <summary>{label}</summary>
      <form onSubmit={submit} className="editor">
        {children}
        <button className="primary" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}
function Fleet({ prefix }: { prefix: string }) {
  const path = prefix + "/buses";
  return (
    <Load<{ buses: Bus[] }> path={path}>
      {({ buses }, reload) => (
        <>
          <Editor
            label="Add bus"
            path={path}
            done={reload}
            convert={(f) => ({
              ...f,
              rows: Number(f.rows),
              isAc: !!f.isAc,
              isSleeper: !!f.isSleeper,
            })}
          >
            {prefix === "/admin" && (
              <Load<{ operators: Operator[] }> path="/admin/operators">
                {({ operators }) => (
                  <label>
                    Operator
                    <select name="operatorId" required>
                      <option value="">Choose an operator</option>
                      {operators
                        .filter((o) => o.status === "APPROVED")
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </Load>
            )}
            <label>
              Registration number
              <input
                name="registrationNo"
                required
                placeholder="KA-05-BE-2602"
              />
            </label>
            <label>
              Bus model
              <input name="model" required />
            </label>
            <label>
              Rows · 3 seats per row (2 + 1)
              <input
                name="rows"
                type="number"
                min="1"
                max="20"
                defaultValue="8"
                required
              />
            </label>
            <div className="checks">
              <label>
                <input name="isAc" type="checkbox" defaultChecked /> AC
              </label>
              <label>
                <input type="checkbox" name="isSleeper" /> Sleeper
              </label>
            </div>
          </Editor>
          {buses.length ? (
            buses.map((bus) => (
              <div className="box line" key={bus.id}>
                <div>
                  <h3>
                    {bus.registrationNo} · {bus.model}
                  </h3>
                  <small>{bus.operator.name}</small>
                </div>
                <span>
                  {bus.isAc ? "AC" : "Non-AC"} ·{" "}
                  {bus.isSleeper ? "Sleeper" : "Seater"}
                </span>
                <b>{bus._count.seats} seats</b>
              </div>
            ))
          ) : (
            <p>Add a bus to start scheduling trips.</p>
          )}
        </>
      )}
    </Load>
  );
}

function Trips({
  prefix,
  open,
}: {
  prefix: string;
  open: (id: string) => void;
}) {
  const path = prefix + "/trips";
  return (
    <Load<{ trips: Trip[] }> path={path}>
      {({ trips }, reload) => (
        <>
          <Load<{ buses: Bus[] }> path={prefix + "/buses"}>
            {({ buses }) =>
              buses.length ? (
                <Load<{ cities: City[] }> path="/cities">
                  {({ cities }) => (
                    <Editor
                      label="Schedule trip"
                      path={path}
                      done={reload}
                      convert={(f) => ({
                        ...f,
                        baseFare: Number(f.baseFare),
                        departureAt: f.departureAt + ":00+05:30",
                        arrivalAt: f.arrivalAt + ":00+05:30",
                      })}
                    >
                      <label>
                        Bus
                        <select required name="busId">
                          {buses.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.registrationNo} · {b.operator.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {["from", "to"].map((key) => (
                        <label key={key}>
                          {key === "from"
                            ? "Departure city"
                            : "Destination city"}
                          <select name={key + "CityId"} required>
                            <option value="">Select city</option>
                            {cities.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                      <label>
                        Departure (IST)
                        <input
                          name="departureAt"
                          type="datetime-local"
                          required
                        />
                      </label>
                      <label>
                        Arrival (IST)
                        <input
                          name="arrivalAt"
                          type="datetime-local"
                          required
                        />
                      </label>
                      <label>
                        Fare per seat (₹)
                        <input
                          name="baseFare"
                          type="number"
                          min="1"
                          max="100000"
                          required
                        />
                      </label>
                    </Editor>
                  )}
                </Load>
              ) : (
                <p>Add a bus in Fleet before scheduling a trip.</p>
              )
            }
          </Load>
          <TripDirectory
            trips={trips}
            path={path}
            reload={reload}
            open={open}
          />
        </>
      )}
    </Load>
  );
}

function TripDirectory({
  trips,
  path,
  reload,
  open,
}: {
  trips: Trip[];
  path: string;
  reload: () => void;
  open: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");
  const [limit, setLimit] = useState(12);
  const filtered = trips.filter((t) => {
    const words = [
      t.fromCity.name,
      t.toCity.name,
      t.bus.operator.name,
      t.bus.registrationNo,
      t.status,
    ]
      .join(" ")
      .toLowerCase();
    const day = new Date(Date.parse(t.departureAt) + 19800000)
      .toISOString()
      .slice(0, 10);
    return (
      (!date || day === date) &&
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((word) => words.includes(word))
    );
  });
  return (
    <>
      <div className="editor">
        <label>
          Search trips
          <input
            type="search"
            placeholder="Route, operator or bus"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(12);
            }}
          />
        </label>
        <label>
          Travel date (IST)
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setLimit(12);
            }}
          />
        </label>
      </div>
      <div className="line">
        <small>
          {filtered.length} of {trips.length} trips
        </small>
        <button
          className="link"
          onClick={() => {
            setDate("");
            setQuery("");
            setLimit(12);
          }}
        >
          Clear filters
        </button>
      </div>
      {filtered.length ? (
        filtered.slice(0, limit).map((t) => (
          <article key={t.id} className="box">
            <div className="line">
              <h3>
                {t.fromCity.name} → {t.toCity.name}
              </h3>
              <span className="kicker">{t.status}</span>
            </div>
            <p>
              {dateTime(t.departureAt)} → {dateTime(t.arrivalAt)}
            </p>
            <div className="line">
              <small>
                {t.bus.registrationNo} · {t.bus.operator.name} ·{" "}
                {money(t.baseFare)}
              </small>
              <div>
                <button className="primary" onClick={() => open(t.id)}>
                  View manifest
                </button>
                {t.status === "SCHEDULED" &&
                  Date.parse(t.departureAt) > Date.now() && (
                    <Action
                      path={path + "/" + t.id + "/cancel"}
                      body={{}}
                      label="Cancel trip"
                      prompt="Cancel this trip, release holds and issue full demo refunds for every confirmed booking?"
                      done={reload}
                    />
                  )}
              </div>
            </div>
          </article>
        ))
      ) : (
        <p>{trips.length ? "No matching trips." : "No trips scheduled."}</p>
      )}
      {filtered.length > limit && (
        <button className="primary" onClick={() => setLimit((n) => n + 12)}>
          Show more trips
        </button>
      )}
    </>
  );
}

function Manifest({ path }: { path: string }) {
  return (
    <Load<{ passengers: Passenger[] }> path={path}>
      {({ passengers }, reload) => (
        <>
          <div className="line">
            <p>
              {passengers.length} confirmed booking(s) · Lead passenger per
              booking
            </p>
            <button className="link" onClick={reload}>
              Refresh
            </button>
          </div>
          {passengers.map((p) => (
            <div className="box line" key={p.pnr}>
              <div>
                <h3>{p.passengerData.name}</h3>
                {p.passengerData.board && p.passengerData.drop && (
                  <p>
                    {p.passengerData.board.name} → {p.passengerData.drop.name}
                  </p>
                )}
                <small>
                  {p.passengerData.phone} · {p.passengerData.email}
                </small>
              </div>
              <b>Seats {p.seatLabels.join(", ")}</b>
              <span>PNR {p.pnr}</span>
            </div>
          ))}
        </>
      )}
    </Load>
  );
}
