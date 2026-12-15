#!/usr/bin/env node
// Bereidt een OSRM-dataset (MLD, auto-profiel) voor in data/osrm/ (buiten Git).
//
// Gebruik:
//   npm run dev:routing:prepare                      # standaard: europe/netherlands/utrecht
//   npm run dev:routing:prepare -- europe/netherlands  # heel Nederland (enkele GB's RAM)
//   npm run dev:routing:prepare -- --force           # alles opnieuw, ook als outputs actueel zijn
//
// Stappen: Geofabrik-extract downloaden + md5 controleren, daarna osrm-extract -p /opt/car.lua,
// osrm-partition en osrm-customize in het vastgepinde OSRM-image uit deployment/dev/compose.yaml.
// Idempotent: een download wordt overgeslagen als de lokale md5 al gelijk is aan die van Geofabrik,
// en een OSRM-stap wordt overgeslagen als zijn output nieuwer is dan zijn input.
//
// Laptop: Utrecht (klein, ~1 min). Productie: heel Nederland plus grensregio's (België,
// Nordrhein-Westfalen, Niedersachsen). Geofabrik levert die combinatie niet als één extract; op de
// buildserver worden ze met osmium-tool samengevoegd tot één .osm.pbf, die daarna dezelfde
// OSRM-stappen doorloopt (dataset-naam via OSRM_DATASET in compose). Dat samenvoegen zit niet in
// dit script.
//
// Docker: `docker --config $DOCKER_CONFIG` (standaard /tmp/qweon-docker-public, zoals scripts/fleetbase*.mjs).
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data', 'osrm');
const composeFile = path.join(root, 'deployment', 'dev', 'compose.yaml');
const geofabrik = 'https://download.geofabrik.de';

const args = process.argv.slice(2);
const force = args.includes('--force');
const region = args.find((arg) => !arg.startsWith('--')) ?? 'europe/netherlands/utrecht';
if (!/^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(region)) {
  throw new Error(`Ongeldige Geofabrik-regio: ${region}`);
}
const name = region.split('/').at(-1);
const pbf = path.join(dataDir, `${name}.osm.pbf`);
const sourceFile = path.join(dataDir, `${name}.source.json`);
const osrmBase = `/data/${name}.osrm`;

async function osrmImage() {
  const compose = await readFile(composeFile, 'utf8');
  const match = compose.match(
    /image:\s*(ghcr\.io\/project-osrm\/osrm-backend@sha256:[0-9a-f]{64})/,
  );
  if (!match) throw new Error(`Geen vastgepind OSRM-image gevonden in ${composeFile}`);
  return match[1];
}

