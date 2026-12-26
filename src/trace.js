import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tracePath = path.join(
  process.env.OPERATOR_DATA_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data"),
  "traces.jsonl"
);

export function trace(step) {
  fs.mkdirSync(path.dirname(tracePath), { recursive: true });
  const row = {
    at: new Date().toISOString(),
    trigger: step.trigger || "",
    agent: step.agent || "",
    context_chars: step.context_chars || 0,
    ...(step.sent_chars ? { sent_chars: step.sent_chars } : {}),
    model: step.model || "none-rules",
    cost_usd: step.cost_usd || 0,
    action: step.action || "",
    reason: step.reason || "",
    policy: step.policy || "",
  };
  fs.appendFileSync(tracePath, `${JSON.stringify(row)}\n`);
}
