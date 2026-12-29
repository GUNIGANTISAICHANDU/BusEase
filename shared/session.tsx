"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  UserRound,
  Building2,
  AlertCircle,
  RefreshCw,
  Clock3,
  CircleX,
} from "lucide-react";
import { Pending, Spinner } from "./identity";

export type Role = "ADMIN" | "OPERATOR" | "CUSTOMER";
type User = {
  id: string;
  role: Role;
  name: string;
  email: string;
  operator: { name: string; status: string } | null;
};
type Api = <T>(path: string, body?: object) => Promise<T>;
type Session = {
  api: Api;
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  signIn: (user: User) => void;
};
const Context = createContext<Session | null>(null);
export const useSession = () => useContext(Context)!;
export const dateTime = (date: string) =>
  new Date(date).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) + " IST";
export const money = (amount: number) => "₹" + amount.toLocaleString("en-IN");
export const message = (err: unknown) =>
  err instanceof TypeError && /fetch|network/i.test(err.message)
    ? "Connection interrupted. Try again in a moment."
    : err instanceof Error
      ? err.message
      : "Please try again.";

export function SessionProvider({
  base,
  portal,
  children,
}: {
  base: string;
  portal: Role;
  children: ReactNode;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const api: Api = useCallback(
    async <T,>(path: string, body?: object) => {
      const res = await fetch(base + path, {
        credentials: "include",
        cache: "no-store",
        headers: {
          "X-BusEase-Portal": portal,
          ...(body && { "Content-Type": "application/json" }),
        },
        ...(body && { method: "POST", body: JSON.stringify(body) }),
      });
      const result = await res.json();
      if (res.status === 401) {
        setUser(null);
        if (path === "/auth/me") return { user: null } as T;
      }
      if (!res.ok) throw new Error(result.message || "Request failed.");
      return result as T;
    },
    [base, portal],
  );
  const refresh = useCallback(async () => {
    try {
      const { user } = await api<{ user: User | null }>("/auth/me");
      setUser(user?.role === portal ? user : null);
      setError("");
    } catch {
      setError("Could not reach the BusEase API.");
    } finally {
      setLoading(false);
    }
  }, [api, portal]);
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);
  async function signOut() {
    try {
      await api("/auth/logout", {});
      if (portal !== "CUSTOMER") {
        window.history.replaceState(null, "", window.location.pathname);
        document.title =
          portal === "ADMIN" ? "BusEase Admin" : "BusEase Operator";
      }
      setUser(null);
      setError("");
    } catch {
      setError("Could not sign out. Check your connection and try again.");
    }
  }
  return (
    <Context.Provider
      value={{ api, user, loading, refresh, signOut, signIn: setUser }}
    >
      {error && (
        <div role="alert" className="notice">
          {error}{" "}
          <button className="link" onClick={refresh}>
            Retry
          </button>
        </div>
      )}
      {children}
    </Context.Provider>
  );
}

