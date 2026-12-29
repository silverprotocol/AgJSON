#!/usr/bin/env node
/**
 * The specification is a set of files (see "The files of this specification"
 * in SPEC.md). SPEC.md names each of the other files on a line of its own:
 *
 *   <!-- agjson:part CONFORMANCE.md -->
 *
 * and each of those files holds its text after a line that reads
 *
 *   <!-- agjson:body -->
 *
 * Each file states the spec version above that line, as SPEC.md does in its
 * head; a set whose version strings differ is refused.
 *
 * This script puts each file's text in the place of the line that names it
 * and gives the specification in one piece.
 *
 *   node protocol/scripts/join-spec.mjs                 # print the joined text
 *   node protocol/scripts/join-spec.mjs --sha256        # print its SHA-256
 *   node protocol/scripts/join-spec.mjs --equals <file> # exit 1 unless equal to <file>
 */
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const dir = resolve(import.meta.dirname, "..");
const PART = /^<!-- agjson:part ([A-Z]+\.md) -->$/;
const BODY = "<!-- agjson:body -->";
// each file states the spec version in its head; a set whose strings differ is refused
const VERSION = /Spec version: `([^`]+)`/;

export async function joinSpec(from = dir) {
  const main = (await readFile(resolve(from, "SPEC.md"), "utf8")).split("\n");
  const version = VERSION.exec(main.join("\n"))?.[1];
  if (!version) throw new Error("SPEC.md states no spec version");
  const seen = new Set();
  const out = [];
  for (const line of main) {
    const m = PART.exec(line);
    if (!m) {
      // a slip in a line that names a part must not pass as a comment
      if (line.includes("agjson:")) throw new Error(`SPEC.md: not a part line: ${line}`);
      out.push(line);
      continue;
    }
    if (seen.has(m[1])) throw new Error(`${m[1]} is named twice in SPEC.md`);
    seen.add(m[1]);
    const whole = await readFile(resolve(from, m[1]), "utf8");
    if (!whole.endsWith("\n")) throw new Error(`${m[1]} does not end with a line break`);
    const part = whole.split("\n");
    const at = part.indexOf(BODY);
    const own = VERSION.exec(part.slice(0, at < 0 ? 0 : at).join("\n"))?.[1];
    if (own !== version) {
      throw new Error(`${m[1]} states spec version ${own}, SPEC.md states ${version}`);
    }
    if (at < 0 || part.indexOf(BODY, at + 1) >= 0) {
      throw new Error(`${m[1]} needs exactly one "${BODY}" line`);
    }
    const body = part.slice(at + 1);
    if (body.at(-1) === "") body.pop(); // the file's own final newline
    if (body.some((l) => PART.test(l))) throw new Error(`${m[1]} names a part itself`);
    out.push(...body);
  }
  if (seen.size === 0) throw new Error("SPEC.md names no part");
  // a file that holds a body line and that SPEC.md does not name is a part nobody reads
  for (const name of await readdir(from)) {
    if (!name.endsWith(".md") || name === "SPEC.md" || seen.has(name)) continue;
    const text = await readFile(resolve(from, name), "utf8");
    if (text.split("\n").includes(BODY)) throw new Error(`${name} holds a body line and SPEC.md does not name it`);
  }
  return out.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = await joinSpec();
  const i = process.argv.indexOf("--equals");
  if (i > 0) {
    const other = await readFile(resolve(process.argv[i + 1]), "utf8");
    if (other !== text) {
      console.error("✗ the joined files differ from " + process.argv[i + 1]);
      process.exit(1);
    }
    console.log("✓ the joined files equal " + process.argv[i + 1]);
  } else if (process.argv.includes("--sha256")) {
    console.log(createHash("sha256").update(text).digest("hex"));
  } else {
    process.stdout.write(text);
  }
}
