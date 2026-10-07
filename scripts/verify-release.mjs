import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const manifest = await json('package.json');
const version = manifest.version;
assert.match(version, /^\d+\.\d+\.\d+$/);
for (const root of ['', 'services/notification-service/']) {
  const packageJson = await json(`${root}package.json`);
  const lock = await json(`${root}package-lock.json`);
  assert.equal(
    packageJson.version,
    version,
    `Package version mismatch: ${root}`,
  );
  assert.equal(packageJson.private, true, 'Portfolio packages remain private');
  assert.equal(lock.version, version, `Lockfile version mismatch: ${root}`);
  assert.equal(
    lock.packages[''].version,
    version,
    `Lock root version mismatch: ${root}`,
  );
  assert.deepEqual(
    lock.packages[''].dependencies,
    packageJson.dependencies,
    `Dependency lock mismatch: ${root}`,
  );
  assert.deepEqual(
    lock.packages[''].devDependencies,
    packageJson.devDependencies,
    `Development dependency lock mismatch: ${root}`,
  );
}
const openapi = await readFile('src/config/configure-openapi.ts', 'utf8');
assert.ok(
  openapi.includes(`.setVersion('${version}')`),
  'OpenAPI version mismatch',
);
assert.ok(
  (await readFile('CHANGELOG.md', 'utf8')).includes(`## ${version}`),
  'Changelog version missing',
);
for (const path of [
  `docs/releases/v${version}.md`,
  'docs/releases/VERIFICATION.md',
  'PORTFOLIO.md',
  'docs/demo/BACKEND_DEMO.md',
])
  assert.ok(
    (await readFile(path, 'utf8')).trim().length,
    `Empty release document: ${path}`,
  );
const sample = await json('docs/demo/sample-result.json');
assert.equal(sample.result, 'passed');
assert.equal(sample.steps.length, 22);
assert.ok(
  !/accessToken|passwordHash|JWT_SECRET|DATABASE_URL|@example|Bearer /.test(
    JSON.stringify(sample),
  ),
  'Private data in demo sample',
);
assert.ok(
  (await readFile('.gitignore', 'utf8')).includes('.demo-output/'),
  'Private demo output must be ignored',
);
console.log(
  `Release metadata consistent: v${version}; backend, notification package, lockfiles, Swagger and documents. Publication/CI status is verified separately.`,
);
