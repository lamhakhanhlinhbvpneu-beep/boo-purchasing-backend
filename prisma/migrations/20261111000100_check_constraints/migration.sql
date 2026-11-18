-- Ràng buộc CHECK bổ sung (Prisma chưa khai báo được CHECK trong schema)

-- Số lượng trên các dòng chứng từ phải lớn hơn 0
ALTER TABLE "PRLine"       ADD CONSTRAINT "chk_prline_qty"       CHECK ("quantity" > 0);
ALTER TABLE "RFQLine"      ADD CONSTRAINT "chk_rfqline_qty"      CHECK ("quantity" > 0);
ALTER TABLE "ProposalLine" ADD CONSTRAINT "chk_proposalline_qty" CHECK ("quantity" > 0);
ALTER TABLE "POLine"       ADD CONSTRAINT "chk_poline_qty"       CHECK ("orderedQty" > 0);
ALTER TABLE "GRLine"       ADD CONSTRAINT "chk_grline_qty"       CHECK ("deliveredQty" > 0);
ALTER TABLE "RejectedItem" ADD CONSTRAINT "chk_rejected_qty"     CHECK ("quantity" > 0);

-- Đơn giá, thành tiền không âm
ALTER TABLE "QuotationLine" ADD CONSTRAINT "chk_quotationline_price"
  CHECK (("unitPrice" IS NULL OR "unitPrice" >= 0) AND ("amount" IS NULL OR "amount" >= 0));
ALTER TABLE "ProposalLine"  ADD CONSTRAINT "chk_proposalline_price" CHECK ("unitPrice" >= 0 AND "amount" >= 0);
ALTER TABLE "POLine"        ADD CONSTRAINT "chk_poline_price"       CHECK ("unitPrice" >= 0 AND "amount" >= 0);

-- Dòng không báo giá thì không có đơn giá
ALTER TABLE "QuotationLine" ADD CONSTRAINT "chk_quotationline_noquote"
  CHECK (NOT "noQuote" OR "unitPrice" IS NULL);

-- BR-PO-03: số lượng đã nhận lũy kế không vượt số lượng đặt
ALTER TABLE "POLine" ADD CONSTRAINT "chk_poline_received"
  CHECK ("receivedQty" >= 0 AND "receivedQty" <= "orderedQty");

-- Kết quả kiểm tra: số lượng đạt + không đạt = số lượng giao
ALTER TABLE "GRLine" ADD CONSTRAINT "chk_grline_result"
  CHECK (("acceptedQty" IS NULL AND "rejectedQty" IS NULL)
      OR ("acceptedQty" >= 0 AND "rejectedQty" >= 0
          AND "acceptedQty" + "rejectedQty" = "deliveredQty"));

-- Thời gian giao hàng trong báo giá không âm
ALTER TABLE "Quotation" ADD CONSTRAINT "chk_quotation_leadtime"
  CHECK ("leadTimeDays" IS NULL OR "leadTimeDays" >= 0);

-- Mỗi bản ghi lịch sử thuộc đúng một chứng từ
ALTER TABLE "StatusHistory" ADD CONSTRAINT "chk_history_one_document"
  CHECK (num_nonnulls("prId", "rfqId", "proposalId", "poId", "grId") = 1);
