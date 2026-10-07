import { describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { createServer, Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { RedisService } from './redis.service';
import type { Environment } from '../../config/environment';

describe('Redis transport failure isolation', () => {
  it('bounds silent TCP, shares a connection and reconnects after cooldown', async () => {
    const sockets = new Set<Socket>();
    let accepted = 0;
    let healthy = false;
    const server = createServer((socket) => {
      sockets.add(socket);
      accepted++;
      socket.on('close', () => sockets.delete(socket));
      let buffer = '';
      // Minimal RESP test double for reconnect transport, not Redis semantics.
      socket.on('data', (chunk) => {
        if (!healthy) return;
        buffer += chunk.toString();
        while (buffer.length) {
          const header = buffer.indexOf('\r\n');
          if (header < 0) return;
          const count = Number(buffer.slice(1, header));
          let offset = header + 2;
          const args: string[] = [];
          for (let i = 0; i < count; i++) {
            const end = buffer.indexOf('\r\n', offset);
            if (end < 0) return;
            const length = Number(buffer.slice(offset + 1, end));
            if (buffer.length < end + 2 + length + 2) return;
            args.push(buffer.slice(end + 2, end + 2 + length));
            offset = end + 2 + length + 2;
          }
          buffer = buffer.slice(offset);
          const command = args[0]?.toLowerCase();
          const info = 'redis_version:7.4.6\r\nloading:0\r\n';
          socket.write(
            command === 'info'
              ? `$${Buffer.byteLength(info)}\r\n${info}\r\n`
              : command === 'ping'
                ? '+PONG\r\n'
                : command === 'get'
                  ? '$-1\r\n'
                  : '+OK\r\n',
          );
        }
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const port = (server.address() as AddressInfo).port;
    const redis = new RedisService(
      new ConfigService({
        REDIS_URL: `redis://127.0.0.1:${port}`,
      }) as ConfigService<Environment, true>,
    );
    try {
      const start = performance.now();
      const results = await Promise.allSettled(
        Array.from({ length: 10 }, () => redis.get('doctor:test')),
      );
      expect(results.every((result) => result.status === 'rejected')).toBe(
        true,
      );
      expect(performance.now() - start).toBeLessThan(1000);
      expect(accepted).toBe(1);
      expect(await redis.available()).toBe(false);
      healthy = true;
      await new Promise((resolve) => setTimeout(resolve, 1100));
      expect(await redis.available()).toBe(true);
      expect(await redis.get('doctor:test')).toBeNull();
      expect(accepted).toBe(2);
    } finally {
      redis.onModuleDestroy();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
