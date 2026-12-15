import { Suspense } from "react";
import { connection } from "next/server";
import { listUpcomingBookings } from "@/lib/repo/bookings";

// Formatted on the server in UTC so the output is the same on every machine.
const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

async function UpcomingBookings() {
  // Reads the database, so it must run at request time (Cache Components is on).
  await connection();
  const bookings = await listUpcomingBookings(new Date());

  if (bookings.length === 0) {
    return <p>No upcoming bookings</p>;
  }

  return (
    <table aria-label="Upcoming bookings">
      <thead>
        <tr>
          <th scope="col">Guest</th>
          <th scope="col">Room</th>
          <th scope="col">Starts (UTC)</th>
          <th scope="col">Ends (UTC)</th>
        </tr>
      </thead>
      <tbody>
        {bookings.map((b) => (
          <tr key={b.id}>
            <td>{b.guestName}</td>
            <td>{b.room}</td>
            <td>
              <time dateTime={b.startsAt.toISOString()}>{dateTime.format(b.startsAt)}</time>
            </td>
            <td>
              <time dateTime={b.endsAt.toISOString()}>{dateTime.format(b.endsAt)}</time>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Home() {
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "48px 24px" }}>
      <h1>Bookings</h1>
      <p>Book a room, see what&apos;s coming up, and cancel when plans change.</p>
      <h2>Upcoming bookings</h2>
      <Suspense fallback={<p>Loading bookings…</p>}>
        <UpcomingBookings />
      </Suspense>
    </main>
  );
}
