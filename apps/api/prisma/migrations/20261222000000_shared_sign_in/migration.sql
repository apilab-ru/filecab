-- Display-only verified Google email.
ALTER TABLE "User" ADD COLUMN "email" TEXT;

-- Exchange codes live 60 s. Remove expired rows so that the unique attempt index can be built.
DELETE FROM "LoginExchange" WHERE "expiresAt" < now();

ALTER TABLE "LoginExchange" ADD COLUMN "client" TEXT NOT NULL DEFAULT 'extension';

CREATE UNIQUE INDEX "LoginExchange_attempt_key" ON "LoginExchange"("attempt");
