# NSEBOARDING

Lector de pases de abordar PDF417 y control de abordaje. Interpreta los datos IATA BCBP, coteja los pases con una lista de pasajeros y permite exportar los resultados en CSV.

## Uso

Abre la web por HTTPS para usar la cámara del teléfono. También puedes abrir `lector-pdf417.html` en Chrome o Edge en el computador sin conexión.

La lectura se procesa en el navegador. La lista de abordaje se guarda en ese navegador y no se sincroniza entre dispositivos. En un equipo compartido, borra el vuelo al terminar y protege los CSV descargados. Usa solo datos ficticios en el repositorio.

## Desarrollo

Con Node.js 24 y npm, ejecuta desde la raíz del proyecto

```sh
cd fuente
npm ci
npm run build
node prueba-bcbp.mjs
node prueba-abordaje.mjs
node unidad.mjs
npm test
```

Modifica los archivos de `fuente/` y regenera `lector-pdf417.html` antes de guardar los cambios en Git.

## Vercel

El directorio raíz del proyecto es la raíz del repositorio. Vercel usa `vercel.json` para instalar las dependencias bloqueadas en `fuente/package-lock.json`, reconstruir el HTML y publicar únicamente `dist/index.html`.
