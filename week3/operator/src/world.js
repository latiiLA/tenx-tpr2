import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

function asObject(value) {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

export function peel(value) {
  let cur = asObject(value);
  for (let i = 0; i < 4; i++) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return cur;
    if ("ok" in cur && ("data" in cur || "error" in cur)) {
      if (cur.ok === false) {
        const code = cur.error?.code || "world_error";
        const err = new Error(`${code}: ${cur.error?.message || code}`);
        err.code = code;
        throw err;
      }
      cur = asObject(cur.data);
      continue;
    }
    if (cur.status != null && (cur.tool != null || cur.replayed != null || cur.response != null)) {
      const st = String(cur.status);
      const payload = asObject(cur.response !== undefined ? cur.response : cur);
      if (st !== "ok") {
        const body = payload && typeof payload === "object" ? payload : {};
        const code = body.error || body.code || st || "world_error";
        const err = new Error(`${code}: ${body.message || code}`);
        err.code = String(code);
        err.retryable = st === "unavailable" || code === "service_unavailable";
        throw err;
      }
      cur = payload;
      continue;
    }
    break;
  }
  return cur;
}

function unwrap(res) {
  const text = (res.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
  let body = res.structuredContent ?? null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      if (!body) body = { text };
    }
  }
  if (body == null) body = {};
  if (res.isError) {
    throw new Error(String(body.error?.message || body.message || text || "World tool failed").slice(0, 300));
  }
  return peel(body);
}

export function isLiveWorldUrl(url) {
  try {
    return new URL(String(url || "")).protocol === "https:";
  } catch {
    return false;
  }
}

// The SDK bounds a request but not a connect or a close, so a dropped network could freeze the loop.
export function withDeadline(promise, ms, label) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
  });
  promise.catch(() => {});
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

export class WorldSession {
  constructor(mcpUrl, token) {
    this.mcpUrl = mcpUrl;
    this.token = token;
    this.client = null;
    this.tools = [];
  }

  async connect() {
    if (this.client) return;
    const transport = new StreamableHTTPClientTransport(new URL(this.mcpUrl), {
      requestInit: { headers: { Authorization: `Bearer ${this.token}` } },
    });
    const client = new Client({ name: "market-week-operator", version: "0.2.0" });
    await withDeadline(client.connect(transport), 10000, "world connect");
    this.client = client;
  }

  async listTools() {
    await this.connect();
    const listed = await this.client.listTools(undefined, { timeout: 20000, maxTotalTimeout: 20000 });
    this.tools = (listed.tools || []).map((tool) => ({
      name: tool.name,
      description: tool.description || "",
      inputSchema: tool.inputSchema || { type: "object", properties: {} },
    }));
    return this.tools;
  }

  async call(name, args = {}) {
    if (!this.tools.some((tool) => tool.name === name)) {
      const err = new Error(`tool_not_listed: ${name}`);
      err.code = "tool_not_listed";
      throw err;
    }
    let last;
    for (let i = 0; i < 3; i++) {
      try {
        await this.connect();
        const timeout = name === "ask_person" ? 45000 : 20000;
        const res = await this.client.callTool({ name, arguments: args }, undefined, {
          timeout,
          maxTotalTimeout: timeout,
        });
        return unwrap(res);
      } catch (e) {
        last = e;
        if (/\b401\b|unauthenticated|invalid_token/i.test(String(e.message))) throw e;
        const retryable =
          e.retryable ||
          /unavailable|people_unavailable|503|429|timeout|timed out|ECONNRESET|fetch failed|not connected/i.test(String(e.message));
        await this.close();
        if (!retryable || i === 2) throw e;
        const wait = /people_unavailable/i.test(String(e.message)) ? 15000 : 250 * 2 ** i;
        await new Promise((r) => setTimeout(r, wait));
      }
    }
    throw last;
  }

  async close() {
    if (!this.client) return;
    const old = this.client;
    this.client = null;
    await withDeadline(old.close(), 2000, "world close").catch(() => {});
  }
}

export function bearerFrom(headers) {
  const raw = headers?.Authorization || headers?.authorization || "";
  const match = String(raw).match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : "";
}

export function doorFrom(args) {
  const world = args.world || {};
  const mcp = world.mcp || args.mcp || {};
  const url = world.mcp_url || world.url || mcp.url || args.world_mcp_url || args.mcp_url || "";
  const token =
    world.token ||
    world.door_token ||
    world.operator_token ||
    world.world_token ||
    mcp.token ||
    bearerFrom(mcp.headers) ||
    bearerFrom(world.headers) ||
    bearerFrom(args.mcp?.headers) ||
    "";
  return { url, token };
}

