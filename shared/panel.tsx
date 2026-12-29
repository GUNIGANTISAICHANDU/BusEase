import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BusFront,
  Building2,
  LayoutDashboard,
  LogOut,
  Route,
  TicketCheck,
  ArrowLeft,
  CalendarDays,
  CircleCheck,
  CopyPlus,
  LockKeyhole as LockIcon,
  ChevronRight,
  Clock3,
  FileText,
  Filter,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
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

import { Dashboard, localDay, type View } from "./dashboard";
import { Pending, Spinner, Wordmark } from "./identity";

type City = { id: string; name: string };
type Operator = City & { status: string; email: string };
export type Bus = {
  id: string;
  registrationNo: string;
  model: string;
  operator: { name: string };
  _count: { seats: number };
  isAc: boolean;
  isSleeper: boolean;
};
export type Trip = {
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
export type Area = keyof typeof areas;
export function Panel({ role, base }: { role: PanelRole; base: string }) {
  return (
    <SessionProvider base={base} portal={role}>
      <PanelGate role={role} />
    </SessionProvider>
  );
}

function PanelGate({ role }: { role: PanelRole }) {
  const { user, loading } = useSession();
  const admin = role === "ADMIN";
  if (loading)
    return (
      <div className="desk-loading">
        <Wordmark />
        <Pending layout="session" label="Opening your workspace…" />
      </div>
    );
  if (user?.role === role && (admin || user.operator?.status === "APPROVED"))
    return <Workspace key={user.id} role={role} />;
  return (
    <main className="entry">
      <div className="entry-art" aria-hidden="true">
        <Wordmark />
        <div className="art-caption">
          <span>01</span>
          <i />
          Western Ghats, India
        </div>
      </div>
      <section className="entry-form">
        <div className="entry-brand">
          <Wordmark />
        </div>
        <div className="entry-inner">
          <span className="access-mark">
            {admin ? <ShieldCheck /> : <BusFront />}
          </span>
          <Access role={role}>{null}</Access>
        </div>
        <div className="entry-note">
          <LockIcon /> {admin ? "Administrator" : "Operator"} portal ·
          Independent session
        </div>
      </section>
    </main>
  );
}
const deskDate = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const captions: Record<Area, string> = {
  Overview: "Service overview",
  Operators: "Review applications and check approval status.",
  Fleet: "Manage vehicles, amenities and seat layouts.",
  Trips: "Schedule departures and check passenger lists.",
  Bookings: "Find tickets, holds and refunds.",
};
const Announce = createContext<(text: string) => void>(() => {});
function Workspace({ role }: { role: PanelRole }) {
  const { user, signOut } = useSession();
  const admin = role === "ADMIN",
    prefix = admin ? "/admin" : "/operator";
  const available = (Object.keys(areas) as Area[]).filter(
    (a) => admin || a === "Overview" || a === "Fleet" || a === "Trips",
  );
  const [hash, setHash] = useState(window.location.hash);
  const [version, setVersion] = useState(0);
  const [logout, setLogout] = useState(false);
  const [notice, setNotice] = useState<{ text: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 3800);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [route, preset] = hash.slice(1).split("?");
  const [key, rawId] = route.split("/");
  const view = (["confirmed", "pending", "today", "upcoming"] as const).find(
    (v) => preset === "view=" + v,
  );
  const area = available.find((a) => a.toLowerCase() === key) ?? "Overview";
  const detail =
    (area === "Trips" || area === "Bookings") &&
    rawId &&
    /^[a-zA-Z0-9_-]+$/.test(rawId)
      ? rawId
      : "";
  const title = detail
    ? area === "Trips"
      ? "Passenger manifest"
      : "Booking details"
    : area;
  const name = user?.operator?.name ?? user?.name ?? "";
  useEffect(() => {
    const update = () => {
      setHash(window.location.hash);
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    document.title = title + " · BusEase " + (admin ? "Admin" : "Operator");
  }, [title, admin]);
  function navigate(next: Area, id = "", filter?: View) {
    const target =
      "#" +
      next.toLowerCase() +
      (id ? "/" + id : "") +
      (filter ? "?view=" + filter : "");
    if (target === hash) setVersion((v) => v + 1);
    else window.location.hash = target;
  }
  return (
    <div
      className="shell"
      onClickCapture={notice ? () => setNotice(undefined) : undefined}
      onKeyDownCapture={notice ? () => setNotice(undefined) : undefined}
    >
      <aside className="rail">
        <button
          className="home-brand"
          onClick={() => navigate("Overview")}
          aria-label="BusEase home"
        >
          <Wordmark />
        </button>
        <div className="desk-label">
          {admin ? "Admin desk" : "Operator desk"}
        </div>
        <nav aria-label="Workspace">
          {available.map((key) => {
            const Icon = areas[key];
            return (
              <button
                key={key}
                aria-current={area === key ? "page" : undefined}
                onClick={() => navigate(key)}
              >
                <Icon size={19} />
                {key}
              </button>
            );
          })}
        </nav>
        <div className="identity">
          <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>
          <span>
            <strong>{name}</strong>
            <small>{user?.email}</small>
          </span>
          <button
            title="Sign out"
            aria-label="Sign out"
            disabled={logout}
            onClick={async () => {
              setLogout(true);
              await signOut();
              setLogout(false);
            }}
          >
            {logout ? <Spinner /> : <LogOut size={18} />}
          </button>
        </div>
      </aside>
      <main className="desk">
        <header className="panel-bar">
          <span>
            {admin ? "Administration" : "Operator workspace"}
            <ChevronRight size={15} />
            <b>{area}</b>
          </span>
          <span>
            <CalendarDays size={16} />
            {deskDate.format(Date.now())}
          </span>
        </header>
        <div className="desk-body">
          {detail && (
            <button
              className="link back-detail"
              onClick={() => navigate(area, "", view)}
            >
              <ArrowLeft size={15} />
              Back to {area.toLowerCase()}
            </button>
          )}
          <div className="desk-title">
            <div>
              <h1>{title}</h1>
              {!detail && (
                <p>
                  {captions[area]}
                  {area === "Overview" && " · Indian Standard Time"}
                </p>
              )}
            </div>
            <button
              className="refresh"
              title="Refresh data"
              aria-label="Refresh"
              onClick={() => setVersion((v) => v + 1)}
            >
              <RefreshCw size={16} />
              <span>Refresh</span>
            </button>
          </div>
          <div role="status" className="desk-feedback">
            {notice && (
              <span>
                <CircleCheck size={18} />
                {notice.text}
              </span>
            )}
          </div>
          <Announce.Provider value={(text) => setNotice({ text })}>
            <div className="desk-view" key={hash + ":" + version}>
              {area === "Overview" && (
                <Dashboard admin={admin} navigate={navigate} />
              )}
              {area === "Operators" && admin && (
                <Operators pendingOnly={view === "pending"} />
              )}
              {area === "Fleet" && <Fleet prefix={prefix} />}
              {area === "Trips" &&
                (detail ? (
                  <Manifest path={prefix + "/trips/" + detail + "/manifest"} />
                ) : (
                  <Trips
                    showAll={() => navigate("Trips")}
                    prefix={prefix}
                    view={view}
                    open={(id) => navigate("Trips", id, view)}
                  />
                ))}
              {area === "Bookings" &&
                admin &&
                (detail ? (
                  <Ticket id={detail} />
                ) : (
                  <BookingList
                    confirmedOnly={view === "confirmed"}
                    open={(id) => navigate("Bookings", id, view)}
                  />
                ))}
            </div>
          </Announce.Provider>
        </div>
      </main>
    </div>
  );
}

function SearchBox({
  placeholder,
  value,
  change,
}: {
  placeholder: string;
  value: string;
  change: (query: string) => void;
}) {
  return (
    <div className="input-with-icon">
      <Search />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </div>
  );
}
function Blank({ children }: { children: ReactNode }) {
  return (
    <div className="blank">
      <FileText size={26} />
      <p>{children}</p>
    </div>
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
  const dialog = useRef<HTMLDialogElement>(null);
  const announce = useContext(Announce);
  async function submit() {
    dialog.current?.close();
    setError("");
    setBusy(true);
    try {
      await api(path, body);
      announce(
        label === "Approve"
          ? "Application approved"
          : label === "Reject"
            ? "Application rejected"
            : "Trip cancelled",
      );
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
        onClick={prompt ? () => dialog.current?.showModal() : submit}
        className={label === "Approve" ? "primary" : "link warning"}
      >
        {busy ? <Spinner /> : label}
      </button>
      {prompt && (
        <dialog ref={dialog} className="confirm-dialog" aria-label={label}>
          <h2>{label}?</h2>
          <p>{prompt}</p>
          <button
            autoFocus
            className="link"
            onClick={() => dialog.current?.close()}
          >
            Go back
          </button>
          <button className="primary danger" onClick={submit}>
            {label}
          </button>
        </dialog>
      )}
      {error && (
        <span className="notice" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

function Operators({ pendingOnly }: { pendingOnly: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(pendingOnly ? "PENDING" : "");
  return (
    <Load<{ operators: Operator[] }> path="/admin/operators">
      {({ operators }, reload) => {
        const shown = operators
          .filter(
            (o) =>
              (!status || o.status === status) &&
              (o.name + " " + o.email)
                .toLowerCase()
                .includes(query.trim().toLowerCase()),
          )
          .sort(
            (a, b) =>
              Number(b.status === "PENDING") - Number(a.status === "PENDING"),
          );
        return (
          <section className="surface directory">
            <div className="tools">
              <SearchBox
                placeholder="Search company or email"
                value={query}
                change={setQuery}
              />
              <select
                value={status}
                aria-label="Review status"
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">All statuses</option>
                {["PENDING", "APPROVED", "REJECTED"].map((k) => (
                  <option key={k} value={k}>
                    {k[0] + k.slice(1).toLowerCase()} (
                    {operators.filter((o) => o.status === k).length})
                  </option>
                ))}
              </select>
            </div>
            <div className="count">
              {shown.length} of {operators.length} operators
            </div>
            {shown.length ? (
              shown.map((o) => (
                <div className="directory-row" key={o.id}>
                  <span className="avatar">{o.name[0]}</span>
                  <div>
                    <h3>{o.name}</h3>
                    <small>{o.email}</small>
                  </div>
                  <span className={"status " + o.status}>{o.status}</span>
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
                        prompt={"Reject the application from " + o.name + "?"}
                        done={reload}
                      />
                    </div>
                  )}
                </div>
              ))
            ) : (
              <Blank>
                {operators.length
                  ? "No operators match these filters."
                  : "No applications yet."}
              </Blank>
            )}
          </section>
        );
      }}
    </Load>
  );
}

function Editor({
  onDiscard,
  path,
  label,
  done,
  convert,
  children,
}: {
  path: string;
  label: string;
  done: () => void;
  onDiscard?: () => void;
  convert: (f: Record<string, string>) => object;
  children: ReactNode;
}) {
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const announce = useContext(Announce);
  const form = useRef<HTMLDetailsElement>(null);
  const copying = !!onDiscard;
  useEffect(() => {
    if (!copying) return;
    form.current?.scrollIntoView({ block: "center" });
    form.current
      ?.querySelector<HTMLInputElement>("[name=departureAt]")
      ?.focus({ preventScroll: true });
  }, [copying]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(
        new FormData(e.currentTarget),
      ) as Record<string, string>;
      await api(path, convert(fields));
      announce(label === "Add bus" ? "Bus added to fleet" : "Trip scheduled");
      done();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <details
      className="editor-shell"
      ref={form}
      open={copying}
      onToggle={(e) => {
        if (!e.currentTarget.open && !busy) onDiscard?.();
      }}
    >
      <summary>
        <Plus size={17} />
        {label}
      </summary>
      {copying && (
        <p className="copy-note">
          We’ve suggested the next free date at the same departure time. Check
          the times and fare before saving.
        </p>
      )}
      <form onSubmit={submit} className="editor">
        {children}
        <button className="primary" disabled={busy}>
          {busy ? (
            <>
              <Spinner /> Saving…
            </>
          ) : (
            "Save"
          )}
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
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [limit, setLimit] = useState(12);
  const [rows, setRows] = useState(8);
  return (
    <Load<{ buses: Bus[] }> path={path}>
      {({ buses }, reload) => {
        const shown = buses.filter(
          (b) =>
            (!type ||
              (type === "Sleeper"
                ? b.isSleeper
                : type === "Seater"
                  ? !b.isSleeper
                  : type === "AC"
                    ? b.isAc
                    : !b.isAc)) &&
            [b.registrationNo, b.model, b.operator.name]
              .join(" ")
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        );
        return (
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
                  defaultValue={rows}
                  onChange={(e) => setRows(Number(e.target.value))}
                  required
                />
              </label>
              <div className="checks">
                <strong>
                  {rows >= 1 && rows <= 20 ? rows * 3 : "—"} seats
                </strong>
                <label>
                  <input name="isAc" type="checkbox" defaultChecked /> AC
                </label>
                <label>
                  <input type="checkbox" name="isSleeper" /> Sleeper
                </label>
              </div>
            </Editor>
            <section className="surface directory">
              <div className="tools">
                <SearchBox
                  placeholder="Search bus, model or operator"
                  value={query}
                  change={(q) => {
                    setQuery(q);
                    setLimit(12);
                  }}
                />
                <select
                  value={type}
                  aria-label="Bus category"
                  onChange={(e) => {
                    setType(e.target.value);
                    setLimit(12);
                  }}
                >
                  <option value="">All bus types</option>
                  {["AC", "Non-AC", "Sleeper", "Seater"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </div>
              <div className="count">
                {shown.length} of {buses.length} buses ·{" "}
                {shown.reduce((n, b) => n + b._count.seats, 0)} seats
              </div>
              {shown.length ? (
                shown.slice(0, limit).map((bus) => (
                  <div className="directory-row" key={bus.id}>
                    <span className="avatar">
                      <BusFront size={20} />
                    </span>
                    <div>
                      <h3>{bus.registrationNo}</h3>
                      <small>
                        {bus.model} · {bus.operator.name}
                      </small>
                    </div>
                    <span className="status">
                      {bus.isAc ? "AC" : "Non-AC"} ·{" "}
                      {bus.isSleeper ? "Sleeper" : "Seater"}
                    </span>
                    <strong>{bus._count.seats} seats</strong>
                  </div>
                ))
              ) : (
                <Blank>
                  {buses.length
                    ? "No vehicles match these filters."
                    : "Use Add bus to register your first vehicle."}
                </Blank>
              )}
              {limit < shown.length && (
                <button
                  className="link more"
                  onClick={() => setLimit((n) => n + 12)}
                >
                  Show more buses
                </button>
              )}
            </section>
          </>
        );
      }}
    </Load>
  );
}

// Keep the departure time in IST and skip conflicting days for this bus.
// The API checks availability again when the operator saves the draft.
function nextRun(source: Trip, trips: Trip[]) {
  const day = 86400000;
  const start = Date.parse(source.departureAt);
  const duration = Date.parse(source.arrivalAt) - start;
  let next =
    start + day * Math.max(1, Math.floor((Date.now() - start) / day) + 1);
  const schedule = trips
    .filter((t) => t.bus.id === source.bus.id && t.status === "SCHEDULED")
    .sort((a, b) => Date.parse(a.departureAt) - Date.parse(b.departureAt));
  for (const t of schedule) {
    if (Date.parse(t.departureAt) >= next + duration) break;
    const end = Date.parse(t.arrivalAt);
    if (end > next) next += Math.ceil((end - next) / day) * day;
  }
  const inputTime = (ms: number) =>
    new Date(ms + 19800000).toISOString().slice(0, 16);
  return {
    source,
    departure: inputTime(next),
    arrival: inputTime(next + duration),
  };
}

function Trips({
  view,
  prefix,
  open,
  showAll,
}: {
  showAll: () => void;
  view?: View;
  prefix: string;
  open: (id: string) => void;
}) {
  const path = prefix + "/trips";
  const [draft, setDraft] = useState<ReturnType<typeof nextRun>>();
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
                      key={draft?.source.id ?? "new"}
                      label={draft ? "Review new trip" : "Schedule trip"}
                      path={path}
                      onDiscard={draft ? () => setDraft(undefined) : undefined}
                      done={showAll}
                      convert={(f) => ({
                        ...f,
                        baseFare: Number(f.baseFare),
                        departureAt: f.departureAt + ":00+05:30",
                        arrivalAt: f.arrivalAt + ":00+05:30",
                      })}
                    >
                      <label>
                        Bus
                        <select
                          required
                          name="busId"
                          defaultValue={draft?.source.bus.id}
                        >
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
                          <select
                            name={key + "CityId"}
                            required
                            defaultValue={
                              key === "from"
                                ? draft?.source.fromCity.id
                                : draft?.source.toCity.id
                            }
                          >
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
                          defaultValue={draft?.departure}
                          type="datetime-local"
                          required
                        />
                      </label>
                      <label>
                        Arrival (IST)
                        <input
                          name="arrivalAt"
                          defaultValue={draft?.arrival}
                          type="datetime-local"
                          required
                        />
                      </label>
                      <label>
                        Fare per seat (₹)
                        <input
                          name="baseFare"
                          defaultValue={draft?.source.baseFare}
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
            showAll={showAll}
            repeat={(source) => setDraft(nextRun(source, trips))}
            view={view}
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
  showAll,
  repeat,
  view,
  trips,
  path,
  reload,
  open,
}: {
  view?: View;
  showAll: () => void;
  repeat: (trip: Trip) => void;
  trips: Trip[];
  path: string;
  reload: () => void;
  open: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [date, setDate] = useState(
    view === "today" ? localDay(Date.now()) : "",
  );
  const [status, setStatus] = useState(
    view === "today" || view === "upcoming" ? "upcoming" : "",
  );
  const [sort, setSort] = useState("soon");
  const now = Date.now();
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
    const day = localDay(Date.parse(t.departureAt));
    if (
      status === "upcoming" &&
      (t.status !== "SCHEDULED" || Date.parse(t.departureAt) <= now)
    )
      return false;
    if (
      status === "past" &&
      (t.status !== "SCHEDULED" || Date.parse(t.departureAt) > now)
    )
      return false;
    if (status === "cancelled" && t.status !== "CANCELLED") return false;
    return (
      (!date || day === date) &&
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((word) => words.includes(word))
    );
  });
  filtered.sort((a, b) => {
    const order = Date.parse(a.departureAt) - Date.parse(b.departureAt);
    if (sort === "latest") return -order;
    if (sort === "fare") return a.baseFare - b.baseFare;
    const active = (t: Trip) =>
      t.status === "SCHEDULED" && Date.parse(t.departureAt) > now;
    return active(a) === active(b)
      ? active(a)
        ? order
        : -order
      : active(a)
        ? -1
        : 1;
  });
  return (
    <section className="surface directory trip-directory">
      <div className="tools">
        <SearchBox
          placeholder="Route, operator or bus"
          value={query}
          change={(q) => {
            setQuery(q);
            setLimit(12);
          }}
        />
        <input
          type="date"
          aria-label="Travel date (IST)"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setLimit(12);
          }}
        />
        <select
          aria-label="Trip status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setLimit(12);
          }}
        >
          <option value="">All trips</option>
          <option value="upcoming">Upcoming</option>
          <option value="past">Departed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          aria-label="Sort trips"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="soon">Next departure</option>
          <option value="latest">Latest first</option>
          <option value="fare">Lowest fare</option>
        </select>
      </div>
      <div className="count">
        <span>
          <Filter size={14} /> {filtered.length} of {trips.length} trips · IST
        </span>
        <button
          className="link"
          onClick={() => {
            // Remove the dashboard preset too, so it stays cleared on reload.
            if (view) return showAll();
            setDate("");
            setStatus("");
            setSort("soon");
            setQuery("");
            setLimit(12);
          }}
        >
          Clear filters
        </button>
      </div>
      {filtered.length ? (
        filtered.slice(0, limit).map((t) => {
          const state =
            t.status === "SCHEDULED" && Date.parse(t.departureAt) <= now
              ? "DEPARTED"
              : t.status;
          return (
            <article key={t.id} className="trip-record">
              <div>
                <h3>
                  {t.fromCity.name} → {t.toCity.name}
                </h3>
                <small>
                  {t.bus.registrationNo} · {t.bus.operator.name}
                </small>
              </div>
              <div className="trip-hours">
                <b>
                  <Clock3 size={15} />
                  {dateTime(t.departureAt)}
                </b>
                <small>Arrives {dateTime(t.arrivalAt)}</small>
              </div>
              <div>
                <b>{money(t.baseFare)}</b>
                <span className={"status " + state}>{state}</span>
              </div>
              <div className="trip-actions">
                <button className="secondary" onClick={() => open(t.id)}>
                  View manifest
                </button>
                <button className="link repeat-trip" onClick={() => repeat(t)}>
                  <CopyPlus size={15} /> Schedule again
                </button>
                {state === "SCHEDULED" && (
                  <Action
                    path={path + "/" + t.id + "/cancel"}
                    body={{}}
                    label="Cancel trip"
                    prompt={
                      "Cancel " +
                      t.fromCity.name +
                      " → " +
                      t.toCity.name +
                      " on " +
                      dateTime(t.departureAt) +
                      "? This releases holds and issues full demo refunds for all confirmed bookings."
                    }
                    done={reload}
                  />
                )}
              </div>
            </article>
          );
        })
      ) : (
        <Blank>
          {trips.length
            ? "No trips match these filters."
            : "No trips scheduled."}
        </Blank>
      )}
      {filtered.length > limit && (
        <button className="link more" onClick={() => setLimit((n) => n + 12)}>
          Show more trips
        </button>
      )}
    </section>
  );
}

function Manifest({ path }: { path: string }) {
  const [query, setQuery] = useState("");
  return (
    <Load<{ passengers: Passenger[] }> path={path}>
      {({ passengers }) => {
        const shown = passengers.filter((p) =>
          [p.pnr, p.passengerData.name, p.passengerData.phone, ...p.seatLabels]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        );
        return (
          <section className="surface directory manifest">
            <div className="tools">
              <SearchBox
                placeholder="Passenger, phone, seat or PNR"
                value={query}
                change={setQuery}
              />
              <button
                className="secondary"
                disabled={!shown.length}
                onClick={() => window.print()}
              >
                <Printer size={16} />
                Print list
              </button>
            </div>
            <div className="count">
              {shown.length} confirmed booking{shown.length === 1 ? "" : "s"} ·{" "}
              {shown.reduce((n, p) => n + p.seatLabels.length, 0)} seats
            </div>
            {shown.map((p) => (
              <div className="directory-row" key={p.pnr}>
                <span className="avatar">{p.passengerData.name[0]}</span>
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
                <span className="status">PNR {p.pnr}</span>
              </div>
            ))}
            {!shown.length && (
              <Blank>
                {passengers.length
                  ? "No matching passengers."
                  : "No confirmed passengers yet."}
              </Blank>
            )}
          </section>
        );
      }}
    </Load>
  );
}
