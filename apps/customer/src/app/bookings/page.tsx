"use client";
import { Access } from "../session";
import { BookingList } from "../../../../../shared/ticket";
export default function Bookings() {
  return (
    <main className="history">
      <h1>My bookings</h1>
      <Access role="CUSTOMER">
        <BookingList open={(id) => location.assign("/bookings/" + id)} />
      </Access>
    </main>
  );
}
