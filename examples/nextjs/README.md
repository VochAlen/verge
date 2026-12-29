# Verge + Next.js

A booking form and an API route that share one contract, [`contracts/booking.vg`](contracts/booking.vg).

```bash
# in the repository root, once
npm install && npm run build

cd examples/nextjs
npm install
npm run dev
```

Open http://localhost:3000.

## What to try

1. Click **Book** with an empty form. The contract marks the bad fields in the browser.
2. Click **Send without the browser check**. The API route rejects the same data with the same rules.
3. While `npm run dev` is running, change the seats rule in the contract to `self <= 4 else "Choose 1 to 4 seats."` and save. The form and the server both follow, message included.
4. Rename `seats` in the contract. TypeScript now reports the places in the form and the route that have to change (`npx tsc --noEmit`).

## How it fits together

| File | Role |
|---|---|
| `contracts/booking.vg` | data shape, rules, error messages and the price calculation |
| `generated/` | JavaScript and types from Verge; not committed |
| `app/booking-form.tsx` | validates and shows the total in the browser |
| `app/api/booking/route.ts` | validates again on the server and calculates the total |
