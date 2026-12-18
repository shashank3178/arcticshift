DELETE FROM "AlertRule" WHERE "type" = 'THROUGHPUT_REGRESSION';

ALTER TYPE "AlertRuleType" RENAME TO "AlertRuleType_old";
CREATE TYPE "AlertRuleType" AS ENUM (
  'REPEATED_FAILURES',
  'NO_SUCCESS',
  'LONG_RUNNING',
  'STALE_TELEMETRY'
);

ALTER TABLE "AlertRule"
  ALTER COLUMN "type" TYPE "AlertRuleType"
  USING ("type"::text::"AlertRuleType");

DROP TYPE "AlertRuleType_old";
