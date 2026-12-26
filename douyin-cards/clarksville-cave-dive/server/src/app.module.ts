import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { HealthController } from './app.controller';
import { LoggerMiddleware } from './logger.middleware';
import { CardDataModule } from './card-data/card-data.module';

@Module({
  imports: [CardDataModule],
  controllers: [HealthController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
