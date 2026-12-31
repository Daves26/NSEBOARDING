# NSE Boarding · Control de abordaje

Checklist manual para el personal de puerta. Carga el listado de pasajeros con check-in de KIU y marca a cada persona cuando ingrese. No usa la cámara ni escanea pasabordos. Una marca registra una acción del operador, no comprueba la identidad ni autoriza el abordaje.

## Versión publicada

La aplicación activa está en [NSE Boarding en Vercel](https://nseboarding.vercel.app/). Vercel publica desde `main`, sirviendo exclusivamente `public/`. El HTML autocontenido `public/index.html` es la versión oficial con QR y recuperación de acceso: contiene estilos, fuentes, lógica de la checklist y código de sincronización. Edítalo para modificar la versión publicada; no lo sobrescribas con la compilación de la copia local.

**Estado al 24 de diciembre de 2026:** mejora de recuperación por QR (`489ec9f`) integrada en `main`, publicada en Vercel y conectada a Supabase con la migración de vencimiento por invitado ya aplicada. GitHub Pages se conserva temporalmente para las sesiones anteriores; usa Vercel para generar nuevos QR.

### Uso en puerta

1. Pega **PASSENGERS CHECKED** desde `FLT:` o abre el archivo de texto (.txt). Incluye `BRD`, la fecha, el total `PAXS` y la cabecera `ORD NAME SEAT BK OFF CODE CS GS NR BOARD G NAT`. Comprueba el vuelo y el total. El formato anterior, el de `ORD NAME SEAT BK OFF CODE BOARD`, ya no se importa. Tampoco el listado general de reservas.
2. Identifica a cada persona por nombre, asiento y reserva. `ORD` indica el orden de aceptación: `001w` es check-in web, `011.` lleva punto y `012. o` añade una marca junto al punto. El signo `+` identifica un nombre recortado por la columna; ese prefijo sigue siendo el nombre con el que se reconoce a la persona. Marca el abordaje manualmente en puerta, incluso si `BOARD` trae datos o `G` trae `F`. Si cambia la lista antes de compartirla, usa «Cambiar lista» y revisa las marcas conservadas. Se toma el asiento del nuevo listado.
3. Si necesitas trabajar desde varios dispositivos, pulsa «Compartir vuelo» en el encabezado del vuelo. Confirma el traslado a Supabase, conserva abierta la pestaña organizadora y muestra un QR de un solo uso a cada dispositivo autorizado (vigencia de hasta 5 minutos; genera otro para conectar otro equipo).
4. En el equipo invitado, escanea el QR y pulsa «Abrir vuelo». Si cierras Chrome, vuelve a la misma dirección en el mismo perfil y pulsa **Continuar abordaje · [vuelo]**. No necesitas otro QR. Necesitas conexión para volver a descargar la lista. Si has entrado a varios vuelos, cada uno tiene su propio botón. Las marcas pendientes se conservan sin el manifiesto y vuelven a enviarse al reconectar; verifica «En línea» antes de finalizar.
5. Antes de finalizar, comprueba que todos los equipos estén en línea y tengan las mismas marcas. Exporta el CSV si lo requiere el procedimiento. El organizador debe usar «Finalizar para todos»; salir de un equipo no finaliza el vuelo compartido.

### Actualizar un vuelo compartido

En la pestaña que genera los QR, abre **Opciones → Actualizar pasajeros**, pega el PLC completo y pulsa **Revisar cambios**. Comprueba altas, retiros, asientos y marcas. Pulsa **Actualizar para todos**. Solo la sesión titular tiene permiso de actualización. Los equipos invitados reciben el cambio en su siguiente consulta, al volver a la pestaña o al recuperar la conexión. Los permisos y los QR vigentes conservan sus plazos.

- Se exige el mismo vuelo, fecha y origen. Las filas legibles deben coincidir con `PAXS`. Se permiten saltos en `ORD`. Para retirar a todos debe figurar explícitamente `PAXS: 0` y la cabecera actual, incluida `NAT`.
- Se mantienen la marca y la hora de cada aceptación identificada por ORD, nombre, reserva y trayecto, incluso si cambia de posición o asiento. Un nuevo ORD comienza pendiente. Verifica los posibles nuevos check-ins.
- Si se retira a alguien a bordo, el titular revisa sus datos y confirma una segunda vez. Sus marcas salen del total activo y permanecen en el CSV del titular como «Retirado con marca» hasta el cierre o vencimiento. Si un equipo marca durante la revisión a alguien que se iba a retirar, la actualización se detiene para revisar ese cambio.
- Si un equipo sin conexión intenta sincronizar una marca de una aceptación retirada, recibe un aviso para verificar el ingreso. No se asigna esa marca a otro pasajero.

### Dos modos y protección de datos

- **Local:** el listado y las marcas quedan en el almacenamiento del navegador (vigencia de 48 horas desde el último guardado). La comprobación de vencimiento sucede al abrir o usar la aplicación; el navegador cerrado no ejecuta el borrado en segundo plano.
- **Compartido:** la lista y las marcas se trasladan al proyecto NSEBOARDING de Supabase por un máximo de 48 horas. La aplicación intenta retirar la copia local al compartir. El acceso se realiza mediante invitaciones temporales de un solo uso y pases de sesión, sin cuentas individuales. Trata los QR como credenciales. La conexión requiere HTTPS e internet. No compartas rosters reales sin aprobación del responsable del tratamiento de datos.
- **Acceso del invitado:** el servidor calcula la próxima medianoche de Colombia (`America/Bogota`) al aceptar el QR, sin depender del huso horario del celular. Un acceso aceptado a las 23:58 sirve dos minutos, no 24 horas. Finalizar el vuelo o alcanzar su caducidad lo invalida antes. El titular mantiene su acceso original en la pestaña; la nueva persistencia no se le aplica.
- El navegador invitado conserva únicamente el pase, el identificador y número del vuelo, la hora límite y las operaciones pendientes (identificador de aceptación, ORD, fila, hora y versión); el manifiesto compartido no se escribe en el almacenamiento persistente. Si borras los datos del sitio, usas otro perfil/dominio o cierras todo el modo incógnito, necesitarás otro QR. «Salir en este equipo» u «Olvidar acceso» quitan el permiso de ese perfil. Si hay marcas pendientes, sincronízalas antes. El servidor hace caducar el pase aunque Chrome esté cerrado; el navegador retira la copia caducada al abrir o usar la página.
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

La configuración de Vercel está en `vercel.json`; no hay compilación de producción ni dependencias de servidor. Los cambios de `main` se publican mediante la integración Git de Vercel. La URL de Supabase y la clave **publicable** se mantienen en el HTML del navegador; nunca incluyas claves secretas o de servicio. El cambio de hosting conservó la misma base. La migración posterior de permisos por invitado añadió la caducidad a medianoche sin extender ni modificar el plazo del titular.

Antes de publicar cambios, ensaya con datos ficticios: importar, buscar, marcar, deshacer, abrir la invitación en otro navegador, verificar las marcas de ambos equipos y finalizar para todos. Conserva una alternativa sin conexión. No vuelvas a publicar la antigua rama `gh-pages`; el historial de esa publicación queda integrado en `main`.

### Base de datos y migraciones

En una base nueva, aplica [actualizar_pasajeros](supabase/migrations/20261224214320_actualizar_pasajeros.sql) después de `invitados_medianoche` y antes de publicar el nuevo HTML. La migración asigna identificadores a las aceptaciones existentes y conserva los accesos. Actualiza el cliente en todos los equipos antes del primer cambio de lista. Las versiones anteriores que envían marcas solo por posición quedan bloqueadas en vuelos que ya cambiaron de lista.

La operación `actualizar` de `nse_vuelo` comprueba el pase titular, la edición del PLC y las bajas confirmadas bajo el mismo bloqueo de fila que las marcas. La lista se descarga al entrar y cuando cambia su edición. Las operaciones pendientes incluyen el identificador de aceptación, ORD, índice, versión y hora, sin nombres ni reservas.

Supabase conserva las listas compartidas en un esquema privado `nse`. El cliente se comunica con la función `public.nse_vuelo`; el servidor comprueba los pases y sus vencimientos antes de permitir leer o modificar marcas. La nueva tabla `nse.pases_invitados` almacena huellas de los permisos y su hora límite, no las credenciales en texto plano. Las invitaciones son de un solo uso; el máximo es de 16 invitados vigentes por vuelo.

Las migraciones de recuperación y de actualización de pasajeros **ya están aplicadas en producción** desde el 24 de diciembre de 2026. No las vuelvas a ejecutar sobre esa base.

| Versión registrada en Supabase | Migración |
| --- | --- |
| `20261224024947` | `nse_vuelos` |
| `20261224024948` | `nse_limpieza` |
| `20261224030006` | `nse_sin_cuentas` |
| `20261224144837` | `invitados_medianoche` |
| `20261224215053` | [`actualizar_pasajeros`](supabase/migrations/20261224214320_actualizar_pasajeros.sql) |

El SQL revisado está en [`supabase/migrations/20261224144000_invitados_medianoche.sql`](supabase/migrations/20261224144000_invitados_medianoche.sql). El servicio asignó al aplicarlo la versión registrada `20261224144837`; ambos identifican la misma migración, no dos migraciones distintas. Para `actualizar_pasajeros`, el archivo local lleva la fecha `20261224214320` y Supabase registró `20261224215053`. Antes de automatizar las migraciones con la CLI, reconcilia ese historial. Para otra base que ya tenga `nse_sin_cuentas`, verifica la definición previa de `nse.operar` y aplica la migración transaccional antes de publicar el nuevo cliente. El orden permite conservar la compatibilidad con la versión anterior del sitio.

Los pases preexistentes no registraban su fecha de escaneo. Durante la transición se conservaron hasta la medianoche colombiana del día de aplicación, o el vencimiento del vuelo si llega antes. Si un invitado ya había perdido su pestaña y su pase antiguo, necesita un nuevo QR: no hay acceso que recuperar. El titular conserva su sesión original.

Si necesitas revertir la interfaz, conserva la migración: volver únicamente al cliente anterior mantiene el límite del servidor. No cambies de dominio ni el modo de almacenamiento de un equipo durante un abordaje real.


### Borrar un vuelo creado por error

Desde **Opciones → Borrar vuelo**, el equipo que inició el vuelo puede eliminarlo si fue cargado por error. Escribe la fecha actual de Colombia en ocho dígitos (DDMMAAAA), revisa el número de pasajeros y las marcas y confirma. Cancelar o cerrar el diálogo conserva el vuelo. Si cambia la fecha colombiana mientras el diálogo está abierto, se pide la nueva fecha.

Para un vuelo compartido, solo el titular puede borrarlo. La operación elimina la lista y sus marcas, invalida los accesos QR de ese vuelo y no afecta otros vuelos. Si hubo cambios concurrentes o falta sincronización, vuelve a revisar antes de confirmar. No se puede deshacer; descarga antes el CSV si necesitas conservar el registro. Los invitados solo pueden salir de su propio equipo. **Finalizar para todos** sigue disponible para el cierre normal.

Prueba de regresión con Chromium y PostgreSQL en memoria (sin datos reales): instala las dependencias de `tests/supabase` y Playwright, y ejecuta `node tests/borrar-vuelo.cjs /ruta/a/chromium` desde la raíz. La confirmación escrita protege de errores de interacción; el servidor verifica el pase del titular y la revisión antes de eliminar el vuelo.

### Solución de problemas

| Situación | Qué hacer |
| --- | --- |
| Cerraste Chrome | Abre la URL de Vercel desde el mismo navegador y perfil y pulsa **Continuar abordaje**. |
| El QR ya se usó | Si tienes guardado el acceso, continúa desde la portada. Para otro dispositivo, solicita un QR nuevo al titular. |
| No aparece el acceso | Comprueba el dominio, perfil, vencimiento y que no se hayan borrado los datos del sitio. Si no existe un permiso válido, solicita otro QR. |
| Sin conexión | Las marcas pendientes se conservan hasta el vencimiento. No asumas que fueron recibidas hasta ver «En línea» y coincidir con el titular. |
| El vuelo terminó o pasó medianoche | El acceso del invitado queda invalidado. Si aún existe un vuelo legítimamente abierto, necesitará un QR nuevo. |

### Pruebas realizadas

Para la versión `489ec9f` se verificaron 10 escenarios de Chromium, 6 grupos de pruebas SQL con PostgreSQL aislado y una prueba integrada de dos navegadores con cierre y reapertura del perfil. Tras desplegar, se verificó la respuesta pública de Vercel y se ensayó contra Supabase la invitación, recuperación, sincronización, cálculo de la hora límite y cierre con un vuelo ficticio, retirado al terminar. No se usaron listados reales ni se certificó un teléfono físico.

**Verificación aislada de servidor:** `cd tests/supabase && npm ci && npm test`. Desde esa misma carpeta, `python prueba-integrada.py --chromium /ruta/al/ejecutable` conecta el HTML real en dos navegadores de prueba con un PostgreSQL local desechable. No necesita credenciales de producción.

**Verificación de navegador:** con Python, Playwright y Chromium instalados, ejecuta desde la raíz `python tests/invitado_navegador.py` (o `--chromium /ruta/al/ejecutable`). Usa el HTML de producción con datos ficticios y todas las solicitudes interceptadas, sin conectarse a Supabase.
