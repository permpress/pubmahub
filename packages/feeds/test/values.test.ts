import { expect, test } from "vitest";
import { isoDate, seconds } from "../src/values.ts";

test.each([
  ["Tue, 03 Mar 2026 10:30:00 GMT", "2026-03-03T10:30:00.000Z"],
  ["Tue, 03 Mar 2026 10:30:00 +0200", "2026-03-03T08:30:00.000Z"],
  ["3 Mar 2026 10:30 PDT", "2026-03-03T17:30:00.000Z"],
  ["Tue, 03 Mar 2026 10:30:00 CET", "2026-03-03T09:30:00.000Z"],
  ["Tue, 03 Mar 2026 10:30:00", "2026-03-03T10:30:00.000Z"],
  ["2026-03-03T10:30:00Z", "2026-03-03T10:30:00.000Z"],
  ["2026-03-03 10:30", "2026-03-03T10:30:00.000Z"],
  ["2026-03-03T10:30:00.5-05:00", "2026-03-03T15:30:00.500Z"],
  ["2026-03-03", "2026-03-03T00:00:00.000Z"],
])("reads the date %j", (written, expected) => {
  expect(isoDate(written)).toBe(expected);
});

test.each([undefined, "", "yesterday", "2026", "12", "Tue, 03 Mar 2026 10:30:00 XYZT", "2026-13-45"])("reads no date from %j", (written) => {
  expect(isoDate(written)).toBeUndefined();
});

test.each([["90", 90], ["1:30", 90], ["0:01:30", 90], ["90.6", 91], ["a", undefined], ["1:2:3:4", undefined], ["", undefined]])(
  "reads the duration %j",
  (written, expected) => {
    expect(seconds(written as string)).toBe(expected);
  },
);
