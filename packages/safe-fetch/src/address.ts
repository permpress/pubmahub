// Decides which IP addresses are public. The ranges follow the IANA special-purpose
// address registries (read 2026-12-03). Anything unrecognised is not public.

type Range = readonly [base: readonly number[], bits: number];

const v4 = (text: string, bits: number): Range => [text.split(".").map(Number), bits];

const BLOCKED_V4: readonly Range[] = [
  v4("0.0.0.0", 8),
  v4("10.0.0.0", 8),
  v4("100.64.0.0", 10),
  v4("127.0.0.0", 8),
  v4("168.63.129.16", 32), // Azure's platform endpoint, in otherwise public space
  v4("169.254.0.0", 16),
  v4("172.16.0.0", 12),
  v4("192.0.0.0", 24),
  v4("192.0.2.0", 24),
  v4("192.88.99.0", 24),
  v4("192.168.0.0", 16),
  v4("198.18.0.0", 15),
  v4("198.51.100.0", 24),
  v4("203.0.113.0", 24),
  v4("224.0.0.0", 3), // multicast, reserved, and broadcast
];

// IPv6 is public only inside global unicast (2000::/3). That alone excludes loopback,
// unique-local, link-local, multicast, and the forms that carry an IPv4 address
// (mapped, compatible, and NAT64). These ranges inside it are excluded as well.
const GLOBAL_V6: Range = [[0x20], 3];
const BLOCKED_V6: readonly Range[] = [
  [[0x20, 0x01, 0x00], 23], // protocol assignments, including Teredo
  [[0x20, 0x01, 0x0d, 0xb8], 32], // documentation
  [[0x20, 0x02], 16], // 6to4 carries an IPv4 address
  [[0x3f, 0xff, 0x00], 20], // documentation
];

function within(bytes: readonly number[], [base, bits]: Range): boolean {
  for (let i = 0; i * 8 < bits; i++) {
    const mask = (0xff << Math.max(0, 8 - (bits - i * 8))) & 0xff;
    if (((bytes[i] ?? 0) & mask) !== ((base[i] ?? 0) & mask)) return false;
  }
  return true;
}

/** Four bytes for a canonical dotted-decimal address, otherwise null. */
function parseV4(text: string): number[] | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  const bytes = parts.map((part) => (/^(0|[1-9]\d{0,2})$/.test(part) ? Number(part) : 256));
  return bytes.every((byte) => byte <= 255) ? bytes : null;
}

/** Sixteen bytes for an IPv6 address without brackets or zone, otherwise null. */
function parseV6(text: string): number[] | null {
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const groups = halves.map((half) => (half === "" ? [] : half.split(":")));
  const tail = groups.at(-1)!;
  const dotted = tail.at(-1)?.includes(".") ? parseV4(tail.pop()!) : undefined;
  if (dotted === null) return null;
  if (dotted) {
    const [a, b, c, d] = dotted as [number, number, number, number];
    tail.push(((a << 8) | b).toString(16), ((c << 8) | d).toString(16));
  }
  const [head = [], rest] = groups;
  const missing = 8 - head.length - (rest?.length ?? 0);
  if (rest === undefined ? missing !== 0 : missing < 1) return null;
  const all = rest === undefined ? head : [...head, ...Array<string>(missing).fill("0"), ...rest];
  if (!all.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return null;
  return all.flatMap((group) => {
    const value = parseInt(group, 16);
    return [value >> 8, value & 0xff];
  });
}

export function isIpAddress(text: string): boolean {
  return parseV4(text) !== null || parseV6(text) !== null;
}

/** True only for an address on the public internet. False for anything unparseable. */
export function isPublicAddress(text: string): boolean {
  const four = parseV4(text);
  if (four) return !BLOCKED_V4.some((range) => within(four, range));
  const six = parseV6(text);
  if (!six) return false;
  return within(six, GLOBAL_V6) && !BLOCKED_V6.some((range) => within(six, range));
}
