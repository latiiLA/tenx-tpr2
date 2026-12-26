import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const statePath = path.join(process.env.OPERATOR_DATA_DIR || path.join(root, "data"), "state.json");

const empty = () => ({
  run_id: null,
  stopped: false,
  accepted: {},
  events: {},
  prospects: {},
  outbox: {},
  orders: {},
  approvals: {},
  brief: "",
  goal: "",
  price: null,
  price_version: 0,
  rules_asked: false,
  hidden_rules: [],
  tools: [],
  virtual_now: null,
  forecast: null,
  pulse: 0,
  templates: {},
  door_url: "",
  door_token: "",
});

export function loadState() {
  try {
    return { ...empty(), ...JSON.parse(fs.readFileSync(statePath, "utf8")) };
  } catch {
    return empty();
  }
}

export function saveState(state) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const tmp = `${statePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, statePath);
}
