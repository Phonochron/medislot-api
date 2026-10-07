export function demoConfiguration(env = process.env) {
  if (env.NODE_ENV === 'production')
    throw new Error('Backend demo refuses production mode');
  const source = env.DEMO_DATABASE_URL ?? env.TEST_DATABASE_URL;
  try {
    const parsed = new URL(source);
    if (
      !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
      !/^medislot(?:_[a-z0-9]+)*_test$/.test(parsed.pathname.slice(1))
    )
      throw new Error();
  } catch {
    throw new Error(
      'DEMO_DATABASE_URL must be an owner URL targeting a dedicated medislot*_test database',
    );
  }
  if (
    env.DEMO_INTERACTIVE !== undefined &&
    !['true', 'false'].includes(env.DEMO_INTERACTIVE)
  )
    throw new Error('DEMO_INTERACTIVE must be true or false');
  const rabbitUrl = env.DEMO_RABBITMQ_URL;
  if (rabbitUrl) {
    try {
      if (!['amqp:', 'amqps:'].includes(new URL(rabbitUrl).protocol))
        throw new Error();
    } catch {
      throw new Error('Invalid DEMO_RABBITMQ_URL');
    }
  }
  return { source, interactive: env.DEMO_INTERACTIVE === 'true', rabbitUrl };
}
