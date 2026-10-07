export function demoHttp(
  base,
  steps,
  onStep = (step, count) =>
    console.log(`${count}. ${step.name}: HTTP ${step.status}`),
) {
  return async ({
    name,
    method = 'GET',
    path,
    route = path,
    body,
    token,
    expected = 200,
  }) => {
    const response = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== expected)
      throw new Error(
        `Demo step ${name} expected HTTP ${expected}, got ${response.status}`,
      );
    const json = await response.json();
    if (json.success !== expected < 400)
      throw new Error(`Demo step ${name} has an invalid response envelope`);
    const step = { name, method, route, status: response.status, passed: true };
    steps.push(step);
    onStep(step, steps.length);
    return json;
  };
}
