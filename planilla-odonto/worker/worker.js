// Intermediario para la Planilla odontológica: recibe la foto desde la app
// y la manda a GitHub Models con el token guardado como secreto (GITHUB_TOKEN).
const ORIGEN = "https://davidzamar87-sys.github.io";
const API = "https://models.github.ai/inference/chat/completions";

// POST que sigue redirecciones sin convertirse en GET (así no se pierde la imagen)
async function postGitHub(payload, token, extra = {}) {
  let url = API, pasos = [];
  const body = JSON.stringify(payload);
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, {
      method: "POST",
      redirect: "manual",
      headers: {
        "Authorization": "Bearer " + token,
        "Content-Type": "application/json",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "planilla-odonto-worker",
        ...extra
      },
      body
    });
    const loc = r.headers.get("Location");
    pasos.push({ url, status: r.status, location: loc });
    if (r.status >= 300 && r.status < 400 && loc) { url = new URL(loc, url).toString(); continue; }
    const texto = await r.text();
    let json = null;
    try { json = JSON.parse(texto); } catch (_) {}
    return { status: r.status, tipo: r.headers.get("content-type"), texto, json, pasos };
  }
  return { status: 508, tipo: "", texto: "Demasiadas redirecciones", json: null, pasos };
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
      const t = env.GITHUB_TOKEN;
      const r = await postGitHub({ model: "openai/gpt-4.1-mini", messages: [{ role: "user", content: "Respondé solo: ok" }] }, t);
      return out({
        token: t.slice(0, 11) + "… (" + t.length + " caracteres)",
        status: r.status, tipo: r.tipo, pasos: r.pasos, respuesta: r.texto.slice(0, 400)
      }, 200);
    }

    if (req.method === "OPTIONS") return new Response(null, { status: permitido ? 204 : 403, headers: cors });
    if (!permitido || req.method !== "POST") return new Response("No permitido", { status: 403, headers: cors });
    if (!env.GITHUB_TOKEN) return out({ error: "Falta el secreto GITHUB_TOKEN en el Worker" }, 500);

    let payload;
    try { payload = await req.json(); } catch (_) { return out({ error: "Pedido inválido" }, 400); }

    const r = await postGitHub(payload, env.GITHUB_TOKEN);
    if (r.json && r.json.choices) return out(r.json, 200);
    const msg = (r.json && r.json.error && (r.json.error.message || r.json.error)) || r.texto.slice(0, 200);
    return out({ error: "GitHub Models respondió " + r.status + ": " + msg }, r.status >= 400 ? r.status : 502);
  }
};
