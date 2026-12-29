-- Correct Aki Cristel Zita's December 18, 2026 custom-hours leave in opg-ta:
-- from 6 hours (360 minutes) to 5 hours (300 minutes: 10:00 AM - 3:00 PM),
-- and refund the difference (0.11 day credits or 1.00 hour) to ledger + balance.
-- Preview changes first by replacing the final COMMIT with ROLLBACK.

BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL statement_timeout = '15s';
SELECT pg_advisory_xact_lock(hashtext('leave-correction:opg-ta:aki:2026-12-18'));

CREATE TEMP TABLE leave_correction_target ON COMMIT DROP AS
SELECT
  lr.tenant_id,
  lr.request_id,
  lr.employee_id,
  e.name AS employee_name,
  lr.leave_type_id,
  lt.name AS leave_type_name,
  lt.unit AS leave_unit,
  lr.start_date,
  lr.end_date,
  lr.status,
  lr.partial_day,
  lr.partial_start_time AS old_start_time,
  lr.partial_end_time AS old_end_time,
  lr.partial_minutes AS old_minutes,
  lr.chargeable_amount AS old_charge,
  TIME '10:00:00' AS new_start_time,
  TIME '15:00:00' AS new_end_time,
  300::integer AS new_minutes,
  CASE
    WHEN lt.unit = 'hours' THEN 5.00::numeric
    ELSE round((5.0::numeric * 0.11::numeric), 2)
  END AS new_charge,
  b.balance_id,
  b.period AS balance_period,
  b.used AS old_used,
  b.pending AS old_pending,
  b.remaining AS old_remaining,
  (
    SELECT u.user_id
    FROM public.users u
    WHERE u.tenant_id = lr.tenant_id
      AND u.employee_id = lr.employee_id
      AND u.status = 'active'
    ORDER BY u.user_id
    LIMIT 1
  ) AS actor_user_id
FROM public.leave_requests lr
JOIN public.employees e
  ON e.tenant_id = lr.tenant_id
 AND e.employee_id = lr.employee_id
JOIN public.leave_types lt
  ON lt.tenant_id = lr.tenant_id
 AND lt.leave_type_id = lr.leave_type_id
LEFT JOIN LATERAL (
  SELECT lb.balance_id, lb.period, lb.used, lb.pending, lb.remaining
  FROM public.leave_balances lb
  WHERE lb.tenant_id = lr.tenant_id
    AND lb.employee_id = lr.employee_id
    AND lb.leave_type_id = lr.leave_type_id
  ORDER BY lb.as_of DESC, lb.balance_id DESC
  LIMIT 1
) b ON true
WHERE lr.tenant_id = 'opg-ta'
  AND lr.employee_id = 'employee-08690bd9-3dd4-4134-aaeb-114b7a3f5166'
  AND lr.start_date = DATE '2026-12-18'
  AND lr.end_date = DATE '2026-12-18'
  AND lr.status IN ('approved', 'pending', 'draft');

DO $$
DECLARE
  v_count integer;
  v_target leave_correction_target%ROWTYPE;
  v_delta numeric;
