"use client";

import { useState } from "react";
import { Booking, Fare, price } from "@/generated/booking";

type Issues = ReadonlyArray<{ message: string; path?: ReadonlyArray<PropertyKey> }>;

export function BookingForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [seats, setSeats] = useState("1");
  const [fare, setFare] = useState<Fare>(Fare.Economy);
  const [issues, setIssues] = useState<Issues>([]);
  const [status, setStatus] = useState("");

  const input = { name, email, seats: seats === "" ? null : Number(seats), fare } satisfies Record<keyof Booking, unknown>;
  const checked = Booking["~standard"].validate(input);

  async function send() {
    setStatus("Sending…");
    try {
      const response = await fetch("/api/booking", { method: "POST", body: JSON.stringify(input) });
      const reply = await response.json();
      setIssues(reply.issues ?? []);
      setStatus(response.ok ? `${reply.message}. Total €${reply.total}.` : "The server rejected the booking.");
    } catch {
      setStatus("Could not reach the server. Try again.");
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setIssues(checked.issues ?? []);
    if (checked.issues) setStatus("Fix the marked fields.");
    else void send();
  }

  const field = (key: keyof Booking) => {
    const issue = issues.find(({ path }) => path?.[0] === key);
    const bad = issue !== undefined;
    return {
      props: { id: key, "aria-invalid": bad, "aria-describedby": bad ? `${key}-hint` : undefined },
      hint: issue ? <p className="hint" id={`${key}-hint`}>{issue.message}</p> : null,
    };
  };
  const [nameField, emailField, seatsField] = (["name", "email", "seats"] as const).map(field);

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="name">Name</label>
      <input {...nameField.props} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      {nameField.hint}

      <label htmlFor="email">Email</label>
      <input {...emailField.props} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      {emailField.hint}

      <label htmlFor="seats">Seats</label>
      <input {...seatsField.props} type="number" value={seats} onChange={(e) => setSeats(e.target.value)} />
      {seatsField.hint}

      <fieldset>
        <legend>Fare</legend>
        <label><input type="radio" name="fare" checked={fare._tag === "Economy"} onChange={() => setFare(Fare.Economy)} /> Economy</label>
        <label><input type="radio" name="fare" checked={fare._tag === "Business"} onChange={() => setFare(Fare.Business(false))} /> Business</label>
        {fare._tag === "Business" && (
          <label><input type="checkbox" checked={fare.lounge} onChange={(e) => setFare(Fare.Business(e.target.checked))} /> Lounge access</label>
        )}
      </fieldset>

      <p className="total">Total <strong>{checked.issues ? "–" : `€${price(checked.value)}`}</strong></p>

      <button type="submit">Book</button>
      <button type="button" className="secondary" onClick={() => void send()}>Send without the browser check</button>
      <p role="status">{status}</p>
    </form>
  );
}
