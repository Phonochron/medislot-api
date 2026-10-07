-- Read-only diagnostic. Zero rows means stored occupancy matches appointment
-- state. Do not automatically repair: terminal appointments keep slots BOOKED.
WITH occupancy AS (
  SELECT s.id, s.status,
    count(a.id) FILTER (WHERE a.status = 'CONFIRMED') AS confirmed,
    count(a.id) FILTER (WHERE a.status IN ('COMPLETED','NO_SHOW')) AS terminal
  FROM schedules s LEFT JOIN appointments a ON a.schedule_id = s.id
  GROUP BY s.id, s.status
)
SELECT * FROM occupancy
WHERE (confirmed > 0 OR terminal > 0) AND status <> 'BOOKED'
   OR confirmed = 0 AND terminal = 0 AND status = 'BOOKED'
   OR confirmed > 1;
