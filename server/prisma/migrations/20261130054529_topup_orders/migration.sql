-- CreateEnum
CREATE TYPE "TopupStatus" AS ENUM ('pending', 'paid', 'cancelled');

-- CreateTable
CREATE TABLE "TopupOrder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "TopupStatus" NOT NULL DEFAULT 'pending',
    "bank" TEXT,
    "providerRef" TEXT,
    "transactionId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TopupOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TopupOrder_code_key" ON "TopupOrder"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TopupOrder_providerRef_key" ON "TopupOrder"("providerRef");

-- CreateIndex
CREATE UNIQUE INDEX "TopupOrder_transactionId_key" ON "TopupOrder"("transactionId");

-- CreateIndex
CREATE INDEX "TopupOrder_userId_createdAt_idx" ON "TopupOrder"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "TopupOrder" ADD CONSTRAINT "TopupOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
