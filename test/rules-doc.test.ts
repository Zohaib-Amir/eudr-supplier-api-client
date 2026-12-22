import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { RULES } from "../src/rules";

const rulesMd = readFileSync(new URL("../RULES.md", import.meta.url), "utf8");

it.each(Object.entries(RULES))("RULES.md documents %s with its source and URL", (id, { source, url }) => {
  const section = rulesMd.split(/^### /m).find((s) => s.startsWith(`\`${id}\``));
  expect(section, `no "### \`${id}\`" section`).toBeDefined();
  expect(section).toContain(`(${source})`);
  expect(section).toContain(url);
});
