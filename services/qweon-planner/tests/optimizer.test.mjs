import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRoutes } from '../src/optimizer.ts';
// No public routing fallback exists any more; tests point at (mocked) own servers.
process.env.OSRM_URL='http://osrm.test';process.env.VROOM_URL='http://vroom.test/';

const point = [5.12, 52.09];
function input() {
  return { revision: '1', date: '2026-09-21', dimensions: ['weightKg', 'volumeLiters'],
    orders: [{ id:'A', pickup:point, delivery:[4.48,51.92], demand:{weightKg:450,volumeLiters:3200} }],
    vehicles:[{id:'V',driverId:'D',capacity:{weightKg:1000,volumeLiters:9000},start:point}] };
}
function provider(mutate = x => x, capture = () => {}) {
  return async (url, init) => {
    if (String(url).includes('/table/')) {
      const count=String(url).split('/driving/')[1].split('?')[0].split(';').length;
      return Response.json({code:'Ok',durations:Array.from({length:count},()=>Array(count).fill(60)),distances:Array.from({length:count},()=>Array(count).fill(500))});
    }
    if (String(url).includes('/route/')) {
      const count=String(url).split('/driving/')[1].split('?')[0].split(';').length;
      return Response.json({code:'Ok',waypoints:Array.from({length:count},()=>({distance:0,location:point})),routes:[{distance:3000,duration:600,geometry:{type:'LineString',coordinates:[point,[4.48,51.92]]},legs:Array(count-1).fill({})}]});
    }
    const p=JSON.parse(init.body); capture(p);
    const dim=p.vehicles[0].capacity.length,zero=Array(dim).fill(0);
    const steps=[{type:'start',load:zero}];
    for(const shipment of p.shipments) steps.push({type:'pickup',id:shipment.pickup.id,load:shipment.amount},{type:'delivery',id:shipment.delivery.id,load:zero});
    steps.push({type:'end',load:zero});
    return Response.json(mutate({code:0,routes:[{vehicle:1,steps}],unassigned:[]}));
  };
}
test('uses separate integer kg/liters and preserves pickup/delivery plus road geometry',async()=>{
  let payload;const result=await planRoutes(input(),{fetchFn:provider(x=>x,p=>payload=p)});
  assert.deepEqual(payload.shipments[0].amount,[450,3200]);
  assert.deepEqual(result.routes[0].stops.map(s=>s.kind),['pickup','delivery']);
  assert.deepEqual(result.routes[0].stops[0].remaining,{weightKg:550,volumeLiters:5800});
  assert.equal(result.routes[0].driverId,'D');assert.equal(result.routes[0].distanceMeters,3000);
});
test('unknown volume is unassigned instead of zero',async()=>{
  const value=input();delete value.orders[0].demand.volumeLiters;
  const result=await planRoutes(value,{fetchFn:provider()});assert.equal(result.routes.length,0);assert.match(result.unassigned[0].reason,/volume/i);
});
test('oversized cargo remains unassigned',async()=>{
  const value=input();value.orders[0].demand.weightKg=1100;
  const result=await planRoutes(value,{fetchFn:provider()});assert.equal(result.routes.length,0);assert.equal(result.unassigned[0].orderId,'A');
});
test('weight-only planning never requires an invented volume or LDM',async()=>{
  const value=input();value.dimensions=['weightKg'];delete value.orders[0].demand.volumeLiters;
  const result=await planRoutes(value,{fetchFn:provider()});assert.deepEqual(result.routes[0].stops[0].load,{weightKg:450});
});
for(const [name,mutate] of [
  ['missing pickup',r=>{r.routes[0].steps.splice(1,1);return r;}],
  ['delivery before pickup',r=>{[r.routes[0].steps[1],r.routes[0].steps[2]]=[r.routes[0].steps[2],r.routes[0].steps[1]];return r;}],
  ['wrong solver load',r=>{r.routes[0].steps[1].load=[10,10];return r;}],
  ['duplicate vehicle',r=>{r.routes.push(r.routes[0]);return r;}],
  ['partially unassigned shipment',r=>{r.routes=[];r.unassigned=[{id:1,type:'pickup'}];return r;}]
]) test(`rejects ${name}`,async()=>{await assert.rejects(planRoutes(input(),{fetchFn:provider(mutate)}),/onveilig|onvolledig/);});
test('capacity can be reused after a delivery',async()=>{
  const value=input();value.orders.push({...value.orders[0],id:'B'});value.vehicles[0].capacity.weightKg=500;
  const result=await planRoutes(value,{fetchFn:provider()});assert.equal(result.routes[0].stops.length,4);
});
test('missing coordinate is explicitly unassigned',async()=>{
  const value=input();delete value.orders[0].pickup;
  const result=await planRoutes(value,{fetchFn:provider()});assert.match(result.unassigned[0].reason,/locatie/i);
});
test('requires departure location and limits input size before requesting a provider',async()=>{
  const value=input();delete value.vehicles[0].start;
  await assert.rejects(planRoutes(value),/vertrek/i);
  value.orders=Array.from({length:101},(_,i)=>({...input().orders[0],id:String(i)}));
  await assert.rejects(planRoutes(value),/100/);
});
function fleet(vans,orders,pinned={}) {
  const value=input();value.dimensions=['weightKg'];
  value.vehicles=Array.from({length:vans},(_,i)=>({id:`V${i+1}`,capacity:{weightKg:1000},start:point}));
  value.orders=Array.from({length:orders},(_,i)=>({id:`O${i+1}`,pickup:point,delivery:[4.48,51.92],demand:{weightKg:10},...(pinned[i]?{vehicleId:pinned[i]}:{})}));
  return value;
}
test('spreads orders over all selected vans instead of filling the first one',async()=>{
  let payload;await planRoutes(fleet(8,30),{fetchFn:provider(x=>x,p=>payload=p)});
  // 30 opdrachten over 8 busjes: hoogstens 4 opdrachten (8 taken) per busje, dus alle 8 rijden.
  assert.deepEqual(payload.vehicles.map(v=>v.max_tasks),Array(8).fill(8));
});
test('a single van has no task limit',async()=>{
  let payload;await planRoutes(fleet(1,30),{fetchFn:provider(x=>x,p=>payload=p)});
  assert.equal(payload.vehicles[0].max_tasks,undefined);
});
test('a van keeps room for every order pinned to it',async()=>{
  let payload;await planRoutes(fleet(3,6,{0:'V1',1:'V1',2:'V1',3:'V1',4:'V1'}),{fetchFn:provider(x=>x,p=>payload=p)});
  assert.deepEqual(payload.vehicles.map(v=>v.max_tasks),[10,4,4]);
});
test('plans without spreading when spreading would leave orders out',async()=>{
  const bodies=[];const base=provider(x=>x,p=>bodies.push(p));
  const fetchFn=async(url,init)=>{
    const response=await base(url,init);
    if(!String(url).startsWith('http://vroom.test'))return response;
    const body=await response.json();
    if(bodies.at(-1).vehicles[0].max_tasks===undefined)return Response.json(body);
    return Response.json({code:0,routes:[],unassigned:bodies.at(-1).shipments.flatMap(s=>[{id:s.pickup.id,type:'pickup'},{id:s.delivery.id,type:'delivery'}])});
  };
  const result=await planRoutes(fleet(2,3),{fetchFn});
  assert.equal(bodies.length,2);assert.equal(result.unassigned.length,0);assert.equal(result.routes[0].stops.length,6);
});
test('keeps LDM separate as a third capacity dimension',async()=>{
  const value=input();value.dimensions.push('loadMeterHundredths');value.orders[0].demand.loadMeterHundredths=120;value.vehicles[0].capacity.loadMeterHundredths=300;
  const result=await planRoutes(value,{fetchFn:provider()});assert.equal(result.routes[0].stops[0].remaining.loadMeterHundredths,180);
});
