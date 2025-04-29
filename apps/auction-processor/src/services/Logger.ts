import pino, { Logger } from 'pino';
import { LokiOptions } from 'pino-loki';
import pinoPretty from 'pino-pretty';

let transport;

if (process.env.NODE_ENV === 'local') {
  // Use pino-pretty for local development
  transport = pino.transport({
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname',
    },
  });
} else {
  // Use pino-loki for production/remote logging
  transport = pino.transport<LokiOptions>({
    target: 'pino-loki',
    options: {
      batching: true,
      interval: 5,
      host: process.env.LOKI_HOST || '',
      basicAuth: {
        username: process.env.LOKI_USERNAME || '',
        password: process.env.LOKI_PASSWORD || '',
      },
    },
  });
}

export const logger: Logger = pino(transport);