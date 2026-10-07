export function configuration(env = process.env) {
  const url = (key, protocols) => {
    try {
      const value = env[key];
      if (!protocols.includes(new URL(value).protocol)) throw new Error();
      return value;
    } catch {
      throw new Error(`Invalid ${key}`);
    }
  };
  const namespace = env.NOTIFICATION_NAMESPACE ?? 'medislot.notifications';
  if (!/^[a-z][a-z0-9.-]{0,80}$/.test(namespace))
    throw new Error('Invalid NOTIFICATION_NAMESPACE');
  if ((env.NOTIFICATION_PROVIDER ?? 'demo') !== 'demo')
    throw new Error('Only demo provider is implemented');
  return {
    databaseUrl: url('DATABASE_URL', ['postgres:', 'postgresql:']),
    rabbitUrl: url('RABBITMQ_URL', ['amqp:', 'amqps:']),
    queue: namespace,
    deadQueue: `${namespace}.dead`,
    maxAttempts: 5,
    leaseMs: 30000,
    pollMs: 1000,
  };
}
