/** <verge-answer link="https://…#r=…" every="60"></verge-answer>: a live figure in any page. Only text, so the page decides how it looks. */
import { live, open, plain } from "./answer.js";

class VergeAnswer extends HTMLElement {
  static observedAttributes = ["link", "every"];
  #timer: ReturnType<typeof setInterval> | undefined;
  #turn = 0;
  connectedCallback() { this.#start(); }
  disconnectedCallback() { clearInterval(this.#timer); this.#turn++; }
  attributeChangedCallback() { if (this.isConnected) this.#start(); }
  #start() {
    clearInterval(this.#timer);
    const seconds = Number(this.getAttribute("every"));
    void this.#read();
    // Not more often than every ten seconds, and not in a tab that nobody looks at.
    if (seconds > 0) this.#timer = setInterval(() => { if (!document.hidden) void this.#read(); }, Math.max(10, seconds) * 1000);
  }
  async #read() {
    const turn = ++this.#turn;
    try {
      const result = await live(await open(this.getAttribute("link") ?? ""));
      if (turn !== this.#turn) return;
      this.textContent = plain(result.value);
      this.title = `${result.question} (${new Date().toLocaleString()})`;
      this.removeAttribute("failed");
      this.dispatchEvent(new CustomEvent("verge-answer", { detail: result, bubbles: true }));
    } catch (e) {
      if (turn !== this.#turn) return;
      // An old figure must not pass for a new one.
      this.textContent = "–";
      this.setAttribute("failed", "");
      this.title = (e as Error).message || "The API cannot be read from this page.";
    }
  }
}
if (!customElements.get("verge-answer")) customElements.define("verge-answer", VergeAnswer);
