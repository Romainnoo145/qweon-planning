import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

const args=process.argv.slice(2);
const option=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1];};
const file=option('--fixture','deployment/dev/fixtures/belgie-60x6.json');
const base=option('--planner-url','http://127.0.0.1:3102');
const runs=Number(option('--runs','5'));
assert.ok(Number.isInteger(runs)&&runs>0&&runs<=20);
const {demo:_,...input}=JSON.parse(await readFile(file,'utf8'));
const same=(a,b)=>a.every((n,i)=>Number(n.toFixed(6))===Number(b[i].toFixed(6)));
const orders=new Map(input.orders.map(o=>[o.id,o]));
const measurements=[];
for(let run=1;run<=runs;run++){
  const start=performance.now();
  const response=await fetch(`${base}/plan`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(120000)});
  const result=await response.json();
  assert.equal(response.status,200,`Planner HTTP ${response.status}: ${result.code ?? 'unknown'}`);
  const elapsedMs=Math.round(performance.now()-start);
  assert.equal(result.unassigned.length,0,'all fixture orders must be feasible');
  assert.equal(result.routes.length,6);
  const assigned=new Map();let tasks=0;
  for(const route of result.routes){
    const van=input.vehicles.find(v=>v.id===route.vehicleId);assert.ok(van);
    const load=Object.fromEntries(input.dimensions.map(d=>[d,0]));const aboard=new Set();let stage=0;
    for(const stop of route.stops){
      const order=orders.get(stop.orderId);assert.ok(order);
      const atDepot=same(order[stop.kind],van.start);const next=atDepot?(stop.kind==='pickup'?0:2):1;
      assert.ok(next>=stage,'intermediate depot task');stage=next;
      if(stop.kind==='pickup'){assert.ok(!assigned.has(order.id));assigned.set(order.id,van.id);aboard.add(order.id);}
      else {assert.equal(assigned.get(order.id),van.id);assert.ok(aboard.delete(order.id));}
      for(const d of input.dimensions){load[d]+=(stop.kind==='pickup'?1:-1)*order.demand[d];assert.ok(load[d]>=0&&load[d]<=van.capacity[d]);assert.equal(stop.load[d],load[d]);assert.equal(stop.remaining[d],van.capacity[d]-load[d]);}
      tasks++;
    }
    assert.equal(aboard.size,0);assert.ok(Object.values(load).every(n=>n===0));
    assert.ok(route.geometry.length>2);assert.ok(route.distanceMeters>0);assert.ok(route.durationSeconds>0);
  }
  assert.equal(assigned.size,60);assert.equal(tasks,120);
  const row={run,elapsedMs,orders:assigned.size,tasks,routes:result.routes.length,unassigned:result.unassigned.length,routeMeters:result.routes.map(r=>Math.round(r.distanceMeters)),valid:true,targetMet:elapsedMs<=30000};
  measurements.push(row);console.log(JSON.stringify(row));
}
const output=option('--output',null);
if(output)await writeFile(output,JSON.stringify({checkedAt:new Date().toISOString(),dataset:'belgium',measurements},null,2)+'\n');
assert.ok(measurements.every(row=>row.targetMet),'30 second target exceeded');
