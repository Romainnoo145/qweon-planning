#!/usr/bin/env node
// Eén meetrun tegen de lokale VROOM (die de lokale OSRM gebruikt), zie deployment/dev/compose.yaml.
// Gebruik: node scripts/osrm-vroom-bench.mjs [fixture.json] [vroom-url]
//   standaard: deployment/dev/fixtures/utrecht-40x10.json tegen http://127.0.0.1:3301/
// Print wandkloktijd, VROOM's computing_times, onafgehandelde opdrachten en `docker stats` van osrm
// en vroom. Docker: `docker --config $DOCKER_CONFIG` (standaard /tmp/qweon-docker-public).
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = process.argv[2] ?? path.join(root, 'deployment/dev/fixtures/utrecht-40x10.json');
const vroomUrl = process.argv[3] ?? 'http://127.0.0.1:3301/';

const body = await readFile(fixture, 'utf8');
const problem = JSON.parse(body);
const started = performance.now();
const response = await fetch(vroomUrl, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body,
});
const result = await response.json();
const wallMs = Math.round(performance.now() - started);
if (!response.ok || result.code !== 0) {
  console.error(`VROOM gaf ${response.status} / code ${result.code}: ${result.error ?? ''}`);
  process.exit(1);
}

const docker = ['--config', process.env.DOCKER_CONFIG || '/tmp/qweon-docker-public'];
const { stdout: stats } = await promisify(execFile)('docker', [
  ...docker,
  'stats',
  '--no-stream',
  '--format',
  '{{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}',
  'qweon-dev-osrm-1',
  'qweon-dev-vroom-1',
]);

const { summary } = result;
console.log(
  JSON.stringify(
    {
      fixture: path.relative(root, fixture),
      vehicles: problem.vehicles.length,
      shipments: problem.shipments?.length ?? 0,
      jobs: problem.jobs?.length ?? 0,
      wallMs,
      computingTimesMs: summary.computing_times,
      unassigned: summary.unassigned,
      routes: summary.routes,
      durationS: summary.duration,
      dockerStats: stats.trim().split('\n'),
    },
    null,
    2,
  ),
);
