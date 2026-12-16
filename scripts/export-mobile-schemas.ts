// Writes one JSON Schema per mobile type to `schemas/mobile/<Name>.json`, for
// the phone's Swift side and any other reader that cannot import TypeScript.
//
// NOTE: The output is generated from `src/mobile` and git-ignored. Run it
// with `bun run export:schemas`; nothing in CI or the build needs it.
import { mkdirSync, writeFileSync } from "node:fs";
import { MOBILE_SCHEMAS } from "../src";

const dir = new URL("../schemas/mobile/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const [name, schema] of Object.entries(MOBILE_SCHEMAS)) {
  writeFileSync(
    new URL(`${name}.json`, dir),
    `${JSON.stringify(schema, null, 2)}\n`,
  );
}
console.log(
  `wrote ${Object.keys(MOBILE_SCHEMAS).length} schemas to schemas/mobile/`,
);
