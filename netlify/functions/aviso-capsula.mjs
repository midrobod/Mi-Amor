// Revisa cada hora si ya llegó el día de abrir la cápsula y, si es así, manda el correo una sola vez.
import { getStore } from "@netlify/blobs";
import { correoListo, enviarCorreo, fechaBonita } from "./api.mjs";

const store = () => globalThis.__STORE__ || getStore({ name: "adviento", consistency: "strong" });
const ahoraCo = () => {
  if (globalThis.__AHORA__) return globalThis.__AHORA__;
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const g = t => f.find(x => x.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
};

export default async () => {
  const datos = (await store().get("datos", { type: "json" })) || {};
  const abre = (datos.ajustes && datos.ajustes.capsulaAbre) || "2027-12-30T11:00";
  if (ahoraCo() < abre) return new Response("Todavía no");
  const av = (await store().get("capsula-avisos", { type: "json" })) || { correos: [], enviado: "" };
  if (av.enviado === abre || !av.correos.length) return new Response("Nada que enviar");
  if (!correoListo()) { console.error("Faltan GMAIL_USER y GMAIL_APP_PASSWORD en Netlify"); return new Response("Sin correo configurado"); }
  const sitio = process.env.URL || "";
  let enviados = 0;
  for (const c of av.correos) {
    try {
      await enviarCorreo(c.email, "💌 Hoy se abre nuestra cápsula del tiempo",
        `<div style="font-family:Georgia,serif;color:#2a1150;font-size:18px;line-height:1.5">
          <p>Hola${c.nombre ? " " + c.nombre.replace(/[<>&]/g, "") : ""} ✨</p>
          <p>Llegó el día: hoy, ${fechaBonita(abre)}, se abrió nuestra cápsula del tiempo.</p>
          <p>Todo lo que guardamos hace un año ya se puede leer, ver y escuchar.</p>
          <p><a href="${sitio}/capsula.html" style="display:inline-block;background:#6d28d9;color:#fff;padding:14px 24px;border-radius:999px;text-decoration:none;font-family:Arial,sans-serif;font-weight:bold">Abrir la cápsula</a></p>
        </div>`);
      enviados++;
    } catch (e) { console.error("correo", c.email, e); }
  }
  if (enviados) { av.enviado = abre; await store().setJSON("capsula-avisos", av); }
  return new Response(`Enviados: ${enviados}`);
};

export const config = { schedule: "@hourly" };
