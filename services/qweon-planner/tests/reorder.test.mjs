import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reorderRoute} from '../src/reorder.ts';
// No public routing fallback exists any more; tests point at (mocked) own servers.
process.env.OSRM_URL='http://osrm.test';process.env.VROOM_URL='http://vroom.test/';

function fixture() {
  const input={revision:'old',date:'2026-09-21',dimensions:['weightKg','volumeLiters','loadMeterHundredths'],vehicles:[{id:'V',start:[5.12,52.09],end:[5.12,52.09],capacity:{weightKg:1000,volumeLiters:9000,loadMeterHundredths:300}}],orders:['A','B'].map(id=>({id,pickup:[5.12,52.09],delivery:[4.48,51.92],demand:{weightKg:450,volumeLiters:3200,loadMeterHundredths:120}}))};
  const stops=input.orders.flatMap(o=>['pickup','delivery'].map(kind=>({id:`V:${o.id}:${kind}`,orderId:o.id,kind})));
  return {input,proposal:{revision:'old',routes:[{vehicleId:'V',stops},{vehicleId:'OTHER',stops:[]}],unassigned:[]},vehicleId:'V',stopIds:[stops[0].id,stops[2].id,stops[1].id,stops[3].id]};
}
const options={fetchFn:async url=>{
  const points=String(url).split('/driving/')[1].split('?')[0].split(';').map(p=>p.split(',').map(Number));
  return Response.json({code:'Ok',waypoints:points.map(location=>({distance:0,location})),routes:[{distance:5500,duration:750,geometry:{type:'LineString',coordinates:points},legs:points.slice(1).map(()=>({}))}]});
}};
test('manual order recalculates load and road geometry without changing other routes or the original proposal',async()=>{
  const value=fixture(),before=structuredClone(value);const result=await reorderRoute(value,options);
  assert.deepEqual(result.routes[0].stops.map(s=>s.id),value.stopIds);
  assert.deepEqual(result.routes[0].stops[1].remaining,{weightKg:100,volumeLiters:2600,loadMeterHundredths:60});
  assert.deepEqual(result.routes[0].stops.at(-1).load,{weightKg:0,volumeLiters:0,loadMeterHundredths:0});
  assert.equal(result.routes[0].distanceMeters,5500);assert.equal(result.routes[0].geometry.length,6);
  assert.deepEqual(result.routes[1],value.proposal.routes[1]);assert.deepEqual(value,before);
});
test('delivery cannot be moved before its pickup',async()=>{const f=fixture();[f.stopIds[0],f.stopIds[2]]=[f.stopIds[2],f.stopIds[0]];await assert.rejects(reorderRoute(f,options),/Ophalen.*afleveren/);});
for(const dimension of ['weightKg','volumeLiters','loadMeterHundredths'])test(`rejects temporary overload in ${dimension}`,async()=>{const f=fixture();f.input.vehicles[0].capacity[dimension]=f.input.orders[0].demand[dimension];await assert.rejects(reorderRoute(f,options),/capaciteit/);});
for(const mutate of [f=>f.stopIds.pop(),f=>f.stopIds[1]=f.stopIds[0],f=>f.stopIds[1]='foreign',f=>f.vehicleId='OTHER'])test('requires the exact set of stops belonging to the selected van',async()=>{const f=fixture();mutate(f);await assert.rejects(reorderRoute(f,options),/stops|busje/);});
test('provider failure leaves the proposal intact',async()=>{const f=fixture(),before=structuredClone(f);await assert.rejects(reorderRoute(f,{fetchFn:async()=>{throw Error('offline');}}),/bereikbaar/);assert.deepEqual(f,before);});
