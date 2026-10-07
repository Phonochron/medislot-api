import type { INestApplication } from '@nestjs/common';
import { StreamableFile } from '@nestjs/common';
import { readFileSync } from 'node:fs';

/** Explicit file references let serverless tracing retain Swagger's browser assets. */
export function configureSwaggerAssets(app: INestApplication): void {
  const assets = [
    {
      name: 'swagger-ui.css',
      type: 'text/css',
      content: readFileSync(require.resolve('swagger-ui-dist/swagger-ui.css')),
    },
    {
      name: 'swagger-ui-bundle.js',
      type: 'application/javascript',
      content: readFileSync(
        require.resolve('swagger-ui-dist/swagger-ui-bundle.js'),
      ),
    },
    {
      name: 'swagger-ui-standalone-preset.js',
      type: 'application/javascript',
      content: readFileSync(
        require.resolve('swagger-ui-dist/swagger-ui-standalone-preset.js'),
      ),
    },
    {
      name: 'favicon-16x16.png',
      type: 'image/png',
      content: readFileSync(
        require.resolve('swagger-ui-dist/favicon-16x16.png'),
      ),
    },
    {
      name: 'favicon-32x32.png',
      type: 'image/png',
      content: readFileSync(
        require.resolve('swagger-ui-dist/favicon-32x32.png'),
      ),
    },
  ];
  const adapter = app.getHttpAdapter();
  for (const asset of assets) {
    // Nest's generated HTML uses a second /docs segment when opened with /.
    for (const prefix of ['/api/docs', '/api/docs/docs']) {
      adapter.get(`${prefix}/${asset.name}`, (_request, response) => {
        adapter.reply(
          response,
          new StreamableFile(asset.content, { type: asset.type }),
          200,
        );
      });
    }
  }
}
