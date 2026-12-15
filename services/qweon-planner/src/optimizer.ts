// Shipment pairing, independent load verification and road providers.
// Orders, proposals and their revisions live in the API (apps/api), not in this service.
import { OptimizationError, record, requestJson, roadMatrix, roadRoute, serviceUrl, validCoordinates } from './providers.ts';
import type { ProviderOptions } from './providers.ts';
import { MatrixPoints } from './matrix-points.ts';
import { compileSingleDepotRound, expandSingleDepotRoute } from './single-depot.ts';
import type { RoundMode } from './single-depot.ts';
type Dimension = 'weightKg' | 'volumeLiters' | 'loadMeterHundredths';
type Demand = Partial<Record<Dimension, number>>;
type Point = [number, number];
type Vehicle = {id:string;driverId?:string;capacity:Demand;start:Point;end?:Point};
type Order = {id:string;pickup:Point;delivery:Point;demand:Demand;vehicleId?:string};
export type PlanInput = {revision:string;date:string;roundMode?:RoundMode;dimensions:Dimension[];orders:Order[];vehicles:Vehicle[]};
export const LIMITS = {orders:100,vans:10,points:220} as const;
/** Enforced before any provider is contacted; exceeding a limit never yields a (partial) route. */
export function assertLimits(orders:number,vans:number){
  if(orders>LIMITS.orders)throw new OptimizationError(`Plan maximaal ${LIMITS.orders} opdrachten tegelijk. Splits de planning op.`,'LIMIT_ORDERS');
  if(vans>LIMITS.vans)throw new OptimizationError(`Plan maximaal ${LIMITS.vans} busjes tegelijk. Selecteer minder busjes.`,'LIMIT_VANS');
}
const labels = {weightKg:'gewicht',volumeLiters:'volume',loadMeterHundredths:'laadmeters'};
const coordinate = (p:unknown): p is Point => Array.isArray(p) && p.length===2 && validCoordinates({lng:p[0],lat:p[1]});
const objectPoint = (p:Point) => ({lng:p[0],lat:p[1]});
const positiveInteger = (n:unknown): n is number => typeof n==='number' && Number.isSafeInteger(n) && n>0 && n<=100000000;
function invalid():never { throw new OptimizationError('VROOM gaf een onvolledige of onveilige planning terug. Er is geen route opgeslagen.'); }
function unique(items:{id:string}[],label:string) {
  const seen=new Set();for(const item of items){if(!item || typeof item.id!=='string'||!item.id.trim()||seen.has(item.id))throw new OptimizationError(`${label} moeten unieke ID’s hebben.`);seen.add(item.id);}
}
/**
 * Maximaal aantal taken (laden + lossen) per busje, zodat alle busjes die de planner aanzet ook
 * rijden in plaats van één busje met alles en de rest leeg. Een busje houdt altijd ruimte voor de
 * opdrachten die vast aan hem hangen. Eén busje: geen grens.
 */
