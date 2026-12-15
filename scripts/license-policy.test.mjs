import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkPackages, evaluateLicense } from './license-policy.mjs';

describe('evaluateLicense', () => {
  const cases = [
    { input: 'MIT', ok: true },
    { input: 'Apache-2.0', ok: true },
    { input: '(MIT OR Apache-2.0)', ok: true },
    { input: 'MIT AND ISC', ok: true },
    { input: 'Apache-2.0 WITH LLVM-exception', ok: true },
    { input: 'BSD License', ok: true },
    { input: 'ISC License (ISCL)', ok: true },
    { input: 'The Unlicense (Unlicense)', ok: true },
    { input: 'AGPL-3.0', ok: false, reason: 'denied' },
    { input: 'AGPL-3.0-or-later', ok: false, reason: 'denied' },
    { input: 'GPL-3.0-only', ok: false, reason: 'denied' },
    { input: 'SSPL-1.0', ok: false, reason: 'denied' },
    { input: '(GPL-2.0 OR MIT)', ok: true },
    { input: 'MIT AND GPL-3.0', ok: false, reason: 'denied' },
    { input: 'LGPL-3.0', ok: false, reason: 'unknown' },
    { input: 'MPL-2.0', ok: false, reason: 'unknown' },
    { input: 'SEE LICENSE IN LICENSE.md', ok: false, reason: 'unknown' },
    { input: 'UNLICENSED', ok: false, reason: 'unknown' },
    { input: '', ok: false, reason: 'missing' },
    { input: undefined, ok: false, reason: 'missing' },
  ];

  for (const { input, ok, reason } of cases) {
    it(`${JSON.stringify(input)} → ${ok ? 'toegestaan' : reason}`, () => {
      // Act
      const verdict = evaluateLicense(input);

      // Assert
      assert.equal(verdict.ok, ok);
      if (!ok) assert.equal(verdict.reason, reason);
    });
  }
});

describe('checkPackages', () => {
  it('meldt alleen afgekeurde pakketten, gesorteerd, en respecteert uitzonderingen', () => {
    // Arrange
    const packages = [
      { ecosystem: 'npm', name: 'zeta', version: '1.0.0', license: 'GPL-3.0' },
      { ecosystem: 'npm', name: 'alpha', version: '2.0.0', license: 'MIT' },
      { ecosystem: 'pypi', name: 'beta', version: '1.0.0', license: null },
      { ecosystem: 'npm', name: 'gamma', version: '1.0.0', license: 'MPL-2.0' },
    ];
    const exceptions = [
      { ecosystem: 'npm', name: 'gamma', version: '1.0.0', reason: 'ongewijzigd gebruikt' },
    ];

    // Act
    const failures = checkPackages(packages, exceptions);

    // Assert
    assert.deepEqual(
      failures.map((failure) => [failure.ecosystem, failure.name, failure.reason]),
      [
        ['npm', 'zeta', 'denied'],
        ['pypi', 'beta', 'missing'],
      ],
    );
  });

  it('een uitzondering geldt alleen voor de exacte versie', () => {
    // Arrange
    const packages = [{ ecosystem: 'npm', name: 'gamma', version: '1.0.1', license: 'MPL-2.0' }];
    const exceptions = [{ ecosystem: 'npm', name: 'gamma', version: '1.0.0', reason: 'x' }];

    // Act
    const failures = checkPackages(packages, exceptions);

    // Assert
    assert.equal(failures.length, 1);
  });
});
