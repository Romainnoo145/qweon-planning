// Licentiebeleid voor productie-afhankelijkheden (masterprompt §8).
// Toegestaan: MIT-, BSD-, Apache- en ISC-achtige licenties. Al het andere faalt,
// tenzij het expliciet als uitzondering met reden is vastgelegd.

export const ALLOWED_LICENSES = Object.freeze(
  new Set([
    '0BSD',
    'Apache-2.0',
    'BlueOak-1.0.0',
    'BSD-2-Clause',
    'BSD-3-Clause',
    'CC0-1.0',
    'ISC',
    'MIT',
    'MIT-0',
    'PSF-2.0',
    'Python-2.0',
    'Unlicense',
    'Zlib',
  ]),
);

// Veelvoorkomende niet-SPDX-notaties uit Python-metadata en oude package.json-velden.
const ALIASES = Object.freeze(
  new Map([
    ['apache 2.0', 'Apache-2.0'],
    ['apache license 2.0', 'Apache-2.0'],
    ['apache license, version 2.0', 'Apache-2.0'],
    ['apache software license', 'Apache-2.0'],
    ['apache-2', 'Apache-2.0'],
    ['apache2', 'Apache-2.0'],
    ['bsd', 'BSD-3-Clause'],
    ['bsd license', 'BSD-3-Clause'],
    ['bsd-3', 'BSD-3-Clause'],
    ['3-clause bsd license', 'BSD-3-Clause'],
    ['isc license', 'ISC'],
    ['isc license (iscl)', 'ISC'],
    ['the unlicense', 'Unlicense'],
    ['the unlicense (unlicense)', 'Unlicense'],
    ['mit license', 'MIT'],
    ['the mit license', 'MIT'],
    ['python software foundation license', 'PSF-2.0'],
  ]),
);

const DENIED_PATTERN = /(^|[^L])GPL|AGPL|SSPL|BUSL|Commons[- ]Clause|CC-BY-NC|Elastic-License/i;

/**
 * Normaliseert één licentie-identificatie naar SPDX (voor zover bekend).
 * @param {string} raw
 * @returns {string}
 */
export function normalizeLicenseId(raw) {
  const trimmed = unwrap(raw.trim());
  return ALIASES.get(trimmed.toLowerCase()) ?? trimmed;
}

/**
 * Verwijdert alleen haakjes die de héle tekst omsluiten, zodat "ISC License (ISCL)" heel blijft.
 * @param {string} text
 * @returns {string}
 */
function unwrap(text) {
  let value = text.trim();
  while (value.startsWith('(') && value.endsWith(')')) {
    let depth = 0;
    let wrapsWhole = true;
    for (let index = 0; index < value.length; index += 1) {
      if (value[index] === '(') depth += 1;
      if (value[index] === ')') depth -= 1;
      if (depth === 0 && index < value.length - 1) {
        wrapsWhole = false;
        break;
      }
    }
    if (!wrapsWhole) break;
    value = value.slice(1, -1).trim();
  }
  return value;
}

/**
 * Beoordeelt een SPDX-expressie (met AND/OR/WITH, zonder geneste haakjes-logica
 * voorbij één niveau). OR: één toegestane optie volstaat. AND: alle delen moeten mogen.
 * @param {string | undefined | null} expression
 * @returns {{ ok: true, license: string } | { ok: false, reason: 'missing' | 'denied' | 'unknown', license: string }}
 */
export function evaluateLicense(expression) {
  if (typeof expression !== 'string' || expression.trim() === '') {
    return { ok: false, reason: 'missing', license: '' };
  }
  const license = expression.trim();
  if (DENIED_PATTERN.test(license) && !/\bOR\b/i.test(license)) {
    return { ok: false, reason: 'denied', license };
  }
  const orOptions = unwrap(license).split(/\s+OR\s+/i);
  for (const option of orOptions) {
    const parts = unwrap(option)
      .split(/\s+AND\s+/i)
      .map((part) => normalizeLicenseId(part.split(/\s+WITH\s+/i)[0] ?? ''));
    if (parts.length > 0 && parts.every((part) => ALLOWED_LICENSES.has(part))) {
      return { ok: true, license };
    }
  }
  return { ok: false, reason: DENIED_PATTERN.test(license) ? 'denied' : 'unknown', license };
}

/**
 * Past het beleid toe op een lijst pakketten en vastgelegde uitzonderingen.
 * @param {Array<{ ecosystem: string, name: string, version: string, license?: string | null }>} packages
 * @param {Array<{ ecosystem: string, name: string, version: string, reason: string }>} exceptions
 */
export function checkPackages(packages, exceptions) {
  const excepted = new Set(
    exceptions.map((entry) => `${entry.ecosystem}:${entry.name}@${entry.version}`),
  );
  const failures = [];
  for (const pkg of packages) {
    const verdict = evaluateLicense(pkg.license);
    if (verdict.ok || excepted.has(`${pkg.ecosystem}:${pkg.name}@${pkg.version}`)) {
      continue;
    }
    failures.push({ ...pkg, reason: verdict.reason });
  }
  return failures.sort((a, b) =>
    `${a.ecosystem}:${a.name}@${a.version}`.localeCompare(`${b.ecosystem}:${b.name}@${b.version}`),
  );
}
