// Intermediario para la Planilla odontológica: recibe la foto desde la app
// y la manda a GitHub Models con el token guardado como secreto (GITHUB_TOKEN).
const ORIGEN = "https://davidzamar87-sys.github.io";
const ENDPOINTS = [
  { url: "https://models.github.ai/inference/chat/completions", modelo: m => m },
  { url: "https://models.inference.ai.azure.com/chat/completions", modelo: m => m.replace(/^[^/]+\//, "") }
];

async function llamar(ep, payload, token) {
  const body = JSON.stringify({ ...payload, model: ep.modelo(payload.model || "openai/gpt-4.1") });
  const r = await fetch(ep.url, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + token,
      "Content-Type": "application/json",
      "Accept": "application/json",
      "User-Agent": "planilla-odonto-worker"
    },
    body
  });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch (_) {}
  return { status: r.status, tipo: r.headers.get("content-type"), texto, json };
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

    // Diagnóstico: abrir https://…workers.dev/prueba en el navegador
    if (req.method === "GET" && url.pathname === "/prueba") {
      if (!env.GITHUB_TOKEN) return out({ error: "Falta el secreto GITHUB_TOKEN" }, 500);
      const payload = { model: "openai/gpt-4.1-mini", messages: [{ role: "user", content: "Respondé solo: ok" }] };
      const res = [];
      for (const ep of ENDPOINTS) {
        const r = await llamar(ep, payload, env.GITHUB_TOKEN);
        res.push({ url: ep.url, status: r.status, tipo: r.tipo, respuesta: r.texto.slice(0, 300) });
      }
      return out({ resultados: res }, 200);
    }

    if (req.method === "OPTIONS") return new Response(null, { status: permitido ? 204 : 403, headers: cors });
    if (!permitido || req.method !== "POST") return new Response("No permitido", { status: 403, headers: cors });
    if (!env.GITHUB_TOKEN) return out({ error: "Falta el secreto GITHUB_TOKEN en el Worker" }, 500);

    let payload;
    try { payload = await req.json(); } catch (_) { return out({ error: "Pedido inválido" }, 400); }

    // Prueba el endpoint nuevo de GitHub Models y, si no responde bien, el anterior
    let ultimo = null;
    for (const ep of ENDPOINTS) {
      const r = await llamar(ep, payload, env.GITHUB_TOKEN);
      if (r.json && r.json.choices) return out(r.json, 200);
      ultimo = r;
      if (r.status === 429) break;
    }
    const msg = (ultimo.json && ultimo.json.error && (ultimo.json.error.message || ultimo.json.error)) || ultimo.texto.slice(0, 200);
    return out({ error: "GitHub Models respondió " + ultimo.status + ": " + msg }, ultimo.status >= 400 ? ultimo.status : 502);
  }
};
