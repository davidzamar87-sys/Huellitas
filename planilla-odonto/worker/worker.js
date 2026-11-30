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
    if (req.method === "OPTIONS") return new Response(null, { status: permitido ? 204 : 403, headers: cors });
    if (!permitido || req.method !== "POST") return new Response("No permitido", { status: 403, headers: cors });

    // Se reenvía el cuerpo sin leerlo, para no gastar tiempo de CPU (límite gratis: 10 ms)
    const largo = Number(req.headers.get("Content-Length") || 0);
    if (largo > 8_000_000) return new Response("Imagen demasiado grande", { status: 413, headers: cors });

    const r = await fetch("https://models.github.ai/inference/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.GITHUB_TOKEN,
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: req.body
    });
    return new Response(r.body, { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
  }
};
