export async function publishNext(store, broker) {
  const row = await store.claim('notification_outbox');
  if (!row) return false;
  try {
    await broker.publish(row.payload);
    await store.finish('notification_outbox', row, 'PUBLISHED');
  } catch {
    await store.fail('notification_outbox', row, 'BROKER_UNAVAILABLE');
  }
  return true;
}
export async function deliverNext(store, provider) {
  const row = await store.claim('notification_inbox');
  if (!row) return false;
  try {
    await provider.deliver(row);
  } catch {
    await store.fail('notification_inbox', row, 'PROVIDER_UNAVAILABLE');
  }
  return true;
}
