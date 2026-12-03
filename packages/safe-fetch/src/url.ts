import { isIpAddress, isPublicAddress } from "./address.ts";

const PORTS = new Set(["", "80", "443", "8080", "8443"]);
const PRIVATE_SUFFIXES = ["localhost", "local", "internal", "home.arpa"];

/** The host without IPv6 brackets or a trailing dot. */
export function hostOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

/** The parsed URL if it may be requested, otherwise null. Resolution is checked later. */
export function checkUrl(text: string, base?: URL): URL | null {
  let url: URL;
  try {
    url = new URL(text, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  if (!PORTS.has(url.port)) return null;
  const host = hostOf(url).toLowerCase();
  if (isIpAddress(host)) return isPublicAddress(host) ? url : null;
  const labels = host.split(".");
  // A single label resolves through local search domains. Empty labels would slip past the suffixes.
  if (labels.length < 2 || labels.includes("")) return null;
  if (PRIVATE_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) return null;
  return url;
}
