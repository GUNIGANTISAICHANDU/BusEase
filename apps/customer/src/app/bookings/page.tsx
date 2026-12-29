"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Access } from "../session";
import { BookingList } from "../../../../../shared/ticket";
export default function Bookings() {
  const router = useRouter();
  return (
    <main className="history">
      <div className="booking-intro">
        <h1>My bookings</h1>
        <Link href="/" className="link">
          Find a bus <ArrowRight size={16} />
        </Link>
      </div>
      <Access role="CUSTOMER">
        <BookingList open={(id) => router.push("/bookings/" + id)} />
      </Access>
    </main>
  );
}
