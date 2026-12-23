// Simula un PDF417 impreso en térmica y fotografiado con una cámara.
import bwipjs from 'bwip-js';
import sharp from 'sharp';

export function azar(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const pad=(s,n)=>String(s).padEnd(n).slice(0,n);
// BCBP IATA 792, un tramo, solo elementos obligatorios (60 caracteres). Datos inventados.
export function bcbp({nombre='PRUEBA/PASAJERO',pnr='ABC123',de='BOG',a='LPD',cia='9R',vuelo='8841',dia='357',clase='Y',asiento='012A',sec='0025',est='1',cond=''}={}){
  return 'M1'+pad(nombre,20)+'E'+pad(pnr,7)+de+a+pad(cia,3)+pad(vuelo,5)+dia+clase+asiento+pad(sec,5)+est+cond.length.toString(16).toUpperCase().padStart(2,'0')+cond;
}
export function modulos(text,columns,eclevel=2){
  const r=bwipjs.raw({bcid:'pdf417',text,columns,eclevel,rowmult:1})[0];
  let w=r.pixx,h=r.pixy,p=r.pixs,filas=[];
  for(let y=0;y<h;y++){const f=Array.from(p.slice(y*w,y*w+w));if(!filas.length||f.some((v,i)=>v!==filas.at(-1)[i]))filas.push(f)}
  return {w,filas};
}
/* mm: ancho y alto del código; pxmm: píxeles de cámara por mm. */
export async function escena({text,cols=9,ecl=2,ancho=30,alto=5,pxmm=24,W=1280,H=720,desenfoque=.8,ruido=6,contraste=1,sombra=.25,giro=0,persp=0,puntosMuertos=0,faltantes=0,ganancia=0,movimiento=0,jpeg=85,seed=1}){
  const R=azar(seed),{w,filas}=modulos(text,cols,ecl),n=filas.length;
  // lienzo de impresión: 32 px/mm (4 px por punto térmico de 203 ppp)
  const S=32,mW=ancho+14,mH=alto+16,cw=Math.round(mW*S),ch=Math.round(mH*S),pr=new Float32Array(cw*ch).fill(1);
  const mod=ancho*S/w,fh=alto*S/n,ox=7*S,oy=8*S,dot=S/8;
  const muertos=new Set();for(let i=0;i<puntosMuertos;i++)muertos.add(Math.floor(R()*ancho*8));
  const falta=new Map();
  for(let y=0;y<alto*S;y++){const fila=filas[Math.min(n-1,Math.floor(y/fh))];
    for(let x=0;x<ancho*S;x++){const m=Math.floor(x/mod);let b=fila[m];
      if(!b&&ganancia){const fx=x-m*mod;if((fila[m-1]&&fx<ganancia*mod)||(fila[m+1]&&fx>mod*(1-ganancia)))b=1}
      if(!b)continue;const dx=Math.floor(x/dot),dy=Math.floor(y/dot);if(muertos.has(dx))continue;
      const k=dy*4096+dx;let v=falta.get(k);if(v===undefined){v=R()<faltantes?.75:R()*.12;falta.set(k,v)}
      pr[(Math.round(oy)+y)*cw+Math.round(ox)+x]=v}}
  // renglones de texto falso alrededor
  for(const ty of [2,4.5,alto+10,alto+12.5])for(let c=0;c<mW-4;c+=1.6)for(let k=0;k<5;k++){const x0=Math.round((2+c+R()*1.1)*S),y0=Math.round((ty+R()*1.2)*S);const v=R()<.5;for(let i=0;i<(v?40:8);i++)for(let j=0;j<8;j++){const yy=y0+(v?i:j),xx=x0+(v?j:i*3);if(yy<ch&&xx<cw)pr[yy*cw+xx]=.1}}
  // cámara
  const out=new Float32Array(W*H),c=Math.cos(giro*Math.PI/180),s=Math.sin(giro*Math.PI/180),ss=Math.max(1,Math.round(S/pxmm));
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let a=0;for(let j=0;j<ss;j++)for(let i=0;i<ss;i++){
    let u=(x+(i+.5)/ss-W/2)/pxmm,v=(y+(j+.5)/ss-H/2)/pxmm;const q=1+persp*u/20;u*=q;v*=q;
    const X=Math.floor((c*u+s*v+mW/2)*S),Y=Math.floor((-s*u+c*v+mH/2)*S);
    a+=X>=0&&Y>=0&&X<cw&&Y<ch?pr[Y*cw+X]:.45}
    a/=ss*ss;const luz=1-sombra*(x/W);out[y*W+x]=(60+ (1-contraste)*110 + a*(165-(1-contraste)*110))*luz}
  let b=out;
  if(movimiento){const t=new Float32Array(W*H),r=Math.round(movimiento/2);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let q=0;for(let k=-r;k<=r;k++)q+=b[y*W+Math.min(W-1,Math.max(0,x+k))];t[y*W+x]=q/(2*r+1)}b=t}
  const u8=Buffer.from(Uint8Array.from(b,v=>Math.max(0,Math.min(255,v))));
  let img=sharp(u8,{raw:{width:W,height:H,channels:1}});if(desenfoque>=.3)img=img.blur(desenfoque);
  const d=await img.greyscale().raw().toBuffer();
  for(let i=0;i<d.length;i++){const g=(R()+R()+R()+R()-2)*ruido*1.7;d[i]=Math.max(0,Math.min(255,d[i]+g))}
  const j=await sharp(d,{raw:{width:W,height:H,channels:1}}).jpeg({quality:jpeg}).toBuffer();
  const o=await sharp(j).greyscale().raw().toBuffer();
  return {gris:new Uint8ClampedArray(o),W,H,jpeg:j,modpx:ancho*pxmm/w,filas:n,mods:w};
}