const ALIASES = {
  to: ["to", "recipient", "recipient_id", "person_id", "prospect_id", "contact_id", "thread_id", "company_id"],
  recipient: ["recipient", "to", "recipient_id", "person_id", "prospect_id"],
  recipient_id: ["recipient_id", "person_id", "prospect_id", "to", "recipient"],
  body: ["body", "text", "message", "content", "mail_body"],
  text: ["text", "body", "message", "content"],
  message: ["message", "body", "text", "content"],
  content: ["content", "body", "text", "message"],
  persona_id: ["persona_id", "person_id", "prospect_id", "id"],
  person_id: ["person_id", "persona_id", "prospect_id", "id"],
  prospect_id: ["prospect_id", "person_id", "company_id", "id"],
  company_id: ["company_id", "prospect_id", "id"],
  question: ["question"],
  subject: ["subject", "title"],
  title: ["title", "subject"],
  client_name: ["client_name", "company", "name"],
  request_text: ["request_text", "body", "text", "message"],
  approval_id: ["approval_id", "request_id", "id"],
  request_id: ["request_id", "approval_id", "id"],
  idempotency_key: ["idempotency_key", "key"],
  run_id: ["run_id"],
  channel: ["channel", "channel_id"],
  channel_id: ["channel_id", "channel"],
  page_id: ["page_id", "id", "slug"],
  lead_id: ["lead_id", "prospect_id", "company_id", "id"],
  order_id: ["order_id"],
  kind: ["kind"],
  amount: ["amount", "price_cents", "price"],
  price_cents: ["price_cents", "amount", "price"],
  product_id: ["product_id", "product"],
  discount_pct: ["discount_pct", "discount"],
  slot: ["slot", "start", "start_at"],
  attendees: ["attendees", "person_id", "prospect_id"],
  owner: ["owner", "owner_id", "persona_id"],
  reason: ["reason", "body", "text", "detail"],
  stage: ["stage"],
  note: ["note", "body", "text"],
  start_week: ["start_week", "week"],
  format: ["format"],
  evidence_refs: ["evidence_refs"],
};

function aliasValue(key, values) {
  const names = ALIASES[key] || [key];
  for (const name of names) {
    if (values[name] != null && values[name] !== "") return values[name];
  }
  return undefined;
}

export function fillArgs(schema, values) {
  const props = schema?.properties || {};
  const required = schema?.required || [];
  const args = {};
  const keys = Object.keys(props);
  if (!keys.length) {
    for (const key of required) {
      const value = aliasValue(key, values);
      if (value == null) return null;
      args[key] = value;
    }
    return args;
  }
  for (const [key, spec] of Object.entries(props)) {
    const value = values[key] != null && values[key] !== "" ? values[key] : aliasValue(key, values);
    if (value != null && value !== "") args[key] = value;
    else if (spec?.default != null) args[key] = spec.default;
  }
  if (args.payload == null && props.payload) {
    const body = values.body || values.text || values.message || values.content;
    if (body) {
      args.payload = {
        subject: String(values.subject || values.title || "Note").slice(0, 200),
        body: String(body).slice(0, 4000),
        text: String(body).slice(0, 4000),
      };
    }
  }
  if (args.evidence_refs == null && required.includes("evidence_refs")) args.evidence_refs = [];
  if (args.format == null && props.format) args.format = "text";
  if (typeof args.channel === "string") args.channel = args.channel.replace(/^#/, "");
  if (typeof args.channel_id === "string") args.channel_id = args.channel_id.replace(/^#/, "");
  for (const key of required) {
    // A required field passed as blank is a real answer, such as no approval id.
    if (args[key] == null && values[key] === "") args[key] = "";
    if (args[key] == null) return null;
  }
  return args;
}

function propNames(tool) {
  return Object.keys(tool.inputSchema?.properties || {});
}

function blob(tool) {
  return `${tool.name} ${tool.description}`.toLowerCase();
}

export function classifyTools(tools) {
  const roles = {
    read: [],
    ask: [],
    send: [],
    calendar: [],
    approval_request: [],
    approval_get: [],
    order: [],
    order_status: [],
    people: [],
  };
  for (const tool of tools) {
    const names = propNames(tool);
    const text = blob(tool);
    if (names.includes("question") && names.some((n) => /persona|person|who/.test(n))) roles.ask.push(tool);
    else if (/order_status|get_order/.test(text) || (names.includes("order_id") && !names.includes("request_text") && /status/.test(text))) {
      roles.order_status.push(tool);
    } else if (names.includes("order_id") && (names.includes("request_text") || names.includes("kind") || /submit_order|place_order|pilot/.test(text))) {
      roles.order.push(tool);
    } else if (/approval/.test(text) && /get|status|poll/.test(text)) roles.approval_get.push(tool);
    else if (/approval/.test(text)) roles.approval_request.push(tool);
    else if (/calendar|book|slot|meeting/.test(text) || names.some((n) => /slot|start_at|when/.test(n))) roles.calendar.push(tool);
    else if (
      (names.some((n) => /^(body|text|message|content|mail_body)$/.test(n)) &&
        names.some((n) => /to|recipient|person|prospect|channel|thread|company/.test(n))) ||
      /send|reply|outreach|mail_send|send_mail/.test(text)
    ) {
      roles.send.push(tool);
    } else if (/people|persona|contact|directory/.test(text)) roles.people.push(tool);
    else if (
      /view|brief|policy|list|search|pipeline|crm|inbox|read|get/.test(text) &&
      !/send|book|order|approv|refund|update|post|write/.test(text)
    ) {
      roles.read.push(tool);
    } else if ((tool.inputSchema?.required || []).length === 0 && !/send|book|order|approv/.test(text)) {
      roles.read.push(tool);
    }
  }
  return roles;
}
