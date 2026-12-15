-- AlterTable: fields the NextAuth Prisma adapter stores for OAuth (Google) accounts
ALTER TABLE "Account" ADD COLUMN "token_type" TEXT,
ADD COLUMN "scope" TEXT,
ADD COLUMN "id_token" TEXT,
ADD COLUMN "session_state" TEXT;
