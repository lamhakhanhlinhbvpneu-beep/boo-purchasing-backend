-- UC-16, UC-17: PO có điều khoản bổ sung và ghi chú
ALTER TABLE "PurchaseOrder" ADD COLUMN "additionalTerms" VARCHAR(500);
ALTER TABLE "PurchaseOrder" ADD COLUMN "note" VARCHAR(500);

-- UC-07 E3: dòng có báo giá thì đơn giá phải lớn hơn 0
ALTER TABLE "QuotationLine" DROP CONSTRAINT "chk_quotationline_price";
ALTER TABLE "QuotationLine" ADD CONSTRAINT "chk_quotationline_price"
  CHECK (("unitPrice" IS NULL OR "unitPrice" > 0) AND ("amount" IS NULL OR "amount" >= 0));
