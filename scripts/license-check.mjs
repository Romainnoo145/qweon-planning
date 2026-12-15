#!/usr/bin/env node
// Controleert de licenties van alle productie-afhankelijkheden (npm-workspaces, de chauffeursapp
// en de API).
// Faalt op AGPL/GPL/SSPL, onbekende en ontbrekende licenties, behalve vastgelegde uitzonderingen.
//   node scripts/license-check.mjs [--json]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkPackages } from './license-policy.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exceptionsFile = path.join(root, 'scripts', 'license-exceptions.json');
const apiPython = path.join(root, 'apps', 'api', '.venv', 'bin', 'python');
const apiRequirements = path.join(root, 'apps', 'api', 'requirements.txt');

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function licenseFromPackageJson(manifest) {
  if (typeof manifest.license === 'string') return manifest.license;
  if (manifest.license && typeof manifest.license.type === 'string') return manifest.license.type;
  if (Array.isArray(manifest.licenses)) {
    const ids = manifest.licenses.map((entry) => entry?.type ?? entry).filter(Boolean);
    return ids.length > 0 ? `(${ids.join(' OR ')})` : null;
  }
  return null;
}

// Lockfiles met productiecode. De chauffeursapp (React Native) heeft een eigen lockfile: gedeeld
// hoisten met de web-app botst op de React-versie die Expo vastzet.
const npmProjects = ['.', 'apps/driver'];

// Productie-closure uit iedere package-lock.json: alle pakketten zonder dev-vlag.
function npmPackages() {
  const seen = new Map();
  for (const project of npmProjects) {
    const projectRoot = path.join(root, project);
    const lockFile = path.join(projectRoot, 'package-lock.json');
    if (!existsSync(lockFile)) {
      throw new Error(`Lockfile ontbreekt: ${path.relative(root, lockFile)}`);
    }
    const lock = readJson(lockFile);
    for (const [location, entry] of Object.entries(lock.packages ?? {})) {
      if (!location.includes('node_modules/') || entry.dev || entry.link) continue;
      const name = entry.name ?? location.slice(location.lastIndexOf('node_modules/') + 13);
      const version = entry.version ?? '';
      const key = `${name}@${version}`;
      if (seen.has(key)) continue;
      let license = entry.license ?? null;
      const manifestPath = path.join(projectRoot, location, 'package.json');
      if (!license && existsSync(manifestPath)) {
        license = licenseFromPackageJson(readJson(manifestPath));
      }
      seen.set(key, { ecosystem: 'npm', name, version, license });
    }
  }
  return [...seen.values()];
}

// Productie-closure van de API: requirements.txt plus transitieve afhankelijkheden,
// met licentie uit de geïnstalleerde metadata (License-Expression, License of classifiers).
const PYTHON_PROBE = String.raw`
import json, re, sys
from importlib import metadata

try:
    from packaging.requirements import Requirement
except ImportError:  # pip levert packaging altijd mee
    from pip._vendor.packaging.requirements import Requirement

def norm(name):
    return re.sub(r"[-_.]+", "-", name).lower()

def roots(path):
    out = []
    for line in open(path, encoding="utf-8"):
        line = line.split("#", 1)[0].strip()
        if not line or line.startswith("-"):
            continue
        req = Requirement(line)
        out.append((norm(req.name), frozenset(req.extras)))
    return out

def applies(req, extras):
    # Alleen afhankelijkheden die op dit platform gelden en bij de gevraagde extras horen.
    if req.marker is None:
        return True
    return any(req.marker.evaluate({"extra": extra}) for extra in ("", *extras))

def license_of(dist):
    md = dist.metadata
    expr = md.get("License-Expression")
    if expr:
        return expr.strip()
    classifiers = [c.split("::")[-1].strip() for c in md.get_all("Classifier") or [] if c.startswith("License ::")]
    classifiers = [c for c in classifiers if c not in ("OSI Approved",)]
    if classifiers:
        return " OR ".join(sorted(set(classifiers)))
    raw = (md.get("License") or "").strip()
    if raw and "\n" not in raw and len(raw) < 80:
        return raw
    return None

dists = {norm(d.metadata["Name"]): d for d in metadata.distributions()}
queue, seen = roots(sys.argv[1]), set()
while queue:
    name, extras = queue.pop()
    if (name, extras) in seen or name not in dists:
        continue
    seen.add((name, extras))
    for raw in dists[name].requires or []:
        req = Requirement(raw)
        if applies(req, extras):
            queue.append((norm(req.name), frozenset(req.extras)))
missing = [n for n, _ in roots(sys.argv[1]) if n not in dists]
seen = {name for name, _ in seen}
out = [{"ecosystem": "pypi", "name": n, "version": dists[n].version, "license": license_of(dists[n])} for n in sorted(seen)]
print(json.dumps({"packages": out, "missing": missing}))
`;

function pythonPackages() {
  if (!existsSync(apiPython)) {
    throw new Error('API-omgeving ontbreekt. Draai eerst: npm run api:setup');
  }
  const output = execFileSync(apiPython, ['-c', PYTHON_PROBE, apiRequirements], {
    encoding: 'utf8',
  });
  const result = JSON.parse(output);
  if (result.missing.length > 0) {
    throw new Error(`Niet geïnstalleerd in apps/api/.venv: ${result.missing.join(', ')}`);
  }
  return result.packages;
}

const exceptions = existsSync(exceptionsFile) ? readJson(exceptionsFile) : [];
const packages = [...npmPackages(), ...pythonPackages()];
const failures = checkPackages(packages, exceptions);

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify({ checked: packages.length, failures }, null, 2)}\n`);
} else {
  const counts = packages.reduce(
    (acc, pkg) => ({ ...acc, [pkg.ecosystem]: (acc[pkg.ecosystem] ?? 0) + 1 }),
    {},
  );
  console.log(
    `Licenties gecontroleerd: ${Object.entries(counts)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ')}`,
  );
  for (const failure of failures) {
    console.log(
      `  ✗ ${failure.ecosystem}:${failure.name}@${failure.version} — ${failure.reason} (${failure.license || 'geen licentie'})`,
    );
  }
  console.log(
    failures.length === 0 ? 'OK: geen afgekeurde licenties.' : `${failures.length} afgekeurd.`,
  );
}
process.exitCode = failures.length === 0 ? 0 : 1;
