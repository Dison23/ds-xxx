# DS Xxx — página de videos (copia desplegable)

Página de videos con registro, canales propios, verificación y anuncios del dueño.
Hecha con **Node.js + Express + SQLite** (base de datos en un archivo, sin base de datos externa).

## Qué incluye

- Puerta 18+: pantalla completa que bloquea hasta pulsar **"Tengo 18 años o más"**.
- Registro e inicio de sesión con fecha de nacimiento (valida 18+), contraseña mínima de 8 caracteres con letras y números, bloqueo tras 5 intentos fallidos durante 15 minutos, sesiones de 30 días.
- Cada cuenta crea automáticamente su canal (foto, nombre, descripción, videos, seguidores). El **nombre del canal es único** (sin importar mayúsculas): si ya existe, muestra *"Ese nombre ya está en uso por otro canal. Elige otro nombre."*
- El **@usuario nunca se muestra** en público (solo existe por dentro).
- Inicio con solo videos, una sola columna, cabecera oscura con menú ☰, logo centrado y búsqueda. Sin botón "Ir a mi canal" en el inicio y sin sección de Reels. Subir video solo desde dentro del propio canal.
- Subida de videos: archivo, título, descripción, miniatura opcional, categoría, etiquetas, público/privado. Reproductor con anuncio pre-roll y botón **"Saltar anuncio"** a los 5 segundos. Me gusta, Guardar (Guardados / Ver más tarde), contador de visitas, fecha de subida, ordenar por recientes / más vistos / más gustados.
- Seguidores (botón Seguir, contador y lista), comentarios con respuestas, me gusta en comentarios y borrado por el creador del video, hashtags (con sección de hashtags en tendencia) y sección **En tendencia / Viral** por puntuación de interacción.
- Verificación: las cuentas verificadas tienen insignia azul ✔; la cuenta del dueño tiene la misma insignia, pero **dorada ✔**, más un chip dorado "👑 Dueño de la página". Solicitud → panel del dueño → aprobación. Nadie puede verificarse a sí mismo.
- Anuncios solo del dueño: la primera cuenta que guarda la configuración de anuncios queda como dueña. Solo el dueño cambia los anuncios, aprueba verificaciones y ve estadísticas. Los anuncios salen en TODOS los videos, los suba quien los suba.

## Requisitos

- Node.js 22 o más (usa `node:sqlite`, incluido en Node, no necesita compilar nada).
- Cuenta gratis en GitHub y en Render (plan gratis, no pide tarjeta).

## Probar en tu computadora

```bash
cd ds-xxx-deploy
npm install
npm start
```

Abre http://localhost:3000 en el navegador.

## Subir a GitHub y desplegar gratis en Render

### 1. Crea el repositorio en GitHub

1. Entra a https://github.com y crea un repositorio nuevo, por ejemplo `ds-xxx` (puede ser privado).
2. En tu computadora, dentro de la carpeta `ds-xxx-deploy`:

```bash
git init
git add .
git commit -m "DS Xxx"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/ds-xxx.git
git push -u origin main
```

(Cambia `TU-USUARIO` por tu usuario de GitHub. Te pedirá tu contraseña o un token.)

### 2. Despliega en Render (gratis)

1. Entra a https://render.com y crea tu cuenta gratis (con GitHub es más rápido).
2. Pulsa **New + → Web Service**.
3. Conecta tu cuenta de GitHub y elige el repositorio `ds-xxx`.
4. Configura:
   - **Name:** `ds-xxx`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** **Free**
5. Pulsa **Create Web Service** y espera a que termine. Render te dará un enlace como `https://ds-xxx.onrender.com`.
6. Abre ese enlace: esa es tu página ya en internet.

> El plan gratis de Render se duerme si nadie entra en 15 minutos y tarda unos segundos en despertar la primera vez. La base de datos (`data/dsxxx.db`) y los videos subidos viven en el disco del servicio gratuito: **en el plan gratis de Render el disco no es permanente** y se puede borrar si el servicio se reinicia o se vuelve a desplegar. Guarda copias de tus videos importantes. Si la página empieza a ganar dinero, pásala a un plan de pago con disco persistente.

## Cómo poner los anuncios de ExoClick

1. Crea tu cuenta en ExoClick como **Publisher / Editor** y agrega tu sitio (el enlace de Render).
2. En ExoClick, crea un espacio publicitario y copia el código que te den (es un pedazo de código con `<script>`, no lo escribas a mano).
3. En DS Xxx, crea tu cuenta **primero que nadie** y entra.
4. Abre el menú ☰ → **Anuncios**, pega el código completo en el campo, guarda.
5. Con eso quedas como dueño: tu insignia se vuelve dorada y los anuncios empiezan a salir en todos los videos (arriba, entre videos, en la página del video y antes de cada video).

Sin código de ExoClick, la página muestra un cuadro que dice "Espacio publicitario" y no gana nada todavía: primero hay que tener el código y visitas.

## Advertencia importante

Esta página es para adultos (+18). Muchos hostings gratuitos prohíben el contenido para adultos en sus reglas y pueden cerrarla. El plan gratis sirve para probar y empezar sin gastar nada, con el riesgo de que te la cierren. Guarda siempre una copia del código y de tus videos. Cuando la página gane dinero con los anuncios, muévela a un hosting de pago que permita contenido para adultos.
