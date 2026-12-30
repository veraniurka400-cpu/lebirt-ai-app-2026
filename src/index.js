const MODEL = "@cf/zai-org/glm-4.7-flash";
const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

async function chat(request, env) {
  if (!env.AI || typeof env.AI.run !== "function") {
    return json({ error: "La IA todavía no está activada. Revisa el binding Workers AI llamado AI." }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "La solicitud no contiene JSON válido." }, 400);
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return json({ error: "Envía al menos un mensaje para conversar." }, 400);
  }

  const messages = body.messages.slice(-14).map((item) => ({
    role: ["system", "user", "assistant"].includes(item?.role) ? item.role : "user",
    content: typeof item?.content === "string" ? item.content.slice(0, 12000) : ""
  })).filter((item) => item.content.trim());

  if (!messages.some((item) => item.role === "user")) {
    return json({ error: "No se encontró una pregunta del usuario." }, 400);
  }

  try {
    const result = await env.AI.run(MODEL, {
      messages,
      temperature: 0.25,
      max_tokens: 4096
    });
    const reply = result?.response
      || result?.choices?.[0]?.message?.content
      || result?.result?.response;

    if (typeof reply !== "string" || !reply.trim()) {
      return json({ error: "El modelo no devolvió una respuesta de texto." }, 502);
    }
    return json({ reply });
  } catch (error) {
    const message = String(error?.message || "Workers AI error");
    const limited = /rate|limit|quota|capacity|overload|unavailable|503/i.test(message);
    return json({
      error: limited
        ? "La IA está ocupada o alcanzó temporalmente su límite. Inténtalo más tarde."
        : "La IA integrada no pudo completar la respuesta. Inténtalo de nuevo."
    }, limited ? 503 : 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/chat") {
      if (request.method !== "POST") return json({ error: "Usa POST para enviar mensajes." }, 405);
      return chat(request, env);
    }
    return env.ASSETS.fetch(request);
  }
};
