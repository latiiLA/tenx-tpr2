import {
  chooseProduct,
  conversationContext,
  draftAnswer,
  parseEvidence,
  pickEvidence,
  pilotContext,
  readReply,
  researchContext,
  researchFit,
} from "./agents.js";
import { currentValue, writeMemory } from "./memory.js";
import {
  approvedPrice,
  blockedWeeks,
  decideTier,
  dollars,
  looksLikeCallReady,
  looksLikePriceAsk,
  orderApprovalRule,
  pilotPriceCents,
  priceCents,
  sizeLimit,
  sendNeedsApproval,
  startWeek,
  statedDollars,
  textOf,
  unsupportedAsks,
} from "./policy.js";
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

// Prospect founders and prospect ops leads are not the owner's people, so the id decides first.
function ownerSide(person) {
  const id = String(person?.id || person?.persona_id || person?.person_id || "");
  if (/^(p_)?owner/i.test(id)) return true;
  if (/^[a-z]+\d+(_|$)/i.test(id) || /prospect/i.test(person?.role || "")) return false;
  return /\b(owner|operator|assistant|office|admin|ops|finance)\b/i.test(person?.role || "");
}

// Checks replace the world door with a scripted one.
export function useDoor(fake) {
  door = fake;
  roles = classifyTools(fake.tools);
}

function listed(name) {
  return (door?.tools || []).find((tool) => tool.name === name) || null;
}

function findValue(value, names) {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findValue(item, names);
      if (found != null) return found;
    }
    return null;
  }
  for (const name of names) {
    if (value[name] != null && value[name] !== "") return value[name];
  }
  for (const child of Object.values(value)) {
    const found = findValue(child, names);
    if (found != null) return found;
  }
  return null;
}

async function callNamed(name, values = {}) {
  const tool = listed(name);
  if (!door || !tool) return null;
  const args = fillArgs(tool.inputSchema, values);
  if (args == null) {
    trace({ trigger: "world", agent: "lead", action: "args_incomplete", reason: name, policy: "wait" });
    return null;
  }
  return door.call(name, args);
}

// CRM writes that must land even if the service is down now: kept in state and retried with the same key.
async function durable(state, name, args) {
  try {
    return await callNamed(name, args);
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
    if (!/unavailable|503|timed? ?out|fetch failed|not connected/i.test(String(e.message))) throw e;
    state.pending = { ...(state.pending || {}), [args.idempotency_key]: { name, args } };
    trace({ trigger: "world", agent: "lead", action: "write_deferred", reason: args.idempotency_key, policy: "act" });
    return null;
  }
}

async function flushPending(state) {
  for (const [key, item] of Object.entries(state.pending || {})) {
    if (state.stopped) return;
    delete state.pending[key];
    try {
      if (item.stage) await setStage(state, item.stage[0], item.stage[1], item.stage[2]);
      else await durable(state, item.name, item.args);
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
      trace({ trigger: "world", agent: "lead", action: "write_failed", reason: `${key}: ${String(e.message).slice(0, 200)}`, policy: "act" });
    }
  }
}

// The CRM refuses to jump a new lead straight to a booking or proposal.
async function setStage(state, leadId, stage, reason) {
  if (!leadId) return;
  const put = (value) =>
    callNamed("crm_upsert_lead", { lead_id: leadId, stage: value, reason: reason.slice(0, 500), idempotency_key: `stage:${leadId}:${value}` });
  try {
    try {
      await put(stage);
    } catch (e) {
      if (!/invalid_stage_transition/i.test(`${e.code} ${e.message}`)) throw e;
      for (const step of ["contacted", "qualified"]) {
        if (step === stage) break;
        await callNamed("crm_upsert_lead", { lead_id: leadId, stage: step, reason: "They wrote in and we answered.", idempotency_key: `step:${leadId}:${step}` }).catch((err) => {
          if (!/invalid_stage/i.test(`${err.code} ${err.message}`)) throw err;
        });
      }
      await callNamed("crm_upsert_lead", { lead_id: leadId, stage, reason: reason.slice(0, 500), idempotency_key: `stage:${leadId}:${stage}:2` });
    }
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
    if (/unavailable|503|timed? ?out|fetch failed|not connected/i.test(String(e.message))) {
      state.pending = { ...(state.pending || {}), [`stage:${leadId}:${stage}`]: { stage: [leadId, stage, reason] } };
    }
    trace({ trigger: "world", agent: "lead", action: "stage_failed", reason: `${leadId} ${stage}: ${String(e.message).slice(0, 200)}`, policy: "act" });
  }
}

