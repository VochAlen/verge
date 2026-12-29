import { BookingForm } from "./booking-form";

export default function Page() {
  return (
    <main>
      <h1>Book a flight</h1>
      <p>
        The form and the API route share one contract, <code>contracts/booking.vg</code>. Change a rule there and
        save: both follow.
      </p>
      <BookingForm />
    </main>
  );
}
