// Servidor del calendario de adviento (Netlify Function + Netlify Blobs)
// - Él solo recibe las puertas de hoy y de días anteriores (hora de Colombia).
// - Tú editas con tu clave, que se guarda en Netlify como variable EDITOR_PIN.
import { getStore } from "@netlify/blobs";

const ZONA = "America/Bogota";
const ANIO = 2026, MES = 12, PRIMERO = 7, ULTIMO = 24;
const MEDIA = ["foto", "audio"];
const MAX_MEDIA = 4.5 * 1024 * 1024;
const CAMPOS = ["titulo", "mensaje", "enlace", "textoEnlace", "cupon", "pregunta", "juego"];
const LARGO = { mensaje: 5000, juego: 3000, cupon: 2000 };
const AJUSTES_BASE = {
  para: "mi amor",
  de: "",
  intro: "Aunque estemos lejos, cada día hasta Navidad tienes una ventanita nueva. Solo se abre la de hoy… y puedes volver a las que ya pasaron.",
  llegada: "2026-12-30T10:00",          // hora de Colombia
  textoLlegada: "Para volver a abrazarnos faltan"
};

const store = () => globalThis.__STORE__ || getStore({ name: "adviento", consistency: "strong" });

const hoy = () => {
  if (globalThis.__HOY__) return globalThis.__HOY__;
  const s = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return Number(s.replace(/-/g, ""));
};
const clave = d => ANIO * 10000 + MES * 100 + d;
const abierto = d => clave(d) <= hoy();
const dia = n => { const d = Number(n); return Number.isInteger(d) && d >= PRIMERO && d <= ULTIMO ? d : null; };

const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const esAdmin = req => {
  const pin = process.env.EDITOR_PIN;
  return !!pin && req.headers.get("x-pin") === pin;
};

const leerDatos = async () => {
  const d = (await store().get("datos", { type: "json" })) || {};
  return { ajustes: { ...AJUSTES_BASE, ...(d.ajustes || {}) }, dias: d.dias || {} };
};
const leerResp = async () => (await store().get("respuestas", { type: "json" })) || {};
const texto = (v, max) => String(v ?? "").slice(0, max).trim();

export default async (req) => {
  const url = new URL(req.url);
  const p = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const m = req.method;
  try {
    // ---- Público ----
    if (p[0] === "dias" && m === "GET") {
      const datos = await leerDatos(), resp = await leerResp();
      const dias = {};
      for (const [k, v] of Object.entries(datos.dias)) {
        if (abierto(Number(k))) dias[k] = { ...v, respuesta: resp[k]?.texto || "", juegoResp: resp[k]?.juego || "" };
      }
      return json({ ajustes: datos.ajustes, dias, hoy: hoy(), anio: ANIO, mes: MES, primero: PRIMERO, ultimo: ULTIMO });
    }

    if (p[0] === "media" && m === "GET") {
      const d = dia(p[1]), tipo = p[2];
      if (!d || !MEDIA.includes(tipo)) return json({ error: "No encontrado" }, 404);
      if (!abierto(d) && !esAdmin(req)) return json({ error: "Todavía no" }, 403);
      const r = await store().getWithMetadata(`media/${d}/${tipo}`, { type: "arrayBuffer" });
      if (!r) return json({ error: "No encontrado" }, 404);
      return new Response(r.data, { headers: { "content-type": r.metadata?.type || "application/octet-stream", "cache-control": "private, max-age=600" } });
    }

    if (p[0] === "respuesta" && m === "POST") {
      const d = dia(p[1]);
      if (!d || !abierto(d)) return json({ error: "Esta ventanita aún no se abre" }, 403);
      const body = await req.json().catch(() => ({}));
      const t = texto(body.texto, 2000), j = texto(body.juego, 4000);
      if (!t && !j) return json({ error: "Escribe algo primero" }, 400);
      const resp = await leerResp();
      resp[d] = { ...(resp[d] || {}), ...(t ? { texto: t } : {}), ...(j ? { juego: j } : {}), fecha: new Date().toISOString() };
      await store().setJSON("respuestas", resp);
      return json({ ok: true });
    }

    // ---- Editor (con clave) ----
    if (p[0] === "admin") {
      if (!process.env.EDITOR_PIN) return json({ error: "Falta configurar EDITOR_PIN en Netlify" }, 500);
      if (!esAdmin(req)) return json({ error: "Clave incorrecta" }, 401);
      const datos = await leerDatos();

      if (!p[1] && m === "GET") return json({ ...datos, respuestas: await leerResp(), hoy: hoy() });

      if (p[1] === "ajustes" && m === "PUT") {
        const b = await req.json();
        const lleg = texto(b.llegada, 16);
        datos.ajustes = { para: texto(b.para, 60), de: texto(b.de, 60), intro: texto(b.intro, 600),
          llegada: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(lleg) ? lleg : "", textoLlegada: texto(b.textoLlegada, 120) };
        await store().setJSON("datos", datos);
        return json({ ok: true, ajustes: datos.ajustes });
      }

      if (p[1] === "dia") {
        const d = dia(p[2]);
        if (!d) return json({ error: "Día inválido" }, 400);
        if (m === "PUT") {
          const b = await req.json();
          const prev = datos.dias[d] || {};
          const nuevo = { foto: prev.foto || 0, audio: prev.audio || 0 };
          for (const c of CAMPOS) nuevo[c] = texto(b[c], LARGO[c] || 500);
          if (nuevo.enlace && !/^https?:\/\//i.test(nuevo.enlace)) nuevo.enlace = "https://" + nuevo.enlace;
          datos.dias[d] = nuevo;
          await store().setJSON("datos", datos);
          return json({ ok: true, dia: nuevo });
        }
        if (m === "DELETE") {
          delete datos.dias[d];
          for (const t of MEDIA) await store().delete(`media/${d}/${t}`);
          await store().setJSON("datos", datos);
          return json({ ok: true });
        }
      }

      if (p[1] === "media") {
        const d = dia(p[2]), tipo = p[3];
        if (!d || !MEDIA.includes(tipo)) return json({ error: "Archivo inválido" }, 400);
        const actual = datos.dias[d] || {};
        if (m === "PUT") {
          const type = req.headers.get("content-type") || "";
          if (!type.startsWith(tipo === "foto" ? "image/" : "audio/")) return json({ error: "Tipo de archivo no permitido" }, 400);
          const buf = await req.arrayBuffer();
          if (buf.byteLength > MAX_MEDIA) return json({ error: "El archivo pesa más de 4,5 MB" }, 413);
          await store().set(`media/${d}/${tipo}`, buf, { metadata: { type } });
          actual[tipo] = Date.now();
          datos.dias[d] = actual;
          await store().setJSON("datos", datos);
          return json({ ok: true, version: actual[tipo] });
        }
        if (m === "DELETE") {
          await store().delete(`media/${d}/${tipo}`);
          actual[tipo] = 0;
          datos.dias[d] = actual;
          await store().setJSON("datos", datos);
          return json({ ok: true });
        }
      }
    }
    return json({ error: "No encontrado" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "Error del servidor" }, 500);
  }
};

export const config = { path: "/api/*" };
