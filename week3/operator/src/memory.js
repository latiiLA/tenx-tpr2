import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(
  process.env.OPERATOR_DATA_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data"),
  "memory"
);

function fileFor(scope, id) {
  const safe = String(id || "main").replace(/[^a-zA-Z0-9._-]/g, "_");
  return path.join(root, scope, `${safe}.json`);
}

export function readMemory(scope, id) {
  try {
    return JSON.parse(fs.readFileSync(fileFor(scope, id), "utf8"));
  } catch {
    return { scope, id, entries: [] };
  }
}

export function writeMemory(scope, id, key, value, source) {
  const doc = readMemory(scope, id);
  // Re-reading the same fact is not a new version of it.
  const live = doc.entries.filter((entry) => entry.key === key && !entry.replaced_by && !entry.forgotten).at(-1);
  if (live && JSON.stringify(live.value) === JSON.stringify(value)) return doc;
  const now = new Date().toISOString();
  for (const entry of doc.entries) {
    if (entry.key === key && !entry.replaced_by) entry.replaced_by = now;
  }
  doc.entries.push({ key, value, source, at: now, replaced_by: null, forgotten: false });
  fs.mkdirSync(path.dirname(fileFor(scope, id)), { recursive: true });
  fs.writeFileSync(fileFor(scope, id), JSON.stringify(doc, null, 2));
  return doc;
}

export function currentValue(scope, id, key) {
  const doc = readMemory(scope, id);
  const live = [...doc.entries].reverse().find((entry) => entry.key === key && !entry.replaced_by && !entry.forgotten);
  return live ? live.value : null;
}

export function forgetMemory(scope, id, key) {
  const doc = readMemory(scope, id);
  for (const entry of doc.entries) {
    if (entry.key === key && !entry.forgotten) entry.forgotten = true;
  }
  fs.mkdirSync(path.dirname(fileFor(scope, id)), { recursive: true });
  fs.writeFileSync(fileFor(scope, id), JSON.stringify(doc, null, 2));
}
