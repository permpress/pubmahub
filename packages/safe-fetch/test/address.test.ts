import { describe, expect, test } from "vitest";
import { isPublicAddress } from "../src/index.ts";
import { checkUrl } from "../src/url.ts";

describe("addresses", () => {
  test.each([
    "0.0.0.0", "10.1.2.3", "100.64.0.1", "100.127.255.255", "127.0.0.1", "127.255.255.254",
    "169.254.169.254", "168.63.129.16", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.0.2.1", "192.88.99.1",
    "192.168.1.1", "198.18.0.1", "198.19.255.255", "198.51.100.1", "203.0.113.9", "224.0.0.1",
    "240.0.0.1", "255.255.255.255",
    "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:93.184.216.34", "::127.0.0.1",
    "64:ff9b::7f00:1", "64:ff9b:1::1", "100::1", "2001::1", "2001:db8::1", "2002:7f00:1::",
    "3fff::1", "5f00::1", "fc00::1", "fd12:3456::1", "fe80::1", "fe80::1%en0", "ff02::1",
    "", "example.com", "127.1", "010.0.0.1", "256.1.1.1", "1.2.3", "1::2::3", ":::", "12345::",
    "1:2:3:4:5:6:7:8:9", "1:2:3:4:5:6:7::8", "[::1]",
  ])("%j is not public", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  test.each([
    "1.1.1.1", "168.63.129.15", "8.8.8.8", "93.184.216.34", "100.63.255.255", "100.128.0.0", "172.15.255.255",
    "172.32.0.0", "192.0.1.1", "198.17.255.255", "198.20.0.0", "223.255.255.255",
    "2606:4700:4700::1111", "2001:4860:4860::8888", "2001:200::1", "2a00:1450:4001::200e",
    "2606:4700:0:0:0:0:0:1", "2606:4700::1.2.3.4",
  ])("%j is public", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe("addresses in URLs", () => {
  test.each([
    "http://127.0.0.1/", "http://2130706433/", "http://0x7f.0.0.1/", "http://0177.0.0.1/",
    "http://127.1/", "http://0/", "http://127.0.0.1./", "http://%31%32%37.0.0.1/",
    "http://１２７.０.０.１/", "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/", "http://[::ffff:169.254.169.254]/", "http://[fd00::1]/",
    "http://localhost/", "http://localhost../", "http://intranet../", "http://a.internal../", "http://LOCALHOST./", "http://a.localhost/", "http://printer.local/",
    "http://metadata.google.internal/", "http://router.home.arpa/", "http://intranet/",
    "file:///etc/passwd", "ftp://example.com/", "data:text/plain,hi", "gopher://example.com/",
    "http://user@example.com/", "http://:secret@example.com/", "http://example.com:22/",
    "http://example.com:6379/", "not a url", "/relative",
  ])("%j is refused", (url) => {
    expect(checkUrl(url)).toBeNull();
  });

  test.each([
    "http://example.com/feed", "https://example.com:443/", "http://example.com:8080/",
    "https://example.com:8443/", "https://93.184.216.34/", "https://[2606:4700:4700::1111]/",
    "https://bücher.example.com/",
  ])("%j is allowed", (url) => {
    expect(checkUrl(url)).not.toBeNull();
  });
});