export function Access({
  role,
  children,
}: {
  role: Role;
  children: ReactNode;
}) {
  const { api, user, loading, signIn, signOut, refresh } = useSession();
  const [revealed, setRevealed] = useState(false);
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (loading)
    return <Pending layout="session" label="Checking your session…" />;
  if (user) {
    if (user.role !== role)
      return (
        <section className="auth-box">
          <h2>Switch accounts</h2>
          <p>
            Signed in as {user.email}. This page requires a {role.toLowerCase()}{" "}
            account.
          </p>
          <button className="primary" onClick={signOut}>
            Sign out
          </button>
        </section>
      );
    if (role === "OPERATOR" && user.operator?.status !== "APPROVED")
      return (
        <section className="auth-box review-status">
          {user.operator?.status === "PENDING" ? (
            <Clock3 size={34} />
          ) : (
            <CircleX size={34} />
          )}
          <span className="kicker">Operator application</span>
          <h2>{user.operator?.name}</h2>
          <p>
            Application status · <b>{user.operator?.status}</b>
          </p>
          <p>
            {user.operator?.status === "PENDING"
              ? "Your application is with the administrator. Refresh after approval to manage your fleet."
              : "This application was declined. Contact the administrator for details."}
          </p>
          <button className="primary" onClick={refresh}>
            Refresh status
          </button>{" "}
          <button className="link" onClick={signOut}>
            Sign out
          </button>
        </section>
      );
    return <>{children}</>;
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = Object.fromEntries(new FormData(e.currentTarget));
    const path = register
      ? role === "OPERATOR"
        ? "operator-application"
        : "register"
      : "login";
    try {
      const { user } = await api<{ user: User }>("/auth/" + path, body);
      if (user.role !== role)
        throw new Error("Invalid email or password for this portal.");
      signIn(user);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="auth-box"
      onSubmit={submit}
      aria-busy={busy}
      key={String(register)}
    >
      <span className="kicker">{role} ACCOUNT</span>
      <h2>
        {register
          ? role === "CUSTOMER"
            ? "Create an account"
            : "Apply as an operator"
          : role === "ADMIN"
            ? "Admin sign in"
            : role === "OPERATOR"
              ? "Operator sign in"
              : "Sign in"}
      </h2>
      <p className="auth-hint">
        {register
          ? role === "OPERATOR"
            ? "Submit your company for admin approval."
            : "Save your bookings and manage your tickets."
          : role === "ADMIN"
            ? "Review applications, schedules and bookings."
            : role === "OPERATOR"
              ? "Access your fleet, trips and passenger lists."
              : "Manage your journeys and book seats with your customer account."}
      </p>
      {register && (
        <label>
          Full name
          <span className="input-with-icon">
            <UserRound />
            <input
              name="name"
              placeholder="Your name"
              autoComplete="name"
              minLength={2}
              required
            />
          </span>
        </label>
      )}
      {register && role === "OPERATOR" && (
        <label>
          Company name
          <span className="input-with-icon">
            <Building2 />
            <input
              name="company"
              placeholder="Your bus company"
              minLength={2}
              required
            />
          </span>
        </label>
      )}
      <label>
        Email address
        <span className="input-with-icon">
          <Mail />
          <input
            placeholder="you@example.com"
            type="email"
            name="email"
            required
            autoComplete={`section-${role.toLowerCase()} username`}
          />
        </span>
      </label>
      <div className="secret-field">
        <label htmlFor={"password-" + role}>Password</label>
        <span className="input-with-icon">
          <LockKeyhole />
          <input
            id={"password-" + role}
            placeholder={
              register ? "At least 10 characters" : "Enter your password"
            }
            name="password"
            type={revealed ? "text" : "password"}
            required
            minLength={10}
            autoComplete={`section-${role.toLowerCase()} ${register ? "new-password" : "current-password"}`}
          />
          <button
            className="reveal"
            type="button"
            aria-label={revealed ? "Hide password" : "Show password"}
            onClick={() => setRevealed((v) => !v)}
          >
            {revealed ? <EyeOff /> : <Eye />}
          </button>
        </span>
      </div>
      {register && (
        <small>Use at least 10 characters and at most 72 bytes.</small>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy && <Spinner />}
        {busy
          ? "Please wait…"
          : register
            ? role === "OPERATOR"
              ? "Submit application"
              : "Create account"
            : "Sign in"}
        {!busy && <ArrowRight size={18} aria-hidden="true" />}
      </button>
      {role !== "ADMIN" && (
        <button
          className="link"
          type="button"
          disabled={busy}
          onClick={() => {
            setRevealed(false);
            setRegister(!register);
            setError("");
          }}
        >
          {register
            ? "Already registered? Sign in"
            : role === "OPERATOR"
              ? "Apply as an operator"
              : "Create an account"}
        </button>
      )}
    </form>
  );
}

export function Load<T>({
  path,
  publicData = false,
  children,
}: {
  path: string;
  publicData?: boolean;
  children: (data: T, reload: () => void) => ReactNode;
}) {
  const { api, user } = useSession();
  const [version, setVersion] = useState(0);
  const key = [path, publicData ? "public" : user?.id, version].join("/");
  const [state, setState] = useState<{
    key: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    let current = true;
    api<T>(path)
      .then((data) => {
        if (current) setState({ key, data });
      })
      .catch((e) => {
        if (current) setState({ key, error: message(e) });
      });
    return () => {
      current = false;
    };
  }, [api, path, key]);
  const reload = () => setVersion((v) => v + 1);
  if (state?.key !== key)
    return (
      <Pending
        layout={
          path === "/offers" || path.startsWith("/buses/routes")
            ? "cards"
            : "list"
        }
        label={path.startsWith("/buses/search") ? "Finding buses…" : "Loading…"}
      />
    );
  if (state.error)
    return (
      <p className="notice" role="alert">
        <AlertCircle size={18} />
        {state.error}{" "}
        <button className="link" onClick={reload}>
          <RefreshCw size={14} />
          Retry
        </button>
      </p>
    );
  return <>{children(state.data!, reload)}</>;
}
