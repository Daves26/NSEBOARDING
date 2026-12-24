# NSE Boarding · Control de abordaje

Checklist manual para el personal de puerta. Carga el listado de pasajeros usado habitualmente y marca a cada persona cuando ingrese. No usa la cámara ni escanea pasabordos. Una marca registra una acción del operador, no comprueba la identidad ni autoriza el abordaje.

## Versión publicada

La aplicación activa está en [NSE Boarding en Vercel](https://nseboarding.vercel.app/). Vercel publica desde `main`, sirviendo exclusivamente `public/`. El HTML autocontenido `public/index.html` es la versión con QR importada de la publicación anterior: contiene estilos, fuentes, lógica de la checklist y código de sincronización. Edítalo para modificar la versión publicada; no lo sobrescribas con la compilación de la copia local.

### Uso en puerta

1. Pega el listado del vuelo o abre el archivo de texto (.txt). Revisa que el vuelo y el número de pasajeros coincidan.
2. Busca a cada persona y marca su ingreso. Comprueba los datos de la fila cuando haya homónimos. Usa «Deshacer» si te equivocas.
3. Si necesitas trabajar desde varios dispositivos, abre «Opciones → Compartir vuelo». Confirma el traslado a Supabase, conserva abierta la pestaña organizadora y muestra un QR de un solo uso a cada dispositivo autorizado.
4. Antes de finalizar, comprueba que todos los equipos estén en línea y tengan las mismas marcas. Exporta el CSV si lo requiere el procedimiento. El organizador debe usar «Finalizar para todos»; salir de un equipo no finaliza el vuelo compartido.

### Dos modos y protección de datos

- **Local:** el listado y las marcas quedan en el almacenamiento del navegador (vigencia de 48 horas desde el último guardado). La comprobación de vencimiento sucede al abrir o usar la aplicación; el navegador cerrado no ejecuta el borrado en segundo plano.
- **Compartido:** la lista y las marcas se trasladan al proyecto NSEBOARDING de Supabase por un máximo de 48 horas. La aplicación intenta retirar la copia local al compartir. El acceso se realiza mediante invitaciones temporales de un solo uso y pases de sesión, sin cuentas individuales. Trata los QR como credenciales. La conexión requiere HTTPS e internet. No compartas rosters reales sin aprobación del responsable del tratamiento de datos.
- Los CSV exportados no caducan automáticamente. Protégelos y elimínalos según el procedimiento interno. Utiliza exclusivamente datos ficticios en pruebas, capturas e incidencias.

## Copia local independiente (sin QR)

`lector-pdf417.html` conserva el nombre anterior por compatibilidad. Es un HTML independiente que funciona sin internet. Su código fuente sigue en `fuente/`; no es el código fuente del modo compartido. Úsalo como contingencia, sin duplicar ni mezclar marcas de una misma operación.

Para desarrollar y verificar únicamente esa copia local, con Node.js 24:

```sh
cd fuente
npm ci
npm test
npm run build
```

La compilación actualiza `lector-pdf417.html`, no `public/index.html`. Las fuentes Atkinson Hyperlegible y su licencia OFL están incorporadas.

Pruebas de la copia local (Python y Playwright, desde `fuente/`):

```sh
python -m pip install playwright
python -m playwright install chromium
python prueba-interfaz.py
```

## Publicación y mantenimiento

La configuración de Vercel está en `vercel.json`; no hay compilación de producción ni dependencias de servidor. Los cambios de `main` se publican mediante la integración Git de Vercel. La URL de Supabase y la clave **publicable** se mantienen en el HTML del navegador; nunca incluyas claves secretas o de servicio. Los datos y migraciones de la base existente no se modificaron para cambiar el hosting.

Antes de publicar cambios, ensaya con datos ficticios: importar, buscar, marcar, deshacer, abrir la invitación en otro navegador, verificar las marcas de ambos equipos y finalizar para todos. Conserva una alternativa sin conexión. No vuelvas a publicar la antigua rama `gh-pages`; el historial de esa publicación queda integrado en `main`.
