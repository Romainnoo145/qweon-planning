import fs from 'node:fs';import assert from 'node:assert/strict';
const a=JSON.parse(fs.readFileSync(new URL('../data/fleetbase/acceptance-accounts.json',import.meta.url)));
async function call(path,method='GET',body){const r=await fetch(`http://localhost:8000/int/v1/${path}`,{method,headers:{Authorization:`Bearer ${a.a.planner.token}`,'Content-Type':'application/json',Accept:'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};}
const invite=await call('users/invite-user','POST',{});assert.equal(invite.status,403,'Planner must not reach invite/admin validation');
const driver=await call('qweon/resources/drivers','POST',{name:'Revisiechauffeur',email:`revision-${Date.now()}@qweon.invalid`,active:true});assert.equal(driver.status,200);
const v={driverId:driver.data.id,name:'Revisiecontrole',plate:'REV-01',capacityKg:1000,active:true};
const created=await call('qweon/resources/vehicles','POST',v);assert.equal(created.status,200);
const state=await call('qweon/workspace?date=2030-01-01');const row=state.data.vehicles.find(v=>v.id===created.data.id);assert.ok(row.revision);
assert.equal((await call(`qweon/resources/vehicles/${row.id}`,'PUT',{...row,capacityKg:500})).status,200);
assert.equal((await call(`qweon/resources/vehicles/${row.id}`,'PUT',{...row,name:'Stale naam'})).status,409,'Stale dialog must not overwrite capacity');
const readback=await call('qweon/workspace?date=2030-01-01');assert.equal(readback.data.vehicles.find(v=>v.id===row.id).driverId,driver.data.id,'Editing a van must preserve its driver');
console.log('Admin boundary and stale resource regression passed');
