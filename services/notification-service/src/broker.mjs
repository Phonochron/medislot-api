import amqp from 'amqplib';
import { randomUUID } from 'node:crypto';
import { parseEvent } from './event.mjs';

export class Broker {
  constructor(config) {
    this.config = config;
  }
  async connect() {
    const connection = await amqp.connect(this.config.rabbitUrl, {
      timeout: 5000,
    });
    connection.on('error', () => {});
    connection.on('close', () => {
      this.channel = undefined;
    });
    this.connection = connection;
    const channel = await connection.createConfirmChannel();
    channel.on('error', () => {});
    channel.on('close', () => {
      if (this.channel === channel) this.channel = undefined;
    });
    // No TTL/max-length: queues retain backlog rather than silently evicting events.
    await channel.assertQueue(this.config.queue, { durable: true });
    await channel.assertQueue(this.config.deadQueue, { durable: true });
    await channel.prefetch(1);
    this.channel = channel;
  }
  async publish(event, dead = false) {
    const channel = this.channel;
    if (!channel) throw new Error('BROKER_UNAVAILABLE');
    let timer;
    const correlationId = randomUUID();
    let returned = false;
    const onReturn = (message) => {
      if (message.properties.correlationId === correlationId) returned = true;
    };
    channel.on('return', onReturn);
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        void channel.close().catch(() => {});
        reject(new Error('CONFIRM_TIMEOUT'));
      }, 5000);
    });
    try {
      await Promise.race([
        timeout,
        new Promise((resolve, reject) => {
          channel.sendToQueue(
            dead ? this.config.deadQueue : this.config.queue,
            Buffer.from(JSON.stringify(event)),
            {
              persistent: true,
              mandatory: true,
              correlationId,
              contentType: 'application/json',
              messageId: event.eventId,
            },
            (error) =>
              error || returned
                ? reject(error ?? new Error('UNROUTABLE_EVENT'))
                : resolve(),
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
      channel.removeListener('return', onReturn);
    }
  }
  async consume(store) {
    const channel = this.channel;
    const result = await channel.consume(
      this.config.queue,
      (message) => {
        if (!message) {
          void channel.close().catch(() => {});
          return;
        }
        void this.accept(channel, message, store);
      },
      { noAck: false },
    );
    this.consumerTag = result.consumerTag;
  }
  async accept(channel, message, store) {
    let event;
    try {
      event = parseEvent(message.content);
    } catch {
      // Never forward an unvalidated payload that could contain medical data.
      try {
        await this.publish(
          { eventId: 'invalid', errorCode: 'INVALID_EVENT' },
          true,
        );
        channel.ack(message);
      } catch {
        void channel.close().catch(() => {});
      }
      return;
    }
    try {
      await store.receive(event);
      channel.ack(message);
    } catch (error) {
      if (error.message === 'EVENT_ID_COLLISION') {
        try {
          await this.publish(
            { eventId: event.eventId, errorCode: 'EVENT_ID_COLLISION' },
            true,
          );
          channel.ack(message);
        } catch {
          void channel.close().catch(() => {});
        }
      } else {
        // Closing returns unacked messages to RabbitMQ; reconnect loop backs off.
        void channel.close().catch(() => {});
      }
    }
  }
  async close() {
    this.channel = undefined;
    await this.connection?.close().catch(() => {});
    this.connection = undefined;
  }
}
