import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger';

export const schemaRef = (name: string) => ({
  $ref: `#/components/schemas/${name}`,
});

export function ApiEndpoint(
  summary: string,
  model: string,
  options: { status?: number; paginated?: boolean; description?: string } = {},
) {
  const data: SchemaObject | ReturnType<typeof schemaRef> = options.paginated
    ? { type: 'array', items: schemaRef(model) }
    : schemaRef(model);
  const status = options.status ?? 200;
  const schema: SchemaObject = {
    type: 'object',
    required: [
      'success',
      'data',
      'message',
      ...(options.paginated ? ['meta'] : []),
    ],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data,
      message: { type: 'string', example: 'Request successful' },
      ...(options.paginated ? { meta: schemaRef('PaginationMeta') } : {}),
    },
  };
  return applyDecorators(
    ApiOperation({ summary, description: options.description }),
    ApiResponse({
      status,
      description:
        status === 204 ? 'Deleted; no response body' : 'Request successful',
      ...(status === 204 ? {} : { schema }),
    }),
    ...[400, 401, 403, 404, 409, 413, 429, 500, 503].map((status) =>
      ApiResponse({
        status,
        description: errorDescription[status],
        schema: schemaRef('ErrorResponse'),
      }),
    ),
  );
}
const errorDescription: Record<number, string> = {
  400: 'Invalid DTO, UUID or time range',
  401: 'Missing/invalid/expired token or inactive account',
  403: 'Role not allowed',
  404: 'Missing resource or outside ownership',
  409: 'Constraint, state or time conflict',
  413: 'Request body exceeds 32 KiB',
  429: 'Rate limit exceeded',
  500: 'Unexpected error; internal detail hidden',
  503: 'Database unavailable or bounded transaction retries exhausted',
};
