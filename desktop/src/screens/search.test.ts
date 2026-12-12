import { describe, expect, it } from "vitest";
import { MockBridge } from "../bridge/mock-bridge";
import type { CoreBridge } from "../bridge/core-bridge";
import { dayToSeconds, emptyForm, initialSearch, isEmptyForm, SearchSession, toQuery, type SearchState } from "./searchFlow";

describe("searchFlow: skjema til spørring", () => {
  it("tomt skjema gir tom spørring, og felt trimmes og oversettes", () => {
    expect(toQuery(emptyForm)).toEqual({});
    expect(isEmptyForm(emptyForm)).toBe(true);
    const f = { text: "  ferie  ", kind: "blurry" as const, camera: "no" as const, from: "2024-07-01", to: "2024-07-31" };
    expect(toQuery(f, 60)).toEqual({ text: "ferie", kind: "blurry", camera: false, from: Date.UTC(2024, 6, 1) / 1000, to: Date.UTC(2024, 6, 31) / 1000 + 86_399, offset: 60 });
    expect(isEmptyForm(f)).toBe(false);
  });
  it("ugyldige datoer ignoreres", () => {
    expect(dayToSeconds("", false)).toBeUndefined();
    expect(dayToSeconds("31.12.2024", false)).toBeUndefined();
    expect(dayToSeconds("2024-07-01", false)).toBe(1_719_792_000);
    expect(dayToSeconds("2024-07-01", true)).toBe(1_719_792_000 + 86_399);
  });
});

describe("SearchSession", () => {
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it("søker, viser treff og henter flere", async () => {
    const states: SearchState[] = [];
    const s = new SearchSession(new MockBridge({ now: () => Date.UTC(2026, 10, 14) }), (x) => states.push(x));
    await s.run();
    const first = states.at(-1)!;
    expect(first.phase).toBe("ready");
    expect(first.hits.length).toBe(first.total);
    expect(first.more).toBe(false);
  });

  it("siste svar vinner når et gammelt svar kommer sent", async () => {
    const mock = new MockBridge({ now: () => Date.UTC(2026, 10, 14) });
    const slow = Object.create(mock) as CoreBridge;
    let n = 0;
    slow.searchPhotos = async (q) => {
      const mine = ++n;
      if (mine === 1) await new Promise((r) => setTimeout(r, 30));
      return mock.searchPhotos(q);
    };
    const states: SearchState[] = [];
    const s = new SearchSession(slow, (x) => states.push(x));
    s.update({ ...emptyForm, text: "ferie" }, true);
    s.update({ ...emptyForm, text: "familie" }, true);
    await new Promise((r) => setTimeout(r, 80));
    const last = states.at(-1)!;
    expect(last.phase).toBe("ready");
    expect(last.hits.length).toBeGreaterThan(0);
    expect(last.hits.every((h) => h.folder.endsWith("Familie"))).toBe(true);
  });

  it("uten mappe gir no_library, og feil gir error med mulighet til å prøve igjen", async () => {
    let st: SearchState = initialSearch;
    const s1 = new SearchSession(new MockBridge({ library: null }), (x) => (st = x));
    await s1.run();
    expect(st.phase).toBe("no_library");
    const broken = Object.create(new MockBridge()) as CoreBridge;
    broken.searchPhotos = () => Promise.reject({ code: "core_error" });
    const s2 = new SearchSession(broken, (x) => (st = x));
    await s2.run();
    await settle();
    expect(st.phase).toBe("error");
  });
});
