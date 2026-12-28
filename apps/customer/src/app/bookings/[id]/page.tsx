"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Access } from "../../session";
import { Ticket } from "../../../../../../shared/ticket";
export default function BookingPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <main className="history">
      <Link prefetch={false} className="link" href="/bookings">
        ← All bookings
      </Link>
      <Access role="CUSTOMER">
        <Ticket id={id} />
      </Access>
    </main>
  );
}
