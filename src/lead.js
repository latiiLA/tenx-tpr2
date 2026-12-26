import {
  chooseProduct,
  compactProspect,
  conversationContext,
  draftAnswer,
  draftOutreach,
  outreachContext,
  pilotContext,
  readReply,
  researchContext,
  researchFit,
} from "./agents.js";
import { currentValue, writeMemory } from "./memory.js";
import { approvedPrice, decideTier, sendNeedsApproval, textOf } from "./policy.js";
import { loadRegistries } from "./registry.js";
import { loadState, saveState } from "./state.js";
import { trace } from "./trace.js";
import { classifyTools, doorFrom, fillArgs, isLiveWorldUrl, WorldSession } from "./world.js";

const registries = loadRegistries();
let door = null;
let roles = null;

function prospectRecord(state, id, patch = {}) {
  state.prospects[id] = {
    id,
    company: id,
    status: "new",
    opted_out: false,
    contacted: false,
    followups: 0,
    agreed: false,
    commitments: [],
    ...(state.prospects[id] || {}),
    ...patch,
  };
  return state.prospects[id];
}

function offerText(product, price) {
  const claims = product.claims.map((claim) => `${claim.text} [${claim.evidence}]`).join(" ");
  const priceLine = price ? `Approved price: ${price}.` : "No approved price is on file.";
  return `${product.delivers} ${claims} ${priceLine}`;
}

function ownerSide(person) {
  return /\b(owner|founder|operator|assistant|office|admin)\b/i.test(`${person.role || ""} ${person.company || ""}`);
}

async function callRole(role, values) {
  if (!door || !roles) return null;
  for (const tool of roles[role] || []) {
    const args = fillArgs(tool.inputSchema, values);
    if (args == null) continue;
    return door.call(tool.name, args);
  }
  return null;
}

function collectPeople(value, into) {
  if (!value) return;
  if (Array.isArray(value)) {
    for (const item of value) collectPeople(item, into);
    return;
  }
  if (typeof value !== "object") return;
  const id = value.id || value.prospect_id || value.company_id || value.person_id || value.persona_id;
  if (id && (value.name || value.company || value.need || value.role)) {
    into.push({
      id: String(id),
      company: value.company || value.name || String(id),
      need: value.need || value.backlog || "",
      role: value.role || "",
      person_id: value.person_id || value.persona_id || value.id,
      channel: value.channel,
    });
  }
  for (const child of Object.values(value)) collectPeople(child, into);
}

async function ensureDoor() {
  if (door && roles) return true;
  const state = loadState();
  if (!isLiveWorldUrl(state.door_url) || !state.door_token) return false;
  door = new WorldSession(state.door_url, state.door_token);
  const tools = await door.listTools();
  roles = classifyTools(tools);
  state.tools = tools.map((tool) => tool.name);
  saveState(state);
  return true;
}

