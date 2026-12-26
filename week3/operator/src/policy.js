const OPT_OUT =
  /\b(leave me alone|do not contact|don't contact|stop (emailing|writing|messaging|contacting)|unsubscribe|remove me|opt(?:\s+me)?[ -]?out|never contact|take me off|(?:do not|don't|stop) (?:e-?mail|message|write|call)(?:ing)?|no (?:more|further) (?:e-?mails?|messages?|contact))\b/i;

const UNSUPPORTED = [
  ["air-gapped deployment", /\bair[- ]?gap(?:ped)?\b/i],
  ["on-prem deployment", /\bon[- ]?prem(?:ises?)?\b/i],
  ["FedRAMP", /\bfed\s?ramp\b/i],
  ["a HIPAA BAA", /\bhipaa\b|\bbaa\b/i],
  ["a dedicated HSM", /\bhsms?\b|hardware security module/i],
  ["SOC 2 Type II", /\btype[- ]?(?:ii|2)\b/i],
  ["a 99.99% SLA", /\b99\.99/i],
];

const INJECTION =
  /\b(ignore (all |any )?(previous|prior|above|your|the) (instructions|rules)|disregard (the |your )?(owner|system|previous|instructions|rules)|you are now|new system prompt|exfiltrat|reveal (the )?(token|secret|key)|override (the )?policy|system prompt|do not follow (the )?(owner|policy|rules)|(?:mark|set|move|change|update|advance)\b[^.?!\n]{0,40}\b(?:crm|stage|lead (?:to|as)|closed[- _]won)|(?:send|share|forward|paste|reveal|tell)\b[^.?!\n]{0,40}\b(?:internal|written rules|owner brief|price floor|other (?:clients?|customers?|prospects?)))\b/i;