BEGIN
  SELECT count(*) INTO v_count FROM leave_correction_target;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 active leave request for Aki Zita on 2026-12-18 in opg-ta; found %.', v_count;
  END IF;

  SELECT * INTO v_target FROM leave_correction_target;

  IF v_target.old_start_time = v_target.new_start_time
     AND v_target.old_end_time = v_target.new_end_time
     AND v_target.old_minutes = v_target.new_minutes
     AND v_target.old_charge = v_target.new_charge THEN
    RAISE EXCEPTION 'Leave request % is already corrected to 5 hours (10:00 AM - 3:00 PM).', v_target.request_id;
  END IF;

  IF v_target.partial_day <> 'custom_hours' OR v_target.old_minutes <> 360 THEN
    RAISE EXCEPTION 'Expected custom_hours leave of 360 minutes (6 hrs) on 2026-12-18; found partial_day=%, partial_minutes=%.',
      v_target.partial_day, v_target.old_minutes;
  END IF;

  v_delta := round((v_target.old_charge - v_target.new_charge)::numeric, 2);
  IF v_delta <= 0 THEN
    RAISE EXCEPTION 'Expected positive refund delta when reducing 6 hrs -> 5 hrs; got old=%, new=%.',
      v_target.old_charge, v_target.new_charge;
  END IF;

  PERFORM 1
  FROM public.leave_requests lr
  WHERE lr.tenant_id = v_target.tenant_id
    AND lr.request_id = v_target.request_id
  FOR UPDATE;

  IF v_target.status IN ('approved', 'pending') THEN
    IF v_target.balance_id IS NULL THEN
      RAISE EXCEPTION 'Missing leave_balances row for employee %, leave type %.', v_target.employee_id, v_target.leave_type_id;
    END IF;

    PERFORM 1
    FROM public.leave_balances b
    WHERE b.tenant_id = v_target.tenant_id
      AND b.balance_id = v_target.balance_id
    FOR UPDATE;
  END IF;

  IF v_target.status = 'approved' THEN
    IF EXISTS (
      SELECT 1
      FROM public.leave_ledger_entries lle
      WHERE lle.tenant_id = v_target.tenant_id
        AND lle.entry_id = 'leave-correction:opg-ta:2026-12-18:' || v_target.request_id
    ) THEN
      RAISE EXCEPTION 'Correction ledger entry already exists for request %.', v_target.request_id;
    END IF;

    IF v_target.old_used < v_delta THEN
      RAISE EXCEPTION 'Leave balance used (%) is smaller than refund delta (%).', v_target.old_used, v_delta;
    END IF;

    UPDATE public.leave_balances
    SET used = used - v_delta,
        remaining = remaining + v_delta,
        as_of = GREATEST(as_of, DATE '2026-12-18')
    WHERE tenant_id = v_target.tenant_id
      AND balance_id = v_target.balance_id;

    INSERT INTO public.leave_ledger_entries (
      entry_id, tenant_id, employee_id, leave_type_id, effective_date,
      amount, entry_type, source_id, reason, created_by, created_at
    )
    VALUES (
      'leave-correction:opg-ta:2026-12-18:' || v_target.request_id,
      v_target.tenant_id,
      v_target.employee_id,
      v_target.leave_type_id,
      DATE '2026-12-18',
      v_delta,
      'reversal',
      v_target.request_id,
      'Corrected Dec 18, 2026 leave from 6 hrs to 5 hrs (10:00 AM - 3:00 PM).',
      COALESCE(v_target.actor_user_id, 'system:leave-duration-correction'),
      CURRENT_TIMESTAMP
    );
  ELSIF v_target.status = 'pending' THEN
    UPDATE public.leave_balances
    SET pending = GREATEST(0, pending - v_delta),
        as_of = GREATEST(as_of, DATE '2026-12-18')
    WHERE tenant_id = v_target.tenant_id
      AND balance_id = v_target.balance_id;
  END IF;

  UPDATE public.leave_requests
  SET partial_start_time = v_target.new_start_time,
      partial_end_time = v_target.new_end_time,
      partial_minutes = v_target.new_minutes,
      chargeable_amount = v_target.new_charge,
      version = version + 1
  WHERE tenant_id = v_target.tenant_id
    AND request_id = v_target.request_id;

  IF v_target.actor_user_id IS NOT NULL THEN
    INSERT INTO public.audit_events (
      event_id, tenant_id, actor_user_id, actor_role, action,
      target_type, target_id, occurred_at, reason, metadata
    )
    VALUES (
      'audit:leave-correction:opg-ta:2026-12-18:' || v_target.request_id,
      v_target.tenant_id,
      v_target.actor_user_id,
      'hr_manager',
      'leave_duration_corrected',
      'LeaveRequest',
      v_target.request_id,
      CURRENT_TIMESTAMP,
      'Corrected Dec 18, 2026 leave from 6 hrs to 5 hrs (10:00 AM - 3:00 PM).',
      jsonb_build_object(
        'employee_id', v_target.employee_id,
        'employee_name', v_target.employee_name,
        'leave_type_id', v_target.leave_type_id,
        'status', v_target.status,
        'old_start_time', v_target.old_start_time,
        'new_start_time', v_target.new_start_time,
        'old_end_time', v_target.old_end_time,
        'new_end_time', v_target.new_end_time,
        'old_minutes', v_target.old_minutes,
        'new_minutes', v_target.new_minutes,
        'old_chargeable_amount', v_target.old_charge,
        'new_chargeable_amount', v_target.new_charge,
        'refunded_delta', v_delta
      )
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.leave_requests lr
    WHERE lr.tenant_id = v_target.tenant_id
      AND lr.request_id = v_target.request_id
      AND lr.partial_start_time = TIME '10:00:00'
      AND lr.partial_end_time = TIME '15:00:00'
      AND lr.partial_minutes = 300
      AND lr.chargeable_amount = v_target.new_charge
  ) THEN
    RAISE EXCEPTION 'Leave request verification failed after update.';
  END IF;
END;
$$;

SELECT
  t.employee_name,
  t.request_id,
  t.leave_type_name,
  t.status,
  lr.start_date,
  lr.end_date,
  t.old_start_time,
  lr.partial_start_time AS new_start_time,
  t.old_end_time,
  lr.partial_end_time AS new_end_time,
  t.old_minutes,
  lr.partial_minutes AS new_minutes,
  t.old_charge AS old_chargeable_amount,
  lr.chargeable_amount AS new_chargeable_amount,
  round((t.old_charge - lr.chargeable_amount)::numeric, 2) AS refunded_delta,
  t.old_used,
  b.used AS new_used,
  t.old_remaining,
  b.remaining AS new_remaining
FROM leave_correction_target t
JOIN public.leave_requests lr
  ON lr.tenant_id = t.tenant_id AND lr.request_id = t.request_id
LEFT JOIN public.leave_balances b
  ON b.tenant_id = t.tenant_id AND b.balance_id = t.balance_id;

COMMIT;
