/**
 * Orders, flights and measurements for the second set. Made by a fixed rule, so they are the same everywhere and on every day.
 * The fields and rules are those of the programmer who wrote the questions; nobody looked at a model's answers before.
 */
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const iso = (ms) => new Date(ms).toISOString().replace(".000Z", "Z"), MIN = 60_000, DAY = 86_400_000;

function makeOrders() {
  const r = random(20261230), pick = (list) => list[Math.floor(r() * list.length)];
  const people = Array.from({ length: 60 }, (_, i) => ({ id: `C-${String(101 + i * 7).padStart(4, "0")}`, country: pick(["Montenegro", "Montenegro", "Serbia", "Croatia", "Germany", "Italy", "Albania"]) }));
  return Array.from({ length: 640 }, (_, i) => {
    const who = people[Math.floor(r() ** 1.6 * people.length)], status = pick(["delivered", "delivered", "delivered", "paid", "paid", "pending", "cancelled"]);
    const created = Date.UTC(2024, 10, 1) + Math.floor(r() * 240 * 24 * 60) * MIN;
    return { order_id: `O-${10001 + i}`, customer_id: who.id, country: who.country, status, amount: Math.round((5 + r() ** 2 * 495) * 100) / 100, currency: pick(["EUR", "EUR", "EUR", "USD", "RSD"]), created_at: iso(created), delivered_at: status === "delivered" ? iso(created + Math.floor((1 + r() * 9) * 24 * 60) * MIN) : null };
  });
}
function makeFlights() {
  const r = random(42), pick = (list) => list[Math.floor(r() * list.length)];
  const lines = [["Air Montenegro", "4O", ["BEG", "LJU", "FCO", "VIE"]], ["Turkish Airlines", "TK", ["IST"]], ["Austrian Airlines", "OS", ["VIE"]], ["Air Serbia", "JU", ["BEG", "INI"]], ["Wizz Air", "W4", ["FCO", "MXP", "BUD"]]];
  return Array.from({ length: 820 }, (_, i) => {
    const [airline, code, ends] = pick([...lines, lines[0], lines[3]]), home = pick(["TIV", "TIV", "TGD"]), other = pick(ends), out = r() < 0.55;
    const start = Date.UTC(2025, 0, 1) + Math.floor(r() * 300) * DAY + (5 * 60 + Math.floor(r() * 204) * 5) * MIN, long = (55 + Math.floor(r() * 14) * 5) * MIN;
    const x = r(), late = (x < 0.12 ? -Math.floor(r() * 8) : x < 0.62 ? Math.floor(r() * 14) : x < 0.93 ? 15 + Math.floor(r() * 50) : 65 + Math.floor(r() * 180)) * MIN;
    const cancelled = r() < 0.05, waiting = !cancelled && r() < 0.04, delayed = !cancelled && !waiting && late >= 15 * MIN && r() < 0.3;
    return { flight_id: `${code}${100 + i}`, airline, origin: out ? home : other, destination: out ? other : home, scheduled_departure: iso(start), actual_departure: cancelled || waiting ? null : iso(start + late), scheduled_arrival: iso(start + long), actual_arrival: cancelled || waiting || delayed ? null : iso(start + long + late), status: cancelled ? "cancelled" : waiting ? "scheduled" : delayed ? "delayed" : "landed" };
  });
}
/** Zero, null and a field that is not there at all. All three stand here once or more. */
const stations = { date: "2024-07-15", units: { temperature_2m: "°C", precipitation: "mm", wind_speed_10m: "km/h" }, locations: [
  { name: "Podgorica", latitude: 42.4304, longitude: 19.2594, temperature_2m: 34.1, precipitation: 0, wind_speed_10m: 9.4 },
  { name: "Tokyo", latitude: 35.6762, longitude: 139.6503, temperature_2m: 24.8, precipitation: 6.3, wind_speed_10m: null },
  { name: "Jakarta", latitude: -6.2088, longitude: 106.8456, temperature_2m: 28.6, precipitation: 0 },
  { name: "Los Angeles", latitude: 34.0522, longitude: -118.2437, temperature_2m: 23.2, precipitation: null, wind_speed_10m: 7.7 }] };

export const orders = makeOrders(), flights = makeFlights();
export const FIXTURES = { "http://orders.test/orders": { total: orders.length, orders }, "http://flights.test/flights": { total: flights.length, flights }, "http://stations.test/measurements?date=2024-07-15": stations };
