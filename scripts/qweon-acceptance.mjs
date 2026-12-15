import fs from 'node:fs';
import assert from 'node:assert/strict';
const accounts=JSON.parse(fs.readFileSync(new URL('../data/fleetbase/acceptance-accounts.json',import.meta.url)));
const base='http://localhost:8000';let count=0;
async function request(path,{method='GET',body,token=accounts.a.planner.token,status=200}={}){
  const r=await fetch(base+path,{method,headers:{Authorization:`Bearer ${token}`,Accept:'application/json','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(150000)});
  const data=await r.json();assert.equal(r.status,status,`${method} ${path}: ${data.message||data.error||data.errors?.[0]||r.status}`);count++;return data;
}
const api='/int/v1/qweon';const run=Date.now();
// Persist the test day locally so repeated runs remain independent.
const datePath=new URL('../data/fleetbase/acceptance-date.txt',import.meta.url);
const lastDate=fs.existsSync(datePath)?fs.readFileSync(datePath,'utf8').trim():'2029-12-31';
const date=new Date(Date.parse(lastDate+'T12:00:00Z')+86400000).toISOString().slice(0,10);fs.writeFileSync(datePath,date,{mode:0o600});
const order={id:`CHECK-${run}`,reference:'Acceptatie dozen',pickup:{name:'Utrecht',address:'Utrecht, Nederland',coordinates:{lat:52.09,lng:5.12}},delivery:{name:'Rotterdam',address:'Rotterdam, Nederland',coordinates:{lat:51.92,lng:4.48}},weightKg:450,volumeM3:3.2};
await request(`${api}/workspace?date=${date}`);
await request(`${api}/imports/preview`,{method:'POST',body:{date,orders:[order,order]},status:422});
await request(`${api}/imports/preview`,{method:'POST',body:{date,orders:[{...order,weightKg:'450'}]},status:422});
const preview=await request(`${api}/imports/preview`,{method:'POST',body:{date,orders:[order,{...order,id:`DRAFT-${run}`,weightKg:null,pickup:{address:'Utrecht'}},{...order,id:`BIG-${run}`,weightKg:99999}]}});
assert.equal(preview.orders[1].issues.length,2);
const committed=await request(`${api}/imports/${preview.batchId}/commit`,{method:'POST',body:{revision:1}});
const retry=await request(`${api}/imports/${preview.batchId}/commit`,{method:'POST',body:{revision:1}});assert.deepEqual(retry.ids,committed.ids);
await request(`${api}/imports/${preview.batchId}/commit`,{method:'POST',body:{revision:1},token:accounts.b.planner.token,status:404});
let state=await request(`${api}/workspace?date=${date}`);assert.equal(state.orders.filter(o=>o.sourceId===order.id).length,1);
assert.equal(state.orders.find(o=>o.sourceId===`DRAFT-${run}`).status,'draft');
const samePreview=await request(`${api}/imports/preview`,{method:'POST',body:{date,orders:[order]}});assert.equal(samePreview.orders[0].existing,'same','Identical import preview must be recognized');
const draft=state.orders.find(o=>o.sourceId===`DRAFT-${run}`);
await request(`${api}/drafts/${draft.id}`,{method:'PATCH',body:{revision:draft.revision,date,order:{...order,id:draft.sourceId}}});
await request(`${api}/drafts/${draft.id}`,{method:'PATCH',body:{revision:draft.revision,date,order:{...order,id:draft.sourceId}},status:409});
const afterCorrection=await request(`${api}/imports/${preview.batchId}/commit`,{method:'POST',body:{revision:1}});assert.deepEqual(afterCorrection.ids,committed.ids);
const driver=await request(`${api}/resources/drivers`,{method:'POST',body:{name:'Testchauffeur',email:`driver-${run}@qweon.invalid`,active:true}});
const vehicle=await request(`${api}/resources/vehicles`,{method:'POST',body:{name:`Testbus ${run}`,plate:'TEST-01',capacityKg:1000,volumeM3:9,active:true,start:{lat:52.09,lng:5.12},driverId:driver.id}});
const login=await request('/v1/qweon/driver/login',{method:'POST',token:'',body:{identity:`driver-${run}@qweon.invalid`,password:driver.initialPassword}});
await request(`${api}/workspace?date=${date}`,{token:login.token,status:403});
await request('/int/v1/api-credentials',{token:login.token,status:403});
await request('/int/v1/api-credentials',{status:403});
const driver2=await request(`${api}/resources/drivers`,{method:'POST',body:{name:'Tweede chauffeur',email:`driver2-${run}@qweon.invalid`,active:true}});
const vehicle2=await request(`${api}/resources/vehicles`,{method:'POST',body:{name:`Tweede bus ${run}`,plate:'TEST-02',capacityKg:1000,volumeM3:9,active:true,start:{lat:52.09,lng:5.12},driverId:driver2.id}});
const login2=await request('/v1/qweon/driver/login',{method:'POST',token:'',body:{identity:`driver2-${run}@qweon.invalid`,password:driver2.initialPassword}});
const vehicles=[vehicle,vehicle2];
for(let i=3;i<=6;i++)vehicles.push(await request(`${api}/resources/vehicles`,{method:'POST',body:{name:`Reservebus ${i} ${run}`,plate:`TEST-0${i}`,capacityKg:1,volumeM3:1,active:true,start:{lat:52.09,lng:5.12}}}));
const first=state.orders.find(o=>o.sourceId===order.id);
const selected={date,vehicleIds:vehicles.map(v=>v.id),dimensions:['weightKg','volumeLiters'],assignments:{[first.id]:vehicle.id,[draft.id]:vehicle2.id}};
const stale=await request(`${api}/proposals`,{method:'POST',body:selected});
await request(`${api}/drafts/${first.id}`,{method:'PATCH',body:{revision:first.revision,date,order:{...order,reference:'Gewijzigde referentie'}}});
await request(`${api}/proposals/${stale.id}/commit`,{method:'POST',body:{revision:stale.revision,idempotencyKey:`stale-${run}`},status:409});
const changed=await request(`${api}/imports/preview`,{method:'POST',body:{date,orders:[{...order,weightKg:460}]}});
await request(`${api}/imports/${changed.batchId}/commit`,{method:'POST',body:{revision:1},status:409});
await request('/int/v1/orders',{method:'POST',body:{},status:401});
const proposal=await request(`${api}/proposals`,{method:'POST',body:selected});
assert.equal(proposal.routes.length,2);assert.ok(proposal.unassigned.some(o=>o.reason.includes('capaciteit')));
assert.equal(proposal.routes[0].stops.length%2,0);
const body={revision:proposal.revision,idempotencyKey:`commit-${run}`};
const [released,again]=await Promise.all([request(`${api}/proposals/${proposal.id}/commit`,{method:'POST',body}),request(`${api}/proposals/${proposal.id}/commit`,{method:'POST',body})]);assert.deepEqual(released,again);
const activeState=await request(`${api}/workspace?date=${date}`);assert.equal(activeState.vehicles.find(v=>v.id===vehicle.id).available,false,'Released vans must be excluded from new planning');
for(const [identity,van,other] of [[login,vehicle,login2],[login2,vehicle2,login]]){
 const manifests=await request('/v1/qweon/driver/manifests',{token:identity.token});
 let manifest=manifests.manifests.find(m=>released.manifestIds.includes(m.id));
 assert.ok(manifest);const route=proposal.routes.find(r=>r.vehicleId===van.id);
 assert.deepEqual(manifest.stops.map(s=>s.kind),route.stops.map(s=>s.kind));
 await request(`/v1/qweon/driver/manifests/${manifest.id}`,{token:other.token,status:404});
 await request(`/v1/qweon/driver/stops/${manifest.stops[0].id}/complete`,{token:other.token,method:'POST',body:{revision:manifest.revision,idempotencyKey:`wrong-driver-${run}`},status:404});
 await request(`/v1/qweon/driver/stops/${manifest.stops[1].id}/complete`,{token:identity.token,method:'POST',body:{revision:manifest.revision,idempotencyKey:`out-of-order-${run}`},status:409});
 for(const stop of manifest.stops){
  const data={revision:manifest.revision,idempotencyKey:`${run}-${stop.id}`};
  const [completed,repeated]=await Promise.all([0,1].map(()=>request(`/v1/qweon/driver/stops/${stop.id}/complete`,{token:identity.token,method:'POST',body:data})));
  manifest=completed;assert.deepEqual(repeated.actualLoad,manifest.actualLoad);assert.equal(repeated.revision,manifest.revision);
  if(stop.kind==='pickup'){state=await request(`${api}/workspace?date=${date}`);assert.ok(state.orders.some(o=>o.status==='picked_up'));}
 }
 assert.equal(manifest.status,'completed');assert.deepEqual(manifest.actualLoad,{weightKg:0,volumeLiters:0});
 state=await request(`${api}/workspace?date=${date}`);assert.equal(state.manifests.find(m=>m.id===manifest.id).status,'completed');
}
console.log(`${count} API checks passed; six vans, two drivers, real Fleetbase persistence, VROOM, OSRM and authenticated concurrent completion.`);
