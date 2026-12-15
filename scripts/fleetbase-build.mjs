import {spawnSync} from 'node:child_process';
import {cpSync,mkdirSync,symlinkSync,renameSync,existsSync,openSync,closeSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const node22=process.env.QWEON_EMBER_NODE||'/usr/bin/node';
const version=spawnSync(node22,['--version'],{encoding:'utf8'});
if(!version.stdout?.startsWith('v22.'))throw new Error('De Ember-build vereist Node 22. Stel QWEON_EMBER_NODE in.');
const data=path.join(root,'data/fleetbase');mkdirSync(data,{recursive:true});
const log=path.join(data,'product-frontend-build.log'),fd=openSync(log,'w');
try{
 for(const [cmd,args] of [['pnpm',['update','@qweon/planning','--offline']],[node22,['node_modules/ember-cli/bin/ember','build','--environment','production']]]){
  const r=spawnSync(cmd,args,{cwd:path.join(root,'fleetbase/console'),env:{...process.env,DISABLE_RUNTIME_CONFIG:'false',API_HOST:process.env.QWEON_API_HOST||'http://localhost:8000',API_SECURE:'false',SOCKETCLUSTER_HOST:'localhost',SOCKETCLUSTER_PORT:'38000',SOCKETCLUSTER_SECURE:'false',JOBS:'4'},stdio:['ignore',fd,fd],timeout:600000});
  if(r.status!==0)throw new Error(`Frontendbuild mislukt; zie ${log}.`);
 }
}finally{closeSync(fd);}
const name=new Date().toISOString().replace(/[:.]/g,'-');const release=path.join(data,'releases',name);mkdirSync(release,{recursive:true});
cpSync(path.join(root,'fleetbase/console/dist'),release,{recursive:true});
cpSync(path.join(root,'deployment/fleetbase/fleetbase.config.json'),path.join(release,'fleetbase.config.json'));
if(!existsSync(path.join(release,'qweon-map/maplibre-gl.js')))throw new Error('Ongehashte kaartasset ontbreekt. Controleer de fingerprint-exclusie.');
const tmp=path.join(data,`current-${name}`);symlinkSync(`releases/${name}`,tmp);renameSync(tmp,path.join(data,'current'));
console.log(`Frontendrelease gebouwd: ${name}`);
if(process.argv.includes('--activate')){
 const r=spawnSync('docker',['--config',process.env.DOCKER_CONFIG||'/tmp/qweon-docker-public','compose','-f','deployment/fleetbase/compose.yaml','up','-d','--force-recreate','console'],{cwd:root,stdio:'inherit',timeout:60000});if(r.status!==0)process.exit(r.status||1);
 console.log('Planning beschikbaar op http://localhost:5175/planning');
}
