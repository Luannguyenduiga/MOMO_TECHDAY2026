-- Số tài khoản KHOANDA (10 số) để chuyển tiền nội bộ giữa người dùng.
-- Postgres tự cấp từ sequence; user đã có được cấp luôn khi thêm cột.

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'money_received';

-- CreateSequence
CREATE SEQUENCE "khoanda_account_seq" START WITH 8868000001 MINVALUE 8868000001 MAXVALUE 8868999999 NO CYCLE;

-- AlterTable
ALTER TABLE "User" ADD COLUMN "accountNumber" TEXT NOT NULL DEFAULT (nextval('khoanda_account_seq'::regclass))::text;

-- CreateIndex
CREATE UNIQUE INDEX "User_accountNumber_key" ON "User"("accountNumber");
