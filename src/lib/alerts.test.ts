import { describe, expect, it } from "vitest";
import { alertKey, dueAlerts } from "./alerts";

const T = 1_800_000_000;
const changes = [
  { time: T + 20 * 60, from: "24L", to: "06R" },
  { time: T + 3 * 3600, from: "06R", to: "24L" },
];

describe("dueAlerts", () => {
  it("returns changes within the lead time that haven't been sent", () => {
    expect(dueAlerts("LTFJ", changes, T, new Set())).toEqual([changes[0]]);
    expect(dueAlerts("LTFJ", changes, T, new Set([alertKey("LTFJ", changes[0])]))).toEqual([]);
  });

  it("ignores changes too far ahead or long past", () => {
    expect(dueAlerts("LTFJ", changes, T - 3600, new Set())).toEqual([]);
    // Five minutes after the change: still worth telling; an hour after: not.
    expect(dueAlerts("LTFJ", changes, T + 25 * 60, new Set())).toEqual([changes[0]]);
    expect(dueAlerts("LTFJ", changes, T + 80 * 60, new Set())).toEqual([]);
  });

  it("keys alerts by airport, time and new runway", () => {
    expect(alertKey("LTFJ", changes[0])).not.toBe(alertKey("LTFM", changes[0]));
    expect(alertKey("LTFJ", { time: T, to: null })).toBe(`LTFJ|${T}|none`);
  });
});
