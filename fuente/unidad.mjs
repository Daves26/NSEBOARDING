import {readFileSync} from 'fs';import {modulos,bcbp} from './simulador.mjs';
const M=new Function(readFileSync('patrones.js','utf8')+readFileSync('modelo.js','utf8')+';return{TABLA,corregir}')();
const t=bcbp(),c=9,{filas}=modulos(t,c,2),inv=[0,1,2].map(k=>new Map([...M.TABLA.slice(k*929,k*929+929)].map((b,i)=>[b,i])));
// ojo: `modulos` funde filas idénticas, imposible en PDF417 por el cambio de grupo
const cw=[];filas.forEach((f,j)=>{for(let i=0;i<c;i++)cw.push(inv[j%3].get(parseInt(f.slice(34+17*i,51+17*i).join(''),2)))});
console.log(filas.length,cw.join(' '),'límpio:',M.corregir(cw,8,[])?.cambios);
let ok=0,n=0,falso=0;for(let q=0;q<4000;q++){const e=Math.floor(Math.random()*7),er=Math.floor((8-e)/2*Math.random()+.5),r=cw.slice(),pos=[...cw.keys()].sort(()=>Math.random()-.5);if(2*er+e>8)continue;for(let i=0;i<e+er;i++)r[pos[i]]=Math.floor(Math.random()*929);n++;const x=M.corregir(r,8,pos.slice(0,e));if(x&&x.cw.join()===cw.join())ok++;else if(x)falso++}
console.log('Reed-Solomon',ok,'/',n,'falsos',falso);
