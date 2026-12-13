DROP INDEX IF EXISTS "JobRun_requestKey_key";
CREATE UNIQUE INDEX "JobRun_organizationId_requestKey_key" ON "JobRun"("organizationId", "requestKey");
