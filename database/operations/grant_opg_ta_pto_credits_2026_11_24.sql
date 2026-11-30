-- One-time PTO credits requested for two active opg-ta employees.
-- Preview by replacing the final COMMIT with ROLLBACK.

BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL statement_timeout = '15s';
SELECT pg_advisory_xact_lock(hashtext('leave-credit:opg-ta:2026-11-24:joselle-hanna'));

CREATE TEMP TABLE credit_targets ON COMMIT DROP AS
WITH requested (employee_id, employee_name, credit) AS (
  VALUES
    ('employee-58d0029e-3a00-49ab-85a8-cc15aa751382', 'Joselle Allen Guevarra', 5::numeric),
    ('employee-948fe3a5-6502-4b3a-84c5-310d00380cc1', 'Hanna Mae Mariño', 3::numeric)
)
SELECT e.employee_id, e.name AS employee_name, requested.credit,
       lt.leave_type_id, b.balance_id,
       b.manual_adjustments AS previous_adjustments,
       b.remaining AS previous_remaining,
       b.used AS previous_used, b.pending AS previous_pending
FROM requested
JOIN public.employees e
  ON e.tenant_id = 'opg-ta'
 AND e.employee_id = requested.employee_id
 AND e.name = requested.employee_name
 AND e.status = 'active'
JOIN public.leave_types lt
  ON lt.tenant_id = e.tenant_id
 AND lt.code = 'PTO'
 AND lt.name = 'Paid Time Off'
 AND lt.status = 'active'
 AND lt.is_paid
 AND lt.unit = 'days'
JOIN public.leave_balances b
  ON b.tenant_id = e.tenant_id
 AND b.employee_id = e.employee_id
 AND b.leave_type_id = lt.leave_type_id
 AND b.period = '2026'
WHERE EXISTS (
  SELECT 1
  FROM public.job_leave_policies policy
  WHERE policy.tenant_id = e.tenant_id
    AND policy.job_id = e.job_id
    AND policy.leave_type_id = lt.leave_type_id
    AND policy.status = 'active'
    AND policy.effective_from <= DATE '2026-11-24'
    AND (policy.effective_to IS NULL OR policy.effective_to >= DATE '2026-11-24')
);

DO $$
BEGIN
  IF (SELECT (CURRENT_TIMESTAMP AT TIME ZONE timezone)::date
      FROM public.tenants WHERE tenant_id = 'opg-ta') <> DATE '2026-11-24'
     OR (SELECT count(*) FROM credit_targets) <> 2
     OR (SELECT count(DISTINCT employee_id) FROM credit_targets) <> 2
     OR (SELECT count(DISTINCT balance_id) FROM credit_targets) <> 2
     OR (SELECT sum(credit) FROM credit_targets) <> 8
     OR EXISTS (
       SELECT 1 FROM public.leave_ledger_entries
       WHERE tenant_id = 'opg-ta'
         AND source_id = 'manual-credit:opg-ta:2026-11-24:joselle-hanna'
     ) THEN
    RAISE EXCEPTION 'OPG-TA PTO credit preconditions failed.';
  END IF;
END;
$$;

SELECT b.balance_id
FROM public.leave_balances b
JOIN credit_targets target ON target.balance_id = b.balance_id
WHERE b.tenant_id = 'opg-ta'
FOR UPDATE OF b;

INSERT INTO public.leave_ledger_entries (
  entry_id, tenant_id, employee_id, leave_type_id, effective_date,
  amount, entry_type, source_id, reason, created_by, created_at
)
SELECT 'manual-credit:opg-ta:2026-11-24:PTO:' || employee_id,
       'opg-ta', employee_id, leave_type_id, DATE '2026-11-24',
       credit, 'manual_adjustment',
       'manual-credit:opg-ta:2026-11-24:joselle-hanna',
       'Additional Paid Time Off credits requested on November 24, 2026.',
       'system:requested-leave-credit', CURRENT_TIMESTAMP
FROM credit_targets;

UPDATE public.leave_balances balance
SET manual_adjustments = balance.manual_adjustments + target.credit,
    remaining = balance.remaining + target.credit,
    as_of = DATE '2026-11-24'
FROM credit_targets target
WHERE balance.tenant_id = 'opg-ta'
  AND balance.balance_id = target.balance_id;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.leave_ledger_entries
      WHERE tenant_id = 'opg-ta'
        AND source_id = 'manual-credit:opg-ta:2026-11-24:joselle-hanna'
        AND entry_type = 'manual_adjustment'
        AND effective_date = DATE '2026-11-24') <> 2
     OR EXISTS (
       SELECT 1
       FROM credit_targets target
       JOIN public.leave_balances balance
         ON balance.tenant_id = 'opg-ta'
        AND balance.balance_id = target.balance_id
       WHERE balance.manual_adjustments <> target.previous_adjustments + target.credit
          OR balance.remaining <> target.previous_remaining + target.credit
          OR balance.used <> target.previous_used
          OR balance.pending <> target.previous_pending
          OR balance.as_of <> DATE '2026-11-24'
     ) THEN
    RAISE EXCEPTION 'OPG-TA PTO credit verification failed.';
  END IF;
END;
$$;

SELECT target.employee_name, target.credit,
       target.previous_remaining, balance.remaining AS new_remaining,
       balance.pending,
       balance.remaining - balance.pending AS available_after
FROM credit_targets target
JOIN public.leave_balances balance
  ON balance.tenant_id = 'opg-ta'
 AND balance.balance_id = target.balance_id
ORDER BY target.employee_name;

COMMIT;
