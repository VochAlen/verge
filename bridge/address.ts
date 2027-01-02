/** Which addresses belong to the whole internet, and which to somebody's own network. No Node here: the page for links uses it too. */

const v4 = (text: string): number | undefined => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  return m && m.slice(1).every((x) => Number(x) <= 255) ? m.slice(1).reduce((n, x) => n * 256 + Number(x), 0) : undefined;
};
/** The eight parts of an IPv6 address, however it is written. */
function v6(text: string): number[] | undefined {
  let t = text.replace(/%.*$/, "").toLowerCase();
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(t);
  if (tail) { const n = v4(tail[2]); if (n === undefined) return undefined; t = `${tail[1]}${Math.floor(n / 65536).toString(16)}:${(n % 65536).toString(16)}`; }
  const halves = t.split("::");
  if (halves.length > 2) return undefined;
  const [a, b] = halves.map((h) => (h === "" ? [] : h.split(":")));
  const all = b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return all.length === 8 && all.every((x) => /^[0-9a-f]{1,4}$/.test(x)) ? all.map((x) => parseInt(x, 16)) : undefined;
}

/** Everything that is not on the public internet: own networks, this computer, the cloud's own addresses, and what is reserved. */
const OWN: [string, number][] = [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]];
const publicV4 = (n: number) => !OWN.some(([from, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(v4(from)! / 2 ** (32 - bits)));

/** Whether an IP address lies on the public internet. What cannot be read does not. */
export function isPublicAddress(ip: string): boolean {
  const n = v4(ip);
  if (n !== undefined) return publicV4(n);
  const p = v6(ip);
  if (!p) return false;
  const inside = () => publicV4(p[6] * 65536 + p[7]);
  // An IPv4 address in the clothes of IPv6: ::ffff:127.0.0.1, and 64:ff9b::7f00:1 where a network translates.
  if (p.slice(0, 5).every((x) => x === 0) && p[5] === 0xffff) return inside();
  if (p[0] === 0x64 && p[1] === 0xff9b && p.slice(2, 6).every((x) => x === 0)) return inside();
  // Only 2000::/3 is given out to the world. Of that, tunnels (which hold another address) and examples are taken out.
  return p[0] >= 0x2000 && p[0] <= 0x3fff && !(p[0] === 0x2001 && p[1] < 0x200) && !(p[0] === 0x2001 && p[1] === 0xdb8) && p[0] !== 0x2002 && !(p[0] === 0x3fff && p[1] < 0x1000);
}

/** Whether a name or an address in a link belongs to somebody's own network, as far as the name says it. Where a name really leads, only the connection shows. */
export function isOwnHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (h.includes(":") || v4(h) !== undefined) return !isPublicAddress(h);
  return !h.includes(".") || /\.(local|internal|lan|home|corp|localhost|test|intranet|arpa)$/.test(h);
}

/** An address from somebody else's link leads into the network of the person who opens it. */
export class OwnNetwork extends Error {
  constructor(readonly host: string, readonly ip: string) { super(`${host}${host === ip ? " is" : ` leads to ${ip}, which is`} in your own network. A link may not read that. If it is an API of yours, connect it first with: verge start`); }
}
