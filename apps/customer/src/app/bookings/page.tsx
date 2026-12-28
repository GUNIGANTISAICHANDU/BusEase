"use client";
import { useRouter } from "next/navigation";
import { Access } from "../session";
import { BookingList } from "../../../../../shared/ticket";
export default function Bookings() {
  const router = useRouter();
  return (
    <main className="history">
      <h1>My bookings</h1>
      <Access role="CUSTOMER">
        <BookingList open={(id) => router.push("/bookings/" + id)} />
      </Access>
    </main>
  );
}
