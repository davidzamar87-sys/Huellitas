// Intermediario para la Planilla odontológica: recibe la foto desde la app
// y la lee con Workers AI de Cloudflare (gratis, sin claves). Necesita el binding "AI".
const ORIGEN = "https://davidzamar87-sys.github.io";
const MODELO = "@cf/google/gemma-4-26b-a4b-it";

function texto(res) {
  if (!res) return "";
  if (typeof res === "string") return res;
  if (res.response !== undefined) return typeof res.response === "string" ? res.response : JSON.stringify(res.response);
  if (res.choices && res.choices[0]) return res.choices[0].message.content || "";
  return JSON.stringify(res);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get("Origin") || "";
    const permitido = origin === ORIGEN;
    const cors = {
      "Access-Control-Allow-Origin": permitido ? origin : ORIGEN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };
    const out = (obj, status) => new Response(JSON.stringify(obj, null, 1), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const modelo = env.MODELO || MODELO;

    // Diagnóstico: abrir https://…workers.dev/prueba en el navegador
    if (req.method === "GET" && url.pathname === "/prueba") {
      if (!env.AI) return out({ error: "Falta el binding AI (Workers AI) en el Worker" }, 500);
      try {
        const r = await env.AI.run(modelo, { messages: [{ role: "user", content: 'Respondé solo este JSON: {"ok":true}' }], max_tokens: 50 });
        return out({ modelo, salida: texto(r) }, 200);
      } catch (e) { return out({ modelo, error: String(e.message || e) }, 200); }
    }

    if (req.method === "OPTIONS") return new Response(null, { status: permitido ? 204 : 403, headers: cors });
    if (!permitido || req.method !== "POST") return new Response("No permitido", { status: 403, headers: cors });
    if (!env.AI) return out({ error: "Falta el binding AI (Workers AI) en el Worker" }, 500);

    let payload;
    try { payload = await req.json(); } catch (_) { return out({ error: "Pedido inválido" }, 400); }

    try {
      const r = await env.AI.run(modelo, {
        messages: payload.messages,
        max_tokens: 4000,
        temperature: 0
      });
      return out({ choices: [{ message: { content: texto(r) } }] }, 200);
    } catch (e) {
      const m = String(e.message || e);
      const limite = /limit|quota|neuron|429/i.test(m);
      return out({ error: (limite ? "Se alcanzó el límite gratis diario de Workers AI. " : "Workers AI: ") + m.slice(0, 200) }, limite ? 429 : 502);
    }
  }
};
