"use client";
import { useParams } from "next/navigation";
import { Access } from "../../session";
import { Ticket } from "../../../../../../shared/ticket";
export default function BookingPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <main className="history">
      <a className="link" href="/bookings">
        ← All bookings
      </a>
      <Access role="CUSTOMER">
        <Ticket id={id} />
      </Access>
    </main>
  );
}
