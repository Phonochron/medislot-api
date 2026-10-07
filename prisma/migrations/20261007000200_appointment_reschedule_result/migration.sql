-- Trigger synchronizes snapshot time and locks both slots. The application
-- locks appointment then schedules in UUID order before invoking this helper.
CREATE FUNCTION reschedule_appointment(appointment_id uuid, target_slot_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE moved_id uuid; constraint_id text; sql_state text;
BEGIN
  UPDATE appointments SET schedule_id=target_slot_id, updated_at=clock_timestamp()
    WHERE id=appointment_id RETURNING id INTO moved_id;
  RETURN jsonb_build_object('id',moved_id);
EXCEPTION WHEN integrity_constraint_violation THEN
  GET STACKED DIAGNOSTICS constraint_id=CONSTRAINT_NAME, sql_state=RETURNED_SQLSTATE;
  RETURN jsonb_build_object('constraint',constraint_id,'sqlState',sql_state);
END;
$$;
