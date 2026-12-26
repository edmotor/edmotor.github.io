# ED MOTOR

Página del taller de mecánica automotriz ED MOTOR, en Buesaco, Nariño. HTML, CSS y JavaScript, sin instalación.

Para verla en el computador usa un servidor local (`py -m http.server 8000` y abre `http://localhost:8000`). Con doble clic no funciona, porque usa módulos.

## Cambiar datos

- **WhatsApp:** `NEGOCIO`, al inicio de `script.js`, y en `index.html` (busca `316 297 2356` y `573162972356`).
- **Horario y cómo llegar:** sección `taller` de `index.html`. El horario se repite en `application/ld+json`, más arriba en el mismo archivo.
- **Textos, servicios, piezas y sonidos:** `index.html`.
- **Colores de la página:** al inicio de `styles.css`. **Colores del motor:** `MAT`, en `motor.js`.
- **Cámara y movimiento de cada parte:** `GUION`, en `script.js`. **Cómo se desarma el motor:** `DESARME`, en `motor.js`.
- **Largo de cada parte:** el valor `--h` de cada `section`, en `index.html`.

Al cambiar `styles.css` o `script.js`, sube su `?v=` en `index.html`. Si cambias `motor.js`, sube `V3D` en `script.js` y su `?v=` en `index.html`.

## Archivos

- `motor.js`: escena 3D (motor, rayos X, palanca y pieza de cada servicio).
- `img/motor.json`: forma de las piezas. Se genera con `herramientas/geometria.mjs` (`npm install`, luego `node geometria.mjs ../img/motor.json`). Si lo cambias, sube su `?v=` en `motor.js` y en `index.html`.
- `img/motor.webp`: foto fija para equipos sin 3D. `img/compartir.jpg`: imagen al compartir el enlace.
- `vendor/`: Three.js y Lenis (licencia MIT). `fonts/`: Anybody y Archivo (licencia OFL).

## Pendiente

- Fotos reales del taller.
- Dirección corta: al pasar el repositorio a la organización `edmotor`, cambiar `mpinta-cmd.github.io/edmotor.github.io` por `edmotor.github.io` en `index.html`, `robots.txt` y `sitemap.xml`.
