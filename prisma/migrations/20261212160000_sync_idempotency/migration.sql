ALTER TABLE "JobRun" ADD COLUMN IF NOT EXISTS "requestKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "JobRun_requestKey_key" ON "JobRun"("requestKey");
