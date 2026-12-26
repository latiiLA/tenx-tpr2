function openaiBase() {
  return (
    process.env.OPENROUTER_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    "https://openrouter.ai/api/v1"
  ).replace(/\/$/, "");
}

function apiKey() {
  return process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY || "";
}

export function modelAvailable() {
  return Boolean(apiKey());
}

export async function completeJson({ system, user, timeoutMs = 20000 }) {
  const key = apiKey();
  if (!key) return null;
  const res = await fetch(`${openaiBase()}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.MODEL_NAME || "openai/gpt-4o",
      temperature: 0,
      response_format: { type: "json_object" },
      max_tokens: 700,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 401) {
    const err = new Error("model 401 unauthenticated");
    err.status = 401;
    throw err;
  }
  if (!res.ok) throw new Error(`model HTTP ${res.status}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "";
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : null;
  }
}
