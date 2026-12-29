import { Booking, price } from "@/generated/booking";

// The browser already checked the data, but anyone can call this route directly.
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const result = Booking["~standard"].validate(body);
  if (result.issues) return Response.json({ issues: result.issues }, { status: 400 });

  const booking = result.value; // Booking, fully typed
  return Response.json({ message: `Booked ${booking.seats} × ${booking.fare._tag} for ${booking.name}`, total: price(booking) });
}
