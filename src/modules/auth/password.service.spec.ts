import { describe, expect, it } from '@jest/globals';
import { PasswordService } from './password.service';
import { tokenLifetime } from './token-options';
describe('Password and token policy', () => {
  const service = new PasswordService();
  it('does not accept bcrypt truncation or nonexistent credentials', async () => {
    const password = 'a'.repeat(72);
    const hash = await service.hash(password);
    expect(await service.verify(`${password}extra`, hash)).toBe(false);
    expect(await service.verify('unknown-password')).toBe(false);
  });
  it('parses durations and rejects unsafe values', () => {
    expect(tokenLifetime('15m')).toBe(900);
    expect(tokenLifetime('1d')).toBe(86400);
    for (const value of ['0s', '1y', 'Infinity', '999999999999999999d'])
      expect(() => tokenLifetime(value)).toThrow();
  });
});
