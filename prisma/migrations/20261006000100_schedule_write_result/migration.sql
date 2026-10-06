-- Prisma 6 does not preserve structured constraint names for every SQL error.
-- Return only SQLSTATE/constraint from a subtransaction; never parse error text.
-- SECURITY INVOKER retains the runtime caller's table privileges.
CREATE FUNCTION write_schedule(
  operation text, slot_id uuid, owner_id uuid,
  starts_at timestamptz, ends_at timestamptz, slot_status schedule_status
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE slot schedules%ROWTYPE; constraint_id text; sql_state text;
BEGIN
  IF operation = 'CREATE' THEN
    INSERT INTO schedules(doctor_id,start_time,end_time,status)
      VALUES(owner_id,starts_at,ends_at,slot_status) RETURNING * INTO slot;
  ELSIF operation = 'UPDATE' THEN
    UPDATE schedules SET start_time=starts_at,end_time=ends_at,status=slot_status,
      updated_at=clock_timestamp() WHERE id=slot_id RETURNING * INTO slot;
  ELSIF operation = 'DELETE' THEN
    DELETE FROM schedules WHERE id=slot_id RETURNING * INTO slot;
  ELSE
    RAISE EXCEPTION 'Invalid schedule operation';
  END IF;
  RETURN jsonb_build_object('id',slot.id);
EXCEPTION WHEN integrity_constraint_violation THEN
  GET STACKED DIAGNOSTICS constraint_id=CONSTRAINT_NAME, sql_state=RETURNED_SQLSTATE;
  RETURN jsonb_build_object('constraint',constraint_id,'sqlState',sql_state);
END;
$$;
