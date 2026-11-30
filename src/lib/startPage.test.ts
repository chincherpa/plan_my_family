import { describe, expect, it, vi } from "vitest";
import { START_PAGE_SCRIPT, isAppLaunchRequest, shouldOpenDashboard } from "./startPage";

describe("isAppLaunchRequest", () => {
  const launch = {
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
  };
  const check = (headers: Record<string, string>, pathname = "/calendar") =>
    isAppLaunchRequest(new Headers(headers), pathname);

  it("detects opening the app on a sub page (icon, bookmark, address bar)", () => {
    expect(check(launch)).toBe(true);
    expect(check(launch, "/meals")).toBe(true);
  });

  it("ignores the dashboard itself", () => {
    expect(check(launch, "/")).toBe(false);
  });

  it("stays on the page after a reload", () => {
    expect(check({ ...launch, "cache-control": "max-age=0" })).toBe(false);
    expect(check({ ...launch, "cache-control": "no-cache" })).toBe(false);
  });

  it("ignores navigation from inside the app", () => {
    expect(check({ ...launch, "sec-fetch-site": "same-origin" })).toBe(false);
  });

  it("ignores prefetches and RSC requests of client navigation", () => {
    expect(check({ ...launch, "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" })).toBe(false);
  });

  it("leaves browsers without fetch metadata to the inline script", () => {
    expect(check({})).toBe(false);
  });
});

describe("shouldOpenDashboard", () => {
  it("opens the dashboard when the app is opened on another page", () => {
    expect(shouldOpenDashboard("navigate", "/calendar")).toBe(true);
    expect(shouldOpenDashboard("back_forward", "/meals")).toBe(true);
    expect(shouldOpenDashboard(undefined, "/calendar")).toBe(true);
  });

  it("stays on the page after a reload", () => {
    expect(shouldOpenDashboard("reload", "/calendar")).toBe(false);
  });

  it("does nothing on the dashboard itself", () => {
    expect(shouldOpenDashboard("navigate", "/")).toBe(false);
  });
});

describe("START_PAGE_SCRIPT", () => {
  function run(navigationType: string | undefined, pathname: string) {
    const replace = vi.fn();
    const performance = {
      getEntriesByType: () => (navigationType ? [{ type: navigationType }] : []),
    };
    new Function("performance", "location", START_PAGE_SCRIPT)(performance, { pathname, replace });
    return replace;
  }

  it("redirects to the dashboard before the page is shown", () => {
    expect(run("navigate", "/calendar")).toHaveBeenCalledWith("/");
    expect(run(undefined, "/meals")).toHaveBeenCalledWith("/");
  });

  it("stays put on reload and on the dashboard", () => {
    expect(run("reload", "/calendar")).not.toHaveBeenCalled();
    expect(run("navigate", "/")).not.toHaveBeenCalled();
  });

  it("never throws when the browser lacks the Performance API", () => {
    expect(() => new Function("performance", "location", START_PAGE_SCRIPT)(undefined, {})).not.toThrow();
  });
});
