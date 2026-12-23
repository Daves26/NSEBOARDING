# NS Boarding · Lista de abordaje

Una checklist manual para el personal de puerta. Carga el listado de pasajeros que ya utilizas y marca a cada persona cuando ingrese. La aplicación no lee pasabordos ni códigos de barras y no pide acceso a la cámara. Una marca registra tu acción, no comprueba la identidad ni autoriza el abordaje.

## Uso en puerta

1. Abre `lector-pdf417.html` en el navegador. **El nombre del archivo se conserva por compatibilidad** con las copias locales anteriores; ahora contiene la checklist.
2. Pega la lista del vuelo o abre el archivo de texto (.txt) con el formato habitual. Si está completa entra directamente; si falta algo o va a reemplazar otra, la aplicación pide confirmar. Revisa que el vuelo y el número de pasajeros coincidan con el manifiesto antes de empezar.
3. Busca a la persona y distingue a quienes comparten nombre por los datos de su fila. Toca su fila cuando ingrese. Si te equivocas, usa «Deshacer» (10 segundos) o toca el círculo verde de esa persona para quitar la marca.
4. Revisa «Faltan» y «A bordo» al terminar. Si necesitas conservar el resultado, descarga el CSV antes de borrar el vuelo. Ambas acciones están en «Opciones».

### Datos y trabajo sin conexión

La aplicación ya generada es un único HTML con su código y sus fuentes incluidos. Abre una copia en Chrome o Edge para usarla sin internet, incluso si GitHub Pages no está disponible. Haz primero una prueba con un vuelo ficticio en el navegador y el equipo que vas a utilizar.

El listado y las marcas se guardan localmente en el navegador, con una vigencia de 48 horas desde el último guardado. La aplicación descarta un vuelo vencido al comprobar su vigencia; si el navegador está cerrado, el borrado no se ejecuta en segundo plano. **No hay sincronización entre puertas, dispositivos, navegadores ni perfiles**. Usa un solo puesto para cada lista. Si el navegador bloquea o borra el almacenamiento (por ejemplo, en modo privado), no cuentes con recuperar los datos tras cerrar la página. Las reglas de almacenamiento pueden variar para archivos locales.

En equipos compartidos, borra el vuelo al terminar. Los CSV exportados no caducan con el listado: protégelos o elimínalos según el procedimiento interno. Para pruebas, capturas e incidencias de GitHub usa exclusivamente datos ficticios.

## Desarrollo

Con Node.js 24 y npm, desde la raíz:

```sh
cd fuente
npm ci
npm test
npm run build
```

Edita los archivos de `fuente/`, no el HTML generado. La compilación guarda `lector-pdf417.html` en la raíz. Inclúyelo con los cambios de código; la fuente Atkinson Hyperlegible y su licencia OFL están incorporadas al archivo.

### Pruebas de interfaz (opcional)

Con Python y Playwright puedes repetir las pruebas de navegador tras compilar. Ejecuta desde `fuente/`:

```sh
python -m pip install playwright
python -m playwright install chromium
python prueba-interfaz.py
```

El arnés genera exclusivamente datos ficticios y usa un servidor local; bloquea las peticiones externas. Guarda las capturas y el informe en una carpeta temporal que indica al inicio (puedes elegirla con `--out`).

## Publicación

La [instancia de GitHub Pages](https://daves26.github.io/NSEBOARDING/) se publica por separado desde `gh-pages`: allí el HTML compilado se llama `index.html`. Una rama de revisión o una compilación local no actualiza esa instancia. Antes de publicar, verifica con un listado ficticio la carga, el marcado, la corrección de una marca, la recuperación al recargar y la exportación.
