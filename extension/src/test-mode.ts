// The real-Chrome test's override (D59), set only by `STANLEAD_TEST_LI_ORIGIN=… node extension/build.mjs`,
// which builds into extension/dist-test (never dist/ or the zip). The shipped build defines it as null.
// liOrigin: the local fixture that stands in for https://www.linkedin.com; stepMs: a shorter pace;
// noCdp: never attach the debugger (to measure the page-script fallback).
declare const __STANLEAD_TEST__: { liOrigin: string; stepMs?: number; noCdp?: boolean } | null | undefined;

export const TEST_MODE = typeof __STANLEAD_TEST__ === "object" && __STANLEAD_TEST__ ? __STANLEAD_TEST__ : null;
