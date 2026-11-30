// Intermediario para la Planilla odontológica: recibe la foto desde la app
// y la manda a GitHub Models con el token guardado como secreto (GITHUB_TOKEN).
const ORIGEN = "https://davidzamar87-sys.github.io";

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const permitido = origin === ORIGEN;
    const cors = {
      "Access-Control-Allow-Origin": permitido ? origin : ORIGEN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };
    const json = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { status: permitido ? 204 : 403, headers: cors });
    if (!permitido || req.method !== "POST") return new Response("No permitido", { status: 403, headers: cors });
    if (!env.GITHUB_TOKEN) return json({ error: "Falta el secreto GITHUB_TOKEN en el Worker" }, 500);

    const body = await req.arrayBuffer();
    if (body.byteLength > 8_000_000) return json({ error: "Imagen demasiado grande" }, 413);

    const r = await fetch("https://models.github.ai/inference/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.GITHUB_TOKEN,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "planilla-odonto-worker"
      },
      body
    });
    const texto = await r.text();
    try {
      JSON.parse(texto);
      return new Response(texto, { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
    } catch (_) {
      return json({ error: "GitHub Models respondió " + r.status + ": " + texto.slice(0, 200) }, r.status >= 400 ? r.status : 502);
    }
  }
};
