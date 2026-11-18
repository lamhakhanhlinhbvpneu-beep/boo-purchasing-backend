-- NFR-DAT-02: chứng từ ở trạng thái Nháp được lưu khi chưa đủ trường bắt buộc;
-- Backend kiểm tra các trường này khi chứng từ chuyển sang trạng thái tiếp theo.
ALTER TABLE "PurchaseRequest" ALTER COLUMN "neededDate" DROP NOT NULL;
ALTER TABLE "RFQ" ALTER COLUMN "responseDeadline" DROP NOT NULL;

-- NFR-DAT-02: ngày cần hàng không trước ngày lập
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "chk_pr_needed_date"
  CHECK ("neededDate" IS NULL OR "neededDate" >= "createdAt"::date);
