// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url);
const svg = readFileSync(new URL("cinatra/logo.svg", root), "utf8");

// The mark is the A2A project's own icon in one colour. Core keeps a declared
// `cinatra.logo` as it is or drops it whole (sanitizeSvgToDataUri in
// cinatra-ai/cinatra), so the file is held to the few elements and attributes
// it uses, all of which that step allows, and to its size limit.
describe("cinatra/logo.svg", () => {
  it("is the declared logo and every shape of it has the A2A colour", () => {
    const manifest = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
    expect(manifest.cinatra.logo).toBe("./cinatra/logo.svg");

    expect(Buffer.byteLength(svg, "utf8")).toBeLessThanOrEqual(16 * 1024);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[-\d. ]+"><title>A2A<\/title>/);

    const shapes = [...svg.matchAll(/<([^/\s>]+)([^>]*)>/g)].filter(
      ([, tag]) => !["svg", "title", "desc"].includes(tag),
    );
    expect(shapes).toHaveLength(5);
    for (const [element, tag, attributes] of shapes) {
      expect(["path", "polygon"], element).toContain(tag);
      expect(attributes.match(/\sfill="([^"]*)"/)?.[1], element).toBe("#2874d7");
      const names = [...attributes.matchAll(/\s([^\s=]+)=/g)].map((match) => match[1]).sort();
      expect(names, element).toEqual(tag === "path" ? ["d", "fill"] : ["fill", "points"]);
    }
  });
});
