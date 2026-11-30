// Intermediario para la Planilla odontológica: recibe la foto desde la app
// y la manda a Google Gemini con la clave guardada como secreto (GEMINI_API_KEY).
// Devuelve la respuesta con el mismo formato que esperaba la app.
const ORIGEN = "https://davidzamar87-sys.github.io";

async function gemini(env, sistema, partes) {
  const modelo = env.GEMINI_MODEL || "gemini-flash-latest";
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + modelo + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: sistema ? { parts: [{ text: sistema }] } : undefined,
      contents: [{ role: "user", parts: partes }],
      generationConfig: { temperature: 0, responseMimeType: "application/json" }
    })
  });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch (_) {}
  const salida = json && json.candidates && json.candidates[0] && json.candidates[0].content
    ? (json.candidates[0].content.parts || []).map(p => p.text || "").join("") : null;
  return { status: r.status, modelo, texto, json, salida };
}

// Convierte el pedido estilo OpenAI que manda la app al formato de Gemini
function convertir(payload) {
  let sistema = "", partes = [];
  for (const m of payload.messages || []) {
    if (m.role === "system") { sistema += (typeof m.content === "string" ? m.content : ""); continue; }
    const items = typeof m.content === "string" ? [{ type: "text", text: m.content }] : (m.content || []);
    for (const it of items) {
      if (it.type === "text") partes.push({ text: it.text });
      if (it.type === "image_url" && it.image_url && it.image_url.url) {
        const mt = /^data:([^;]+);base64,(.*)$/.exec(it.image_url.url);
        if (mt) partes.push({ inline_data: { mime_type: mt[1], data: mt[2] } });
      }
    }
  }
  return { sistema, partes };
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
      if (!env.GEMINI_API_KEY) return out({ error: "Falta el secreto GEMINI_API_KEY" }, 500);
      const r = await gemini(env, "", [{ text: 'Respondé solo este JSON: {"ok":true}' }]);
      return out({ modelo: r.modelo, status: r.status, salida: r.salida, detalle: r.salida ? undefined : r.texto.slice(0, 400) }, 200);
    }

    if (req.method === "OPTIONS") return new Response(null, { status: permitido ? 204 : 403, headers: cors });
    if (!permitido || req.method !== "POST") return new Response("No permitido", { status: 403, headers: cors });
    if (!env.GEMINI_API_KEY) return out({ error: "Falta el secreto GEMINI_API_KEY en el Worker" }, 500);

    let payload;
    try { payload = await req.json(); } catch (_) { return out({ error: "Pedido inválido" }, 400); }
    const { sistema, partes } = convertir(payload);
    const r = await gemini(env, sistema, partes);
    if (r.salida !== null && r.status === 200) return out({ choices: [{ message: { content: r.salida } }] }, 200);
    const msg = (r.json && r.json.error && r.json.error.message) || r.texto.slice(0, 200);
    return out({ error: "Gemini respondió " + r.status + ": " + msg }, r.status >= 400 ? r.status : 502);
  }
};
