-- AlterEnum
ALTER TYPE "OutreachChannel" ADD VALUE 'INTRO_REQUEST';

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "via" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "Connection" (
    "id" TEXT NOT NULL,
    "profileUrl" TEXT NOT NULL DEFAULT '',
    "firstName" TEXT NOT NULL DEFAULT '',
    "lastName" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "company" TEXT NOT NULL DEFAULT '',
    "position" TEXT NOT NULL DEFAULT '',
    "connectedOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Connection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Connection_profileUrl_idx" ON "Connection"("profileUrl");

-- CreateIndex
CREATE INDEX "Connection_company_idx" ON "Connection"("company");
