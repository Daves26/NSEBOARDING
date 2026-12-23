# NSEBOARDING

[Abrir el lector en GitHub Pages](https://daves26.github.io/NSEBOARDING/)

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

## GitHub Pages

La rama `gh-pages` contiene el archivo generado `lector-pdf417.html` con el nombre `index.html` y un marcador `.nojekyll`. La aplicación se sirve por HTTPS. Los archivos de desarrollo y las pruebas se mantienen en `main`.

Para publicar una nueva versión, primero compila el lector y guarda los cambios en `main`. Desde la raíz del repositorio, usa PowerShell para actualizar la rama de publicación en una carpeta de trabajo independiente.

```powershell
git push origin main
git worktree add ../NSEBOARDING-pages gh-pages
Copy-Item -LiteralPath lector-pdf417.html -Destination ../NSEBOARDING-pages/index.html
git -C ../NSEBOARDING-pages add index.html
git -C ../NSEBOARDING-pages commit -m "Actualiza el lector"
git -C ../NSEBOARDING-pages push origin gh-pages
git worktree remove ../NSEBOARDING-pages
```
