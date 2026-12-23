// Banco de pruebas: node pruebas.mjs   (V=1 muestra cada caso, N=semillas)
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'fs';import {fork} from 'child_process';
import {prepareZXingModule,readBarcodes} from 'zxing-wasm/reader';import {escena,bcbp} from './simulador.mjs';
const M=new Function(['patrones.js','mejoras.js','modelo.js','motor.js'].map(f=>readFileSync(f,'utf8')).join('\n')+';return{leerGris}')();
const corto=bcbp(),cond=bcbp({cond:'>5180 M6357B9R              2A7452100123456 09R 9R 0000000000000 20K'});
const CASOS={nitido:{pxmm:20,desenfoque:1},borroso16:{pxmm:16,desenfoque:1.5},borroso20:{pxmm:20,desenfoque:2},borroso24:{pxmm:24,desenfoque:2.6},borroso30:{pxmm:30,desenfoque:3.2},muyBorroso:{pxmm:24,desenfoque:3.1},
 lejos12:{pxmm:12,desenfoque:.9},lejos10:{pxmm:10,desenfoque:.7},ruido:{pxmm:20,desenfoque:1.4,ruido:18},palido:{pxmm:20,desenfoque:1.3,contraste:.35,ruido:8},
 muertos:{pxmm:24,desenfoque:1.2,puntosMuertos:4,faltantes:.04},muertos2:{pxmm:24,desenfoque:1.2,puntosMuertos:2,faltantes:.04},quemado:{pxmm:24,desenfoque:1.3,ganancia:.3},quemado2:{pxmm:24,desenfoque:1.3,ganancia:.18},
 perspectiva:{pxmm:22,desenfoque:1.2,persp:.25,giro:8},inclinadoLente:{pxmm:22,desenfoque:1.3,persp:.09},movido:{pxmm:24,desenfoque:.9,movimiento:5},movidoPoco:{pxmm:24,desenfoque:1.2,movimiento:3},
 girado:{pxmm:18,desenfoque:1.2,giro:75},inclinado:{pxmm:20,desenfoque:1.2,giro:28},reves:{pxmm:16,desenfoque:1.4,giro:180},vertical:{pxmm:14,desenfoque:1.2,giro:-92},
 mini25x4:{pxmm:24,desenfoque:1.3,ancho:25,alto:4},mini20x35:{pxmm:28,desenfoque:1.3,ancho:20,alto:3.5},mini20borroso:{pxmm:28,desenfoque:2.3,ancho:20,alto:3.5},
 largo30x5:{pxmm:24,desenfoque:1.2,text:cond,cols:11},largo25x5:{pxmm:28,desenfoque:1.3,text:cond,cols:11,ancho:25},largoBorroso:{pxmm:28,desenfoque:2.1,text:cond,cols:11},
 fotoGrande:{pxmm:20,desenfoque:1.8,W:3000,H:2000},sinCodigo:{pxmm:20,desenfoque:1.5,alto:0.01}};
const N=+(process.env.N||4),P=6;
const rgba=(g,w,h)=>{const d=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++){d[i*4]=d[i*4+1]=d[i*4+2]=g[i];d[i*4+3]=255}return{data:d,width:w,height:h}};
if(process.argv[2]===undefined){
  const res={},t0=Date.now();await Promise.all([...Array(P).keys()].map(i=>new Promise(r=>{const c=fork('pruebas.mjs',[String(i)]);c.on('message',m=>res[m.id]=m);c.on('exit',r)})));
  let b=0,k=0,n=0,mal=0;for(const c in CASOS){const f=[...Array(N).keys()].map(s=>res[c+s]);if(f.some(x=>!x)){console.log(c,'SIN RESULTADO');continue}
    b+=f.filter(x=>x.base).length;k+=f.filter(x=>x.ok).length;n+=f.length;mal+=f.filter(x=>x.mal).length;
    console.log(c.padEnd(15),'estándar',f.filter(x=>x.base).length,' motor',f.filter(x=>x.ok).length,'/',f.length,f.map(x=>x.via||'-').join(' '),Math.max(...f.map(x=>x.ms))+'ms',f.some(x=>x.mal)?'ERRÓNEA: '+f.find(x=>x.mal).mal:'')}
  console.log(`TOTAL estándar ${b}, motor ${k} de ${n}; erróneas dadas por buenas ${mal}; ${(Date.now()-t0)/1000}s`);
}else{
  prepareZXingModule({overrides:{wasmBinary:readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm').buffer}});mkdirSync('cache',{recursive:true});let i=0;
  const lee=async(g,w,h,x)=>(await readBarcodes(rgba(g,w,h),{formats:['PDF417'],tryHarder:true,...x})).map(r=>r.text);
  for(const [c,o] of Object.entries(CASOS))for(let s=0;s<N;s++){if(i++%P!=process.argv[2])continue;
    const e={giro:[0,2,-4,6][s%4],seed:s+1,text:corto,W:1280,H:720,...o};if(o.giro&&s)e.giro=o.giro+(s%5)*3;
    const k=`cache/${c}${s}.bin`;let g;if(existsSync(k))g=new Uint8ClampedArray(readFileSync(k));else{const r=await escena(e);g=r.gris;writeFileSync(k,g);if(!s)writeFileSync(`cache/${c}.jpg`,r.jpeg)}
    const vacio=c==='sinCodigo',base=(await lee(g,e.W,e.H,{})).includes(e.text),t0=performance.now(),r=await M.leerGris(g,e.W,e.H,lee,{aFondo:true});
    process.send({id:c+s,base:vacio?true:base,ok:vacio?!r.texto:r.texto===e.text&&r.fiable,via:r.via,ms:Math.round(performance.now()-t0),mal:r.fiable&&r.texto!==e.text?r.texto:''});}
  process.disconnect();
}
