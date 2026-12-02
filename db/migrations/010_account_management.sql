ALTER TABLE palonex_private.admin_staff ADD COLUMN account_role text
  CHECK (account_role IN ('manager'));

ALTER TABLE palonex_private.staff_access_audit
  DROP CONSTRAINT staff_access_audit_module_check,
  ADD CHECK (module IN ('staff','operations','insights','products','internhub','connect','accounts'));
