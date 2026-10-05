import { Module } from '@nestjs/common';
import { HttpLogger } from './http-logger.service';

@Module({ providers: [HttpLogger], exports: [HttpLogger] })
export class LoggingModule {}
