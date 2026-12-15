import fs from 'node:fs';
import assert from 'node:assert/strict';
const accounts=JSON.parse(fs.readFileSync(new URL('../data/fleetbase/acceptance-accounts.json',import.meta.url)));
let checks=0;
const results={};
for(const endpoint of ['kpis','api-traffic','webhook-delivery','credentials','events','endpoint-health','activity']) {
 for(const role of ['qweon','planner']) {
  const response=await fetch(`http://localhost:8000/int/v1/metrics/dev/${endpoint}?period=30d`,{headers:{Authorization:`Bearer ${accounts.a[role].token}`,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,role==='qweon'?200:403,`${role}: ${endpoint}`);checks++;
  if(role==='qweon')results[endpoint]=await response.json();
 }
}
const sum=values=>values.reduce((total,value)=>total+value,0);
assert.equal(results.kpis.metrics.api_requests.value,sum(results['api-traffic'].datasets[0].data));checks++;
assert.equal(results.kpis.metrics.events_emitted.value,results.events.total);checks++;
assert.equal(results.kpis.metrics.webhook_failures.value,results['webhook-delivery'].summary.failed);checks++;
assert.equal(results.kpis.metrics.active_api_keys.value,results.credentials.summary.total);checks++;
console.log(`${checks} Developer checks passed: real metrics, matching counts, Qweon access and planner rejection.`);
