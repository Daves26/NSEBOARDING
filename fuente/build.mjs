// Construye un único HTML autónomo a partir de los módulos y las fuentes locales.
import { readFile, writeFile } from "node:fs/promises";

const local = (path) => new URL(path, import.meta.url);
const texto = (path) => readFile(local(path), "utf8");
const fuente = "node_modules/@fontsource/atkinson-hyperlegible/";
const salida = "../lector-pdf417.html"; // Nombre histórico: también se usa en copias offline.
const [plantilla, abordaje, app, vuelo, normal, negrita, licencia] = await Promise.all([
  texto("pagina.html"), texto("abordaje.js"), texto("app.js"), texto("vuelo.js"),
  readFile(local(fuente + "files/atkinson-hyperlegible-latin-400-normal.woff2")),
  readFile(local(fuente + "files/atkinson-hyperlegible-latin-700-normal.woff2")),
  texto(fuente + "LICENSE")
]);

// Impide que los datos de un módulo terminen accidentalmente su <script>.
const guion = (s) => s.replace(/<\/script/gi, "<\\/script");
const piezas = {
  ABORDAJE: guion("/* Atkinson Hyperlegible (OFL-1.1)\n" + licencia.replaceAll("*/", "* /") + "\n*/\n" + abordaje),
  APP: guion(app),
  VUELO: guion(vuelo),
  LETRA400: normal.toString("base64"),
  LETRA700: negrita.toString("base64")
};
for (const nombre of Object.keys(piezas)) {
  if (plantilla.split("/*" + nombre + "*/").length !== 2)
    throw new Error("Se esperaba un marcador único: " + nombre);
}
// La sustitución en una pasada no vuelve a interpretar el contenido insertado.
const html = plantilla.replace(/\/\*(ABORDAJE|APP|VUELO|LETRA400|LETRA700)\*\//g, (_, nombre) => piezas[nombre]);
await writeFile(local(salida), html);
console.log("Generado lector-pdf417.html (" + Buffer.byteLength(html) + " bytes).");
