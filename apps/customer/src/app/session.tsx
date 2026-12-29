"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Wordmark } from "../../../../shared/identity";
import {
  BusFront,
  Menu,
  X,
  LogOut,
  Ticket,
  BadgePercent,
  CircleHelp,
  UserRound,
} from "lucide-react";
import { SessionProvider, useSession } from "../../../../shared/session";
import { TravelAssistant } from "./travel-assistant";
export {
  Access,
  Load,
  dateTime,
  message,
  money,
  useSession,
} from "../../../../shared/session";

export function CustomerSession({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider
      portal="CUSTOMER"
      base={process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}
    >
      <Header />
      {children}
      <TravelAssistant />
    </SessionProvider>
  );
}
function Header() {
  const { user, loading, signOut } = useSession();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const close = () => setMenu(false);
  return (
    <header
      className="nav"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <Link
        className="brand"
        prefetch={false}
        aria-label="BusEase home"
        href="/"
        onClick={close}
      >
        <Wordmark />
      </Link>
      <nav
        className={menu ? "nav-links expanded" : "nav-links"}
        id="nav-links"
        aria-label="Travel"
      >
        <Link
          prefetch={false}
          aria-current={
            path === "/" || path.startsWith("/trip/") ? "page" : undefined
          }
          href="/"
          onClick={close}
        >
          <BusFront />
          Bus tickets
        </Link>
        <Link prefetch={false} href="/#offers" onClick={close}>
          <BadgePercent />
          Offers
        </Link>
        <Link
          prefetch={false}
          href="/bookings"
          aria-current={path.startsWith("/bookings") ? "page" : undefined}
          onClick={close}
        >
          <Ticket />
          My bookings
        </Link>
        <Link prefetch={false} href="/#help" onClick={close}>
          <CircleHelp />
          Help
        </Link>
      </nav>
      <div className="nav-end">
        {loading ? (
          <div
            className="login-check"
            aria-label="Checking session"
            role="status"
          />
        ) : user ? (
          <button
            className="login"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await signOut();
              setBusy(false);
            }}
          >
            <LogOut size={17} />
            Sign out
          </button>
        ) : (
          <Link
            prefetch={false}
            className="login"
            href="/bookings"
            onClick={close}
          >
            <UserRound size={17} />
            Sign in
          </Link>
        )}
        <button
          className="menu-button"
          onClick={() => setMenu(!menu)}
          aria-label={menu ? "Close menu" : "Open menu"}
          aria-expanded={menu}
          aria-controls="nav-links"
        >
          {menu ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
