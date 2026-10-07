import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { responseSchemas } from '../common/openapi/response-schemas';
import { configureSwaggerAssets } from './swagger-ui-assets';

export function configureOpenApi(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('MediSlot API')
    .setVersion('1.0.0')
    .setDescription(
      'Synthetic healthcare appointment portfolio API. UTC [start,end) slots. PostgreSQL is the source of truth. Public metadata may be stale by its cache TTL. No payment service. Private resource ownership failures return 404; role failures return 403. Error catalogue: docs/api/errors.md.',
    )
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'bearer',
    )
    .addSecurityRequirements('bearer')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  document.components ??= {};
  document.components.schemas = {
    ...document.components.schemas,
    ...responseSchemas,
  };
  for (const path of Object.values(document.paths)) {
    for (const operation of Object.values(path)) {
      if (
        !operation ||
        typeof operation !== 'object' ||
        !('operationId' in operation)
      )
        continue;
      if (operation['x-public']) operation.security = [];
      const roles = operation['x-roles'];
      if (Array.isArray(roles))
        operation.description = `${operation.description ?? ''}\nAllowed roles: ${roles.join(', ')}. Ownership rules still apply.`;
    }
    for (const operation of Object.values(path)) {
      if (
        !operation ||
        typeof operation !== 'object' ||
        !('parameters' in operation)
      )
        continue;
      for (const parameter of operation.parameters ?? []) {
        if ('in' in parameter && parameter.in === 'path')
          parameter.schema = { type: 'string', format: 'uuid' };
      }
    }
  }
  configureSwaggerAssets(app);
  SwaggerModule.setup('api/docs', app, document, {
    raw: ['json'],
    jsonDocumentUrl: 'api/docs-json',
    customSiteTitle: 'MediSlot API',
    swaggerOptions: {
      persistAuthorization: false,
      validatorUrl: null,
      showExtensions: true,
    },
  });
}
