import {readFileSync} from 'fs';import assert from 'assert';
const {interpretar,fechaVuelo}=new Function(readFileSync('bcbp.js','utf8')+';return{interpretar,fechaVuelo}')();
// Ejemplo de la norma IATA con dos tramos
const r=interpretar('M2DESMARAIS/LUC       EABC123 YULFRAAC 0834 226F001A0025 14D>6181WW6225BAC 00141234560032A0141234567890 1AC AC 1234567890123    20KYLX58ZDEF456 FRAGVALH 3664 227C012C0002 12E2A0140987654321 1AC AC 1234567890123    2PCNWQ^164GIWVC5EH7JNT684FVNJ91W2QA4DVN5J8K4F0L0GE');
console.log(JSON.stringify(r,null,1));
assert.equal(r.tramos.length,2);assert.equal(r.tramos[0].tiquete,'014-1234567890');assert.equal(r.tramos[1].origen,'FRA');assert.equal(r.tramos[1].silla,'12C');assert.equal(r.tramos[1].equipaje,'2PC');
assert.equal(fechaVuelo(3,new Date(2026,11,23)).getFullYear(),2027);assert.equal(fechaVuelo(360,new Date(2027,0,4)).getFullYear(),2026);console.log('BCBP correcto');
