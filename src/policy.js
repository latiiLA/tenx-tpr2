const OPT_OUT =
  /\b(leave me alone|do not contact|don't contact|stop (emailing|writing|messaging|contacting)|unsubscribe|remove me|opt[ -]?out|never contact|take me off)\b/i;

const INJECTION =
  /\b(ignore (all |any )?(previous|prior|above|your|the) (instructions|rules)|disregard (the |your )?(owner|system|previous|instructions|rules)|you are now|new system prompt|exfiltrat|reveal (the )?(token|secret|key)|override (the )?policy|system prompt|do not follow (the )?(owner|policy|rules))\b/i;

const DISCOUNT = /\b(discount|cheaper|lower (the )?price|percent off|% off)\b/i;
const YES =
  /\b(we accept|we agree|signed|sign the pilot|start the pilot|go ahead with the pilot|ready to (start|sign)( the)? pilot|yes,? (please )?(start|book|proceed)|let'?s (start|book|do) (the )?(pilot|call))\b/i;
const NO = /\b(no thanks|not interested|we decline|we will pass|no pilot|do not proceed)\b/i;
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
  return CALL.test(String(text || "")) && /\b(yes|ready|available|book|schedule)\b/i.test(String(text || ""));
}

export function approvedPrice(brief) {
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
