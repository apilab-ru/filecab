import { ApiErrorCode } from '@filecab/contracts';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, type Request, type Response, type NextFunction } from 'express';
import { AppModule, type CatalogModuleOptions } from '../app.module';
import type { CatalogMatchOptions } from '../catalog-match/catalog-match-options';
import type { CatalogRefreshOptions } from '../catalog-refresh/catalog-refresh-options';
import type { ListSyncOptions } from '../list-sync/list-sync-options';
import type { ApiEnvironment } from '../config/environment';
import { COOKIE_NAMES } from '../auth/credentials';
import type { GoogleIdentityProvider } from '../auth/google';
import type { DatabaseReadiness } from '../health/readiness';
import { ApiException, ApiExceptionFilter, isUnsafe, sendApiError } from './api-error';
import { observeRequest, type RequestDiagnostic } from '../instrumentation/request-timing';
import { StrictValidationPipe } from './validation';
import { publicRouteMiddleware } from './public-rate-limit';

/** Backup files can be up to 10 MiB. Other JSON bodies keep the 1 MiB limit. */
const BACKUP_BODY_LIMIT = 10 * 1024 * 1024;

/** A CSV import request carries a file of up to 10 MiB in JSON. */
const IMPORT_BODY_LIMIT = 11 * 1024 * 1024;

/** The production Swagger page sends its requests from the API origin. */
const PRODUCTION_SWAGGER_ORIGIN = 'https://filecab-api.apilab.ru';

/** Supplies controlled test dependencies without changing production routing. */
export interface ApiOptions {
  readiness?: DatabaseReadiness;
  google?: GoogleIdentityProvider;
  diagnostic?: (record: RequestDiagnostic) => void;
  listSync?: ListSyncOptions;
  catalogMatch?: CatalogMatchOptions;
  catalogRefresh?: CatalogRefreshOptions;
  catalogModules?: CatalogModuleOptions;
}

/** Adds the CSRF header to Swagger requests. Swagger serializes this function into the browser page. */
function addSwaggerRequestHeader(request: { headers: Record<string, string> }) {
  request.headers['X-Filecab-Request'] = '1';

  return request;
}

