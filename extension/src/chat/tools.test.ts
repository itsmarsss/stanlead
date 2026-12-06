import { describe, expect, it } from "vitest";
import { refuseTool } from "./tools";

const t = [{ runId: "r_1", dId: "leonice", name: "Leonice Cheung", org: "Shopify" }];

describe("client tool guards (D54, D55)", () => {
  it("refuses the LinkedIn tools when LinkedIn is off", () => {
    expect(refuseTool("linkedin_mutuals", { targets: t }, false)).toMatch(/LinkedIn is off/);
    expect(refuseTool("linkedin_sync_connections", {}, false)).toMatch(/LinkedIn is off/);
    expect(refuseTool("browse", { url: "https://www.linkedin.com/in/x/" }, false)).toMatch(/LinkedIn is off/);
  });
  it("allows them when on, with well-formed targets only", () => {
    expect(refuseTool("linkedin_mutuals", { targets: t }, true)).toBeNull();
    expect(refuseTool("linkedin_sync_connections", { cap: 50 }, true)).toBeNull();
    expect(refuseTool("linkedin_mutuals", { targets: [] }, true)).toMatch(/needs targets/);
    expect(refuseTool("linkedin_mutuals", { targets: [{ name: "x" }] }, true)).toMatch(/needs targets/);
  });
  it("browse takes only http(s) urls; unknown tools are refused", () => {
    expect(refuseTool("browse", { url: "https://rachelmills.com" }, false)).toBeNull();
    expect(refuseTool("browse", { url: "file:///etc/passwd" }, true)).toMatch(/http/);
    expect(refuseTool("browse", {}, true)).toMatch(/http/);
    expect(refuseTool("click_connect", {}, true)).toMatch(/doesn't know/);
  });
});
