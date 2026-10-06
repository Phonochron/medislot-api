import { tokenLifetime } from '../modules/auth/token-options';

export interface Environment {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  DATABASE_URL: string;
  REDIS_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  CORS_ORIGINS: string[];
  LOG_LEVEL: 'error' | 'warn' | 'info' | 'debug';
}

export function validateEnvironment(
  input: Record<string, unknown>,
): Environment {
  const errors: string[] = [];
  const required = (key: string): string => {
    const value = input[key];
    if (typeof value !== 'string' || !value.trim()) {
      errors.push(`${key} is required`);
      return '';
    }
    return value;
  };
  const url = (key: string, protocols: string[]): string => {
    const value = required(key);
    try {
      if (!protocols.includes(new URL(value).protocol)) throw new Error();
    } catch {
      errors.push(`${key} has an invalid protocol or URL`);
    }
    return value;
  };
  const nodeEnv = input.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(String(nodeEnv))) {
    errors.push('NODE_ENV must be development, test or production');
  }
  const port = Number(input.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    errors.push('PORT must be 1..65535');
  const databaseUrl = url('DATABASE_URL', ['postgres:', 'postgresql:']);
  const redisUrl = url('REDIS_URL', ['redis:', 'rediss:']);
  const secret = required('JWT_SECRET');
  if (secret.length < 32 || secret.startsWith('replace-'))
    errors.push(
      'JWT_SECRET must be a non-placeholder secret of at least 32 characters',
    );
  const expiry = String(input.JWT_EXPIRES_IN ?? '15m');
  try {
    tokenLifetime(expiry);
  } catch {
    errors.push('JWT_EXPIRES_IN must be a positive duration such as 15m');
  }
  const origins = required('CORS_ORIGINS')
    .split(',')
    .map((value) => value.trim());
  for (const origin of origins) {
    try {
      const parsed = new URL(origin);
      if (
        !['http:', 'https:'].includes(parsed.protocol) ||
        parsed.origin !== origin
      )
        throw new Error();
    } catch {
      errors.push(
        'CORS_ORIGINS must contain explicit HTTP origins without paths',
      );
    }
  }
  const logLevel = String(input.LOG_LEVEL ?? 'info');
  if (!['error', 'warn', 'info', 'debug'].includes(logLevel))
    errors.push('LOG_LEVEL is invalid');
  if (errors.length)
    throw new Error(`Invalid environment: ${errors.join('; ')}`);
  return {
    NODE_ENV: nodeEnv as Environment['NODE_ENV'],
    PORT: port,
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    JWT_SECRET: secret,
    JWT_EXPIRES_IN: expiry,
    CORS_ORIGINS: origins,
    LOG_LEVEL: logLevel as Environment['LOG_LEVEL'],
  };
}
