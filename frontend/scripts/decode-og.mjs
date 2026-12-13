// SPDX-License-Identifier: MIT
// Materializes public/og.png (social preview card) from the committed
// base64 source. The PNG is kept as text in the repo so it survives
// text-only tooling; this runs before dev/build (see package.json).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const b64 = readFileSync(join(root, "scripts", "og.png.b64"), "utf8");
writeFileSync(join(root, "public", "og.png"), Buffer.from(b64, "base64"));
console.log("Wrote public/og.png from scripts/og.png.b64");