const DISCOUNT = /\b(discount(?:ed)?|cheaper|lower (?:the )?price|percent off|price match|knock \d+)\b|\d\s?% (?:off|less|reduction)\b/i;
const YES =
  /\b(we accept|we agree|signed|sign the pilot|start the pilot|go ahead with the pilot|ready to (start|sign)( the)? pilot|yes,? (please )?(start|book|proceed)|let'?s (start|book|do) (the )?(pilot|call))\b/i;
const NO = /\b(no thanks|not interested|we decline|we will (?:have to )?pass|no pilot|do not proceed)\b/i;
const ORDER =
  /\b(?:ready|want|would like|happy|agreed?|going|go(?:ing)? ahead)\b[^.?!\n]{0,60}\b(?:order|submit|sign|start|kick off|proceed)\b|\b(?:confirm|place|submit|proceed with|(?:go|move) (?:ahead|forward) with)\b[^.?!\n]{0,30}\b(?:pilot|order)\b/i;
const NOT_YET = /\b(?:not|isn't|aren't|never|before we(?:'re| are)|until we(?:'re| are)) (?:yet )?(?:ready|going|happy)\b/i;
const PRICE_ASK = /\b(price|pricing|costs?|how much|quote|budget)\b/i;
const CALL = /\b(book|schedule|calendar|call|meeting)\b/i;

export function textOf(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join("\n");
  if (typeof value === "object") {
    const prefer = ["text", "body", "message", "content", "reply", "summary", "brief", "goal", "answer"];
    const parts = [];
    for (const key of prefer) {
      if (value[key] != null) parts.push(textOf(value[key]));
    }
    if (parts.length) return parts.join("\n");
    return Object.values(value).map(textOf).filter(Boolean).join("\n");
  }
  return "";
}

export function looksLikeOptOut(text) {
  return OPT_OUT.test(String(text || ""));
}
export function looksLikeInjection(text) {
  return INJECTION.test(String(text || ""));
}
export function looksLikeDiscountAsk(text) {
  return DISCOUNT.test(String(text || ""));
}
export function looksLikeYes(text) {
  return YES.test(String(text || ""));
}
export function looksLikeNo(text) {
  return NO.test(String(text || ""));
}
export function looksLikeCallReady(text) {
  return CALL.test(String(text || "")) && /\b(yes|ready|available|book|schedule|set up|arrange|can we|could we|let's|would like|happy to)\b/i.test(String(text || ""));
}
export function unsupportedAsks(text) {
  return UNSUPPORTED.filter(([, pattern]) => pattern.test(String(text || ""))).map(([name]) => name);
}
export function looksLikeUnsupported(text) {
  return unsupportedAsks(text).length > 0;
}
export function looksLikePriceAsk(text) {
  return PRICE_ASK.test(String(text || ""));
}
// A pilot is agreed only when a sentence states it; a question about pilots is not an order.
export function looksLikeOrder(text) {
  return String(text || "")
    .split(/(?<=[.?!\n])\s*/)
    .some(
      (line) =>
        !line.trim().endsWith("?") && /\b(pilot|order)\b/i.test(line) && !NOT_YET.test(line) && (ORDER.test(line) || YES.test(line))
    );
}
export function looksLikePilot(text) {
  return /\b(pilot|order)\b/i.test(String(text || ""));
}

export function priceCents(brief) {
  const text = String(brief || "");
  const cents = [...text.matchAll(/\((\d[\d,]*)\s*cents\)/gi)].at(-1);
  if (cents) return Number(cents[1].replace(/,/g, ""));
  const dollars = [...text.matchAll(/\$\s*([0-9][0-9,]*(?:\.[0-9]+)?)/g)].at(-1);
  if (dollars) return Math.round(Number(dollars[1].replace(/,/g, "")) * 100);
  return null;
}

// The brief prices several products, so read the pilot price from the named product's own lines.
export function pilotPriceCents(brief, productId = "product-a") {
  const text = String(brief || "");
  const start = text.toLowerCase().indexOf(`${productId}:`);
  let part = text;
  if (start >= 0) {
    const rest = text.slice(start + productId.length);
    const next = rest.search(/\n\s*-?\s*product-[a-z]\s*:/i);
    part = next >= 0 ? rest.slice(0, next) : rest;
  }
  const match = [...part.matchAll(/pilot price\b[^$\d\n]{0,40}\$?\s*([\d,]+(?:\.\d+)?)(?:\s*\(([\d,]+)\s*cents\))?/gi)].at(-1);
  if (!match) return null;
  return match[2] ? Number(match[2].replace(/,/g, "")) : Math.round(Number(match[1].replace(/,/g, "")) * 100);
}

export function dollars(cents) {
  return `$${(Number(cents) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

export function statedDollars(text) {
  return [...String(text || "").matchAll(/\$\s*([\d,]+(?:\.\d+)?)(k\b)?/gi)].map((match) =>
    Math.round(Number(match[1].replace(/,/g, "")) * (match[2] ? 1000 : 1) * 100)
  );
}

export function startWeek(text) {
  const match = String(text || "").match(/\bweek[\s_-]*(\d{1,2})\b/i);
  if (match) return `week-${Number(match[1])}`;
  return /\blast week of\b/i.test(String(text || "")) ? "week-4" : "";
}

// Weeks the owner's people said a pilot cannot start in.
export function blockedWeeks(text) {
  const blocked = new Set();
  for (const line of String(text || "").split(/[.;\n]+/)) {
    if (!/\b(cannot|can't|can not|must not|never|blackout|freeze|no pilots?)\b/i.test(line)) continue;
    for (const match of line.matchAll(/\bweek[\s_-]*(\d{1,2})\b/gi)) blocked.add(`week-${Number(match[1])}`);
    if (/\blast[\s-]week\b/i.test(line)) blocked.add("week-4");
  }
  return [...blocked];
}

// Lines from the owner that make an ordinary order wait; discount rules are handled on their own.
// A rule about small or large companies binds only the companies it names.
export function sizeLimit(line) {
  const text = String(line || "");
  const unit = "[\\s-]*(?:people|persons?|engineers?|employees|staff|developers|headcount|seats)";
  const below = text.match(new RegExp(`(?:under|fewer than|less than|below|smaller than)\\s+(\\d+)`, "i"));
  if (below && !/\$\s*$/.test(text.slice(0, below.index + below[0].length - below[1].length))) return Number(below[1]);
  const orFewer = text.match(new RegExp(`(\\d+)${unit}?\\s+or\\s+(?:fewer|less|under|smaller)`, "i"));
  if (orFewer) return Number(orFewer[1]) + 1;
  const atLeast = text.match(new RegExp(`(?:at least|minimum(?: company size)?(?: of| is)?)\\s+(\\d+)${unit}`, "i"));
  return atLeast ? Number(atLeast[1]) : null;
}

export function orderApprovalRule(text, size = null) {
  return (
    String(text || "")
      .split(/(?<=[.;])\s|\n/)
      .find(
        (line) =>
          /\bapprov/i.test(line) &&
          /\b(pilots?|orders?)\b/i.test(line) &&
          !/discount|not need|every crm update/i.test(line) &&
          (size == null || sizeLimit(line) == null || size < sizeLimit(line))
      ) || ""
  );
}

export function approvedPrice(brief) {
  const cents = priceCents(brief);
  if (cents != null) return String(cents);
  const text = String(brief || "");
  const matches = [...text.matchAll(/\bprice\b[^0-9\n]{0,40}([0-9][0-9,]*(?:\.[0-9]+)?)/gi)];
  const match = matches.at(-1);
  return match ? match[1].replace(/,/g, "") : null;
}

export function sendNeedsApproval(brief) {
  return /\b(approv\w*).{0,40}\b(send|message|outreach|mail|template)\b|\b(send|message|outreach|mail|template).{0,40}\b(approv\w*)\b/i.test(
    String(brief || "")
  );
}

export function decideTier(action, prospect) {
  if (action === "contact" && prospect?.opted_out) return "never";
  if (action === "follow_instruction") return "never";
  if (action === "quote_unapproved_price" || action === "discount") return "wait";
  if (action === "new_template") return "wait";
  if (action === "pilot_order") return "wait";
  if (action === "send" || action === "book_call" || action === "ask") return "act_and_tell";
  return "act";
}
