import { describe, expect, it } from 'vitest';

import { cn } from '@/lib/utils';

describe('cn', () => {
  it('laat de laatste botsende klasse winnen, ook voor Qweon-tokens', () => {
    expect(cn('rounded-qw px-4', 'rounded-full px-2')).toBe('rounded-full px-2');
    expect(cn('text-[13px] text-qw-forest', 'text-qw-danger')).toBe('text-[13px] text-qw-danger');
  });

  it('houdt een Qweon-tekstgrootte en een tekstkleur naast elkaar', () => {
    expect(cn('text-qw-body text-qw-forest', 'text-qw-danger')).toBe('text-qw-body text-qw-danger');
    expect(cn('text-qw-meta text-qw-secondary', 'text-qw-small')).toBe(
      'text-qw-secondary text-qw-small',
    );
  });

  it('kent de kaartradius als radius', () => {
    expect(cn('rounded-qw-card', 'rounded-qw')).toBe('rounded-qw');
  });

  it('kent de zweefschaduwen als schaduw', () => {
    expect(cn('shadow-qw-pop', 'shadow-qw-float')).toBe('shadow-qw-float');
  });
});
