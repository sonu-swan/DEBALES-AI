import { NestFactory } from '@nestjs/core';
import { json } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  app.enableCors();

  // We need the exact raw bytes of the webhook body to verify HMAC
  // signatures (parsing-then-reserializing JSON is not guaranteed to
  // reproduce the same bytes the sender signed).
  app.use(
    json({
      verify: (req: any, _res, buf: Buffer) => {
        req.rawBody = buf;
      },
    }),
  );

  const port = process.env.PORT || 3000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`Debales automation backend listening on :${port}`);
}
bootstrap();
