begin;

-- This migration only corrects row-lock ordering and changes no schema or
-- stored data. Reversing it would knowingly restore a deadlock risk, so its
-- safe rollback is intentionally a no-op.

commit;
