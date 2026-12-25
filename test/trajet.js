// ordre de passage : comparé à tous les ordres possibles, puis l'exemple donné au joueur
const G=require('../web/guide.js'),assert=require('assert');const D=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
const len=(h,p,o)=>o.reduce((s,i)=>{s[1]+=D(s[0],p[i]);s[0]=p[i];return s},[h,0])[1];
const perms=l=>l.length<2?[l]:l.flatMap((x,i)=>perms([...l.slice(0,i),...l.slice(i+1)]).map(r=>[x,...r]));
const ex=G.route([[2,0],[-3,0],[8,0]],[0,0]);assert.deepEqual(ex.order,[1,0,2]);assert.equal(ex.total,14);
let gain=0,tot=0;for(let t=0;t<1500;t++){const n=1+Math.random()*7|0,R=()=>Math.round(Math.random()*24-12),p=Array.from({length:n},()=>[R(),R()]),h=[R(),R()];if(n>2&&t%3==0)p[1]=[...p[0]];
 const r=G.route(p,h),all=perms(p.map((_,i)=>i)).map(o=>[len(h,p,o),o]),best=Math.min(...all.map(a=>a[0]));assert.equal(r.total,best);assert.equal(len(h,p,r.order),best);assert.equal(new Set(r.order).size,n);
 for(let i=0;i<n;i++){const o=r.from(i);assert.equal(o[0],i);assert.equal(len(h,p,o),r.via(i));assert.equal(new Set(o).size,n)}
 let e=h,l=p.map((_,i)=>i),g=0;while(l.length){l.sort((a,b)=>D(e,p[a])-D(e,p[b]));g+=D(e,p[l[0]]);e=p[l.shift()]}tot+=g;gain+=g-best}
const big=Array.from({length:25},(_,i)=>[i*3%17,i*7%13]);let t=Date.now();const b=G.route(big,[0,0]);assert.equal(new Set(b.order).size,25);assert.equal(G.route([],[0,0]).order.length,0);
console.log('ordres exacts : 1500/1500 ; au plus proche ferait',(gain/tot*100).toFixed(1),'% de cartes en plus en moyenne ; 25 lieux',Date.now()-t,'ms');
