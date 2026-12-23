// Une todo en un solo archivo: ../lector-pdf417.html
import {readFileSync as f,writeFileSync} from 'fs';const t=n=>f(n,'utf8');
const w=[t('node_modules/zxing-wasm/dist/iife/reader/index.js'),...['patrones.js','mejoras.js','modelo.js','motor.js','trabajador.js'].map(t)].join('\n').replace(/<\/script/gi,'<\\/script');
const pon=(s,k,v)=>{if(!s.includes(k))throw Error('falta '+k);return s.split(k).join(v)};
let h=t('pagina.html');h=pon(h,'/*BCBP*/',t('bcbp.js'));h=pon(h,'/*ABORDAJE*/',t('abordaje.js'));h=pon(h,'/*APP*/',t('app.js'));h=pon(h,'/*VUELO*/',t('vuelo.js'));h=pon(h,'/*TRABAJADOR*/',w);h=pon(h,'/*WASM*/',f('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm').toString('base64'));
for(const p of [400,700])h=pon(h,`/*LETRA${p}*/`,f(`node_modules/@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-${p}-normal.woff2`).toString('base64'));
writeFileSync('../lector-pdf417.html',h);console.log('lector-pdf417.html',(h.length/1e6).toFixed(2)+' MB');
