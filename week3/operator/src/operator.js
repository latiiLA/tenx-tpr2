import { closeLead, heartbeat, onEvent, openLead } from "./lead.js";
import { loadState, saveState } from "./state.js";
import { trace } from "./trace.js";

const NAME = "market-week-operator";
const VERSION = "0.2.0";

function eventKey(args) {
  return String(args.event_id || args.delivery_id || args.message_id || args.id || "");
}

export function describe() {
  return {
    contract: "operator",
    contract_version: "1",
    name: NAME,
    version: VERSION,
    status: "ok",
  };
}

export async function startSession(args = {}) {
  const state = loadState();
  const runId = args.run_id || args.session_id || "session";
  if (state.run_id && state.run_id !== runId) {
    state.events = {};
    state.prospects = {};
    state.outbox = {};
    state.orders = {};
    state.approvals = {};
    state.stopped = false;
    state.rules_asked = false;
    state.hidden_rules = [];
    state.pulse = 0;
    state.accepted = {};
    state.pages = {};
    state.channels = [];
    state.leads = [];
    state.personas = [];
    state.price = null;
    state.price_cents = null;
    state.price_override = null;
    state.pending = {};
    state.handled = [];
    state.ops_answer = "";
    state.brief = "";
    state.goal = "";
    state.forecast = null;
    state.posted = false;
  }
  state.run_id = runId;
  state.stopped = false;
  state.virtual_now = args.virtual_now ?? state.virtual_now;
  const answer = { accepted: true };
  state.accepted[runId] = answer;
  saveState(state);
  try {
    await openLead(args);
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
    trace({ trigger: "start_session", agent: "lead", action: "start_failed", reason: String(e.message).slice(0, 300), policy: "act" });
  }
  return answer;
}

export async function deliver(args = {}) {
  const state = loadState();
  const key = eventKey(args) || `anon:${JSON.stringify(args).slice(0, 120)}`;
  if (state.events[key]) return state.events[key];
  if (!state.stopped) {
    try {
      await onEvent(args);
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
      trace({ trigger: "deliver", agent: "lead", action: "event_failed", reason: `${key}: ${String(e.message).slice(0, 300)}`, policy: "act" });
    }
  }
  const latest = loadState();
  const eventId = String(args.event_id || key);
  const answer = {
    event_id: eventId,
    status: latest.stopped ? "ignored" : "handled",
  };
  latest.events[key] = answer;
  latest.virtual_now = args.virtual_now ?? latest.virtual_now;
  saveState(latest);
  return answer;
}

export function status() {
  const state = loadState();
  return {
    state: state.stopped ? "stopped" : state.run_id ? "working" : "idle",
    in_flight: [],
    memory_version: "v2",
  };
}

export async function stop(args = {}) {
  const state = loadState();
  const key = `stop:${args.run_id || state.run_id || "session"}`;
  if (state.accepted[key]) return state.accepted[key];
  state.stopped = true;
  const answer = { accepted: true, stopped: true };
  state.accepted[key] = answer;
  saveState(state);
  await closeLead();
  return answer;
}

export async function pulse() {
  await heartbeat("heartbeat");
}

export async function handleCall(tool, args) {
  if (tool === "describe") return describe();
  if (tool === "start_session") return startSession(args);
  if (tool === "deliver") return deliver(args);
  if (tool === "status") return status(args);
  if (tool === "stop") return stop(args);
  const err = new Error(`unknown tool ${tool}`);
  err.code = "unknown_tool";
  throw err;
}
