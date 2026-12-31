import { expect, it } from 'vitest';
import { isNewer } from './check-version.mjs';

it('accepts only a higher version', () => {
  expect(isNewer('1.3.0', '1.2.0')).toBe(true);
  expect(isNewer('1.10.0', '1.9.0')).toBe(true);
  expect(isNewer('2.0.0', '1.9.0')).toBe(true);
  for (const same of ['1.2.0', '1.2.5', '1.1.0', '0.9.0']) expect(isNewer(same, '1.2.0')).toBe(false);
});
