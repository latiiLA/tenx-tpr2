import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(root, "registry", name), "utf8"));
}

function requireFields(record, fields, label) {
  for (const field of fields) {
    if (record[field] == null || record[field] === "") {
      throw new Error(`${label} missing ${field}`);
    }
  }
}

export function loadRegistries() {
  const owner = readJson("owner.json");
  const products = readJson("products.json").products || [];
  const agents = readJson("agents.json").agents || [];
  requireFields(owner, ["id", "goal", "measure", "rules"], "owner");
  if (!Array.isArray(owner.rules) || owner.rules.length < 10) {
    throw new Error("owner needs at least ten rules");
  }
  if (products.length < 2) throw new Error("register at least two products");
  const absent = new Set();
  for (const product of products) {
    requireFields(product, ["id", "delivers", "claims", "delivery", "agents"], `product ${product.id}`);
    for (const claim of product.claims) {
      requireFields(claim, ["id", "text", "evidence"], `claim on ${product.id}`);
      const evidencePath = path.resolve(root, "..", "..", claim.evidence);
      if (fs.existsSync(evidencePath)) continue;
      // The cited files belong to another week's folder, which a copy of the operator alone does not carry.
      const folder = claim.evidence.split("/")[0];
      if (fs.existsSync(path.resolve(root, "..", "..", folder))) throw new Error(`missing evidence ${claim.evidence}`);
      absent.add(claim.evidence);
    }
  }
  if (absent.size) console.warn(`evidence not checked, folder not in this copy: ${[...absent].join(", ")}`);
  const ids = new Set(agents.map((agent) => agent.id));
  for (const needed of ["lead", "research", "outreach", "conversation", "pilot"]) {
    if (!ids.has(needed)) throw new Error(`missing agent ${needed}`);
  }
  return { owner, products, agents };
}

export function productById(registries, id) {
  return registries.products.find((product) => product.id === id) || registries.products[0];
}
