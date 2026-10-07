export function hostedSetupConfiguration(env) {
  if (env.ALLOW_HOSTED_DEMO_SETUP !== 'true')
    throw new Error('ALLOW_HOSTED_DEMO_SETUP=true is required');
  let owner;
  try {
    owner = new URL(env.MIGRATION_DATABASE_URL);
  } catch {
    throw new Error('Valid MIGRATION_DATABASE_URL required');
  }
  if (
    !['postgres:', 'postgresql:'].includes(owner.protocol) ||
    !/^\/medislot_demo(?:_[a-f0-9]{32}_test)?$/.test(owner.pathname)
  )
    throw new Error('Setup only supports the dedicated medislot_demo database');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(owner.hostname);
  if (
    !local &&
    (!owner.hostname.endsWith('.neon.tech') ||
      owner.hostname.includes('-pooler.') ||
      !['require', 'verify-ca', 'verify-full'].includes(
        owner.searchParams.get('sslmode'),
      ))
  )
    throw new Error('Cloud setup requires a direct Neon connection with TLS');
  const role = env.DB_RUNTIME_ROLE;
  const password = env.DB_RUNTIME_PASSWORD;
  if (
    !/^[a-z][a-z0-9_]{0,62}$/.test(role ?? '') ||
    !/^[A-Za-z0-9_-]{24,}$/.test(password ?? '') ||
    password.startsWith('replace-') ||
    role === decodeURIComponent(owner.username)
  )
    throw new Error(
      'A distinct runtime role and random URL-safe password required',
    );
  if (
    !/^[^\s@]+@[^\s@]+\.invalid$/.test(env.BOOTSTRAP_ADMIN_EMAIL ?? '') ||
    (env.BOOTSTRAP_ADMIN_PASSWORD ?? '').length < 12 ||
    Buffer.byteLength(env.BOOTSTRAP_ADMIN_PASSWORD ?? '', 'utf8') > 72
  )
    throw new Error(
      'Synthetic .invalid admin email and private password required',
    );
  const runtime = new URL(owner);
  runtime.username = role;
  runtime.password = password;
  return { ownerUrl: owner.toString(), runtimeUrl: runtime.toString() };
}

export function deploymentOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Valid DEMO_BASE_URL required');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    !(url.protocol === 'https:' || (local && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error(
      'DEMO_BASE_URL must be an HTTPS origin; HTTP only for loopback',
    );
  return url.origin;
}

export function deploymentVerificationOptions(env) {
  const flag = env.DEMO_REQUIRE_REDIS ?? 'true';
  const timeoutMs = Number(env.DEMO_TIMEOUT_MS ?? 10000);
  if (!['true', 'false'].includes(flag))
    throw new Error('DEMO_REQUIRE_REDIS must be true or false');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000)
    throw new Error('DEMO_TIMEOUT_MS must be 1000..120000');
  return { requireRedis: flag === 'true', timeoutMs };
}
