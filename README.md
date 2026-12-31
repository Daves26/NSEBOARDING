# NSE Boarding

Control de abordaje para el personal de puerta. Importa el listado **PASSENGERS CHECKED (PLC)** de KIU, registra cada ingreso y consulta quién falta. Si trabajan varias personas en la puerta, pueden compartir el vuelo por QR y ver las mismas marcas.

[**Abrir NSE Boarding**](https://nseboarding.vercel.app/) · [Listado de prueba (.txt)](fuente/muestra-passengers-checked.txt) · [Guía de operación y mantenimiento](docs/guia.md)

| Cargar el PLC | Registrar el abordaje | Ver quién falta |
| :---: | :---: | :---: |
| ![Formulario para pegar el PLC o abrir un archivo de texto](docs/capturas/carga.png) | ![Vuelo LPZ a EOH con 6 de 12 pasajeros a bordo](docs/capturas/abordaje.png) | ![Filtro Faltan con los 6 pasajeros pendientes en modo oscuro](docs/capturas/pendientes.png) |

## Prueba un vuelo en un minuto

1. Abre el [listado de ejemplo](fuente/muestra-passengers-checked.txt) y copia todo el texto. Los nombres y códigos de reserva son ficticios.
2. Pégalo en [NSE Boarding](https://nseboarding.vercel.app/) y pulsa **Usar esta lista**. También puedes descargar el archivo y elegir **Abrir archivo .txt**.
3. Comprueba que aparezcan el vuelo **9R8840**, la ruta **LPZ → EOH** y **12 pasajeros**.
4. Toca la tarjeta de un pasajero. **A bordo** subirá a 1 y **Faltan** bajará a 11. Para corregir la marca, vuelve a tocar la tarjeta y confirma el cambio.

## Durante el abordaje

Las marcas son manuales. Comprueba la identidad y la autorización de cada pasajero según el procedimiento de puerta. La aplicación no escanea pasabordos ni interpreta los campos `BOARD` o `G` como prueba de ingreso.

| Para… | En la aplicación |
| --- | --- |
| Localizar a alguien | Revisa nombre, asiento y reserva. Con más de 18 pasajeros aparece el buscador. |
| Consultar pendientes | Pulsa **Faltan**. Para copiar la lista, abre **Opciones → Copiar los que faltan**. |
| Incorporar nuevos check-ins | Abre **Opciones → Cambiar lista** en local o **Actualizar pasajeros** como titular de un vuelo compartido. Revisa las marcas antes de confirmar. |
| Guardar el registro | Elige **Opciones → Descargar CSV** antes de cerrar el vuelo. |
| Cambiar el tema | Usa el icono de la portada o selecciona **Modo oscuro** o **Modo claro** en el menú de tres puntos. |

## Compartir el vuelo por QR

1. **En el equipo titular**, pulsa **Compartir vuelo** junto a la ruta y confirma el traslado a Supabase. Mantén abierta esa pestaña.
2. **En el equipo invitado**, escanea el QR y pulsa **Abrir vuelo**. Cada QR sirve una sola vez y dura hasta cinco minutos. Usa **Generar nuevo QR** para el siguiente equipo.
3. **Antes del cierre**, comprueba que todos los equipos indiquen **En línea** y que los recuentos coincidan. Descarga el CSV si lo necesitas. El titular cierra la sesión con **Opciones → Finalizar para todos**.

Si un invitado cierra el navegador, puede abrir la misma dirección desde el mismo perfil y pulsar **Continuar abordaje**. Necesita internet para recuperar la lista. Si perdió el acceso, el titular puede generar otro QR.

## Datos y acceso

| Modo | Dónde quedan los datos | Vigencia |
| --- | --- | --- |
| Local | Lista y marcas en el navegador del equipo | 48 horas desde el último guardado. El navegador comprueba el vencimiento al abrir o usar la app. |
| Compartido | Lista y marcas en Supabase | Hasta 48 horas o hasta que el titular finalice el vuelo. El acceso de cada invitado vence como máximo a la siguiente medianoche de Colombia. |

Usa únicamente listados autorizados. Trata los QR como credenciales y protege los CSV descargados, que no caducan automáticamente. Si cargaste un vuelo por error, consulta [cómo borrarlo](docs/guia.md#borrar-un-vuelo-creado-por-error).

## Desarrollo

La aplicación publicada está en [`public/index.html`](public/index.html). Vercel sirve `public/` desde `main` sin compilación. Para revisar la interfaz localmente, ejecuta desde la raíz del repositorio y abre [localhost:8000](http://localhost:8000).

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory public
```

Para compartir vuelos se necesita HTTPS y conexión a Supabase. La [copia independiente](lector-pdf417.html) funciona sin conexión y sin QR. Se genera desde [`fuente/`](fuente/) y tiene un proceso de compilación separado.

Consulta la [guía técnica](docs/guia.md#publicación-y-mantenimiento) antes de modificar las migraciones o desplegar cambios. Incluye las [pruebas de navegador y base de datos](docs/guia.md#pruebas-de-la-versión-web).
