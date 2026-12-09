-- A connector resource being created in the external service does not prove that its database credentials work.
UPDATE "Integration"
SET "status" = 'UNKNOWN'
WHERE "status" = 'READY';
