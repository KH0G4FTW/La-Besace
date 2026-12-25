// l'optimiseur : totaux recoupés avec le moteur de l'app, conditions respectées, et comparaison à toutes les combinaisons sur de petits jeux d'objets
const O=require('../web/opti.js'),C=require('../web/core.js'),D=require('../web/data-dofus3.json'),A=require('assert');
const n=new Map(D.items.map(i=>[i.i,i])),S=new Map(D.sets.map(s=>[s.i,s])),SRC=require('../web/data-sources.json'),play=(db,o,ms)=>{const m=O.make({...db,src:SRC},o),it=m.run(ms);let r;while(!(r=it.next()).done);return[r.value,m]};
A.equal(O.invest(155),127);A.equal(O.invest(995),398);
let k=0;for(const level of [8,20,32,50,75,100,130,160,200])for(const elements of [['eau'],['terre','feu'],['terre','feu','eau','air']]){const style=['degats','equilibre','tank'][k++%3],[r,m]=play(D,{level,elements,style,dofus:k%2===0},700),b={slots:Object.fromEntries(Object.entries(r.slots).map(([s,i])=>[s,{id:i}])),roll:'moy'},t=C.compute(b,i=>n.get(i),i=>S.get(i)).total,M=O.model({level,elements,style});
  A.equal(r.bad,0,'condition non remplie');A.ok(Object.values(r.slots).every(i=>n.get(i).l<=level));A.equal(new Set(Object.values(r.slots)).size,Object.keys(r.slots).length);
  const g=m.grade(t);for(const s in r.total)A.ok(Math.abs(r.total[s]-g.total[s])<1e-6,`${C.label(s)} ${r.total[s]} ${g.total[s]}`);A.ok(Math.abs(g.score-r.score)<1e-6)}
console.log(k,'équipements recoupés avec le moteur');
// exhaustif : 3 objets au plus par emplacement, tirés parmi des panoplies de même niveau
let seed=7;const rnd=x=>(seed=(seed*16807)%2147483647)%x;let ok=0,worst=1,T=24;for(let q=0;q<T;q++){const level=[20,40,60,110,200][q%5],sets=D.sets.filter(s=>s.l<=level&&s.l>level*.4&&s.e.length>3),pick=[];const nb={};
  for(let g=0;g<3;g++)sets[rnd(sets.length)].e.map(i=>n.get(i)).filter(i=>i&&i.l<=level).forEach(i=>{if((nb[i.o]||0)<3&&!pick.includes(i)){nb[i.o]=(nb[i.o]||0)+1;pick.push(i)}});
  const rest=D.items.filter(i=>i.l<=level&&i.l>level*.5&&SRC[i.i]!==-1&&i.o!=='dofus');for(let g=0;g<60&&pick.length<20;g++){const i=rest[rnd(rest.length)];if((nb[i.o]||0)<2){nb[i.o]=(nb[i.o]||0)+1;pick.push(i)}}
  const o={level,elements:[['eau'],['feu','terre'],['air']][q%3],style:['equilibre','degats'][q%2]},[r,m]=play({items:pick,sets:D.sets},o,250);
  const SL=m.SLOTS.slice(0,10),opts=SL.map(s=>[null,...(m.by[s.replace(/\d$/,'')]||[])]);let best=-1;const p=m.SLOTS.map(()=>null);(function go(i){if(i===10){const rep=m.report(p);if(!rep.bad&&rep.score>best)best=rep.score;return}for(const x of opts[i]){if(i===4&&x&&p[3]&&(x===p[3]))continue;if(i===4&&p[3]&&x&&opts[3].indexOf(x)<opts[3].indexOf(p[3]))continue;p[i]=x;go(i+1)}p[i]=null})(0);
  const z=r.score/best;if(z>1-1e-9)ok++;worst=Math.min(worst,z)}
console.log('optimum exact retrouvé :',ok,'/',T,', pire cas',(worst*100).toFixed(2),'%');
