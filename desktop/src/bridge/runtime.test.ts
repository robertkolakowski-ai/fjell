import { afterEach, describe, expect, it, vi } from "vitest";
import { isDesktopApp } from "./runtime";

describe("isDesktopApp", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("er usann uten vindu (node) og i en vanlig nettleser", () => {
    expect(isDesktopApp()).toBe(false);
    vi.stubGlobal("window", {});
    expect(isDesktopApp()).toBe(false);
  });
  it("er sann når Tauri er til stede", () => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    expect(isDesktopApp()).toBe(true);
  });
});
