-- Read-only diagnostic. BOOKED is intentionally redundant, not trigger-derived.
-- A past slot remains BOOKED after COMPLETED/NO_SHOW.
SELECT s.id, s.status,
  count(a.id) FILTER (WHERE a.status = 'CONFIRMED') AS active_appointments
FROM schedules s
LEFT JOIN appointments a ON a.schedule_id = s.id
GROUP BY s.id
HAVING (count(a.id) FILTER (WHERE a.status = 'CONFIRMED') > 0 AND s.status <> 'BOOKED')
    OR (s.start_time > now() AND s.status = 'BOOKED'
        AND count(a.id) FILTER (WHERE a.status = 'CONFIRMED') = 0);
