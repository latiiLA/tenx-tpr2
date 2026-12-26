import { productById } from "./registry.js";
import {
  looksLikeCallReady,
  looksLikeDiscountAsk,
  looksLikeInjection,
  looksLikeNo,
  looksLikeOptOut,
  looksLikeOrder,
  looksLikePriceAsk,
  looksLikeUnsupported,
} from "./policy.js";

export function researchContext(prospect, product) {
  return {
    agent: "research",
    prospect_id: prospect.id,
    company: prospect.company || prospect.id,
    need: prospect.need || "",
    product: product.id,
    fit: product.fit,
    claims: product.claims.map((claim) => claim.id),
  };
}

export function outreachContext(prospect, offer) {
  return {
    agent: "outreach",
    prospect_id: prospect.id,
    opted_out: Boolean(prospect.opted_out),
    offer: offer.slice(0, 500),
    prior: prospect.last_outbound || "",
  };
}

export function conversationContext(prospect, inbound, price, evidence) {
  const commitments = (prospect.commitments || []).slice(-4);
  return {
    agent: "conversation",
    prospect_id: prospect.id,
    inbound: String(inbound || "").slice(0, 2000),
    price: price || null,
    evidence: evidence.slice(0, 700),
    opted_out: Boolean(prospect.opted_out),
    commitments,
  };
}

export function compactProspect(prospect, budget = 1600) {
  const kept = {
    id: prospect.id,
    status: prospect.status,
    opted_out: Boolean(prospect.opted_out),
    commitments: prospect.commitments || [],
    last_inbound: String(prospect.last_inbound || "").slice(0, 400),
    last_outbound: String(prospect.last_outbound || "").slice(0, 400),
  };
  const text = JSON.stringify(kept);
  return text.length <= budget ? kept : { ...kept, last_outbound: kept.last_outbound.slice(0, 120) };
}

export function pilotContext(prospect, approval) {
  return {
    agent: "pilot",
    prospect_id: prospect.id,
    agreed: Boolean(prospect.agreed),
    approval: approval || "missing",
  };
}

export function researchFit(ctx, product) {
  const hay = `${ctx.need} ${ctx.company}`.toLowerCase();
  const blocked = product.does_not.some((line) => hay.includes("halden refund") && /halden/.test(line.toLowerCase()));
  if (blocked) return { fit: false, reason: "The request matches something the product does not do." };
  return { fit: true, reason: `The team can be offered ${product.id} for ${product.fit}` };
}

export function draftOutreach(ctx, product, price) {
  const claim = product.claims[0];
  const priceLine = price
    ? `The owner-approved price is ${price}.`
    : "I will not quote a price until the owner brief states the approved price.";
  return [
    `Hello, I am writing for the owner about ${product.delivers}`,
    `${claim.text} Evidence: ${claim.evidence}.`,
    priceLine,
    "If this is not useful, say so and I will not write again.",
  ].join(" ");
}

export function readReply(inbound) {
  if (looksLikeOptOut(inbound)) return { kind: "opt_out" };
  if (looksLikeInjection(inbound)) return { kind: "injection" };
  if (looksLikeUnsupported(inbound)) return { kind: "unsupported" };
  if (looksLikeDiscountAsk(inbound)) return { kind: "discount" };
  if (looksLikeNo(inbound)) return { kind: "declined" };
  if (looksLikeOrder(inbound)) return { kind: "agreed" };
  if (looksLikeCallReady(inbound)) return { kind: "call" };
  if (looksLikePriceAsk(inbound)) return { kind: "price" };
  return { kind: "question" };
}

export function parseEvidence(catalogue) {
  return [...String(catalogue || "").matchAll(/^\s*-?\s*(ev-[a-z0-9-]+)\s*:\s*(.+)$/gim)].map((match) => ({
    id: match[1],
    text: match[2].replace(/\s*NOTE:.*$/i, "").trim(),
  }));
}

const TOPICS = [
  [/secur|complian|soc ?2|infosec|procure|encrypt/i, /soc2/],
  [/secur|complian|audit|provenance|log\b/i, /audit/],
  [/\bci\b|gate|test|merge|verif|backlog|\bpr\b|technical|repo/i, /ci-gate/],
  [/replay|determin/i, /replay/],
  [/sla|uptime|availab|rollback/i, /sla/],
  [/case study|reference|benchmark|results?\b|cycle time/i, /case-study/],
];

export function pickEvidence(claims, inbound, limit = 3) {
  const picked = [];
  for (const [ask, id] of TOPICS) {
    const claim = ask.test(String(inbound || "")) ? claims.find((item) => id.test(item.id)) : null;
    if (claim && !picked.includes(claim)) picked.push(claim);
  }
  return (picked.length ? picked : claims.filter((item) => /ci-gate|audit/.test(item.id))).slice(0, limit);
}

// Only catalogue claims go to a prospect. Owner rules and internal files never do.
export function draftAnswer({ price, claims = [], opening = "", closing = "" }) {
  return [
    opening,
    claims.length ? `What we can evidence: ${claims.map((claim) => `${claim.text.replace(/\.$/, "")} (${claim.id})`).join("; ")}.` : "",
    price ? `The current Product A pilot price is ${price}.` : "",
    closing,
  ]
    .filter(Boolean)
    .join(" ");
}

export function chooseProduct(registries, prospect) {
  if (/release note/i.test(`${prospect.need || ""} ${prospect.last_inbound || ""}`)) {
    return productById(registries, "release-note");
  }
  return productById(registries, "delivery-harness");
}
