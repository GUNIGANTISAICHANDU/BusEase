"use client";
import {
  BusFront,
  Ticket,
  BadgePercent,
  CircleHelp,
  UserRound,
} from "lucide-react";
import { SessionProvider, useSession } from "../../../../shared/session";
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
      base={process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}
    >
      <Header />
      {children}
    </SessionProvider>
  );
}
function Header() {
  const { user, loading, signOut } = useSession();
  return (
    <header className="nav">
      <a className="brand" href="/">
        <span className="brandmark">
          <BusFront size={22} />
        </span>
        <span>
          Bus<b>Ease</b>
        </span>
      </a>
      <nav>
        <a href="/#offers">
          <BadgePercent size={17} /> Offers
        </a>
        <a href="/#help">
          <CircleHelp size={17} /> Help
        </a>
        <a className="account" href="/bookings">
          <Ticket size={17} /> My bookings
        </a>
        {!loading &&
          (user ? (
            <button className="login" onClick={signOut}>
              Sign out
            </button>
          ) : (
            <a className="login account" href="/bookings">
              <UserRound size={16} /> Sign in
            </a>
          ))}
      </nav>
    </header>
  );
}
