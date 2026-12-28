-- External tenant-scoped integration API keys, idempotency ledger,
-- external_api attendance source, and supporting query indexes.

CREATE TABLE IF NOT EXISTS tenant_api_keys (
  api_key_id text PRIMARY KEY CHECK (length(api_key_id) > 0),
  tenant_id text NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) > 0 AND length(name) <= 120),
  key_prefix text NOT NULL CHECK (length(key_prefix) > 0),
  key_hash text NOT NULL UNIQUE CHECK (length(key_hash) = 64),
  scopes text[] NOT NULL CHECK (cardinality(scopes) > 0),
  created_by_user_id text NOT NULL,
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, api_key_id),
  FOREIGN KEY (tenant_id, created_by_user_id) REFERENCES users(tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS tenant_api_keys_tenant_created_idx
  ON tenant_api_keys (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS integration_idempotency_keys (
  tenant_id text NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  api_key_id text NOT NULL,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 128),
  method text NOT NULL,
  path text NOT NULL,
  request_hash text NOT NULL CHECK (length(request_hash) = 64),
  status_code integer NOT NULL,
  response_body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, api_key_id, idempotency_key),
  FOREIGN KEY (tenant_id, api_key_id) REFERENCES tenant_api_keys(tenant_id, api_key_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS integration_idempotency_created_idx
  ON integration_idempotency_keys (created_at);

DO $$
DECLARE
  constraint_record record;
  role_name text;
BEGIN
  FOR constraint_record IN
    SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = current_schema()
       AND t.relname = 'attendance_sessions'
       AND c.contype = 'c'
       AND pg_get_constraintdef(c.oid) ~* '\msource\M'
  LOOP
    EXECUTE format('ALTER TABLE attendance_sessions DROP CONSTRAINT %I', constraint_record.conname);
  END LOOP;

  ALTER TABLE attendance_sessions
    ADD CONSTRAINT attendance_sessions_source_check
    CHECK (source IN ('responsive_web', 'attendance_adjustment', 'hr_bulk_override', 'external_api'));

  FOR role_name IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE tenant_api_keys FROM %I', role_name);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE integration_idempotency_keys FROM %I', role_name);
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS attendance_summaries_tenant_date_emp_idx
  ON attendance_summaries (tenant_id, local_date, employee_id);

CREATE INDEX IF NOT EXISTS leave_requests_tenant_status_dates_idx
  ON leave_requests (tenant_id, status, start_date, end_date);

CREATE INDEX IF NOT EXISTS employees_tenant_number_idx
  ON employees (tenant_id, employee_number);

CREATE INDEX IF NOT EXISTS users_tenant_lower_email_idx
  ON users (tenant_id, lower(email));