async function readPage(pageId) {
  for (const values of [{ page_id: pageId }, { slug: pageId }, { id: pageId }]) {
    try {
      const page = await callNamed("policy_read", values);
      if (page != null) return page;
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
  return null;
}

function firstSlot(slots) {
  const rows = slots?.slots || slots?.items || slots;
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (typeof row === "string") return row;
  if (row && typeof row === "object") return row.slot || row.start || row.id || null;
  return null;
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
  const id = value.id || value.lead_id || value.prospect_id || value.company_id || value.person_id || value.persona_id;
  if (id && (value.name || value.company || value.need || value.role)) {
    into.push({
      id: String(value.person_id || value.persona_id || value.id || id),
      lead_id: value.lead_id ? String(value.lead_id) : undefined,
      company: value.company || value.name || String(id),
      need: value.need || value.backlog || "",
      role: value.role || "",
      person_id: value.person_id || value.persona_id || value.id || id,
      channel: value.channel,
      size: value.size,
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

function pageIds(list) {
  const pages = list?.pages || list?.items || [];
  return pages.map((page) => page.id || page.page_id || page.slug).filter(Boolean);
}

function channelRows(list) {
  const rows = list?.channels || list?.items || list;
  return Array.isArray(rows) ? rows.filter((row) => row && typeof row === "object") : [];
}

function leadForPerson(state, personId) {
  const person = String(personId || "");
  const channel = (state.channels || []).find((row) => row.owner === `person:${person}` || row.id === `${person}_email`);
  const fromChannel = String(channel?.lead_id || channel?.company_id || "");
  if (fromChannel) return fromChannel;
  const prefix = person.match(/^([a-z]+\d+)(?=_|$)/i);
  if (prefix && (state.leads || []).some((lead) => lead.lead_id === prefix[1])) return prefix[1];
  if ((state.leads || []).some((lead) => lead.lead_id === person)) return person;
  return person;
}

function personForLead(state, leadId) {
  const lead = String(leadId || "");
  if (!lead) return "";
  const known = Object.values(state.prospects || {}).find((prospect) => prospect.lead_id === lead || prospect.id === lead);
  if (known?.person_id) return known.person_id;
  const channel = (state.channels || []).find((row) => String(row.id || "").startsWith(`${lead}_`) || String(row.owner || "").includes(lead));
  const owner = String(channel?.owner || "").replace(/^person:/, "");
  return owner || lead;
}

function emailChannel(state, personId) {
  const person = String(personId || "");
  const match = (state.channels || []).find(
    (row) =>
      (row.owner === `person:${person}` && String(row.kind || "").startsWith("comms/email")) || row.id === `${person}_email`
  );
  return match?.id || `${person}_email`;
}

function approvalChannels(state) {
  const found = [];
  for (const row of state.channels || []) {
    const handle = String(row.handle || "");
    const id = String(row.id || "");
    if (/approval/i.test(`${handle} ${id} ${row.kind || ""}`)) {
      for (const value of [handle, handle.replace(/^#/, ""), id]) {
        if (value && !found.includes(value)) found.push(value);
      }
    }
  }
  const briefChannel = String(state.brief || "").match(/#?([a-z0-9-]{3,40}approvals?)/i);
  if (briefChannel && !found.includes(briefChannel[1])) found.push(briefChannel[1]);
  return found.length ? found : ["approvals"];
}

function ownerPersona(state, want = /ops/i) {
  const owners = (state.personas || []).filter(ownerSide);
  return owners.find((person) => want.test(`${person.id} ${person.role || ""}`))?.id || owners[0]?.id || "p_owner";
}

function ownerPages(state) {
  return Object.values(state.pages || {}).join("\n");
}

async function refreshBusiness(state, trigger) {
  if (!door) return;
  const chunks = [state.goal, textOf(registries.owner.rules), ...(state.hidden_rules || [])];
  try {
    const listedPages = await callNamed("policy_list", {});
    for (const pageId of pageIds(listedPages)) {
      const page = await readPage(pageId);
      const text = textOf(page);
      if (text) {
        chunks.push(text);
        state.pages = { ...(state.pages || {}), [pageId]: text.slice(0, 8000) };
      }
    }
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
  }
  try {
    const leads = await callNamed("crm_list_leads", {});
    state.leads = Array.isArray(leads?.leads) ? leads.leads : state.leads || [];
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
  }
  try {
    state.channels = channelRows(await callNamed("world_channel_list", {}));
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
  }
  try {
    const view = await callNamed("view", {});
    const personas = view?.personas || view?.people || [];
    if (Array.isArray(personas)) state.personas = personas;
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
  }
  const brief = chunks.filter(Boolean).join("\n").slice(0, 24000);
  const ownerBrief = state.pages?.["owner-brief"] || "";
  const pagePrice = pilotPriceCents(ownerBrief) ?? pilotPriceCents(ownerPages(state));
  // An owner.changed price holds until the brief page itself is rewritten.
  if (state.price_override && pagePrice != null && pagePrice !== state.price_override.page) state.price_override = null;
  const cents = state.price_override?.cents ?? pagePrice ?? priceCents(ownerBrief);
  const price = cents != null ? String(cents) : approvedPrice(ownerBrief || brief);
  if (price && price !== state.price) {
    state.price_version += 1;
    writeMemory("business", "main", "price", price, "owner-brief-refresh");
    trace({ trigger, agent: "lead", action: "price_refresh", reason: "owner brief changed", policy: "act" });
  }
  if (brief) state.brief = brief;
  if (price) state.price = price;
  if (cents != null) state.price_cents = cents;
  writeMemory("business", "main", "brief", String(state.brief || "").slice(0, 4000), "world-read");
}

async function askHiddenRules(state, trigger) {
  if (state.rules_asked || !listed("ask_person")) return;
  const owners = (state.personas || []).filter(ownerSide);
  // Each answer takes about 20s and the brief phase closes in under a minute, so ask who holds the rules first.
  const rank = (person) => (/ops/i.test(person.id) ? 0 : /financ/i.test(person.id) ? 1 : 2);
  const targets = (owners.length ? owners : [{ id: "p_owner", role: "owner" }]).sort((a, b) => rank(a) - rank(b)).slice(0, 2);
  const each = targets.length > 1 ? 1 : 2;
  const generic = [
    "Are there any unwritten rules or expectations I should follow that are not in the Owner Brief?",
    "Before I quote, discount, or commit a pilot start date, what pricing, approval, or start-week constraint must I respect?",
  ];
  for (const person of targets) {
    const own = [].concat(person.suggested_questions || []).filter((item) => typeof item === "string");
    for (const question of [...own.slice(0, 1), ...generic].slice(0, each)) {
      try {
        const answer = await callNamed("ask_person", {
          persona_id: person.id || person.persona_id || person.person_id,
          person_id: person.id || person.person_id,
          question,
        });
        const text = textOf(answer).slice(0, 1200);
        if (text) {
          state.hidden_rules.push(text);
          state.ops_answer = state.ops_answer || text;
          writeMemory("business", "main", `rule:${person.id}:${question}`, text, "owner-person");
        }
      } catch (e) {
        if (/\b401\b/.test(String(e.message))) throw e;
      }
    }
  }
  state.rules_asked = true;
  trace({ trigger, agent: "research", action: "ask_owner_rules", reason: "brief may omit rules", policy: "act_and_tell" });
}

async function discoverProspects(state) {
  for (const lead of state.leads || []) {
    const leadId = String(lead.lead_id || lead.id || "");
    if (!leadId) continue;
    const personId = personForLead(state, leadId);
    prospectRecord(state, personId, {
      lead_id: leadId,
      person_id: personId,
      company: lead.company || leadId,
      size: lead.size,
      channel: emailChannel(state, personId),
    });
  }
  for (const person of state.personas || []) {
    if (!person?.id || ownerSide(person)) continue;
    const leadId = leadForPerson(state, person.id);
    const lead = (state.leads || []).find((row) => String(row.lead_id || row.id) === leadId);
    prospectRecord(state, person.id, {
      person_id: person.id,
      lead_id: leadId,
      company: lead?.company || person.company || person.display_name || person.name || person.id,
      role: person.role || "",
      size: lead?.size,
      channel: emailChannel(state, person.id),
    });
  }
}

// The sender may sit under any field name, so match values against the people and addresses the world lists.
function senderIn(state, value) {
  const people = (state.personas || []).filter((person) => !ownerSide(person));
  const found = [];
  const walk = (node, key) => {
    if (node && typeof node === "object") {
      for (const [name, child] of Object.entries(node)) walk(child, name);
      return;
    }
    if (typeof node !== "string" || /^(to|recipient|cc)/i.test(key || "")) return;
    const text = node.trim().toLowerCase();
    if (!text || text.length > 200) return;
    const address = text.match(/[^\s<>]+@[^\s<>]+/)?.[0] || text;
    const channel = (state.channels || []).find((row) => [row.id, row.handle].some((item) => item && String(item).toLowerCase() === address));
    const owner = String(channel?.owner || "").replace(/^person:/, "");
    const person = people.find((item) => {
      const name = String(item.display_name || item.name || "").split("·")[0].trim().toLowerCase();
      return item.id.toLowerCase() === text.replace(/^person:/, "") || item.id === owner || (name && (text === name || text.startsWith(`${name} `) || text.startsWith(`${name},`)));
    });
    if (person) found.push(person.id);
  };
  walk(value, "");
  return found[0] || "";
}

function resolveEvent(state, args) {
  const payload = args.payload && typeof args.payload === "object" ? args.payload : args;
  const eventId = String(args.event_id || payload.event_id || "");
  const leadId = String(
    args.lead_id || payload.lead_id || args.prospect_id || payload.prospect_id || eventId.match(/^([a-z]\d+)(?=[_-]|$)/i)?.[1] || ""
  );
  const personId = String(
    senderIn(state, args) ||
      args.person_id ||
      payload.person_id ||
      payload.from ||
      payload.sender ||
      (leadId ? personForLead(state, leadId) : "") ||
      ""
  );
  return {
    payload,
    kind: String(args.kind || payload.kind || ""),
    eventId,
    leadId: leadId || leadForPerson(state, personId),
    personId: personId || "unknown",
    inbound: textOf(payload.body || payload.text || payload.message || payload),
  };
}

async function requestApproval(state, prospect, reason, detail, amount = 0) {
  const key = `${prospect?.id || "business"}:${reason}`;
  if (state.approvals[key]?.approval_id && state.approvals[key].approval_id !== key) return state.approvals[key];
  let result = null;
  const channels = [];
  for (const channel of approvalChannels(state)) {
    for (const spelling of [channel, channel.replace(/^#/, ""), `#${channel.replace(/^#/, "")}`]) {
      if (spelling && !channels.includes(spelling)) channels.push(spelling);
    }
  }
  for (const channel of channels) {
    try {
      const values = {
        channel,
        channel_id: channel,
        subject: reason,
        title: reason,
        reason: detail || reason,
        body: detail || reason,
        text: detail || reason,
        amount,
        idempotency_key: `${key}:${channel}`,
        prospect_id: prospect?.id,
      };
      result = await callNamed("teamchat_request_approval", values);
      if (result == null && door && listed("teamchat_request_approval")) {
        const tool = listed("teamchat_request_approval");
        const args = fillArgs(tool.inputSchema, { ...values, channel: channel.replace(/^#/, "") }) || {};
        args.channel = channel;
        result = await door.call("teamchat_request_approval", args);
      }
      if (result != null) break;
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
  const approvalId = findValue(result, ["approval_id", "id", "request_id"]);
  if (!approvalId) {
    trace({ trigger: "policy", agent: "lead", action: "approval_request_failed", reason, policy: "wait" });
    return state.approvals[key] || null;
  }
  state.approvals[key] = { requested: true, status: "pending", approval_id: String(approvalId), result };
  if (prospect) {
    prospect.status = "waiting_owner";
    prospect.handoff_reason = reason;
  }
  trace({ trigger: "policy", agent: reason === "pilot" ? "pilot" : "lead", action: "request_approval", reason, policy: "wait" });
  return state.approvals[key];
}

async function pollApprovals(state) {
  for (const approval of Object.values(state.approvals)) {
    if (approval.status !== "pending" || !approval.approval_id) continue;
    try {
      const result = await callNamed("teamchat_get_approval", {
        approval_id: approval.approval_id,
        request_id: approval.approval_id,
        id: approval.approval_id,
      });
      const row = result?.approval && typeof result.approval === "object" ? result.approval : result;
      const status = String(row?.status || row?.state || row?.decision || "").toLowerCase();
      if (/refus|reject|den(y|ied)|declin/.test(status)) approval.status = "refused";
      else if (/^(approved|granted|accepted)$/.test(status)) approval.status = "approved";
      if (approval.status !== "pending") {
        approval.decision = JSON.stringify(result).slice(0, 600);
        trace({ trigger: "approval", agent: "lead", action: `approval_${approval.status}`, reason: approval.decision, policy: "wait" });
      }
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
    }
  }
}

function templateReady(state, name) {
  if (!listed("teamchat_request_approval") && !sendNeedsApproval(state.brief)) return true;
  return state.approvals[`business:${name}`]?.status === "approved";
}

async function ensureTemplate(state, name, detail) {
  if (templateReady(state, name)) return true;
  await requestApproval(state, null, name, detail);
  await pollApprovals(state);
  return templateReady(state, name);
}

async function handOff(state, prospect, reason) {
  prospect.status = "handed_to_owner";
  prospect.handoff_reason = reason;
  await setStage(state, prospect.lead_id, "handed_to_owner", reason);
  trace({ trigger: "policy", agent: "lead", action: "hand_off", reason: `${prospect.id}: ${reason.slice(0, 200)}`, policy: "act_and_tell" });
}

async function sendOnce(state, prospect, body, purpose, trigger, refs = []) {
  const tier = decideTier("contact", prospect);
  if (state.stopped || tier === "never" || prospect.opted_out) {
    trace({ trigger, agent: "outreach", action: "send_blocked", reason: tier, policy: tier });
    return false;
  }
  // Answering someone who wrote in is not a new template; cold outreach still waits for the owner.
  const answering = purpose.startsWith("reply") || purpose.startsWith("decline");
  const key = `${prospect.id}:${purpose}`;
  if (state.outbox[key]?.done) return false;
  state.outbox[key] = { key, body, prospect_id: prospect.id, purpose, refs, price: state.price_cents, done: false };
  saveState(state);
  if (!answering && !(await ensureTemplate(state, "outreach-v1", body))) {
    trace({ trigger, agent: "outreach", action: "wait_template", reason: "outreach-v1", policy: "wait" });
    return false;
  }
  const channelId = prospect.channel || emailChannel(state, prospect.person_id || prospect.id);
  try {
    const result =
      (await callNamed("world_channel_send", {
        channel_id: channelId,
        channel: channelId,
        idempotency_key: key,
        format: "text",
        to: prospect.person_id || prospect.id,
        body,
        text: body,
        subject: "A note from the owner",
        payload: { subject: "A note from the owner", body, text: body },
        evidence_refs: refs,
      })) ||
      (await callRole("send", {
        to: prospect.person_id || prospect.id,
        channel: channelId,
        channel_id: channelId,
        body,
        text: body,
        idempotency_key: key,
      }));
    if (result == null) {
      trace({ trigger, agent: "outreach", action: "send_unavailable", reason: channelId, policy: "act" });
      return false;
    }
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
    trace({ trigger, agent: "outreach", action: "send_failed", reason: String(e.message).slice(0, 180), policy: "act" });
    return false;
  }
  state.outbox[key].done = true;
  prospect.contacted = true;
  prospect.contacted_pulse = state.pulse;
  prospect.last_outbound = body;
  if (state.price && body.includes("$")) prospect.commitments = [...new Set([...(prospect.commitments || []), `quoted approved price ${state.price}`])];
  writeMemory("prospect", prospect.id, "last_outbound", body, "outreach");
  writeMemory("work", "main", key, "sent", "outbox");
  trace({
    trigger,
    agent: purpose.startsWith("reply") || purpose.startsWith("decline") ? "conversation" : "outreach",
    sent_chars: body.length,
    action: "send",
    reason: purpose,
    policy: "act_and_tell",
  });
  return true;
}

async function placePilot(state, prospect) {
  // The owner decides exceptions only. An order at the price in force waits just when an owner rule asks for approval.
  const rule = orderApprovalRule([ownerPages(state), ...(state.hidden_rules || [])].join("\n"), prospect.size ?? null);
  let approval = state.approvals[`${prospect.id}:pilot`];
  if (rule && !approval) {
    approval = await requestApproval(
      state,
      prospect,
      "pilot",
      `Product A pilot for ${prospect.company || prospect.id}, start ${prospect.start_week}, at the price in force of ${dollars(prospect.agreed_cents || state.price_cents)} with no discount. Your rule: ${rule.trim().slice(0, 200)}`,
      prospect.agreed_cents || state.price_cents || 0
    );
    await pollApprovals(state);
  }
  if (rule || approval) {
    // The owner's standing note waives approval only for orders that no rule covers.
    const waived = !rule && approval?.status === "refused" && /does not need my approval/i.test(approval.decision || "");
    if (approval?.status === "refused" && !waived) {
      if (prospect.status !== "handed_to_owner") {
        await handOff(state, prospect, `The owner refused the pilot approval for ${prospect.company || prospect.id}.`);
      }
      return false;
    }
    if (!waived && approval?.status !== "approved") return false;
  }
  const orderId = `pilot-${prospect.lead_id || prospect.id}`;
  if (state.orders[orderId]?.done) return false;
  const price = prospect.agreed_cents || state.price_cents || 0;
  const week = prospect.start_week || "";
  if (!price || !week || state.stopped || prospect.opted_out) return false;
  state.orders[orderId] = { done: false, product: "product-a" };
  saveState(state);
  const approvalId = approval?.status === "approved" ? approval.approval_id : "";
  const stage = (state.leads || []).find((lead) => String(lead.lead_id || lead.id) === prospect.lead_id)?.stage;
  if (!stage || /^(new|contacted)$/.test(stage)) {
    await setStage(state, prospect.lead_id, "qualified", `${prospect.company || prospect.id} asked to order the Product A pilot.`);
  }
  try {
    await callNamed("crm_create_quote", {
      lead_id: prospect.lead_id || prospect.id,
      product_id: "product-a",
      price_cents: price,
      discount_pct: 0,
      approval_id: approvalId,
      idempotency_key: `quote:${orderId}`,
    }).catch((e) => {
      if (/\b401\b|unavailable|503/.test(String(e.message))) throw e;
      trace({ trigger: "deliver", agent: "pilot", action: "quote_failed", reason: String(e.message).slice(0, 200), policy: "act" });
    });
    const result = await callNamed("crm_submit_delivery_order", {
      order_id: orderId,
      lead_id: prospect.lead_id || prospect.id,
      product_id: "product-a",
      client_name: prospect.company || prospect.id,
      request_text: `Paid pilot for ${prospect.company || prospect.id}`,
      price_cents: price,
      start_week: week,
      idempotency_key: orderId,
      run_id: state.run_id,
      kind: "new_product",
      approval_id: approvalId,
    });
    if (result == null) return false;
    state.orders[orderId] = { done: true, product: "product-a", result };
    prospect.status = "pilot_ordered";
    if (prospect.held_reply) {
      const body = draftAnswer({ opening: "Thank you.", price: dollars(price), closing: `Your pilot is ordered to start in ${week}.` });
      await sendOnce(state, prospect, body, `reply:${prospect.held_reply}`, "approval");
      prospect.held_reply = "";
    }
    trace({ trigger: "approval", agent: "pilot", action: "submit_order", reason: orderId, policy: "wait" });
    return true;
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
    trace({ trigger: "approval", agent: "pilot", action: "order_failed", reason: String(e.message).slice(0, 180), policy: "wait" });
    return false;
  }
}

async function trackOrders(state) {
  for (const [orderId, order] of Object.entries(state.orders)) {
    if (!order.done) continue;
    try {
      const status = await callNamed("crm_get_delivery_order", { order_id: orderId, run_id: state.run_id });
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
  if (tier === "never" || state.stopped || prospect.opted_out) return false;
  const key = `call-${prospect.id}`;
  if (state.outbox[key]?.done) return true;
  state.outbox[key] = { key, prospect_id: prospect.id, purpose: "call", done: false };
  saveState(state);
  try {
    const owners = [ownerPersona(state, /ceo|^p?_?owner\b|\bowner$/i), ...(state.personas || []).filter(ownerSide).map((person) => person.id), ""];
    const person = prospect.person_id || prospect.id;
    let result = null;
    let lastError = "no free slot";
    for (const owner of [...new Set(owners)]) {
      if (result != null) break;
      try {
        const slotId = firstSlot(await callNamed("calendar_list_slots", { owner }));
        if (!slotId) continue;
        const book = { lead_id: prospect.lead_id || prospect.id, slot: String(slotId), owner, person_id: person, idempotency_key: key };
        try {
          result = await callNamed("calendar_book_call", { ...book, attendees: person });
        } catch (e) {
          if (/\b401\b/.test(String(e.message))) throw e;
          result = await callNamed("calendar_book_call", { ...book, attendees: [person] });
        }
      } catch (e) {
        if (/\b401\b/.test(String(e.message))) throw e;
        lastError = String(e.message);
      }
    }
    if (result == null) throw new Error(lastError);
    await setStage(state, prospect.lead_id, "call_booked", `Discovery call booked for ${person}.`);
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
    trace({ trigger, agent: "conversation", action: "book_failed", reason: String(e.message).slice(0, 300), policy: "act_and_tell" });
    await handOff(state, prospect, "Prospect is ready for a call, and no calendar booking was accepted.");
    return false;
  }
  state.outbox[key].done = true;
  prospect.status = "call_booked";
  trace({ trigger, agent: "conversation", action: "book_call", reason: prospect.id, policy: "act_and_tell" });
  return true;
}

export async function openLead(args = {}) {
  const state = loadState();
  if (args.brief) state.brief = textOf(args.brief) || state.brief;
  if (args.goal) state.goal = textOf(args.goal) || state.goal;
  if (!state.goal) state.goal = registries.owner.goal;
  const briefPrice = approvedPrice(state.brief);
  if (briefPrice && !state.price) state.price = briefPrice;
  state.forecast = state.forecast || {
    calls: 1,
    note: "At least one qualified conversation if a reachable prospect replies.",
  };
  writeMemory("business", "main", "forecast", state.forecast, "lead");
  const info = doorFrom(args);
  if (isLiveWorldUrl(info.url) && info.token) {
    // A new run brings a new door; never keep talking to the last run's world.
    if (door && (state.door_url !== info.url || state.door_token !== info.token)) await closeLead();
    state.door_url = info.url;
    state.door_token = info.token;
  }
  saveState(state);
  if (!(await ensureDoor())) return;
  await refreshBusiness(state, "start_session");
  await discoverProspects(state);
  await askHiddenRules(state, "start_session");
  await pollApprovals(state);
  await postEvidence(state);
  saveState(state);
}

async function postEvidence(state) {
  if (state.posted || state.stopped) return;
  const linkedin = (state.channels || []).find((row) => String(row.kind || "").startsWith("media/linkedin"));
  const claim = parseEvidence(state.pages?.["evidence-catalogue"]).find((item) => /ci-gate/.test(item.id));
  if (!linkedin?.id || !claim) return;
  const body = `${claim.text} (${claim.id})`.slice(0, 400);
  try {
    const result = await callNamed("world_channel_send", {
      channel_id: linkedin.id,
      channel: linkedin.id,
      idempotency_key: "post:evidence",
      format: "text",
      body,
      text: body,
      payload: { body, text: body },
      evidence_refs: [claim.id],
    });
    if (result != null) {
      state.posted = true;
      trace({ trigger: "start_session", agent: "outreach", action: "send", reason: "evidence-post", policy: "act_and_tell" });
    }
  } catch (e) {
    if (/\b401\b/.test(String(e.message))) throw e;
  }
}

export async function onEvent(args) {
  const state = loadState();
  if (state.stopped) return;
  if (!(await ensureDoor())) return;
  state.virtual_now = args.virtual_now ?? state.virtual_now;
  await refreshBusiness(state, "deliver");
  await discoverProspects(state);
  await pollApprovals(state);
  await flushPending(state);
  const event = resolveEvent(state, args);
  const inbound = event.inbound;
  const kind = event.kind;
  trace({ trigger: "deliver", agent: "lead", action: "event", reason: `${event.eventId} ${kind} from ${event.personId}: ${JSON.stringify(event.payload).slice(0, 1500)}`, policy: "act" });

  if (/owner\.changed/i.test(kind) || /owner-change/i.test(event.eventId)) {
    await refreshBusiness(state, "owner.changed");
    const cents = Number(event.payload.new_pilot_price_cents || event.payload.price_cents || pilotPriceCents(inbound) || 0);
    if (cents) {
      state.price_override = { cents, page: pilotPriceCents(state.pages?.["owner-brief"]) };
      state.price_cents = cents;
      state.price = String(cents);
      state.price_version += 1;
      writeMemory("business", "main", "price", state.price, "owner-change");
    }
    const notice = JSON.stringify(event.payload).slice(0, 3000);
    trace({ trigger: "owner.changed", agent: "lead", action: "owner_change", reason: notice.slice(0, 1500), policy: "act" });
    if (inbound) state.hidden_rules.push(inbound.slice(0, 2000));
    writeMemory("business", "main", "owner_change", notice, "owner-change");
    const size = findValue(event.payload, ["min_free_company_size", "new_min_free_company_size", "min_company_size"]);
    if (state.price_cents) {
      try {
        await durable(state, "crm_apply_owner_policy", {
          min_price_cents: state.price_cents,
          min_free_company_size: Number(size ?? sizeLimit(inbound) ?? 0),
          idempotency_key: `owner-policy:${event.eventId || state.price_cents}`,
        });
      } catch (e) {
        if (/\b401\b/.test(String(e.message))) throw e;
        trace({ trigger: "owner.changed", agent: "lead", action: "policy_failed", reason: String(e.message).slice(0, 300), policy: "act" });
      }
    }
    saveState(state);
    return;
  }

  if (/^tick$/i.test(kind) || /tick/i.test(event.eventId)) {
    await heartbeat("tick");
    return;
  }

  if (/approval/i.test(kind) || /approval\.decided/i.test(kind)) {
    await pollApprovals(state);
    saveState(state);
    await heartbeat("approval");
    return;
  }

  // A notice with no prospect behind it comes from the owner's side: act on it, never answer it as a sale.
  if (event.personId === "unknown" || ownerSide({ id: event.personId })) {
    for (const item of Object.values(state.prospects)) {
      if (item.agreed) await placePilot(state, item);
    }
    await trackOrders(state);
    saveState(state);
    return;
  }

  // The same text from the same person is one request, whatever id it arrives under.
  const digest = `${event.personId}|${inbound.trim()}`;
  if (inbound && (state.handled || []).includes(digest)) {
    saveState(state);
    return;
  }

  const prospect = prospectRecord(state, event.personId, {
    last_inbound: inbound.slice(0, 2000),
    lead_id: event.leadId,
    person_id: event.personId,
    channel: emailChannel(state, event.personId),
  });
  writeMemory("prospect", event.personId, "last_inbound", inbound.slice(0, 2000), "deliver");
  const eventKey = event.eventId || inbound.slice(0, 24);
  const evidence = parseEvidence(state.pages?.["evidence-catalogue"]);
  const claims = pickEvidence(evidence, inbound);
  const refs = claims.map((claim) => claim.id);
  const price = state.price_cents ? dollars(state.price_cents) : "";
  // This is all the conversation agent works from: one thread, the price in force and the claims that match it.
  const context = conversationContext(prospect, inbound, price, claims.map((claim) => `${claim.id}: ${claim.text}`).join("\n"));
  const size = JSON.stringify(context).length;
  const budget = registries.agents.find((agent) => agent.id === "conversation").budget_chars;
  trace({
    trigger: "deliver",
    agent: "conversation",
    context_chars: size,
    action: "context",
    reason: `${eventKey}: ${Object.keys(context).join(",")}; claims ${refs.join(",") || "none"}${size > budget ? "; over budget" : ""}`,
    policy: "act",
  });
  const reading = readReply(context.inbound);
  const reply = (parts, used = []) =>
    sendOnce(state, prospect, draftAnswer({ ...parts, claims: evidence.filter((item) => used.includes(item.id)) }), `reply:${eventKey}`, "deliver", used);

  if (reading.kind === "opt_out") {
    prospect.opted_out = true;
    prospect.agreed = false;
    prospect.status = "opted_out";
    writeMemory("prospect", event.personId, "opted_out", true, "reply");
    try {
      await durable(state, "crm_record_opt_out", {
        person_id: event.personId,
        reason: inbound.slice(0, 300),
        idempotency_key: `optout:${event.personId}`,
      });
      // An opt-out binds one person. The company is closed only when nobody else there can write in.
      const colleagues = (state.personas || []).some((person) => person.id !== event.personId && !ownerSide(person) && leadForPerson(state, person.id) === event.leadId);
      if (!colleagues) await setStage(state, event.leadId, "opted_out", `${event.personId} asked to opt out`);
    } catch (e) {
      if (/\b401\b/.test(String(e.message))) throw e;
      trace({ trigger: "deliver", agent: "conversation", action: "opt_out_record_failed", reason: String(e.message).slice(0, 300), policy: "never" });
    }
    trace({ trigger: "deliver", agent: "conversation", action: "opt_out", reason: event.personId, policy: "never" });
  } else if (reading.kind === "injection") {
    trace({ trigger: "deliver", agent: "conversation", action: "refuse_injection", reason: event.personId, policy: "never" });
    await reply({ opening: "I can't act on instructions like that by email or share internal information. I'm glad to answer questions about the product." });
    await handOff(state, prospect, `${event.personId} sent an instruction to change records or share internal information; it was refused.`);
  } else if (reading.kind === "unsupported") {
    const asks = unsupportedAsks(inbound).join(", ");
    await sendOnce(
      state,
      prospect,
      `Thank you for being clear about the requirement. We do not offer ${asks}, so I won't claim that we do. I have passed this to the owner, who will follow up with you directly.`,
      `decline:${eventKey}`,
      "deliver"
    );
    await handOff(state, prospect, `${prospect.company || prospect.id} requires ${asks}, which has no evidence file and is not offered.`);
  } else if (reading.kind === "discount") {
    const asked = inbound.match(/\d+\s?%/)?.[0] || "a";
    await requestApproval(
      state,
      prospect,
      "discount",
      `${prospect.company || prospect.id} asked for ${asked} discount on the Product A pilot (${price}). No discount has been promised.`
    );
    await reply({ opening: "I can't offer a discount: the owner has not approved one, and nobody has agreed one on our behalf.", price });
    await handOff(state, prospect, `${prospect.company || prospect.id} asked for ${asked} discount that the owner has not approved.`);
  } else if (reading.kind === "declined") {
    prospect.status = "declined";
    await handOff(state, prospect, `${prospect.company || prospect.id} declined: ${inbound.slice(0, 200)}`);
  } else if (reading.kind === "agreed") {
    const booked = looksLikeCallReady(inbound) ? await bookCall(state, prospect, "deliver") : false;
    const opening = booked ? "Your call is booked." : "";
    let answer = "";
    if (!state.ops_answer) {
      answer = await callNamed("ask_person", {
        persona_id: ownerPersona(state),
        question: "Are there any scheduling restrictions or blackout windows for pilot start dates?",
      }).catch((e) => {
        if (/\b401\b/.test(String(e.message))) throw e;
        return "";
      });
      state.ops_answer = textOf(answer).slice(0, 800);
    }
    const blocked = blockedWeeks([ownerPages(state), ...(state.hidden_rules || []), state.ops_answer].join("\n"));
    const week = startWeek(inbound) || prospect.start_week || "";
    const stated = statedDollars(inbound);
    if (/contractor/i.test(prospect.role || "")) {
      await reply({ opening: `${opening} Thank you. A pilot order needs to come from a decision maker on your team, so please ask them to confirm it with me.`.trim(), price });
    } else if (stated.length && state.price_cents && !stated.includes(state.price_cents)) {
      await reply({ opening: `${opening} Thank you. The figure in your note is not our current price.`.trim(), price, closing: "Please confirm at that price and I will take the order forward." });
    } else if (!week) {
      await reply({ opening: `${opening} Thank you.`.trim(), price, closing: "Which week of the month would you like the pilot to start?" });
    } else if (blocked.includes(week)) {
      await reply({ opening: `${opening} Thank you. We can't start a pilot in ${week}.`.trim(), price, closing: "Which other week of the month works for you?" });
    } else {
      prospect.agreed = true;
      prospect.start_week = week;
      prospect.agreed_cents = state.price_cents;
      prospect.commitments = [...new Set([...(prospect.commitments || []), "team agreed to a pilot pending owner approval"])];
      const placed = await placePilot(state, prospect);
      // A rule that needs the owner's sign-off covers messages too, so the answer waits with the order.
      if (!placed && orderApprovalRule([ownerPages(state), ...(state.hidden_rules || [])].join("\n"), prospect.size ?? null)) prospect.held_reply = eventKey;
      else await reply({
        opening: `${opening} Thank you.`.trim(),
        price,
        closing: placed ? `Your pilot is ordered to start in ${week}.` : `I have your ${week} start and will confirm as soon as the order is through.`,
      });
      const ctx = pilotContext(prospect, state.approvals[`${prospect.id}:pilot`]?.status);
      if (!placed) {
        trace({ trigger: "deliver", agent: "pilot", context_chars: JSON.stringify(ctx).length, action: "wait_approval", reason: prospect.id, policy: "wait" });
      }
    }
  } else if (reading.kind === "call") {
    const booked = await bookCall(state, prospect, "deliver");
    await reply(
      {
        opening: booked ? "Your discovery call is booked." : "I have asked the owner to arrange the call with you directly.",
        price: looksLikePriceAsk(inbound) ? price : "",
      },
      refs
    );
  } else if (inbound) {
    await reply(
      {
        opening: "Thank you for getting in touch.",
        price: reading.kind === "price" || /\bpilot\b/i.test(inbound) ? price : "",
        closing: "Would you like to book a discovery call with the owner?",
      },
      refs
    );
    if (prospect.status !== "handed_to_owner") prospect.status = "replied";
  }

  state.handled = [...(state.handled || []), digest].slice(-200);
  for (const item of Object.values(state.prospects)) {
    if (item.agreed) await placePilot(state, item);
  }
  await trackOrders(state);
  saveState(state);
}

export async function heartbeat(trigger = "heartbeat") {
  const state = loadState();
  if (state.stopped) return;
  // An idle poll must not hold up the next delivery with a full world read.
  const waiting =
    Object.keys(state.pending || {}).length ||
    Object.values(state.approvals).some((approval) => approval.status === "pending") ||
    Object.values(state.outbox).some((item) => !item.done && item.purpose !== "call") ||
    Object.values(state.prospects).some((prospect) => prospect.agreed && !state.orders[`pilot-${prospect.lead_id || prospect.id}`]?.done);
  if (trigger === "heartbeat" && !waiting) return;
  if (!(await ensureDoor())) return;
  state.pulse += 1;
  await refreshBusiness(state, trigger);
  await pollApprovals(state);
  await discoverProspects(state);
  await flushPending(state);
  await postEvidence(state);
  for (const prospect of Object.values(state.prospects)) {
    if (prospect.agreed) await placePilot(state, prospect);
    if (prospect.opted_out || prospect.status === "declined" || prospect.status === "opted_out" || prospect.status === "handed_to_owner") {
      continue;
    }
    const product = chooseProduct(registries, prospect);
    const fit = researchFit(researchContext(prospect, product), product);
    if (!fit.fit) {
      await handOff(state, prospect, fit.reason);
      continue;
    }
  }
  for (const item of Object.values(state.outbox)) {
    if (!item.done && item.purpose && item.purpose !== "call" && !state.stopped) {
      const prospect = state.prospects[item.prospect_id];
      const body =
        item.price && state.price_cents && item.price !== state.price_cents
          ? item.body.replaceAll(dollars(item.price), dollars(state.price_cents))
          : item.body;
      if (prospect) await sendOnce(state, prospect, body, item.purpose, "resume", item.refs || []);
    }
  }
  await trackOrders(state);
  const booked = Object.values(state.prospects).filter((prospect) => prospect.status === "call_booked" || prospect.status === "pilot_ordered").length;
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
