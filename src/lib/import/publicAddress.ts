/**
 * Ist eine IP-Adresse öffentlich erreichbar? Schutz für serverseitige Abrufe von
 * Links, die Nutzer eingeben (kein Zugriff auf localhost, private Netze, Metadaten-Dienste).
 */

function ipv4Parts(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return nums.every((n) => n >= 0 && n <= 255) ? nums : null;
}

function isPublicIpv4([a, b, c]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return false; // „dieses“ Netz, privat, Loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // Carrier-grade NAT
  if (a === 169 && b === 254) return false; // Link-local, Cloud-Metadaten
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false; // Benchmark
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false; // Multicast, reserviert, Broadcast
  return true;
}

/** IPv6 in 8 Gruppen à 16 Bit; `null` bei ungültiger Schreibweise. */
function ipv6Groups(ip: string): number[] | null {
  let text = ip.toLowerCase().split("%")[0];
  // eingebettete IPv4 am Ende (::ffff:1.2.3.4)
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (v4) {
    const parts = ipv4Parts(v4[1]);
    if (!parts) return null;
    text = text.slice(0, -v4[1].length) + `${((parts[0] << 8) | parts[1]).toString(16)}:${((parts[2] << 8) | parts[3]).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const parse = (s: string) => (s ? s.split(":").map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)) : []);
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill(0), ...tail];
  return groups.every((g) => !isNaN(g)) ? groups : null;
}

export function isPublicAddress(ip: string): boolean {
  const v4 = ipv4Parts(ip);
  if (v4) return isPublicIpv4(v4);

  const g = ipv6Groups(ip);
  if (!g) return false;
  if (g.every((x) => x === 0)) return false; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return false; // ::1
  // IPv4-gemappt (::ffff:a.b.c.d) und NAT64 (64:ff9b::a.b.c.d) → eingebettete IPv4 prüfen
  const embedded = [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff];
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isPublicIpv4(embedded);
  if (g[0] === 0x64 && g[1] === 0xff9b) return isPublicIpv4(embedded);
  if ((g[0] & 0xfe00) === 0xfc00) return false; // Unique local fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return false; // Link-local
  if ((g[0] & 0xff00) === 0xff00) return false; // Multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // Dokumentation
  return true;
}