function run(command, commandArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code, signal) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} ${commandArgs[0]} stopte met ${signal ?? code}`)),
    );
  });
}

async function md5File(file) {
  const hash = createHash('md5');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

function mtime(file) {
  return existsSync(file) ? statSync(file).mtimeMs : 0;
}

// Geofabrik stuurt *-latest door naar een gedateerd bestand (bijv. utrecht-260923.osm.pbf).
// Door de md5 van dát bestand op te halen, kunnen pbf en md5 nooit uit verschillende runs komen.
async function resolveLatest() {
  const latest = `${geofabrik}/${region}-latest.osm.pbf`;
  const response = await fetch(latest, { method: 'HEAD', redirect: 'manual' });
  const location = response.headers.get('location');
  if (response.status >= 300 && response.status < 400 && location) {
    return new URL(location, latest).href;
  }
  if (!response.ok) throw new Error(`Geofabrik gaf ${response.status} voor ${latest}`);
  return latest;
}

async function download() {
  let url;
  let expected;
  try {
    url = await resolveLatest();
    const md5Response = await fetch(`${url}.md5`);
    if (!md5Response.ok) throw new Error(`md5 gaf ${md5Response.status}`);
    expected = (await md5Response.text()).trim().split(/\s+/)[0];
    if (!/^[0-9a-f]{32}$/.test(expected)) throw new Error('md5-bestand onleesbaar');
  } catch (error) {
    if (!existsSync(pbf) || !existsSync(sourceFile)) throw error;
    console.warn(`Geofabrik onbereikbaar (${error.message}); bestaand extract wordt gebruikt.`);
    const source = JSON.parse(await readFile(sourceFile, 'utf8'));
    if ((await md5File(pbf)) !== source.md5) {
      throw new Error(`md5 van ${pbf} klopt niet meer`, { cause: error });
    }
    return source;
  }

  if (!force && existsSync(pbf) && (await md5File(pbf)) === expected) {
    console.log(`Download overgeslagen: ${path.basename(pbf)} is al ${path.basename(url)}`);
  } else {
    console.log(`Downloaden: ${url}`);
    const response = await fetch(url);
    if (!response.ok || !response.body) throw new Error(`Download gaf ${response.status}`);
    const part = `${pbf}.part`;
    const hash = createHash('md5');
    const body = Readable.fromWeb(response.body);
    body.on('data', (chunk) => hash.update(chunk));
    await pipeline(body, createWriteStream(part));
    const actual = hash.digest('hex');
    if (actual !== expected) {
      await rm(part, { force: true });
      throw new Error(`md5 klopt niet: verwacht ${expected}, gekregen ${actual}`);
    }
    await rename(part, pbf);
    console.log(`md5 gecontroleerd: ${actual}`);
  }

  const dated = path.basename(url).match(/-(\d{2})(\d{2})(\d{2})\.osm\.pbf$/);
  const source = {
    region,
    url,
    md5: expected,
    extractDate: dated ? `20${dated[1]}-${dated[2]}-${dated[3]}` : null,
  };
  await writeFile(sourceFile, `${JSON.stringify(source, null, 2)}\n`);
  return source;
}

async function main() {
  mkdirSync(dataDir, { recursive: true });
  const source = await download();
  const image = await osrmImage();
  const docker = ['--config', process.env.DOCKER_CONFIG || '/tmp/qweon-docker-public'];
  const user = `${process.getuid()}:${process.getgid()}`;
  const osrm = (tool, toolArgs) =>
    run('docker', [
      ...docker,
      'run',
      '--rm',
      ...(process.env.OSRM_PREPARE_MEMORY ? ['--memory', process.env.OSRM_PREPARE_MEMORY] : []),
      ...(process.env.OSRM_PREPARE_CPUS ? ['--cpus', process.env.OSRM_PREPARE_CPUS] : []),
      '--user',
      user,
      '--volume',
      `${dataDir}:/data`,
      image,
      tool,
      ...toolArgs,
      ...(process.env.OSRM_PREPARE_THREADS ? ['--threads', process.env.OSRM_PREPARE_THREADS] : []),
    ]);

  const output = (suffix) => path.join(dataDir, `${name}.osrm${suffix}`);
  // Markeerbestanden: osrm-partition herschrijft o.a. .ebg, dus die telt niet als extract-output.
  const steps = [
    ['osrm-extract', ['-p', '/opt/car.lua', `/data/${name}.osm.pbf`], pbf, output('.geometry')],
    ['osrm-partition', [osrmBase], output('.geometry'), output('.cells')],
    ['osrm-customize', [osrmBase], output('.cells'), output('.mldgr')],
  ];
  for (const [tool, toolArgs, input, result] of steps) {
    if (!force && mtime(result) > mtime(input)) {
      console.log(`${tool} overgeslagen: ${path.basename(result)} is actueel`);
      continue;
    }
    console.log(`${tool} …`);
    await osrm(tool, toolArgs);
    if (!existsSync(result)) throw new Error(`${tool} maakte ${path.basename(result)} niet aan`);
  }

  console.log(
    `Klaar: data/osrm/${name}.osrm (extract ${source.extractDate ?? 'onbekend'}). ` +
      `Start met OSRM_DATASET=${name} npm run dev:routing (Utrecht is de standaard).`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
