#!/usr/bin/env node
/**
 * SPEC.md is canonical HERE, in the neutral flagship (protocol/SPEC.md →
 * silverprotocol/AgJSON). Each language SDK vendors a byte-identical
 * follower copy so its own self-contained drift gate (e.g. the TypeScript
 * SDK's check-spec-drift.mjs, which compares SPEC.md ↔ agjson.ts and runs in
 * the public typescript-sdk repo where protocol/ does not exist) can resolve
 * a SPEC.md next to its schema.
 *
 * The canonical spec is a set of files (SPEC.md and the files it names, see
 * join-spec.mjs). A follower is ONE file: the set joined in one piece, so a
 * gate that reads a follower reads every item and every note.
 *
 * This script propagates the canonical spec to those followers.
 *
 *   node protocol/scripts/sync-spec.mjs           # copy canonical -> every follower
 *   node protocol/scripts/sync-spec.mjs --check    # fail if any follower has drifted
 *
 * Run --check in CI / before any subtree push so a stale SDK copy never ships.
 */
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { joinSpec } from "./join-spec.mjs";

const root = resolve(import.meta.dirname, "..", "..");

// every SDK path that vendors a follower copy of the spec
const followers = [resolve(root, "sdks", "typescript", "SPEC.md")];

const check = process.argv.includes("--check");
const src = await joinSpec();

let drift = false;
for (const follower of followers) {
  const rel = follower.slice(root.length + 1);
  if (check) {
    const cur = await readFile(follower, "utf8").catch(() => null);
    if (cur !== src) {
      console.error(`✗ ${rel} has drifted from the canonical files of protocol/, joined`);
      drift = true;
    } else {
      console.log(`✓ ${rel} is in sync`);
    }
  } else {
    await writeFile(follower, src);
    console.log(`✓ Synced ${rel} (${src.length} bytes) from the files of protocol/, joined`);
  }
}

if (check && drift) {
  console.error("\n  Fix with: node protocol/scripts/sync-spec.mjs");
  process.exit(1);
}
