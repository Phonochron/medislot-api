import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import { createTestApp } from '../helpers/create-test-app';

describe('OpenAPI HTTP documentation', () => {
  let app: NestExpressApplication, document: OpenAPIObject;
  beforeAll(async () => {
    app = await createTestApp();
    document = (
      await request(app.getHttpServer()).get('/api/docs-json').expect(200)
    ).body;
  });
  afterAll(async () => {
    await app?.close();
  });
  it('serves Swagger UI and assets locally without credentials', async () => {
    await request(app.getHttpServer()).get('/api/docs/').expect(200);
    for (const prefix of ['/api/docs', '/api/docs/docs']) {
      for (const [name, contentType, marker] of [
        ['swagger-ui-bundle.js', /javascript/, 'SwaggerUIBundle'],
        [
          'swagger-ui-standalone-preset.js',
          /javascript/,
          'SwaggerUIStandalonePreset',
        ],
        ['swagger-ui.css', /text\/css/, '.swagger-ui'],
      ] as const) {
        const asset = await request(app.getHttpServer())
          .get(`${prefix}/${name}`)
          .expect('Content-Type', contentType)
          .expect(200);
        expect(asset.text).toContain(marker);
      }
      await request(app.getHttpServer())
        .get(`${prefix}/favicon-32x32.png`)
        .expect('Content-Type', /image\/png/)
        .expect(200);
    }
    const init = await request(app.getHttpServer())
      .get('/api/docs/swagger-ui-init.js')
      .expect(200);
    expect(init.text).toContain('"persistAuthorization": false');
  });
  it('documents public reads, protected mutations, roles and ownership 404', () => {
    expect(document.paths['/api/v1/doctors']?.get?.security).toEqual([]);
    expect(document.paths['/api/v1/health/ready']?.get?.security).toEqual([]);
    expect(document.security).toEqual([{ bearer: [] }]);
    expect(document.paths['/api/v1/appointments']?.post).toHaveProperty(
      'x-roles',
      ['PATIENT', 'ADMIN'],
    );
    expect(document.paths['/api/v1/patients/me']?.get).toHaveProperty(
      'x-roles',
      ['PATIENT'],
    );
    expect(document.paths['/api/v1/appointments/me/next']?.get).toHaveProperty(
      'x-roles',
      ['PATIENT'],
    );
    expect(document.components?.schemas?.NextAppointment).toMatchObject({
      properties: { appointment: { nullable: true } },
    });
    expect(
      document.paths['/api/v1/appointments/{id}']?.get?.responses['404'],
    ).toMatchObject({ description: 'Missing resource or outside ownership' });
  });
  it('request schemas retain required fields, enums, nullable semantics and pagination', () => {
    const schemas = document.components!.schemas!;
    expect(schemas.RegisterDto).toMatchObject({
      required: expect.arrayContaining(['email', 'password', 'fullName']),
      properties: {
        password: { writeOnly: true, minLength: 12 },
        birthDate: { format: 'date' },
      },
    });
    expect(schemas.CreateAppointmentDto).toMatchObject({
      required: ['scheduleId'],
    });
    expect(schemas.UpdateAppointmentStatusDto).toMatchObject({
      properties: { status: { enum: ['COMPLETED', 'NO_SHOW'] } },
    });
    expect(
      document.paths['/api/v1/doctors']?.get?.responses['200'],
    ).toMatchObject({
      content: {
        'application/json': {
          schema: {
            required: expect.arrayContaining(['meta']),
            properties: { data: { type: 'array' } },
          },
        },
      },
    });
    expect(schemas.DoctorPublic).not.toHaveProperty('properties.passwordHash');
    expect(schemas.DoctorPublic).not.toHaveProperty('properties.licenseNumber');
  });
  it('all generated component references resolve and no private value leaks', () => {
    const visit = (value: unknown): void => {
      if (!value || typeof value !== 'object') return;
      if ('$ref' in value && typeof value.$ref === 'string') {
        const path = value.$ref.replace(/^#\//, '').split('/');
        let target: unknown = document;
        for (const segment of path)
          target =
            target && typeof target === 'object'
              ? (target as Record<string, unknown>)[segment]
              : undefined;
        expect(target).toBeDefined();
      }
      for (const child of Object.values(value)) visit(child);
    };
    visit(document);
    expect(JSON.stringify(document)).not.toContain(process.env.JWT_SECRET);
    expect(JSON.stringify(document)).not.toContain('passwordHash');
  });
});