export function taskLimits(vans:{id:string}[],orders:{vehicleId?:string}[],tasksPerOrder=2):(number|undefined)[]{
  if(vans.length<2)return vans.map(()=>undefined);
  const share=Math.ceil(orders.length/vans.length)*tasksPerOrder;
  return vans.map(v=>Math.max(share,orders.filter(o=>o.vehicleId===v.id).length*tasksPerOrder));
}
export async function planRoutes(input:PlanInput, options:ProviderOptions & {vroomUrl?:string} = {}) {
  if(!input||!Array.isArray(input.orders)||!Array.isArray(input.vehicles))throw new OptimizationError('Ongeldige planningsinvoer.');
  assertLimits(input.orders.length,input.vehicles.length);
  unique(input.orders,'Opdrachten');unique(input.vehicles,'Busjes');
  const dims=input.dimensions;
  if(!Array.isArray(dims)||dims[0]!=='weightKg'||new Set(dims).size!==dims.length||dims.some(d=>!Object.hasOwn(labels,d)))throw new OptimizationError('Ongeldige capaciteitscontrole.');
  const fleet=input.vehicles.map((v,index)=>{
    const capacity=dims.map(d=>v.capacity?.[d]);
    if(capacity.some(n=>!positiveInteger(n)))throw new OptimizationError(`Vul de capaciteit van busje ${v.id} aan.`);
    if(!coordinate(v.start)|| (v.end!==undefined&&!coordinate(v.end)))throw new OptimizationError(`Controleer het vertrek-/retouradres van busje ${v.id}.`);
    return {vehicle:v,id:index+1,capacity:capacity as number[]};
  });
  if(!fleet.length)throw new OptimizationError('Selecteer minstens één beschikbaar busje.');
  const result={revision:input.revision,date:input.date,dimensions:dims,roundMode:input.roundMode??'paired',warnings:[] as string[],engine:'VROOM + OSRM',calculatedAt:new Date().toISOString(),routes:[] as any[],unassigned:[] as {orderId:string;reason:string}[]};
  const cargo: {order:Order;amount:number[];pickupId:number;deliveryId:number}[]=[];
  for(const order of input.orders){
    const missing=dims.find(d=>!positiveInteger(order.demand?.[d]));
    let reason=missing?`Vul een geldig ${labels[missing]} in.`:'';
    if(!reason&&(!coordinate(order.pickup)||!coordinate(order.delivery)))reason='Een gecontroleerde laad- of loslocatie ontbreekt.';
    const amount=dims.map(d=>order.demand?.[d] as number);
    if(!reason&&!fleet.some(v=>(!order.vehicleId||order.vehicleId===v.vehicle.id)&&amount.every((n,i)=>n<=v.capacity[i])))reason='Past niet binnen de capaciteit van een geselecteerd busje.';
    if(reason){result.unassigned.push({orderId:order.id,reason});continue;}
    cargo.push({order,amount,pickupId:cargo.length*2+1,deliveryId:cargo.length*2+2});
  }
  if(!cargo.length)return result;
  const locations=new MatrixPoints();const points=locations.points;
  const tasks=new Map<number,{cargo:typeof cargo[number];kind:'pickup'|'delivery';coordinates:Point}>();
  const shipments=cargo.map(c=>{
    tasks.set(c.pickupId,{cargo:c,kind:'pickup',coordinates:c.order.pickup});tasks.set(c.deliveryId,{cargo:c,kind:'delivery',coordinates:c.order.delivery});
    return {amount:c.amount,pickup:{id:c.pickupId,location_index:locations.index(c.order.pickup)},delivery:{id:c.deliveryId,location_index:locations.index(c.order.delivery)},...(c.order.vehicleId?{skills:[fleet.find(v=>v.vehicle.id===c.order.vehicleId)!.id]}:{})};
  });
  const vehicles=fleet.map(v=>({id:v.id,profile:'car',capacity:v.capacity,skills:[v.id],start_index:locations.index(v.vehicle.start),...(v.vehicle.end?{end_index:locations.index(v.vehicle.end)}:{})}));
  const depot=input.roundMode==='single_depot_round'?compileSingleDepotRound({...input,orders:cargo.map(c=>c.order)},locations):undefined;
  if(points.length>LIMITS.points)throw new OptimizationError(`Maximaal ${LIMITS.points} laad-, los-, vertrek- en retourpunten per planning.`,'LIMIT_POINTS');
  const vroomUrl=serviceUrl(options.vroomUrl,'VROOM_URL');
  const matrix=await roadMatrix(points.map(objectPoint),options);
  const solve=(limits:(number|undefined)[])=>requestJson(options.fetchFn??fetch,vroomUrl,'VROOM',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...(depot?{jobs:depot.jobs}:{shipments}),vehicles:vehicles.map((v,i)=>limits[i]===undefined?v:{...v,max_tasks:limits[i]}),matrices:{car:matrix},options:{g:false}})},60000);
  const limits=taskLimits(fleet.map(v=>v.vehicle),cargo.map(c=>c.order),depot?1:2);
  let raw=await solve(limits);
  // Spreiden mag nooit een opdracht kosten: blijft er iets liggen, dan opnieuw zonder grens.
  if(limits.some(n=>n!==undefined)&&record(raw)&&Array.isArray(raw.unassigned)&&raw.unassigned.length){raw=await solve(limits.map(()=>undefined));result.warnings.push('De opdrachten konden niet gelijkmatig worden verdeeld. De capaciteit blijft gecontroleerd.');}
  if(depot)raw=expandSingleDepotRoute(raw,depot.mapping,dims.length);
  if(!record(raw)||raw.code!==0||!Array.isArray(raw.routes)||!Array.isArray(raw.unassigned))invalid();
  const used=new Map<number,number>(),unassigned=new Set<number>(),usedVehicles=new Set<number>();
  const demand=(values:number[])=>Object.fromEntries(dims.map((d,i)=>[d,values[i]]));
  for(const r of raw.routes){
    if(!record(r)||typeof r.vehicle!=='number'||usedVehicles.has(r.vehicle)||!Array.isArray(r.steps)||r.steps.length<4)invalid();
    const vehicle=fleet.find(v=>v.id===r.vehicle);if(!vehicle)invalid();usedVehicles.add(vehicle.id);
    if(r.violations!==undefined&&(!Array.isArray(r.violations)||r.violations.length))invalid();
    const load=dims.map(()=>0),aboard=new Set<string>();const stops:any[]=[];
    for(let index=0;index<r.steps.length;index++){
      const s=r.steps[index];if(!record(s)||!Array.isArray(s.load)||s.load.length!==dims.length)invalid();
      if(s.violations!==undefined&&(!Array.isArray(s.violations)||s.violations.length))invalid();
      if(index===0||index===r.steps.length-1){if(s.type!==(index===0?'start':'end')||load.some(n=>n!==0)||s.load.some(n=>n!==0))invalid();continue;}
      if(typeof s.id!=='number'||used.has(s.id))invalid();const task=tasks.get(s.id);if(!task||s.type!==task.kind)invalid();
      if(task.cargo.order.vehicleId&&task.cargo.order.vehicleId!==vehicle.vehicle.id)invalid();
      used.set(s.id,vehicle.id);
      if(task.kind==='pickup'){if(aboard.has(task.cargo.order.id))invalid();aboard.add(task.cargo.order.id);}else{if(!aboard.delete(task.cargo.order.id))invalid();}
      for(let i=0;i<dims.length;i++){load[i]+=(task.kind==='pickup'?1:-1)*task.cargo.amount[i];if(!Number.isSafeInteger(load[i])||load[i]<0||load[i]>vehicle.capacity[i]||s.load[i]!==load[i])invalid();}
      stops.push({id:`${vehicle.vehicle.id}:${task.cargo.order.id}:${task.kind}`,orderId:task.cargo.order.id,kind:task.kind,coordinates:task.coordinates,load:demand(load),remaining:demand(vehicle.capacity.map((n,i)=>n-load[i]))});
    }
    if(aboard.size||load.some(Boolean))invalid();
    result.routes.push({vehicleId:vehicle.vehicle.id,driverId:vehicle.vehicle.driverId,capacity:demand(vehicle.capacity),stops});
  }
  for(const u of raw.unassigned){if(!record(u)||typeof u.id!=='number'||used.has(u.id)||unassigned.has(u.id)||tasks.get(u.id)?.kind!==u.type)invalid();unassigned.add(u.id);}
  for(const c of cargo){
    if(used.has(c.pickupId)&&used.has(c.deliveryId)){if(used.get(c.pickupId)!==used.get(c.deliveryId))invalid();}
    else if(unassigned.has(c.pickupId)&&unassigned.has(c.deliveryId))result.unassigned.push({orderId:c.order.id,reason:'Geen uitvoerbare route gevonden.'});
    else invalid();
  }
  for(const route of result.routes){
    const v=fleet.find(v=>v.vehicle.id===route.vehicleId)!.vehicle;
    const roadPoints=[v.start,...route.stops.map((s:any)=>s.coordinates),...(v.end?[v.end]:[])];
    Object.assign(route,await roadRoute(roadPoints.map(objectPoint),options));
  }
  return result;
}
