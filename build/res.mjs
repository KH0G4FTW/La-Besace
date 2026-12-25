import {createRequire} from 'module';import fs from 'fs';import path from 'path';
const V=fs.readFileSync('version.txt','utf8').trim(),n=V.split('.').map(Number);
const q=createRequire(path.resolve(process.env.OUTILS||'build')+'/');const R=await import(q.resolve('resedit'));
const f=process.argv[2],exe=R.NtExecutable.from(fs.readFileSync(f)),res=R.NtExecutableResource.from(exe);
const ico=R.Data.IconFile.from(fs.readFileSync('icon.ico'));R.Resource.IconGroupEntry.replaceIconsForResource(res.entries,1,1036,ico.icons.map(i=>i.data));
const v=R.Resource.VersionInfo.createEmpty();v.setFileVersion(n[0]||0,n[1]||0,n[2]||0,0,1036);v.setProductVersion(n[0]||0,n[1]||0,n[2]||0,0,1036);v.setStringValues({lang:1036,codepage:1200},{ProductName:'La Besace',FileDescription:'La Besace, boîte à outils pour Dofus',FileVersion:V,ProductVersion:V,OriginalFilename:'LaBesace.exe'});v.outputToResourceEntries(res.entries);
res.outputResource(exe);fs.writeFileSync(f,Buffer.from(exe.generate()));console.log('ressources ok');
