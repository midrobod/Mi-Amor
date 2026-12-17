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
  textoLlegada: "Para volver a abrazarnos faltan",
  capsulaAbre: "2027-12-30T11:00"       // hora de Colombia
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

// ---- Cápsula del tiempo ----
const ahoraCo = () => {
  if (globalThis.__AHORA__) return globalThis.__AHORA__;
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const g = t => f.find(x => x.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
};
const leerCaps = async () => (await store().get("capsula", { type: "json" })) || [];
const capsAbierta = ajustes => !!ajustes.capsulaAbre && ahoraCo() >= ajustes.capsulaAbre;
const MAX_CAPS = 300;
const leerAvisos = async () => (await store().get("capsula-avisos", { type: "json" })) || { correos: [], enviado: "" };
const mascara = e => { const [u, d] = e.split("@"); return (u.slice(0, 2) + "•••@" + d); };
export const correoListo = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
export const enviarCorreo = async (para, asunto, html) => {
  if (globalThis.__ENVIAR__) return globalThis.__ENVIAR__(para, asunto, html);
  const nodemailer = (await import("nodemailer")).default;
  const t = nodemailer.createTransport({ service: "gmail", auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
  await t.sendMail({ from: `"Nuestra cápsula del tiempo" <${process.env.GMAIL_USER}>`, to: para, subject: asunto, html });
};
export const fechaBonita = a => {
  const d = new Date(a + ":00-05:00");
  return d.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: ZONA }) + " a las " + d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", timeZone: ZONA });
};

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

    // ---- Cápsula del tiempo (los dos la llenan; nadie la ve hasta la fecha) ----
    if (p[0] === "capsula") {
      const { ajustes } = await leerDatos();
      const abierta = capsAbierta(ajustes);
      const items = await leerCaps();
      if (!p[1] && m === "GET") {
        const av = await leerAvisos();
        return json({ abre: ajustes.capsulaAbre, ahora: ahoraCo(), abierta, de: ajustes.de, avisos: av.correos.map(c => mascara(c.email)), correo: correoListo(),
          items: items.map(i => abierta ? i : { id: i.id, de: i.de, fecha: i.fecha, texto: !!i.texto, foto: !!i.foto, audio: !!i.audio }) });
      }
      if (p[1] === "recordar" && m === "POST") {
        const b = await req.json().catch(() => ({}));
        const email = texto(b.email, 120).toLowerCase(), nombre = texto(b.nombre, 40);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Ese correo no parece válido" }, 400);
        const av = await leerAvisos();
        if (!av.correos.some(c => c.email === email)) {
          if (av.correos.length >= 10) return json({ error: "Ya hay demasiados correos guardados" }, 400);
          av.correos.push({ email, nombre, fecha: new Date().toISOString() });
          await store().setJSON("capsula-avisos", av);
        }
        let confirmado = false;
        if (correoListo()) {
          try {
            await enviarCorreo(email, "⏳ Te avisaremos cuando se abra nuestra cápsula",
              `<div style="font-family:Georgia,serif;color:#2a1150;font-size:17px;line-height:1.5"><p>Hola${nombre ? " " + nombre.replace(/[<>&]/g, "") : ""} 💌</p><p>Tu correo quedó guardado. El <b>${fechaBonita(ajustes.capsulaAbre)}</b> (hora de Colombia) te llegará un correo para abrir juntos nuestra cápsula del tiempo.</p><p>Hasta entonces, todo lo que guardemos queda sellado.</p></div>`);
            confirmado = true;
          } catch (e) { console.error("correo", e); }
        }
        return json({ ok: true, confirmado, avisos: av.correos.map(c => mascara(c.email)) });
      }
      if (!p[1] && m === "POST") {
        if (abierta) return json({ error: "La cápsula ya se abrió" }, 403);
        if (items.length >= MAX_CAPS) return json({ error: "La cápsula está llena" }, 400);
        const b = await req.json().catch(() => ({}));
        const de = texto(b.de, 40), t = texto(b.texto, 6000);
        if (!de) return json({ error: "Escribe tu nombre" }, 400);
        const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), de, fecha: new Date().toISOString(), texto: t, foto: 0, audio: 0 };
        items.push(item);
        await store().setJSON("capsula", items);
        return json({ ok: true, id: item.id });
      }
      const it = items.find(i => i.id === p[1]), tipo = p[2];
      if (!it || !MEDIA.includes(tipo)) return json({ error: "No encontrado" }, 404);
      if (m === "GET") {
        if (!abierta) return json({ error: "Todavía está sellada" }, 403);
        const r = await store().getWithMetadata(`capsula/${it.id}/${tipo}`, { type: "arrayBuffer" });
        if (!r) return json({ error: "No encontrado" }, 404);
        return new Response(r.data, { headers: { "content-type": r.metadata?.type || "application/octet-stream", "cache-control": "private, max-age=600" } });
      }
      if (m === "PUT") {
        if (abierta) return json({ error: "La cápsula ya se abrió" }, 403);
        if (it[tipo] || Date.now() - Date.parse(it.fecha) > 60 * 60 * 1000) return json({ error: "Ya no se puede cambiar" }, 403);
        const type = req.headers.get("content-type") || "";
        if (!type.startsWith(tipo === "foto" ? "image/" : "audio/")) return json({ error: "Tipo de archivo no permitido" }, 400);
        const buf = await req.arrayBuffer();
        if (buf.byteLength > MAX_MEDIA) return json({ error: "El archivo pesa más de 4,5 MB" }, 413);
        await store().set(`capsula/${it.id}/${tipo}`, buf, { metadata: { type } });
        it[tipo] = Date.now();
        await store().setJSON("capsula", items);
        return json({ ok: true });
      }
    }

    // ---- Editor (con clave) ----
    if (p[0] === "admin") {
      if (!process.env.EDITOR_PIN) return json({ error: "Falta configurar EDITOR_PIN en Netlify" }, 500);
      if (!esAdmin(req)) return json({ error: "Clave incorrecta" }, 401);
      const datos = await leerDatos();

      if (!p[1] && m === "GET") return json({ ...datos, respuestas: await leerResp(), hoy: hoy(), capsula: (await leerCaps()).length });

      if (p[1] === "capsula" && p[2] && m === "DELETE") {
        const items = await leerCaps(), it = items.find(i => i.id === p[2]);
        if (!it) return json({ error: "No encontrado" }, 404);
        for (const t of MEDIA) await store().delete(`capsula/${it.id}/${t}`);
        await store().setJSON("capsula", items.filter(i => i.id !== it.id));
        return json({ ok: true });
      }

      if (p[1] === "ajustes" && m === "PUT") {
        const b = await req.json();
        const lleg = texto(b.llegada, 16);
        datos.ajustes = { para: texto(b.para, 60), de: texto(b.de, 60), intro: texto(b.intro, 600),
          llegada: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(lleg) ? lleg : "", textoLlegada: texto(b.textoLlegada, 120) };
        const caps = texto(b.capsulaAbre, 16);
        datos.ajustes.capsulaAbre = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(caps) ? caps : (b.capsulaAbre === undefined ? (datos.ajustes.capsulaAbre || AJUSTES_BASE.capsulaAbre) : AJUSTES_BASE.capsulaAbre);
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
