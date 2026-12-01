CREATE INDEX audit_events_tenant_occurred_event_idx
  ON audit_events (tenant_id, occurred_at DESC, event_id ASC);
