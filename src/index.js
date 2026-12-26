import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { handleCall, pulse } from "./operator.js";
import { withDeadline } from "./world.js";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(here, "..", ".env") });
dotenv.config({ path: path.join(here, "..", "..", "..", "week2", "harness", ".env") });

const url = process.env.RELAY_URL;
const key = process.env.RELAY_KEY;
const endpointId = process.env.ENDPOINT_ID || "";

if (!url || !key) {
  console.error("Set RELAY_URL and RELAY_KEY");
  process.exit(1);
}

function parseToolResult(res) {
  const text = (res.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
  if (res.isError) throw new Error(text || "relay tool error");
  if (res.structuredContent != null) return res.structuredContent;
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}

async function connect() {
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
  });
  const client = new Client({ name: "market-week-operator", version: "0.1.0" });
  await withDeadline(client.connect(transport), 10000, "relay connect");
  return client;
}

// Never give up on a lost network: a run is still delivering events while we are away.
async function connectWithRetry() {
  for (let i = 0; ; i++) {
    try {
      return await connect();
    } catch (e) {
      if (/\b401\b|unauthenticated|invalid_token/i.test(String(e.message))) throw e;
      console.error(new Date().toISOString(), "relay connect", e.message || e);
      await new Promise((r) => setTimeout(r, Math.min(3000, 250 * (i + 1))));
    }
  }
}

function makeRelay(clientRef) {
  let chain = Promise.resolve();
  function locked(fn) {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  }
  return {
    // The work is done by now, so a dropped connection must not lose the answer.
    async answer(args) {
      for (let i = 0; ; i++) {
        try {
          return await this.call("endpoint_reply", args);
        } catch (e) {
          if (i === 2 || /\b401\b|unauthenticated|invalid_token/i.test(String(e.message))) throw e;
          console.warn("reply retry", e.message);
          clientRef.client.close().catch(() => {});
          clientRef.client = await connectWithRetry();
        }
      }
    },
    call(name, args = {}) {
      return locked(async () => {
        const waitS = Number(args.wait_s) || 0;
        const timeout = name === "endpoint_inbox_next" ? Math.max(35000, waitS * 1000 + 15000) : 8000;
        const res = await clientRef.client.callTool({ name, arguments: args }, undefined, {
          timeout,
          maxTotalTimeout: timeout,
        });
        return parseToolResult(res);
      });
    },
  };
}

async function reply(relay, messageId, output) {
  return relay.answer({ message_id: messageId, output });
}

async function handleItem(relay, item) {
  const messageId = item.message_id || item.id;
  const kind = item.kind || item.type;
  try {
    await relay.call("endpoint_inbox_ack", { message_id: messageId });
  } catch (e) {
    console.warn("ack failed", e.message);
  }

  try {
    if (kind === "health") {
      const tool = item.tool || item.name || "describe";
      console.log("health", tool);
      const healthOut = await handleCall(tool, item.arguments || item.args || {});
      console.log("health describe", JSON.stringify(healthOut));
      await reply(relay, messageId, healthOut);
      console.log("health ok");
      return;
    }
    if (kind === "call") {
      const tool = item.tool || item.name || "";
      const args = item.arguments || item.args || {};
      const output = await handleCall(tool, args);
      await reply(relay, messageId, output);
      console.log(new Date().toISOString(), "call", tool, args.event_id || "");
      return;
    }
    if (kind === "webhook" || kind === "probe") {
      await reply(relay, messageId, kind === "probe" ? { status: 200, body: { ok: true } } : {});
      if (kind === "webhook") await pulse().catch((e) => console.warn("webhook", e.message));
      return;
    }
    await reply(relay, messageId, { accepted: true });
  } catch (e) {
    console.error("handle failed", e.message || e);
    await relay.call("endpoint_reply", {
      message_id: messageId,
      error: { code: "handler_error", message: String(e.message || e).slice(0, 500) },
    });
  }
}

async function main() {
  console.log(`operator relay endpoint ${endpointId || "?"} contract operator@1.0.0`);
  const clientRef = { client: await connectWithRetry() };
  let relay = makeRelay(clientRef);
  const seen = new Set();
  console.log("relay connected");

  for (;;) {
    try {
      const next = await relay.call("endpoint_inbox_next", { wait_s: 20 });
      const item = next?.item ?? (next?.message_id ? next : null);
      if (!item) {
        await pulse().catch((e) => console.warn("heartbeat", e.message));
        continue;
      }
      const messageId = item.message_id || item.id;
      // Every call is idempotent, so a redelivery gets its real answer again.
      if (seen.has(messageId)) console.log("redelivered", messageId);
      seen.add(messageId);
      await handleItem(relay, item);
    } catch (e) {
      if (/\b401\b|unauthenticated|invalid_token/i.test(String(e.message))) {
        console.error("relay 401 — stopping; do not retry");
        process.exit(1);
      }
      console.error(new Date().toISOString(), "poll error", e.message || e);
      clientRef.client.close().catch(() => {});
      clientRef.client = await connectWithRetry();
      relay = makeRelay(clientRef);
    }
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
