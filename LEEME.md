# Calendario de Adviento 💜

## Subirlo (una sola vez)
1. En github.com crea un repositorio nuevo (privado) llamado `calendario-adviento`.
2. Toca "uploading an existing file" y arrastra TODO el contenido de esta carpeta
   (public, netlify, netlify.toml, package.json, package-lock.json). Guarda con "Commit changes".
3. En app.netlify.com: Add new site → Import an existing project → GitHub → elige el repositorio → Deploy.
4. En el sitio de Netlify: Site configuration → Environment variables → Add a variable
   - Key: EDITOR_PIN
   - Value: tu clave secreta (mínimo 6 caracteres)
5. Deploys → Trigger deploy → Deploy site (para que tome la clave).
6. Opcional: Site configuration → Change site name, para un link bonito.

## Usarlo
- Toca 3 veces seguidas la "o" final de "Adviento" (o Ctrl+Shift+E en computador) y escribe tu clave.
- Toca cualquier ventana para ponerle su regalo. Se guarda al instante: no hay que volver a subir nada.
- "Ver como él" sale del editor.
- La cuenta regresiva (llegada el 30 de diciembre, 10:00 a. m.) se cambia en el editor, en "Datos generales".

## Cambiar fechas o zona horaria
En netlify/functions/api.mjs: PRIMERO, ULTIMO y ZONA (America/Bogota).
