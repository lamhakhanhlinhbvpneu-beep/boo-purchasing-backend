-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PRStatus" AS ENUM ('Nháp', 'Đã gửi', 'Đã tổng hợp', 'Đang xử lý mua hàng', 'Đã hoàn tất');

-- CreateEnum
CREATE TYPE "SupplierStatus" AS ENUM ('Đang hoạt động', 'Ngừng hoạt động');

-- CreateEnum
CREATE TYPE "RFQStatus" AS ENUM ('Nháp', 'Đã gửi', 'Đã hủy');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('Nháp', 'Chờ phê duyệt', 'Cần điều chỉnh', 'Được phê duyệt', 'Đã tạo PO', 'Đã hủy');

-- CreateEnum
CREATE TYPE "POStatus" AS ENUM ('Đã tạo', 'Đã gửi NCC', 'Nhận một phần', 'Hoàn tất', 'Đã hủy');

-- CreateEnum
CREATE TYPE "GRStatus" AS ENUM ('Chờ kiểm tra', 'Đã kiểm tra');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('Bộ phận yêu cầu', 'Nhân viên Mua hàng', 'Quản lý', 'Nhân viên Kho vận');

-- CreateTable
CREATE TABLE "Department" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "fullName" VARCHAR(100) NOT NULL,
    "email" VARCHAR(100),
    "role" "UserRole" NOT NULL,
    "departmentId" INTEGER NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Unit" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(50) NOT NULL,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Item" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "unitId" INTEGER NOT NULL,

    CONSTRAINT "Item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(100) NOT NULL,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequest" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "departmentId" INTEGER NOT NULL,
    "neededDate" DATE NOT NULL,
    "reason" VARCHAR(500),
    "status" "PRStatus" NOT NULL DEFAULT 'Nháp',
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PRLine" (
    "id" SERIAL NOT NULL,
    "prId" INTEGER NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unit" VARCHAR(50) NOT NULL,
    "note" VARCHAR(255),

    CONSTRAINT "PRLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "taxCode" VARCHAR(20),
    "address" VARCHAR(300),
    "contactPerson" VARCHAR(100),
    "phone" VARCHAR(20),
    "email" VARCHAR(100),
    "status" "SupplierStatus" NOT NULL DEFAULT 'Đang hoạt động',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RFQ" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "responseDeadline" DATE NOT NULL,
    "note" VARCHAR(500),
    "status" "RFQStatus" NOT NULL DEFAULT 'Nháp',
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RFQ_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RFQLine" (
    "id" SERIAL NOT NULL,
    "rfqId" INTEGER NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "prLineId" INTEGER NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,

    CONSTRAINT "RFQLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RFQSupplier" (
    "id" SERIAL NOT NULL,
    "rfqId" INTEGER NOT NULL,
    "supplierId" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "RFQSupplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "rfqSupplierId" INTEGER NOT NULL,
    "supplierRefNo" VARCHAR(50),
    "receivedDate" DATE NOT NULL,
    "leadTimeDays" INTEGER,
    "paymentTerms" VARCHAR(200),
    "totalAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "isSelected" BOOLEAN NOT NULL DEFAULT false,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationLine" (
    "id" SERIAL NOT NULL,
    "quotationId" INTEGER NOT NULL,
    "rfqLineId" INTEGER NOT NULL,
    "unitPrice" DECIMAL(18,2),
    "amount" DECIMAL(18,2),
    "noQuote" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "QuotationLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierSelection" (
    "id" SERIAL NOT NULL,
    "rfqLineId" INTEGER NOT NULL,
    "quotationLineId" INTEGER NOT NULL,
    "reason" VARCHAR(500),
    "selectedById" INTEGER NOT NULL,
    "selectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierSelection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseProposal" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "supplierId" INTEGER NOT NULL,
    "totalAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "submitCount" INTEGER NOT NULL DEFAULT 0,
    "note" VARCHAR(500),
    "status" "ProposalStatus" NOT NULL DEFAULT 'Nháp',
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProposalLine" (
    "id" SERIAL NOT NULL,
    "proposalId" INTEGER NOT NULL,
    "selectionId" INTEGER NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unitPrice" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "ProposalLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "proposalId" INTEGER NOT NULL,
    "expectedDeliveryDate" DATE NOT NULL,
    "deliveryAddress" VARCHAR(300) NOT NULL,
    "paymentTerms" VARCHAR(200),
    "totalAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "sendMethod" VARCHAR(50),
    "status" "POStatus" NOT NULL DEFAULT 'Đã tạo',
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "POLine" (
    "id" SERIAL NOT NULL,
    "poId" INTEGER NOT NULL,
    "proposalLineId" INTEGER NOT NULL,
    "orderedQty" DECIMAL(18,3) NOT NULL,
    "unitPrice" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "receivedQty" DECIMAL(18,3) NOT NULL DEFAULT 0,

    CONSTRAINT "POLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceipt" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "poId" INTEGER NOT NULL,
    "receivedDate" DATE NOT NULL,
    "deliveryNoteNo" VARCHAR(50),
    "warehouseId" INTEGER NOT NULL,
    "note" VARCHAR(500),
    "status" "GRStatus" NOT NULL DEFAULT 'Chờ kiểm tra',
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GRLine" (
    "id" SERIAL NOT NULL,
    "grId" INTEGER NOT NULL,
    "poLineId" INTEGER NOT NULL,
    "deliveredQty" DECIMAL(18,3) NOT NULL,
    "acceptedQty" DECIMAL(18,3),
    "rejectedQty" DECIMAL(18,3),

    CONSTRAINT "GRLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RejectedItem" (
    "id" SERIAL NOT NULL,
    "grLineId" INTEGER NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "note" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RejectedItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatusHistory" (
    "id" SERIAL NOT NULL,
    "prId" INTEGER,
    "rfqId" INTEGER,
    "proposalId" INTEGER,
    "poId" INTEGER,
    "grId" INTEGER,
    "fromStatus" VARCHAR(50),
    "toStatus" VARCHAR(50) NOT NULL,
    "changedById" INTEGER NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" VARCHAR(500),

    CONSTRAINT "StatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Department_code_key" ON "Department"("code");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_code_key" ON "Unit"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Item_code_key" ON "Item"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_code_key" ON "Warehouse"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequest_code_key" ON "PurchaseRequest"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PRLine_prId_lineNo_key" ON "PRLine"("prId", "lineNo");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_code_key" ON "Supplier"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_taxCode_key" ON "Supplier"("taxCode");

-- CreateIndex
CREATE UNIQUE INDEX "RFQ_code_key" ON "RFQ"("code");

-- CreateIndex
CREATE UNIQUE INDEX "RFQLine_rfqId_lineNo_key" ON "RFQLine"("rfqId", "lineNo");

-- CreateIndex
CREATE UNIQUE INDEX "RFQSupplier_rfqId_supplierId_key" ON "RFQSupplier"("rfqId", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_code_key" ON "Quotation"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_rfqSupplierId_key" ON "Quotation"("rfqSupplierId");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationLine_quotationId_rfqLineId_key" ON "QuotationLine"("quotationId", "rfqLineId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierSelection_rfqLineId_key" ON "SupplierSelection"("rfqLineId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseProposal_code_key" ON "PurchaseProposal"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_code_key" ON "PurchaseOrder"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_proposalId_key" ON "PurchaseOrder"("proposalId");

-- CreateIndex
CREATE UNIQUE INDEX "POLine_proposalLineId_key" ON "POLine"("proposalLineId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_code_key" ON "GoodsReceipt"("code");

-- CreateIndex
CREATE UNIQUE INDEX "GRLine_grId_poLineId_key" ON "GRLine"("grId", "poLineId");

-- CreateIndex
CREATE UNIQUE INDEX "RejectedItem_grLineId_key" ON "RejectedItem"("grLineId");

-- CreateIndex
CREATE INDEX "StatusHistory_prId_idx" ON "StatusHistory"("prId");

-- CreateIndex
CREATE INDEX "StatusHistory_rfqId_idx" ON "StatusHistory"("rfqId");

-- CreateIndex
CREATE INDEX "StatusHistory_proposalId_idx" ON "StatusHistory"("proposalId");

-- CreateIndex
CREATE INDEX "StatusHistory_poId_idx" ON "StatusHistory"("poId");

-- CreateIndex
CREATE INDEX "StatusHistory_grId_idx" ON "StatusHistory"("grId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Item" ADD CONSTRAINT "Item_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PRLine" ADD CONSTRAINT "PRLine_prId_fkey" FOREIGN KEY ("prId") REFERENCES "PurchaseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PRLine" ADD CONSTRAINT "PRLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RFQ" ADD CONSTRAINT "RFQ_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RFQLine" ADD CONSTRAINT "RFQLine_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RFQLine" ADD CONSTRAINT "RFQLine_prLineId_fkey" FOREIGN KEY ("prLineId") REFERENCES "PRLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RFQSupplier" ADD CONSTRAINT "RFQSupplier_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RFQSupplier" ADD CONSTRAINT "RFQSupplier_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_rfqSupplierId_fkey" FOREIGN KEY ("rfqSupplierId") REFERENCES "RFQSupplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLine" ADD CONSTRAINT "QuotationLine_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLine" ADD CONSTRAINT "QuotationLine_rfqLineId_fkey" FOREIGN KEY ("rfqLineId") REFERENCES "RFQLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierSelection" ADD CONSTRAINT "SupplierSelection_rfqLineId_fkey" FOREIGN KEY ("rfqLineId") REFERENCES "RFQLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierSelection" ADD CONSTRAINT "SupplierSelection_quotationLineId_fkey" FOREIGN KEY ("quotationLineId") REFERENCES "QuotationLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierSelection" ADD CONSTRAINT "SupplierSelection_selectedById_fkey" FOREIGN KEY ("selectedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseProposal" ADD CONSTRAINT "PurchaseProposal_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseProposal" ADD CONSTRAINT "PurchaseProposal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProposalLine" ADD CONSTRAINT "ProposalLine_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "PurchaseProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProposalLine" ADD CONSTRAINT "ProposalLine_selectionId_fkey" FOREIGN KEY ("selectionId") REFERENCES "SupplierSelection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "PurchaseProposal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "POLine" ADD CONSTRAINT "POLine_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "POLine" ADD CONSTRAINT "POLine_proposalLineId_fkey" FOREIGN KEY ("proposalLineId") REFERENCES "ProposalLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GRLine" ADD CONSTRAINT "GRLine_grId_fkey" FOREIGN KEY ("grId") REFERENCES "GoodsReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GRLine" ADD CONSTRAINT "GRLine_poLineId_fkey" FOREIGN KEY ("poLineId") REFERENCES "POLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RejectedItem" ADD CONSTRAINT "RejectedItem_grLineId_fkey" FOREIGN KEY ("grLineId") REFERENCES "GRLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_prId_fkey" FOREIGN KEY ("prId") REFERENCES "PurchaseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "PurchaseProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_grId_fkey" FOREIGN KEY ("grId") REFERENCES "GoodsReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusHistory" ADD CONSTRAINT "StatusHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
