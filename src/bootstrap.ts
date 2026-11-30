import { HttpStatus, INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { SESSION_COOKIE } from './common/sessions.service';
import { AppConfig } from './config/app-config';

/** S8: the API speaks JSON only. Anything else with a body is refused before it reaches a route. */
function jsonOnly(req: Request, res: Response, next: NextFunction) {
  const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
  if (hasBody && !req.is('application/json')) {
    res.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE).json({
      statusCode: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Send requests as application/json.',
    });
    return;
  }
  next();
}

export async function createApp(config: AppConfig): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    bufferLogs: true,
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));

  // S2: only trust X-Forwarded-For when TRUST_PROXY says how many proxies sit in front.
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.setGlobalPrefix('api/v1');

  app.use(jsonOnly);
  // The largest valid body is a vault item of 100,000 characters plus its JSON wrapper.
  app.useBodyParser('json', { limit: '128kb' });
  app.use(cookieParser());

  // Strict headers for the API. Swagger UI (dev only) needs its own scripts, so it is exempt.
  const strict = helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    hsts: config.env === 'production',
  });
  const docs = helmet({ hsts: false });
  app.use((req: Request, res: Response, next: NextFunction) => (req.path.startsWith('/api/docs') ? docs : strict)(req, res, next));

  app.enableCors({
    origin: config.origins,
    credentials: true,
    allowedHeaders: ['content-type', 'x-csrf-token', 'x-request-id'],
    exposedHeaders: ['x-request-id'],
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();

  if (config.swagger) {
    const doc = new DocumentBuilder()
      .setTitle('Bridge Gatehouse API')
      .setDescription(
        'Private, browser-encrypted password vault for TheBridge staff. All routes are under /api/v1.\n\n' +
          'Errors always look like `{ statusCode, code, message }`. Any endpoint can also return `400` (validation, listed in `message`), ' +
          '`415 UNSUPPORTED_MEDIA_TYPE` (send JSON) and `429` (rate limit). Changing requests need the `x-csrf-token` header.',
      )
      .setVersion('1.0')
      .addCookieAuth(SESSION_COOKIE)
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
  }
  return app;
}
