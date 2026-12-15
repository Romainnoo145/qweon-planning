import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRoutes } from '../src/optimizer.ts';
const depot = [3.25, 50.92], customer = [3.3, 50.95];
const input = () => ({ revision:'1', date:'2026-10-08', roundMode:'single_depot_round', dimensions:['weightKg','volumeLiters'],
  orders: [{id:'out',pickup:depot,delivery:customer,demand:{weightKg:400,volumeLiters:2000}}, {id:'back',pickup:customer,delivery:depot,demand:{weightKg:200,volumeLiters:3000}}],
  vehicles:[{id:'van',start:depot,end:depot,capacity:{weightKg:600,volumeLiters:5000}}] });
function provider(mutate = x => x, capture = () => {}) {
  return async (url, init) => {
    if (String(url).includes('/table/')) {
      const n=String(url).split('/driving/')[1].split('?')[0].split(';').length;
      return Response.json({code:'Ok',durations:Array.from({length:n},()=>Array(n).fill(60)),distances:Array.from({length:n},()=>Array(n).fill(500))});
    }
    if (String(url).includes('/route/')) {
      const n=String(url).split('/driving/')[1].split('?')[0].split(';').length;
      return Response.json({code:'Ok',waypoints:Array.from({length:n},()=>({distance:0,location:depot})),routes:[{distance:3000,duration:600,geometry:{type:'LineString',coordinates:[depot,customer,depot]},legs:Array(n-1).fill({})}]});
    }
    const p=JSON.parse(init.body);capture(p);
    assert.ok(p.jobs, 'single depot mode must use jobs, not reloadable shipments');
    const routes=p.vehicles.map((v,i)=>{
      const jobs=p.jobs.filter((_,j)=>j%p.vehicles.length===i);
      if(!jobs.length)return null;
      let load=v.capacity.map((_,d)=>jobs.reduce((sum,j)=>sum+(j.delivery?.[d]??0),0));
      const steps=[{type:'start',load:[...load]}];
      for(const j of jobs){load=load.map((n,d)=>n-(j.delivery?.[d]??0)+(j.pickup?.[d]??0));steps.push({id:j.id,type:'job',load:[...load]});}
      steps.push({type:'end',load:[...load]});return {vehicle:v.id,steps};
    }).filter(Boolean);
    return Response.json(mutate({code:0,routes,unassigned:[]}));
  };
}
const opts = fetchFn => ({fetchFn,osrmUrl:'http://osrm.test',vroomUrl:'http://vroom.test'});
test('single depot round loads first, visits customers, unloads returns last',async()=>{
  const result=await planRoutes(input(),opts(provider()));
  assert.deepEqual(result.routes[0].stops.map(s=>[s.orderId,s.kind,s.load.weightKg]),[['out','pickup',400],['out','delivery',0],['back','pickup',200],['back','delivery',0]]);
});
test('60 orders / 6 vans keeps every pair and uses 10 customer tasks per van',async()=>{
  const value=input();value.vehicles=Array.from({length:6},(_,i)=>({...value.vehicles[0],id:`V${i}`,capacity:{weightKg:1000,volumeLiters:10000}}));
  value.orders=Array.from({length:60},(_,i)=>({...value.orders[i<36?0:1],id:`O${i}`,demand:{weightKg:50,volumeLiters:300}}));
  let payload;const result=await planRoutes(value,opts(provider(x=>x,p=>payload=p)));
  assert.equal(result.routes.length,6);assert.equal(result.routes.flatMap(r=>r.stops).length,120);
  assert.equal(new Set(result.routes.flatMap(r=>r.stops.map(s=>s.orderId))).size,60);
  assert.deepEqual(payload.vehicles.map(v=>v.max_tasks),Array(6).fill(10));
});
for(const name of ['start','end','job'])test(`rejects forged ${name} load`,async()=>{
  await assert.rejects(planRoutes(input(),opts(provider(r=>{r.routes[0].steps.find(s=>s.type===name).load[0]+=1;return r;}))),/onveilig|onvolledig/);
});
test('one-round mode rejects off-depot transports and different return depots before network',async()=>{
  for(const mutate of [v=>{v.orders[0].pickup=customer;v.orders[0].delivery=[3.4,50.9];},v=>{v.vehicles[0].end=customer;}]){
    const value=input();mutate(value);await assert.rejects(planRoutes(value,opts(()=>assert.fail('provider called'))),/depot/i);
  }
});
test('outbound combined load cannot be hidden as an intermediate depot reload',async()=>{
  const value=input();value.orders=[value.orders[0],{...value.orders[0],id:'out2'}];
  await assert.rejects(planRoutes(value,opts(provider())),/onveilig|onvolledig/);
});
