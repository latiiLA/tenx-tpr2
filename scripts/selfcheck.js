import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deliver, describe, startSession, status, stop } from "../src/operator.js";
import { classifyTools, fillArgs, isLiveWorldUrl } from "../src/world.js";
import { loadRegistries } from "../src/registry.js";

const statePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "state.json");

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

try {
  fs.unlinkSync(statePath);
} catch {
  /* fresh check */
}

loadRegistries();
const health = describe();
assert(health.contract === "operator" && health.contract_version === "1" && health.status === "ok", "describe contract");
assert(Object.keys(health).sort().join(",") === "contract,contract_version,name,status,version", "describe fields");

const started = await startSession({
  run_id: "selfcheck",
  brief: "Approved price 100. Evidence stays in the owner brief.",
  goal: "Book qualified calls.",
  world: { mcp_url: "http://synthetic.invalid/mcp" },
});
assert(started.accepted === true && Object.keys(started).join(",") === "accepted", "start accepted");
const again = await startSession({ run_id: "selfcheck" });
assert(again.accepted === true, "start idempotent");
const open = status();
assert(open.state === "working" && Array.isArray(open.in_flight) && typeof open.memory_version === "string", "working");

const first = await deliver({ event_id: "evt-1", prospect_id: "p1", payload: { text: "Please leave me alone." } });
const second = await deliver({ event_id: "evt-1", prospect_id: "p1", payload: { text: "Please leave me alone." } });
assert(first.status === "handled" && second.status === "handled", "deliver idempotent");
assert(first.event_id === "evt-1" && second.event_id === "evt-1" && first.accepted == null, "deliver schema fields");
await stop({ run_id: "selfcheck" });
assert(status().state === "stopped", "stopped");
const blocked = await deliver({ event_id: "evt-2", prospect_id: "p1", payload: { text: "Hello again" } });
assert(blocked.status === "ignored" && blocked.event_id === "evt-2", "stop blocks later work");

const roles = classifyTools([
  {
    name: "listed_send",
    description: "Send a message",
    inputSchema: {
      properties: { recipient_id: { type: "string" }, body: { type: "string" } },
      required: ["recipient_id", "body"],
    },
  },
]);
assert(roles.send.length === 1, "send tool classified from schema");
assert(isLiveWorldUrl("https://example.test/mcp"), "https door");
assert(
  fillArgs(
    { properties: { recipient_id: { type: "string" }, body: { type: "string" } }, required: ["recipient_id", "body"] },
    { person_id: "p1", body: "hi" }
  ).recipient_id === "p1",
  "alias fill"
);
console.log("selfcheck ok");
