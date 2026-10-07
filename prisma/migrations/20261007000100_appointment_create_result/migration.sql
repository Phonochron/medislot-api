-- Preserve structured constraint names for Prisma raw SQL callers. The caller
-- owns the surrounding transaction, including slot status and audit writes.
CREATE FUNCTION create_appointment(owner_id uuid, slot_id uuid, consultation_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE appointment_id uuid; constraint_id text; sql_state text;
BEGIN
  INSERT INTO appointments(patient_id,schedule_id,reason,status)
    VALUES(owner_id,slot_id,consultation_reason,'CONFIRMED') RETURNING id INTO appointment_id;
  RETURN jsonb_build_object('id',appointment_id);
EXCEPTION WHEN integrity_constraint_violation THEN
  GET STACKED DIAGNOSTICS constraint_id=CONSTRAINT_NAME, sql_state=RETURNED_SQLSTATE;
  RETURN jsonb_build_object('constraint',constraint_id,'sqlState',sql_state);
END;
$$;
