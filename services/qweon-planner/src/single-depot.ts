import type { PlanInput } from './optimizer.ts'
import { MatrixPoints } from './matrix-points.ts'
import { OptimizationError, record } from './providers.ts'

export type RoundMode = 'paired' | 'single_depot_round'
export type DepotJob = { id:number; pickupId:number; deliveryId:number; kind:'pickup'|'delivery'; amount:number[] }
export const samePoint = (a:unknown,b:unknown):boolean => Array.isArray(a) && Array.isArray(b) && a.length===2 && b.length===2
  && a.every((n,i)=>typeof n==='number' && Number(n.toFixed(6))===Number(Number(b[i]).toFixed(6)))
const invalid = ():never => { throw new OptimizationError('VROOM gaf een onvolledige of onveilige depotronde terug. Er is geen route opgeslagen.') }

export function assertDepotInput(input:PlanInput) {
  const depot=input.vehicles[0]?.start
  if(!depot || input.vehicles.some(v=>!samePoint(v.start,depot)||!samePoint(v.end,depot))) {
    throw new OptimizationError('Eén depotronde vereist voor alle busjes hetzelfde vertrek- en retourdepot.')
  }
  for(const order of input.orders) {
    if(samePoint(order.pickup,depot)===samePoint(order.delivery,depot)) {
      throw new OptimizationError('Bij één depotronde moet iedere opdracht precies één laad- of losadres bij het depot hebben.')
    }
  }
}

export function compileSingleDepotRound(input:PlanInput, locations:MatrixPoints) {
  assertDepotInput(input)
  const mapping=new Map<number,DepotJob>()
  const jobs=input.orders.map((order,index)=>{
    const kind=samePoint(order.pickup,input.vehicles[0].start)?'delivery':'pickup'
    const pickupId=index*2+1,deliveryId=index*2+2,id=kind==='pickup'?pickupId:deliveryId
    const amount=input.dimensions.map(d=>order.demand[d]!)
    mapping.set(id,{id,pickupId,deliveryId,kind,amount})
    return {id,location_index:locations.index(kind==='pickup'?order.pickup:order.delivery),[kind]:amount,
      ...(order.vehicleId?{skills:[input.vehicles.findIndex(v=>v.id===order.vehicleId)+1]}:{})}
  })
  return {jobs,mapping}
}

/** Expand solver jobs into the existing two-task contract and verify boundary loads first. */
export function expandSingleDepotRoute(raw:unknown, mapping:Map<number,DepotJob>, dimensions:number):unknown {
  if(!record(raw)||!Array.isArray(raw.routes)||!Array.isArray(raw.unassigned))invalid()
  const routes=raw.routes.map((route:unknown)=>{
    if(!record(route)||!Array.isArray(route.steps)||route.steps.length<3)invalid()
    const steps=route.steps, start=steps[0],end=steps.at(-1)
    if(!record(start)||!record(end)||start.type!=='start'||end.type!=='end')invalid()
    const middle=steps.slice(1,-1).map((step:unknown)=>{
      if(!record(step)||step.type!=='job'||typeof step.id!=='number')invalid()
      const job=mapping.get(step.id);if(!job)invalid()
      return {step,job}
    })
    const sum=(kind:string)=>Array.from({length:dimensions},(_,i)=>middle.reduce((n,{job})=>n+(job.kind===kind?job.amount[i]:0),0))
    const agrees=(value:unknown,expected:number[])=>Array.isArray(value)&&value.length===dimensions&&value.every((n,i)=>n===expected[i])
    if(!agrees(start.load,sum('delivery'))||!agrees(end.load,sum('pickup')))invalid()
    const zero=Array(dimensions).fill(0), before:unknown[]=[],after:unknown[]=[]
    let load=[...zero]
    for(const {job} of middle.filter(x=>x.job.kind==='delivery')) {
      load=load.map((n,i)=>n+job.amount[i]);before.push({type:'pickup',id:job.pickupId,load:[...load]})
    }
    load=sum('pickup')
    for(const {job} of middle.filter(x=>x.job.kind==='pickup')) {
      load=load.map((n,i)=>n-job.amount[i]);after.push({type:'delivery',id:job.deliveryId,load:[...load]})
    }
    return {...route,steps:[{...start,load:zero},...before,...middle.map(({step,job})=>({...step,type:job.kind})),...after,{...end,load:zero}]}
  })
  const unassigned=raw.unassigned.flatMap((item:unknown)=>{
    if(!record(item)||item.type!=='job'||typeof item.id!=='number')invalid()
    const job=mapping.get(item.id);if(!job)invalid()
    return [{type:'pickup',id:job.pickupId},{type:'delivery',id:job.deliveryId}]
  })
  return {...raw,routes,unassigned}
}

export function assertDepotStopOrder(input:PlanInput, stops:{orderId:string;kind:string}[]) {
  if(input.roundMode!=='single_depot_round')return
  const orders=new Map(input.orders.map(o=>[o.id,o]))
  let stage=0
  for(const stop of stops){
    const order=orders.get(stop.orderId)
    if(!order)invalid()
    const atDepot=samePoint(stop.kind==='pickup'?order.pickup:order.delivery,input.vehicles[0].start)
    const next=atDepot?(stop.kind==='pickup'?0:2):1
    if(next<stage)throw new OptimizationError('Depot laden blijft vóór de klantstops en depot lossen erna. De vorige volgorde is behouden.')
    stage=next
  }
}
