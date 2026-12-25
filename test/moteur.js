// Vérifie le moteur contre les données brutes de l'API, relues ici d'une autre façon (texte affiché).
const fs=require('fs'),A=require('assert'),C=require('../web/core.js');
const d=JSON.parse(fs.readFileSync('web/data-dofus3.json')),I=new Map(d.items.map(i=>[i.i,i])),S=new Map(d.sets.map(s=>[s.i,s]));
const raw=JSON.parse(fs.readFileSync('/home/claude/items.raw.json')),rs=JSON.parse(fs.readFileSync('/home/claude/sets.raw.json'));
const RI=new Map(raw.map(i=>[i.ankama_id,i])),SK=['chapeau','cape','amulette','anneau1','anneau2','ceinture','bottes','arme','bouclier','familier','dofus1','dofus2','dofus3','dofus4','dofus5','dofus6'];
const by={};d.items.forEach(i=>(by[i.o]??=[]).push(i));
let r=12345;const rnd=n=>(r=(r*1103515245+12345)&0x7fffffff)%n;
const numeric=e=>!e.type.is_active&&C.STATS[e.type.id]&&/^-?\d/.test(e.formatted);
const hi=e=>{const n=e.formatted.match(/^-?\d+(?: à -?\d+)?/)[0].split(' à ').map(Number);return Math.max(...n)};
let multi=0;
for(let t=0;t<4000;t++){const slots={},used=new Set();
 const a=d.sets[rnd(d.sets.length)],b=d.sets[rnd(d.sets.length)];
 for(const id of [...a.e.slice(0,1+rnd(a.e.length)),...b.e.slice(0,1+rnd(b.e.length))]){const it=I.get(id);if(!it)continue;const k=SK.find(s=>s.replace(/\d$/,'')===it.o&&!slots[s]);if(k)slots[k]={id}}
 for(const k of SK)if(!slots[k]&&rnd(2)){const l=by[k.replace(/\d$/,'')];slots[k]={id:l[rnd(l.length)].i}}
 const R=C.compute({slots,roll:'max'},i=>I.get(i),i=>S.get(i));
 const exp={},cnt={};for(const k in slots){const q=RI.get(slots[k].id);(q.effects||[]).filter(numeric).forEach(e=>exp[e.type.id]=(exp[e.type.id]||0)+hi(e));if(q.parent_set)(cnt[q.parent_set.id]??=new Set()).add(q.ankama_id)}
 let act=0;for(const s in cnt){const z=rs.find(x=>x.ankama_id==s);if(z.contains_cosmetics_only)continue;let n=cnt[s].size;while(n&&!(z.effects||{})[n])n--;if(n){act++;z.effects[n].filter(numeric).forEach(e=>exp[e.type.id]=(exp[e.type.id]||0)+hi(e))}}
 if(act>1)multi++;
 for(const k of new Set([...Object.keys(exp),...R.total.keys()]))A.strictEqual(R.total.get(String(k))||0,exp[k]||0,JSON.stringify([slots,k]));
 // séparé + combiné
 for(const [k,v] of R.setsTotal)A.strictEqual(R.sets.reduce((s,x)=>s+(x.st.get(k)||0),0),v);
}
console.log('4000 équipements aléatoires exacts, dont',multi,'avec 2 panoplies actives ou plus');
const t=(s,k,a,b)=>{const p=C.parseLine(s);A.ok(p,s);A.deepStrictEqual([String(p.k),p.min,p.max],[String(k),a,b],s+JSON.stringify(p))};
t('21 à 30 Force',45,21,30);t('5% Résistance Feu',37,5,5);t('5 % résistance feu',37,5,5);t('1 PA',12,1,1);t('-20 à -11 Vitalité',9,-20,-11);t('+15 vita',9,15,15);t('3 invocation',28,3,3);t('10 dommages feu',61,10,10);t('8% critique',29,8,8);t('12% Vitesse','c:% Vitesse',12,12);t('6 ré terre',15,6,6);t('10 sagesse',10,10,10);t('2 Coups critiques',1001,2,2);t('7 esquive pa',75,7,7);t('30% dommages',1002,30,30);
for(const k in C.STATS){const l=C.label(k),p=C.parseLine(l[0]==='%'?'7'+l:'7 '+l);A.strictEqual(p&&String(p.k),k,l+' '+JSON.stringify(p))}
const c1={i:1,n:'x',o:'chapeau',s:[[45,10,20]],p:1},c2={i:2,n:'y',o:'cape',s:[],p:1};
const R=C.compute({slots:{chapeau:{id:1,v:{45:13},x:[['12',1]]},cape:{id:2}},roll:'max'},i=>({1:c1,2:c2})[i],()=>({i:1,n:'P',e:[1,2,3],b:{2:{s:[[45,5]]},3:{s:[[45,9],[9,20]]}}}));
A.strictEqual(R.total.get('45'),18);A.strictEqual(R.total.get('12'),1);A.strictEqual(R.assumed,0);A.deepStrictEqual([...R.sets[0].next.d],[['45',4],['9',20]]);
console.log('lecture de texte, jets saisis, exo et palier suivant : ok');

for(const [x,n] of [['5 Force\r\n12 Célérité',2],['10 Force, 5% Vitesse',2],['10 Force,5 Sagesse;1 PA',3],['0,5 Force',1]]){const p=C.parseEffects(x);A.strictEqual(p.length,n,x);A.ok(!p.some(y=>y.bad),x)}console.log('plusieurs bonus collés : ok');
