// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url);
const logo = new URL("cinatra/logo.svg", root);

// The digest of the reviewed file, the A2A project's own icon. A new picture
// means a new digest here and a look at it, in core's tile as well: core drops
// a file that its cleaning step refuses.
const REVIEWED_SHA256 = "2b6384bbffff54aec60932807dbbc75962cc5a34014f8f33ca29fc0eac2cbad0";

describe("cinatra/logo.svg", () => {
  it("is the declared logo, byte for byte the reviewed file", () => {
    const manifest = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
    expect(manifest.cinatra.logo).toBe("./cinatra/logo.svg");
    expect(existsSync(logo)).toBe(true);
    expect(createHash("sha256").update(readFileSync(logo)).digest("hex")).toBe(REVIEWED_SHA256);
  });
});
