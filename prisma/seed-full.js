// Nạp bộ dữ liệu mô phỏng đầy đủ (01/01 – 20/11/2026): npm run db:seed:full
// Dữ liệu được sinh bởi prisma/data/gen_data.py (Python) và lưu ở prisma/data/seed_data.json.
// CẢNH BÁO: lệnh này XÓA toàn bộ dữ liệu cũ trong cơ sở dữ liệu.
require("dotenv").config();
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const prisma = require("../src/db");

const DATE_COLS = new Set(["neededDate", "responseDeadline", "receivedDate", "expectedDeliveryDate"]);
const TS_COLS = new Set(["createdAt", "updatedAt", "sentAt", "selectedAt", "changedAt"]);
// Tên bảng -> tên thuộc tính trên Prisma Client
const MODEL = {
  Department: "department", User: "user", Unit: "unit", Item: "item", Warehouse: "warehouse", Supplier: "supplier",
  PurchaseRequest: "purchaseRequest", PRLine: "pRLine", RFQ: "rFQ", RFQLine: "rFQLine", RFQSupplier: "rFQSupplier",
  Quotation: "quotation", QuotationLine: "quotationLine", SupplierSelection: "supplierSelection", PurchaseProposal: "purchaseProposal",
  ProposalLine: "proposalLine", PurchaseOrder: "purchaseOrder", POLine: "pOLine", GoodsReceipt: "goodsReceipt", GRLine: "gRLine",
  RejectedItem: "rejectedItem", StatusHistory: "statusHistory",
};

function convert(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (v !== null && DATE_COLS.has(k)) out[k] = new Date(v + "T00:00:00.000Z");
    else if (v !== null && TS_COLS.has(k)) out[k] = new Date(v);
    else out[k] = v;
  }
  return out;
}

(async () => {
  const file = path.join(__dirname, "data", "seed_data.json");
  const { tables, generatedAt } = JSON.parse(fs.readFileSync(file, "utf8"));
  const names = Object.keys(tables);
  console.log(`Dữ liệu mô phỏng chốt tại ${generatedAt}. Xóa dữ liệu cũ…`);
  await prisma.$executeRawUnsafe(`TRUNCATE ${[...names].reverse().map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`);

  const passwordHash = await bcrypt.hash("Boo@MuaHang26", 10);
  for (const t of names) {
    let rows = tables[t].map(convert);
    if (t === "User") rows = rows.map((r) => ({ ...r, passwordHash }));
    for (let i = 0; i < rows.length; i += 1000) await prisma[MODEL[t]].createMany({ data: rows.slice(i, i + 1000) });
    // Đặt lại bộ đếm id để bản ghi tạo mới sau này không trùng
    if (rows.length) await prisma.$executeRawUnsafe(`SELECT setval(pg_get_serial_sequence('"${t}"', 'id'), (SELECT MAX(id) FROM "${t}"))`);
    console.log(`  ${t.padEnd(18)} ${rows.length}`);
  }
  console.log("Xong. Tài khoản đăng nhập dùng chung mật khẩu Boo@MuaHang26.");
  await prisma.$disconnect();
})().catch(async (e) => { console.error("LỖI:", e.message); await prisma.$disconnect(); process.exit(1); });
