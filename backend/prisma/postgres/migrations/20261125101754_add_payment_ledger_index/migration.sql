-- CreateIndex
CREATE INDEX "PaymentTransaction_collectedByAgentId_paidOn_idx" ON "PaymentTransaction"("collectedByAgentId", "paidOn");

