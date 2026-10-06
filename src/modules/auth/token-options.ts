export function tokenLifetime(duration: string): number {
  const match = /^([1-9]\d*)([smhd])$/.exec(duration);
  const factors: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  const seconds = match?.[2]
    ? Number(match[1]) * (factors[match[2]] ?? NaN)
    : NaN;
  if (!Number.isSafeInteger(seconds) || seconds <= 0)
    throw new Error('Invalid JWT_EXPIRES_IN');
  return seconds;
}
