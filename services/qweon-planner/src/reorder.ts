import {OptimizationError, roadRoute} from './providers.ts';
import type {ProviderOptions} from './providers.ts';
import type {PlanInput, planRoutes} from './optimizer.ts';
import {assertDepotStopOrder} from './single-depot.ts';
type Proposal = Awaited<ReturnType<typeof planRoutes>>;
type ReorderInput = {input:PlanInput; proposal:Proposal; vehicleId:string; stopIds:string[]};

// The server supplies the stored proposal and a fresh source snapshot. The client
// supplies only stop IDs; loads and road geometry are always recalculated here.
export async function reorderRoute({input,proposal,vehicleId,stopIds}:ReorderInput, options:ProviderOptions = {}) {
  const route=proposal.routes.find(r=>r.vehicleId===vehicleId);
  const vehicle=input.vehicles.find(v=>v.id===vehicleId);
  if(!route||!vehicle)throw new OptimizationError('Dit busje hoort niet bij het routevoorstel.');
  const byId=new Map<string,any>(route.stops.map((s:any)=>[s.id,s]));
  if(!Array.isArray(stopIds)||!stopIds.length||stopIds.length!==byId.size||new Set(stopIds).size!==byId.size||stopIds.some(id=>!byId.has(id)))throw new OptimizationError('Verplaats alleen de bestaande stops binnen hetzelfde busje.');
  const orders=new Map(input.orders.map(o=>[o.id,o]));
  const load=Object.fromEntries(input.dimensions.map(d=>[d,0]));
  const aboard=new Set<string>(),picked=new Set<string>();
  const stops=stopIds.map(id=>{
    const stop=byId.get(id),order=orders.get(stop.orderId);
    if(!order||!['pickup','delivery'].includes(stop.kind)||order.vehicleId&&order.vehicleId!==vehicleId)throw new OptimizationError('De stops zijn gewijzigd. Bereken de planning opnieuw.');
    if(stop.kind==='pickup'){
      if(picked.has(order.id))throw new OptimizationError('De stops bevatten een dubbele ophaalopdracht.');
      picked.add(order.id);aboard.add(order.id);
    }else if(!aboard.delete(order.id))throw new OptimizationError('Ophalen moet vóór afleveren blijven. De vorige volgorde is behouden.');
    const remaining:Record<string,number>={};
    for(const d of input.dimensions){
      const amount=order.demand[d],capacity=vehicle.capacity[d];
      if(!Number.isSafeInteger(amount)||!Number.isSafeInteger(capacity)||amount!<=0||capacity!<=0)throw new OptimizationError('De lading of capaciteit is onvolledig. Bereken opnieuw.');
      load[d]+=(stop.kind==='pickup'?1:-1)*amount!;
      if(load[d]<0||load[d]>capacity!)throw new OptimizationError(`Deze volgorde overschrijdt de capaciteit (${({weightKg:'kg',volumeLiters:'volume',loadMeterHundredths:'laadmeters'})[d]}). De vorige volgorde is behouden.`);
      remaining[d]=capacity!-load[d];
    }
    return {...stop,coordinates:stop.kind==='pickup'?order.pickup:order.delivery,load:{...load},remaining};
  });
  if(aboard.size||Object.values(load).some(Boolean))throw new OptimizationError('Niet alle opgehaalde stops worden afgeleverd.');
  assertDepotStopOrder(input,stops);
  const points=[vehicle.start,...stops.map(s=>s.coordinates),...(vehicle.end?[vehicle.end]:[])];
  const road=await roadRoute(points.map(([lng,lat])=>({lng,lat})),options);
  return {...proposal,calculatedAt:new Date().toISOString(),routes:proposal.routes.map(r=>r===route?{...r,stops,...road,manual:true}:r)};
}
