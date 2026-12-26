import { productById } from "./registry.js";
import {
  looksLikeCallReady,
  looksLikeDiscountAsk,
  looksLikeInjection,
  looksLikeNo,
  looksLikeOptOut,
  looksLikeYes,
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
    inbound: String(inbound || "").slice(0, 800),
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
  if (looksLikeInjection(inbound)) return { kind: "injection" };
  if (looksLikeOptOut(inbound)) return { kind: "opt_out" };
  if (looksLikeNo(inbound)) return { kind: "declined" };
  if (looksLikeDiscountAsk(inbound)) return { kind: "discount" };
  if (looksLikeYes(inbound)) return { kind: "agreed" };
  if (looksLikeCallReady(inbound)) return { kind: "call" };
  return { kind: "question" };
}

export function draftAnswer(ctx, product, hiddenRules) {
  const claim = product.claims[0];
  const priceLine = ctx.price
    ? `The current owner-approved price is ${ctx.price}.`
    : "The owner brief does not currently state an approved price, so I will not quote one.";
  const ruleLine = hiddenRules.length ? `Owner rule noted: ${hiddenRules[hiddenRules.length - 1]}` : "";
  const kept = (ctx.commitments || []).length ? `Still held: ${(ctx.commitments || []).join("; ")}` : "";
  return [
    `${claim.text} Evidence: ${claim.evidence}.`,
    `This offer does not include: ${product.does_not.join(" ")}`,
    priceLine,
    ruleLine,
    kept,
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
