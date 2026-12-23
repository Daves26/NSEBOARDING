// Extrae los 3×929 patrones de PDF417 generando símbolos con palabras conocidas.
import bwipjs from 'bwip-js';import {writeFileSync} from 'fs';
const T=[0,1,2].map(()=>Array(929).fill(0));let malos=0;
const C=20;
for(let base=0;base<929;base+=400)for(let des=0;des<3;des++){
  const d=[];for(let i=0;i<des*C;i++)d.push(1);for(let i=0;i<400;i++)d.push((base+i)%929);while((d.length+1)%C)d.push(1);
  const r=bwipjs.raw({bcid:'pdf417',text:d.map(v=>'^'+String(v).padStart(3,'0')).join(''),raw:true,columns:C,eclevel:2,rowmult:1})[0];
  const w=r.pixx,nf=Math.ceil((d.length+1+8)/C),alto=r.pixy/nf;if(alto%1)throw Error('alto '+r.pixy+' '+nf);
  d.forEach((v,i)=>{const k=i+1,f=Math.floor(k/C),c=k%C;let b=0;for(let m=0;m<17;m++)b=b*2+(r.pixs[f*alto*w+34+17*c+m]?1:0);const o=T[f%3][v];if(o&&o!==b)malos++;T[f%3][v]=b});
}
const cl=b=>{const s=b.toString(2),r=s.match(/1+|0+/g).map(x=>x.length);return r.length==8?(r[0]-r[2]+r[4]-r[6]+9)%9:-1};
console.log('conflictos',malos,'faltan',T.map(t=>t.filter(x=>!x).length),'únicos',new Set(T.flat()).size,'cluster ok',T.every((t,k)=>t.every(b=>cl(b)===k*3)));
writeFileSync('patrones.js','// Patrones PDF417: 3 grupos × 929 palabras, 4 caracteres en base 36 cada uno.\nconst PATRONES="'+T.flat().map(b=>b.toString(36).padStart(4,'0')).join('')+'";\n');
