"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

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
  err instanceof Error ? err.message : "Please try again.";

export function SessionProvider({
  base,
  children,
}: {
  base: string;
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
        ...(body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      });
      const result = await res.json();
      if (res.status === 401) {
        setUser(null);
        if (path === "/auth/me") return { user: null } as T;
      }
      if (!res.ok) throw new Error(result.message || "Request failed.");
      return result as T;
    },
    [base],
  );
  const refresh = useCallback(async () => {
    try {
      setUser((await api<{ user: User | null }>("/auth/me")).user);
      setError("");
    } catch {
      setError("Could not reach the BusEase API.");
    } finally {
      setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);
  async function signOut() {
    try {
      await api("/auth/logout", {});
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
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (loading) return <p role="status">Checking session…</p>;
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
        <section className="auth-box">
          <span className="kicker">Operator application</span>
          <h2>{user.operator?.name}</h2>
          <p>
            Application status · <b>{user.operator?.status}</b>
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
      signIn((await api<{ user: User }>("/auth/" + path, body)).user);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="auth-box" onSubmit={submit}>
      <span className="kicker">{role} ACCOUNT</span>
      <h2>
        {register
          ? role === "CUSTOMER"
            ? "Create an account"
            : "Apply as an operator"
          : "Sign in"}
      </h2>
      {register && (
        <label>
          Full name
          <input name="name" autoComplete="name" minLength={2} required />
        </label>
      )}
      {register && role === "OPERATOR" && (
        <label>
          Company name
          <input name="company" minLength={2} required />
        </label>
      )}
      <label>
        Email address
        <input type="email" name="email" required autoComplete="email" />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={10}
          autoComplete={register ? "new-password" : "current-password"}
        />
      </label>
      {register && (
        <small>Use at least 10 characters and at most 72 bytes.</small>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy
          ? "Please wait…"
          : register
            ? role === "OPERATOR"
              ? "Submit application"
              : "Create account"
            : "Sign in"}
      </button>
      {role !== "ADMIN" && (
        <button
          className="link"
          type="button"
          disabled={busy}
          onClick={() => {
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
  if (state?.key !== key) return <p role="status">Loading…</p>;
  if (state.error)
    return (
      <p className="notice" role="alert">
        {state.error}{" "}
        <button className="link" onClick={reload}>
          Retry
        </button>
      </p>
    );
  return <>{children(state.data!, reload)}</>;
}
