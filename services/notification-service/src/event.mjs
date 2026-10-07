const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actions = new Set([
  'created',
  'cancelled',
  'rescheduled',
  'completed',
  'no_show',
]);
const statuses = new Set(['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW']);
const exactKeys = (object, keys) =>
  object &&
  typeof object === 'object' &&
  !Array.isArray(object) &&
  Object.keys(object).sort().join() === [...keys].sort().join();
export function parseEvent(content) {
  if (content.length > 8192) throw new Error('INVALID_EVENT');
  const event = JSON.parse(content.toString());
  if (
    !exactKeys(event, [
      'eventId',
      'eventType',
      'appointmentId',
      'occurredAt',
      'schemaVersion',
      'payload',
    ]) ||
    !uuid.test(event.eventId) ||
    !uuid.test(event.appointmentId) ||
    event.schemaVersion !== 1 ||
    !actions.has(event.eventType?.replace(/^appointment\./, '')) ||
    !event.eventType.startsWith('appointment.') ||
    !Number.isFinite(Date.parse(event.occurredAt)) ||
    !exactKeys(event.payload, ['status', 'startTime', 'endTime']) ||
    !statuses.has(event.payload.status) ||
    !Number.isFinite(Date.parse(event.payload.startTime)) ||
    !Number.isFinite(Date.parse(event.payload.endTime)) ||
    Date.parse(event.payload.startTime) >= Date.parse(event.payload.endTime)
  )
    throw new Error('INVALID_EVENT');
  return event;
}
