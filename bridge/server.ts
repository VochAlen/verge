/** `verge start`: the go-between as a page on the person's own computer. */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { OtherServer, connect } from "./api.js";
import { isSmall, modelOf, secondsFor } from "./model.js";
import { Memory } from "./memory.js";
import { tell } from "./notice.js";
import { CATALOG } from "./catalog.js";
import { type Text, answer } from "./run.js";
import { FOLDER, readSettings, writeSettings } from "./settings.js";
import type { Lang } from "../messages.js";

const OLLAMA = "http://localhost:11434";

export function startServer({ port = 4321, folder = FOLDER, ollamaUrl = OLLAMA, lang = "" as Lang | "" } = {}): Promise<{ url: string; close(): void }> {
  const settings = readSettings(folder);
  const save = () => writeSettings(settings, folder);
  const page = readFileSync(new URL("../../app/index.html", import.meta.url), "utf8");
  /** For each question anew, so that two at once do not mix up what they have learned. */
  const memory = () => new Memory(join(folder, "ways.json"), settings.ai ? `${settings.ai.kind} ${settings.ai.model}` : "");
  /** Other web pages in the same browser must not be able to use this server. */
  const token = randomBytes(24).toString("hex");

  const models = async () => {
    const r = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(1500) }).catch(() => undefined);
    const body = r?.ok ? await r.json().catch(() => undefined) as { models?: { name: string }[] } | undefined : undefined;
    return body?.models?.map((m) => m.name).filter((n) => !/embed/i.test(n));
  };
  // Keys never go back to the page.
  const state = async () => {
    const local = await models();
    if (!settings.ai && local?.[0]) settings.ai = { kind: "ollama", url: ollamaUrl, model: local[0] };
    return { apis: settings.apis.map(({ name, url, base, offers, key }) => ({ name, url: key?.as === "query" ? url.split("?")[0] : url, base, offers: offers.length, key: !!key })), ai: settings.ai && { kind: settings.ai.kind, url: settings.ai.url, model: settings.ai.model, key: !!settings.ai.key }, local: local ?? null, remembered: memory().size, catalog: CATALOG.map(({ id, name, url, idea }) => ({ id, name, url, idea })) };
  };
  const actions: Record<string, (body: any, res: ServerResponse) => Promise<unknown>> = {
    state,
    async add({ name, url, key, ready, trust }) {
      const known = CATALOG.find((c) => c.id === ready);
      if (known) { url = known.url; key = undefined; }
      const api = await connect({ name: String(name || new URL(url).hostname.replace(/^(api|www)\./, "")).slice(0, 60), url: String(url).trim(), key, about: known?.about, ...(typeof trust === "string" ? { trust } : {}) });
      settings.apis = [...settings.apis.filter((a) => a.name !== api.name), api];
      // The weather is asked for by coordinates, and people know names. Whoever wants the one needs the other.
      const places = CATALOG.find((c) => c.id === "places")!;
      if (known && ["weather", "sea", "air"].includes(known.id) && !settings.apis.some((a) => a.url === places.url)) {
        const more = await connect({ name: String(name) === known.name.me ? places.name.me : places.name.en, url: places.url, about: places.about }).catch(() => undefined);
        if (more) settings.apis.push(more);
      }
      save();
      return state();
    },
    async remove({ name }) { settings.apis = settings.apis.filter((a) => a.name !== name); save(); return state(); },
    async ai({ kind, url, model: name, key }) {
      const old = settings.ai;
      settings.ai = { kind: kind === "openai" ? "openai" : "ollama", url: String(url || ollamaUrl), model: String(name), ...(key ? { key: String(key) } : old?.url === url && old?.key ? { key: old.key } : {}) };
      save();
      return state();
    },
    async forget() { memory().forget(); return state(); },
    async ask({ question, history, now, lang, texts, fresh }, res) {
      if (!settings.ai) throw new Error("no AI model is set");
      const stop = new AbortController();
      res.on("close", () => stop.abort());
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      const write = (x: unknown) => res.write(JSON.stringify(x) + "\n");
      try {
        const reply = await answer(modelOf(settings.ai), settings.apis, String(question).slice(0, 4000), { texts: (Array.isArray(texts) ? texts as Text[] : []).slice(0, 10).map((x) => ({ name: String(x.name).slice(0, 80), text: String(x.text).slice(0, 100_000) })), history, now, memory: memory(), small: await isSmall(settings.ai), fresh: fresh === true, seconds: secondsFor(settings.ai), lang: lang === "me" ? "me" : "en", signal: stop.signal, onStep: (step) => write({ step }) });
        write({ reply: { ...reply, ...(reply.notice ? { stopped: tell(reply.notice, lang === "me" ? "me" : "en") } : {}) } });
      } catch (e) { if (!stop.signal.aborted) write({ error: (e as Error).message }); }
      res.end();
      return undefined;
    },
  };

  const server = createServer(async (req: IncomingMessage, res) => {
    const own = [`localhost:${at()}`, `127.0.0.1:${at()}`];
    if (!own.includes(req.headers.host ?? "")) { res.writeHead(403).end(); return; }
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
      res.end(page.replace("__TOKEN__", token).replace("__LANG__", lang));
      return;
    }
    const action = req.method === "POST" && req.url?.startsWith("/do/") ? actions[req.url.slice(4)] : undefined;
    if (!action || !Object.hasOwn(actions, req.url!.slice(4))) { res.writeHead(404).end(); return; }
    if (req.headers["x-verge"] !== token) { res.writeHead(403).end(); return; }
    try {
      let text = "";
      for await (const chunk of req) { text += chunk; if (text.length > 1_000_000) throw new Error("too long"); }
      const result = await action(text ? JSON.parse(text) : {}, res);
      if (!res.headersSent) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(result)); }
    } catch (e) {
      if (!res.headersSent) { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: e instanceof TypeError && /Invalid URL/.test(e.message) ? "not a web address" : (e as Error).message, ...(e instanceof OtherServer ? { server: e.server } : {}) })); }
    }
  });
  const at = () => { const a = server.address(); return a && typeof a === "object" ? a.port : port; };
  return new Promise((done, fail) => {
    // Another program may have the port. The next few are tried, so that the address stays the same from day to day.
    const last = port === 0 ? 0 : port + 10;
    server.on("error", (e: NodeJS.ErrnoException) => { if (e.code === "EADDRINUSE" && port < last) server.listen(++port, "127.0.0.1"); else fail(e); });
    server.on("listening", () => done({ url: `http://localhost:${at()}`, close: () => { server.closeAllConnections(); server.close(); } }));
    server.listen(port, "127.0.0.1");
  });
}

export function openBrowser(url: string): void {
  const [command, ...args] = process.platform === "win32" ? ["cmd", "/c", "start", "", url] : process.platform === "darwin" ? ["open", url] : ["xdg-open", url];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => { /* the address is printed as well */ }).unref();
}