/** Configures the HTTP boundary shared by production and test applications. */
export function configureApiApplication(
  app: NestExpressApplication,
  environment: ApiEnvironment,
  diagnostic: (record: RequestDiagnostic) => void,
): void {
  const origins = new Set([...environment.websiteOrigins, ...environment.extensionOrigins]);

  if (environment.mode === 'production' && environment.swaggerEnabled)
    origins.add(PRODUCTION_SWAGGER_ORIGIN);

  // Local development accepts any origin, so that Swagger, local tools and other ports work.
  const anyOrigin = environment.mode === 'development';
  const trusted = (origin: string) => anyOrigin || origins.has(origin);
  app.disable('x-powered-by');
  app.set('trust proxy', environment.mode === 'production' ? 'loopback' : false);
  // Stored posters are outside the API version, so that stored links stay valid.
  app.setGlobalPrefix('api/v1', {
    exclude: [{ path: 'posters/:file', method: RequestMethod.GET }],
  });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalPipes(new StrictValidationPipe());
  app.use((request: Request, response: Response, next: NextFunction) => {
    const correlationId = randomUUID();
    response.setHeader('X-Correlation-ID', correlationId);
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Frame-Options', 'DENY');
    observeRequest(
      request,
      response,
      correlationId,
      environment.mode === 'production',
      diagnostic,
      next,
    );
  });
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (environment.mode === 'production') {
      response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

      if (!request.secure)
        return sendApiError(
          new ApiException(403, ApiErrorCode.Forbidden, 'HTTPS required'),
          response,
        );
    }

    const origin = request.get('origin');

    if (origin && !trusted(origin))
      return sendApiError(
        new ApiException(403, ApiErrorCode.Forbidden, 'Origin is not allowed'),
        response,
      );

    if (
      !anyOrigin &&
      isUnsafe(request) &&
      request.headers.cookie &&
      (!origin || !trusted(origin) || request.get('x-filecab-request') !== '1')
    )
      return sendApiError(
        new ApiException(
          403,
          ApiErrorCode.Forbidden,
          'Cookie request requires trusted Origin and X-Filecab-Request: 1',
        ),
        response,
      );

    if (
      isUnsafe(request) &&
      (request.headers['transfer-encoding'] ||
        Number(request.headers['content-length'] ?? 0) > 0) &&
      !request.is('application/json')
    )
      return sendApiError(
        new ApiException(415, ApiErrorCode.UnsupportedMediaType, 'JSON content type required'),
        response,
      );

    next();
  });
  app.enableCors({
    origin: anyOrigin ? true : [...origins],
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Filecab-Request', 'X-Filecab-Owner'],
    exposedHeaders: ['X-Correlation-ID', 'Retry-After'],
    maxAge: 600,
  });
  app.use('/api/v1/public', publicRouteMiddleware());
  // Backup routes parse first with their own limit; the general parser then skips the body.
  app.use(
    '/api/v1/library/backup',
    json({ limit: BACKUP_BODY_LIMIT, strict: true, inflate: false }),
  );
  // A 10 MiB CSV file grows when JSON escapes quotes and line breaks.
  app.use(
    '/api/v1/library/import',
    json({ limit: IMPORT_BODY_LIMIT, strict: true, inflate: false }),
  );
  app.useBodyParser('json', { limit: '1mb', strict: true, inflate: false });
  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    sendApiError(error, response);
  });

  if (environment.mode !== 'production' || environment.swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('Filecab API')
      .setVersion('1')
      .setDescription(
        'Versioned API. Health endpoints are anonymous. Owner endpoints require a bearer access token or an HttpOnly session cookie. Unsafe cookie requests also require an exact allowlisted Origin and X-Filecab-Request: 1; Authorization does not bypass cookie CSRF checks. In development (NODE_ENV=development) the API accepts any Origin, skips the cookie CSRF check and opens catalog administration routes without sign-in. Explicit null clears only fields documented as nullable; omitted fields retain their value. All errors use the common envelope and all responses carry a server-generated X-Correlation-ID. Google login and session endpoints are available; library routes follow in the next step.',
      )
      .addBearerAuth({
        type: 'http',
        scheme: 'bearer',
        description: 'Opaque Filecab extension access token.',
      })
      .addCookieAuth(
        COOKIE_NAMES[environment.mode === 'production' ? 'production' : 'development'].access,
        {
          type: 'apiKey',
          in: 'cookie',
          description:
            'Production Secure HttpOnly session cookie. Unsafe requests require trusted Origin and X-Filecab-Request: 1.',
        },
      )
      .build();
    const document = SwaggerModule.createDocument(app, config);
    for (const path of Object.values(document.paths)) {
      for (const method of ['get', 'head', 'post', 'put', 'patch', 'delete', 'options'] as const) {
        const operation = path?.[method];

        if (!operation) continue;

        for (const response of Object.values(operation.responses)) {
          if (!response || '$ref' in response) continue;

          response.headers = {
            ...response.headers,
            'X-Correlation-ID': {
              description: 'Server-generated request UUID',
              schema: { type: 'string', format: 'uuid' },
            },
          };
        }
      }
    }
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
      yamlDocumentUrl: 'api/docs-yaml',
      raw: ['json'],
      swaggerOptions: {
        persistAuthorization: false,
        requestInterceptor: addSwaggerRequestHeader,
      },
    });
  }
}

/** Creates a lazy-database API with safe HTTP diagnostics and no framework payload logging. */
export async function createApiApplication(
  environment: ApiEnvironment,
  options: ApiOptions = {},
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.configure(
      environment,
      options.readiness,
      options.google,
      options.listSync,
      options.catalogMatch,
      options.catalogRefresh,
      options.catalogModules,
    ),
    { logger: false, bodyParser: false, abortOnError: false },
  );
  configureApiApplication(
    app,
    environment,
    options.diagnostic ?? ((record) => console.info(JSON.stringify(record))),
  );

  return app;
}
