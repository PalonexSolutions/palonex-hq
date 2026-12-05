-- Run after grants.sql as the operator. Read-only, fails on privilege drift.
DO $$
DECLARE
  check_role text;
  audit_table text;
BEGIN
  FOREACH check_role IN ARRAY ARRAY['palonex_runtime','palonex_maintenance'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=check_role AND rolcanlogin)
      OR EXISTS (SELECT FROM pg_roles WHERE rolname=check_role AND
        (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
      OR EXISTS (SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=check_role)
      OR EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='palonex_private' AND r.rolname=check_role)
      OR EXISTS (SELECT FROM pg_namespace n JOIN pg_roles r ON r.oid=n.nspowner
        WHERE n.nspname='palonex_private' AND r.rolname=check_role)
      OR EXISTS (SELECT FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba
        WHERE d.datname=current_database() AND r.rolname=check_role)
      OR has_schema_privilege(check_role,'palonex_private','CREATE') THEN
      RAISE EXCEPTION 'Unsafe application role: %', check_role;
    END IF;
    FOREACH audit_table IN ARRAY ARRAY[
      'enquiry_audit','enquiry_notes','identity_audit','insight_audit','product_audit',
      'intern_audit','connect_audit','connect_note','connect_update','account_security_audit'
    ] LOOP
      IF has_table_privilege(check_role,'palonex_private.'||audit_table,'UPDATE,DELETE,TRUNCATE,TRIGGER')
        OR has_any_column_privilege(check_role,'palonex_private.'||audit_table,'UPDATE') THEN
        RAISE EXCEPTION 'Unsafe audit privileges: % on %', check_role, audit_table;
      END IF;
    END LOOP;
    FOREACH audit_table IN ARRAY ARRAY['staff_access_audit','private_document','private_document_audit','intern_document','admin_verification','schema_migrations'] LOOP
      IF has_table_privilege(check_role,'palonex_private.'||audit_table,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(check_role,'palonex_private.'||audit_table,'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'Operator-only table accessible: % on %', check_role, audit_table;
      END IF;
    END LOOP;
    IF has_function_privilege(check_role,'palonex_private.advance_staff_recovery_authorization()','EXECUTE')
      OR has_database_privilege(check_role,current_database(),'CREATE')
      OR has_schema_privilege(check_role,'public','CREATE')
      OR has_table_privilege(check_role,'palonex_private.identity_user','DELETE,TRUNCATE,TRIGGER')
      OR has_table_privilege(check_role,'palonex_private.admin_staff','INSERT,UPDATE,DELETE,TRUNCATE')
      OR has_any_column_privilege(check_role,'palonex_private.admin_staff','INSERT,UPDATE') THEN
      RAISE EXCEPTION 'Unsafe staff provisioning privileges: %',check_role;
    END IF;
  END LOOP;
  IF NOT has_column_privilege('palonex_runtime','palonex_private.admin_staff','account_role','SELECT')
    OR NOT has_table_privilege('palonex_runtime','palonex_private.account_security_audit','INSERT')
    OR NOT has_table_privilege('palonex_runtime','palonex_private.account_security_audit','SELECT')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.identity_user','reset_required','UPDATE')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.identity_user','reset_generation','UPDATE')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.identity_user','email','UPDATE')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.identity_user','email_version','UPDATE')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.identity_user','lifecycle_version','UPDATE')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.identity_user','deleted_at','UPDATE')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.identity_user','deleted_by','UPDATE')
    OR has_table_privilege('palonex_runtime','palonex_private.identity_user','DELETE,TRUNCATE')
    OR has_table_privilege('palonex_maintenance','palonex_private.identity_user','DELETE,TRUNCATE')
    OR has_column_privilege('palonex_runtime','palonex_private.identity_user','id','UPDATE')
    OR has_table_privilege('palonex_runtime','palonex_private.identity_mail','DELETE,TRUNCATE')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.admin_session','reauthenticated_at','UPDATE')
    OR has_column_privilege('palonex_runtime','palonex_private.admin_session','token','UPDATE')
    OR has_table_privilege('palonex_maintenance','palonex_private.account_security_audit','SELECT,INSERT')
    OR NOT has_column_privilege('palonex_runtime','palonex_private.platform_notification','read_at','UPDATE')
    OR has_column_privilege('palonex_runtime','palonex_private.platform_notification','owner_id','UPDATE')
    OR has_column_privilege('palonex_runtime','palonex_private.intern_application','document_id','INSERT')
    OR has_sequence_privilege('palonex_runtime','palonex_private.staff_access_audit_id_seq','USAGE,SELECT,UPDATE') THEN
    RAISE EXCEPTION 'Unexpected runtime column or sequence privileges';
  END IF;
END $$;
