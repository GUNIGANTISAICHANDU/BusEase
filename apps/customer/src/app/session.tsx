"use client";
import Link from "next/link";
import {
  BusFront,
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
  return (
    <header className="nav">
      <Link prefetch={false} className="brand" href="/">
        <span className="brandmark">
          <BusFront size={22} />
        </span>
        <span>
          Bus<b>Ease</b>
        </span>
      </Link>
      <nav>
        <Link prefetch={false} href="/#offers">
          <BadgePercent size={17} /> Offers
        </Link>
        <Link prefetch={false} href="/#help">
          <CircleHelp size={17} /> Help
        </Link>
        <Link prefetch={false} className="account" href="/bookings">
          <Ticket size={17} /> My bookings
        </Link>
        {!loading &&
          (user ? (
            <button className="login" onClick={signOut}>
              Sign out
            </button>
          ) : (
            <Link prefetch={false} className="login account" href="/bookings">
              <UserRound size={16} /> Sign in
            </Link>
          ))}
      </nav>
    </header>
  );
}