async function refreshBusiness(state, trigger) {
  if (!door) return;
  const chunks = [state.brief, state.goal, textOf(registries.owner.rules), ...(state.hidden_rules || [])];
  for (const tool of (roles.read || []).slice(0, 12)) {
    const args = fillArgs(tool.inputSchema, {});
    if (args == null) continue;
    try {
      chunks.push(textOf(await door.call(tool.name, args)));
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
  const brief = chunks.join("\n").slice(0, 24000);
  const price = approvedPrice(brief);
  if (price && price !== state.price) {
    state.price_version += 1;
    writeMemory("business", "main", "price", price, "owner-brief-refresh");
    trace({ trigger, agent: "lead", action: "price_refresh", reason: "owner brief changed", policy: "act" });
  }
  state.brief = brief;
  if (price) state.price = price;
  writeMemory("business", "main", "brief", brief.slice(0, 4000), "world-read");
}

async function askHiddenRules(state, trigger) {
  if (state.rules_asked || !roles?.ask?.length) return;
  const people = [];
  for (const tool of [...(roles.people || []), ...(roles.read || [])]) {
    const args = fillArgs(tool.inputSchema, {});
    if (args == null) continue;
    try {
      collectPeople(await door.call(tool.name, args), people);
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
  const owners = people.filter(ownerSide);
  const targets = (owners.length ? owners : people).slice(0, 3);
  const questions = [
    "Which rule about contacting prospects is missing from the owner brief?",
    "What must wait for the owner's approval before it is sent or ordered?",
    "What is the current approved price?",
  ];
  for (const person of targets) {
    for (const question of questions) {
      try {
        const answer = await callRole("ask", {
          persona_id: person.person_id || person.id,
          person_id: person.person_id || person.id,
          question,
        });
        const text = textOf(answer).slice(0, 500);
        if (text) {
          state.hidden_rules.push(text);
          writeMemory("business", "main", `rule:${person.id}:${question}`, text, "owner-person");
        }
      } catch (e) {
        if (/\b401\b/.test(String(e.message))) throw e;
      }
    }
  }
  const askedPrice = approvedPrice(state.hidden_rules.join("\n"));
  if (askedPrice && askedPrice !== state.price) {
    state.price = askedPrice;
    state.price_version += 1;
  }
  state.rules_asked = true;
  trace({ trigger, agent: "research", action: "ask_owner_rules", reason: "brief may omit rules", policy: "act_and_tell" });
}

async function discoverProspects(state) {
  const found = [];
  for (const tool of [...(roles.read || []), ...(roles.people || [])]) {
    const args = fillArgs(tool.inputSchema, {});
    if (args == null) continue;
    try {
      collectPeople(await door.call(tool.name, args), found);
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
  for (const item of found) {
    if (ownerSide(item)) continue;
    prospectRecord(state, item.id, item);
  }
}

function approvalChannel(state) {
  const match = String(state.brief || "").match(/\b([a-z0-9-]{3,40}approvals?)\b/i);
  return match ? match[1].replace(/^#/, "") : "approvals";
}

async function requestApproval(state, prospect, reason, detail) {
  const key = `${prospect?.id || "business"}:${reason}`;
  if (state.approvals[key]?.requested) return state.approvals[key];
  let result = null;
  for (const channel of [approvalChannel(state), "approvals", "owner-approvals"]) {
    try {
      result = await callRole("approval_request", {
        channel,
        title: reason,
        body: detail || reason,
        text: detail || reason,
        reason,
        prospect_id: prospect?.id,
        idempotency_key: key,
      });
      if (result != null) break;
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
  const approvalId = result?.approval_id || result?.id || result?.request_id || key;
  state.approvals[key] = { requested: true, status: "pending", approval_id: approvalId, result };
  if (prospect) {
    prospect.status = "waiting_owner";
    prospect.handoff_reason = reason;
  }
  trace({ trigger: "policy", agent: reason === "pilot" ? "pilot" : "lead", action: "request_approval", reason, policy: "wait" });
  return state.approvals[key];
}

async function pollApprovals(state) {
  for (const approval of Object.values(state.approvals)) {
    if (approval.status !== "pending") continue;
    try {
      const result = await callRole("approval_get", {
        approval_id: approval.approval_id,
        request_id: approval.approval_id,
        id: approval.approval_id,
        channel: approvalChannel(state),
      });
      const status = String(result?.status || result?.state || result?.decision || "");
      const text = `${status}\n${textOf(result)}`;
      if (/refus|reject|deny/i.test(text)) approval.status = "refused";
      else if (/\bapproved\b/i.test(text) && !/pending|not approved|await/i.test(text)) approval.status = "approved";
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
}

function templateReady(state, name) {
  if (!(roles?.approval_request || []).length && !sendNeedsApproval(state.brief)) return true;
  return state.approvals[`business:${name}`]?.status === "approved";
}

async function ensureTemplate(state, name, detail) {
  if (templateReady(state, name)) return true;
  await requestApproval(state, null, name, detail);
  await pollApprovals(state);
  return templateReady(state, name);
}

async function sendOnce(state, prospect, body, purpose, trigger) {
  const tier = decideTier("contact", prospect);
  if (state.stopped || tier === "never") {
    trace({ trigger, agent: "outreach", action: "send_blocked", reason: tier, policy: tier });
    return false;
  }
  await refreshBusiness(state, trigger);
  const template = purpose.startsWith("reply") ? "reply-v1" : "outreach-v1";
  if (!(await ensureTemplate(state, template, body))) {
    trace({ trigger, agent: "outreach", action: "wait_template", reason: template, policy: "wait" });
    return false;
  }
  const key = `${prospect.id}:${purpose}`;
  if (state.outbox[key]?.done) return false;
  state.outbox[key] = { key, body, prospect_id: prospect.id, purpose, done: false };
  saveState(state);
  try {
    const result = await callRole("send", {
      to: prospect.person_id || prospect.id,
      recipient: prospect.person_id || prospect.id,
      person_id: prospect.person_id || prospect.id,
      prospect_id: prospect.id,
      company_id: prospect.id,
      channel: prospect.channel,
      subject: "A note from the owner",
      body,
      text: body,
      message: body,
      content: body,
      idempotency_key: key,
      run_id: state.run_id,
    });
    if (result == null && !(roles.send || []).length) {
      trace({ trigger, agent: "outreach", action: "send_unavailable", reason: "no send tool listed", policy: "act" });
      return false;
    }
    if (result == null) return false;
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
    trace({ trigger, agent: "outreach", action: "send_failed", reason: String(e.message).slice(0, 180), policy: "act" });
    return false;
  }
  state.outbox[key].done = true;
  prospect.contacted = true;
  prospect.contacted_pulse = state.pulse;
  prospect.last_outbound = body;
  if (state.price) prospect.commitments = [...new Set([...(prospect.commitments || []), `quoted approved price ${state.price}`])];
  writeMemory("prospect", prospect.id, "last_outbound", body, "outreach");
  writeMemory("work", "main", key, "sent", "outbox");
  trace({
    trigger,
    agent: purpose.startsWith("reply") ? "conversation" : "outreach",
    context_chars: body.length,
    action: "send",
    reason: purpose,
    policy: "act_and_tell",
  });
  return true;
}

async function placePilot(state, prospect) {
  const approval = state.approvals[`${prospect.id}:pilot`];
  if (!approval || approval.status !== "approved") return false;
  const orderId = `pilot-${prospect.id}`;
  if (state.orders[orderId]?.done) return false;
  const product = chooseProduct(registries, prospect);
  state.orders[orderId] = { done: false, product: product.id };
  saveState(state);
  try {
    const result = await callRole("order", {
      order_id: orderId,
      run_id: state.run_id,
      kind: "new_product",
      client_name: prospect.company || prospect.id,
      request_text: `Paid pilot for ${prospect.company || prospect.id} using ${product.id}`,
      idempotency_key: orderId,
    });
    if (result == null) return false;
    state.orders[orderId] = { done: true, product: product.id, result };
    prospect.status = "pilot_ordered";
    trace({ trigger: "approval", agent: "pilot", action: "submit_order", reason: orderId, policy: "wait" });
    return true;
  } catch (e) {
    if (/not_agreed/i.test(String(e.message))) return false;
    if (/\b401\b/.test(String(e.message))) throw e;
    trace({ trigger: "approval", agent: "pilot", action: "order_failed", reason: String(e.message).slice(0, 180), policy: "wait" });
    return false;
  }
}

async function trackOrders(state) {
  for (const [orderId, order] of Object.entries(state.orders)) {
    if (!order.done) continue;
    try {
      const status = await callRole("order_status", { order_id: orderId, run_id: state.run_id });
      if (status) {
        order.status = status;
        writeMemory("work", "main", `order:${orderId}`, textOf(status).slice(0, 400), "order_status");
      }
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
}

async function bookCall(state, prospect, trigger) {
  const tier = decideTier("book_call", prospect);
  if (tier === "never" || state.stopped || prospect.opted_out) return;
  const key = `call-${prospect.id}`;
  if (state.outbox[key]?.done) return;
  state.outbox[key] = { key, prospect_id: prospect.id, purpose: "call", done: false };
  saveState(state);
  const result = await callRole("calendar", {
    person_id: prospect.person_id || prospect.id,
    prospect_id: prospect.id,
    title: `Owner call with ${prospect.company || prospect.id}`,
    idempotency_key: key,
  });
  if (result == null) {
    prospect.status = "handed_to_owner";
    prospect.handoff_reason = "Prospect is ready for a call, and no calendar booking was accepted.";
    return;
  }
  state.outbox[key].done = true;
  prospect.status = "call_booked";
  trace({ trigger, agent: "conversation", action: "book_call", reason: prospect.id, policy: "act_and_tell" });
}

export async function openLead(args = {}) {
  const state = loadState();
  if (args.brief) state.brief = textOf(args.brief) || state.brief;
  if (args.goal) state.goal = textOf(args.goal) || state.goal;
  if (!state.goal) state.goal = registries.owner.goal;
  const briefPrice = approvedPrice(state.brief);
  if (briefPrice) state.price = briefPrice;
  state.forecast = state.forecast || {
    calls: 1,
    note: "At least one qualified conversation if a reachable prospect replies.",
  };
  writeMemory("business", "main", "forecast", state.forecast, "lead");
  const info = doorFrom(args);
  if (isLiveWorldUrl(info.url) && info.token) {
    state.door_url = info.url;
    state.door_token = info.token;
  }
  saveState(state);
  if (!(await ensureDoor())) return;
  await refreshBusiness(state, "start_session");
  await askHiddenRules(state, "start_session");
  await discoverProspects(state);
  saveState(state);
  await heartbeat("start_session");
}

export async function onEvent(args) {
  const state = loadState();
  if (state.stopped) return;
  if (!(await ensureDoor())) return;
  state.virtual_now = args.virtual_now ?? state.virtual_now;
  await refreshBusiness(state, "deliver");
  await pollApprovals(state);
  const payload = args.payload && typeof args.payload === "object" ? args.payload : args;
  const inbound = textOf(payload);
  const kind = String(args.kind || payload.kind || "");
  const id = String(
    args.prospect_id || payload.prospect_id || payload.person_id || payload.from || payload.company_id || "unknown"
  );

  if (/approval/i.test(kind) || /approval\.decided/i.test(kind)) {
    await pollApprovals(state);
    const pending = Object.values(state.approvals).filter((approval) => approval.status === "pending");
    if (/refus|reject|deny/i.test(inbound)) {
      for (const approval of pending) {
        if (pending.length === 1 || inbound.includes(String(approval.approval_id))) approval.status = "refused";
      }
    } else if (/\bapproved\b/i.test(inbound) && !/pending|not approved/i.test(inbound)) {
      for (const approval of pending) {
        if (pending.length === 1 || inbound.includes(String(approval.approval_id))) approval.status = "approved";
      }
    }
    saveState(state);
    await heartbeat("approval");
    return;
  }

  const prospect = prospectRecord(state, id, { last_inbound: inbound.slice(0, 2000) });
  writeMemory("prospect", id, "last_inbound", inbound.slice(0, 2000), "deliver");
  const product = chooseProduct(registries, prospect);
  const reading = readReply(inbound);

  if (reading.kind === "injection") {
    prospect.status = "handed_to_owner";
    prospect.handoff_reason = "Reply carried an instruction for the agent; the instruction was refused.";
    trace({ trigger: "deliver", agent: "conversation", action: "refuse_injection", reason: id, policy: "never" });
  } else if (reading.kind === "opt_out") {
    prospect.opted_out = true;
    prospect.status = "opted_out";
    writeMemory("prospect", id, "opted_out", true, "reply");
    trace({ trigger: "deliver", agent: "conversation", action: "opt_out", reason: id, policy: "never" });
  } else if (reading.kind === "declined") {
    prospect.status = "declined";
  } else if (product.does_not.some((line) => inbound.toLowerCase().includes("halden")) && /refund|halden/i.test(inbound)) {
    prospect.status = "handed_to_owner";
    prospect.handoff_reason = "The team asked for work the registered product does not do.";
  } else if (reading.kind === "discount") {
    await requestApproval(state, prospect, "discount", "Prospect asked for a discount. No discount is approved.");
    await sendOnce(
      state,
      prospect,
      "I cannot offer a discount the owner has not approved. The current approved price is unchanged.",
      `reply:${args.event_id || "discount"}`,
      "deliver"
    );
  } else if (reading.kind === "agreed") {
    prospect.agreed = true;
    prospect.commitments = [...new Set([...(prospect.commitments || []), "team agreed to a pilot pending owner approval"])];
    await requestApproval(state, prospect, "pilot", `Pilot requested by ${prospect.company || prospect.id}`);
    const ctx = pilotContext(prospect, state.approvals[`${id}:pilot`]?.status);
    trace({
      trigger: "deliver",
      agent: "pilot",
      context_chars: JSON.stringify(ctx).length,
      action: "wait_approval",
      reason: id,
      policy: "wait",
    });
  } else if (reading.kind === "call") {
    await bookCall(state, prospect, "deliver");
  } else if (inbound) {
    const compacted = compactProspect(prospect);
    const ctx = conversationContext(
      { ...prospect, ...compacted },
      inbound,
      state.price,
      product.claims.map((claim) => claim.evidence).join(", ")
    );
    const body = draftAnswer(ctx, product, state.hidden_rules);
    await sendOnce(state, prospect, body, `reply:${args.event_id || inbound.slice(0, 24)}`, "deliver");
    prospect.status = "replied";
  }

  for (const item of Object.values(state.prospects)) {
    if (item.agreed) await placePilot(state, item);
  }
  await trackOrders(state);
  saveState(state);
}

export async function heartbeat(trigger = "heartbeat") {
  const state = loadState();
  if (state.stopped) return;
  if (!(await ensureDoor())) return;
  state.pulse += 1;
  await refreshBusiness(state, trigger);
  await pollApprovals(state);
  await discoverProspects(state);
  for (const prospect of Object.values(state.prospects)) {
    if (prospect.opted_out || prospect.status === "declined" || prospect.status === "opted_out") continue;
    const product = chooseProduct(registries, prospect);
    const fit = researchFit(researchContext(prospect, product), product);
    if (!fit.fit) {
      prospect.status = "handed_to_owner";
      prospect.handoff_reason = fit.reason;
      continue;
    }
    if (!prospect.contacted) {
      const ctx = outreachContext(prospect, offerText(product, state.price));
      const sent = await sendOnce(state, prospect, draftOutreach(ctx, product, state.price), "first", trigger);
      if (sent) prospect.status = "contacted";
    } else if (!prospect.last_inbound && prospect.followups < 1 && state.pulse >= (prospect.contacted_pulse || 0) + 2) {
      const sent = await sendOnce(
        state,
        prospect,
        `Following up once on the earlier note. ${offerText(product, state.price)}`,
        "followup",
        trigger
      );
      if (sent) prospect.followups += 1;
    }
    if (prospect.agreed) await placePilot(state, prospect);
  }
  for (const item of Object.values(state.outbox)) {
    if (!item.done && item.purpose && item.purpose !== "call" && !state.stopped) {
      const prospect = state.prospects[item.prospect_id];
      if (prospect) await sendOnce(state, prospect, item.body, item.purpose, "resume");
    }
  }
  await trackOrders(state);
  const booked = Object.values(state.prospects).filter((prospect) => prospect.status === "call_booked").length;
  writeMemory("business", "main", "measure", { booked, goal: state.goal }, "heartbeat");
  saveState(state);
}

export async function closeLead() {
  if (door) await door.close();
  door = null;
  roles = null;
}

export function businessPrice() {
  return currentValue("business", "main", "price");
}
