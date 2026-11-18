// Nạp dữ liệu mẫu: npm run db:seed
// 1) Danh mục dùng chung và tài khoản demo (mật khẩu chung 123456)
// 2) Một kịch bản mua hàng hoàn chỉnh, chạy qua chính API để mọi quy tắc nghiệp vụ được áp dụng
// CẢNH BÁO: lệnh này XÓA toàn bộ dữ liệu cũ trong cơ sở dữ liệu.
require("dotenv").config();
const bcrypt = require("bcryptjs");
process.env.JWT_SECRET = process.env.JWT_SECRET || "seed-only-secret";
const prisma = require("../src/db");
const app = require("../src/app");

const DEPARTMENTS = [["TK", "Thiết kế"], ["SX", "Sản xuất"], ["KD", "Kinh doanh"], ["MH", "Mua hàng & Cung ứng"], ["KV", "Kho vận"], ["BGD", "Ban Giám đốc"]];
const UNITS = [["M", "Mét"], ["CAI", "Cái"], ["CUON", "Cuộn"]];
const ITEMS = [["VAI-001", "Vải cotton 100% trắng khổ 1m6", "M"], ["VAI-007", "Vải kaki be khổ 1m5", "M"], ["PHU-014", "Cúc nhựa 12mm", "CAI"], ["PHU-020", "Khóa kéo kim loại 18cm", "CAI"], ["CHI-003", "Chỉ may polyester đen", "CUON"]];
const WAREHOUSES = [["KTB", "Kho Tân Bình"], ["KBD", "Kho Bình Dương"]];
const SUPPLIERS = [
  ["NCC-0001", "Công ty TNHH Vải Thành Công", "0301234567", "Lê Văn C", "0901 234 567", "sales@vaithanhcong.vn", "45 Đường Lũy Bán Bích, Quận Tân Phú, TP. Hồ Chí Minh", "DANG_HOAT_DONG"],
  ["NCC-0002", "Công ty CP May Việt", "0312345678", "Phạm Thị D", "0908 345 678", "kinhdoanh@mayviet.vn", "12 Đường Cộng Hòa, Quận Tân Bình, TP. Hồ Chí Minh", "DANG_HOAT_DONG"],
  ["NCC-0003", "Xưởng Phụ liệu Hoàng Gia", "0315678901", "Võ Văn E", "0912 654 321", "hoanggia.pl@gmail.com", "88 Đường Tân Kỳ Tân Quý, Quận Bình Tân, TP. Hồ Chí Minh", "DANG_HOAT_DONG"],
  ["NCC-0004", "Xưởng Phụ liệu An Phát", "0316789012", "Đỗ Thị G", "0937 112 233", "anphat.phulieu@gmail.com", "21 Đường Lê Văn Khương, Quận 12, TP. Hồ Chí Minh", "DANG_HOAT_DONG"],
  ["NCC-0005", "Công ty TNHH Bao bì Minh Tâm", "0309876543", "Ngô Văn M", "0283 777 888", "info@baobiminhtam.vn", "5 Đường Kinh Dương Vương, Quận 6, TP. Hồ Chí Minh", "NGUNG_HOAT_DONG"],
];
const USERS = [
  ["tranthib", "Trần Thị B", "b.tran@boofashion.vn", "BO_PHAN_YEU_CAU", "TK"],
  ["dangvanp", "Đặng Văn P", "p.dang@boofashion.vn", "BO_PHAN_YEU_CAU", "SX"],
  ["buithil", "Bùi Thị L", "l.bui@boofashion.vn", "BO_PHAN_YEU_CAU", "KD"],
  ["nguyenvana", "Nguyễn Văn A", "a.nguyen@boofashion.vn", "NV_MUA_HANG", "MH"],
  ["hoangvanq", "Hoàng Văn Q", "q.hoang@boofashion.vn", "QUAN_LY", "BGD"],
  ["lethih", "Lê Thị H", "h.le@boofashion.vn", "NV_KHO_VAN", "KV"],
];

async function reset() {
  const tables = ["StatusHistory", "RejectedItem", "GRLine", "GoodsReceipt", "POLine", "PurchaseOrder", "ProposalLine", "PurchaseProposal", "SupplierSelection", "QuotationLine", "Quotation",
    "RFQSupplier", "RFQLine", "RFQ", "PRLine", "PurchaseRequest", "Supplier", "User", "Item", "Unit", "Warehouse", "Department"];
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

async function master() {
  const dep = {}; const unit = {};
  for (const [code, name] of DEPARTMENTS) dep[code] = (await prisma.department.create({ data: { code, name } })).id;
  for (const [code, name] of UNITS) unit[code] = (await prisma.unit.create({ data: { code, name } })).id;
  for (const [code, name, u] of ITEMS) await prisma.item.create({ data: { code, name, unitId: unit[u] } });
  for (const [code, name] of WAREHOUSES) await prisma.warehouse.create({ data: { code, name } });
  for (const [code, name, taxCode, contactPerson, phone, email, address, status] of SUPPLIERS) await prisma.supplier.create({ data: { code, name, taxCode, contactPerson, phone, email, address, status } });
  const passwordHash = await bcrypt.hash("123456", 10);
  for (const [username, fullName, email, role, d] of USERS) await prisma.user.create({ data: { username, fullName, email, role, passwordHash, departmentId: dep[d] } });
}

// ---- Kịch bản chạy qua API ----
let base;
const tokens = {};
async function call(user, method, path, body) {
  if (!tokens[user]) {
    const r = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: user, password: "123456" }) });
    tokens[user] = (await r.json()).token;
  }
  const r = await fetch(base + "/api" + path, { method, headers: { "content-type": "application/json", authorization: `Bearer ${tokens[user]}` }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}: ${j.error}`);
  return j;
}
const day = (n) => { const d = new Date(Date.now() + 7 * 3600e3 + n * 86400e3); return d.toISOString().slice(0, 10); };

async function scenario() {
  const A = "nguyenvana", Q = "hoangvanq", K = "lethih";
  // PR của các bộ phận
  const pr1 = await call("tranthib", "POST", "/prs", { submit: true, neededDate: day(14), reason: "Chuẩn bị mẫu cho bộ sưu tập Xuân 2027", lines: [{ item: "VAI-001", qty: 200, note: "Khổ 1m6" }, { item: "PHU-014", qty: 1000 }] });
  const pr2 = await call("dangvanp", "POST", "/prs", { submit: true, neededDate: day(16), reason: "Đơn hàng xuất khẩu tháng 12", lines: [{ item: "VAI-001", qty: 300 }, { item: "CHI-003", qty: 40 }] });
  const pr3 = await call("buithil", "POST", "/prs", { submit: true, neededDate: day(10), reason: "Quà tặng khách hàng cuối năm", lines: [{ item: "PHU-020", qty: 2000 }, { item: "VAI-007", qty: 100 }] });
  const pr4 = await call("dangvanp", "POST", "/prs", { submit: true, neededDate: day(8), reason: "Bổ sung chỉ may chuyền 2", lines: [{ item: "CHI-003", qty: 400 }] });
  const pr5 = await call("buithil", "POST", "/prs", { submit: true, neededDate: day(20), reason: "Hàng trưng bày cửa hàng", lines: [{ item: "PHU-014", qty: 3000 }] });
  await call("dangvanp", "POST", "/prs", { submit: true, neededDate: day(18), reason: "Bổ sung nguyên liệu chuyền 1", lines: [{ item: "VAI-007", qty: 600 }] });
  await call("tranthib", "POST", "/prs", { submit: true, neededDate: day(21), reason: "Phụ liệu mẫu áo khoác", lines: [{ item: "PHU-020", qty: 300 }] });
  await call("tranthib", "POST", "/prs", { submit: false, reason: "Mẫu thử phụ kiện", lines: [{ item: "PHU-020", qty: 150 }] });
  await call(A, "POST", "/prs/consolidate", { codes: [pr1.code, pr2.code, pr3.code, pr4.code, pr5.code] });

  const pool = await call(A, "GET", "/rfqs/pool");
  const ids = (prs) => pool.filter((l) => prs.includes(l.pr)).map((l) => l.id);
  const r1 = await call(A, "POST", "/rfqs", { send: true, deadline: day(6), note: "Giao hàng tại kho Tân Bình", lineIds: ids([pr1.code, pr2.code]), suppliers: ["NCC-0001", "NCC-0002", "NCC-0004"] });
  const r2 = await call(A, "POST", "/rfqs", { send: true, deadline: day(5), lineIds: ids([pr3.code]), suppliers: ["NCC-0001", "NCC-0003"] });
  const r3 = await call(A, "POST", "/rfqs", { send: true, deadline: day(4), lineIds: ids([pr4.code]), suppliers: ["NCC-0002", "NCC-0003"] });
  const r4 = await call(A, "POST", "/rfqs", { send: true, deadline: day(4), lineIds: ids([pr5.code]), suppliers: ["NCC-0003", "NCC-0004"] });

  const q = (rfq, sup, prices, extra = {}) => call(A, "POST", `/rfqs/${rfq}/quotes/${sup}`, { receivedAt: day(0), prices, skip: Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v == null])), ...extra });
  await q(r1.code, "NCC-0001", { "VAI-001": 45000, "PHU-014": 1500, "CHI-003": 31000 }, { supplierRef: "TC-BG-1711", leadDays: 10, payment: "Chuyển khoản 30 ngày" });
  await q(r1.code, "NCC-0002", { "VAI-001": 46000, "PHU-014": 1600, "CHI-003": 30000 }, { supplierRef: "MV-0417", leadDays: 7, payment: "Chuyển khoản 15 ngày" });
  await q(r1.code, "NCC-0004", { "VAI-001": 48000, "PHU-014": null, "CHI-003": null }, { supplierRef: "BG-AP/1125", leadDays: 7, payment: "Chuyển khoản 30 ngày" });
  await q(r2.code, "NCC-0001", { "PHU-020": 4500, "VAI-007": 41500 }, { leadDays: 7, payment: "Chuyển khoản 30 ngày" });
  await q(r2.code, "NCC-0003", { "PHU-020": 4200, "VAI-007": 41200 }, { supplierRef: "HG-0711", leadDays: 5, payment: "Chuyển khoản 15 ngày" });
  await q(r3.code, "NCC-0002", { "CHI-003": 30000 }, { leadDays: 5, payment: "Chuyển khoản 15 ngày" });
  await q(r3.code, "NCC-0003", { "CHI-003": 32500 }, { leadDays: 4, payment: "Thanh toán khi nhận hàng" });
  await q(r4.code, "NCC-0003", { "PHU-014": 1450 }, { leadDays: 6, payment: "Chuyển khoản 15 ngày" });
  await q(r4.code, "NCC-0004", { "PHU-014": 1550 }, { leadDays: 5, payment: "Chuyển khoản 30 ngày" });

  await call(A, "POST", `/rfqs/${r1.code}/selection`, { picks: { "VAI-001": "NCC-0001", "PHU-014": "NCC-0001", "CHI-003": "NCC-0002" }, reasons: { "NCC-0001": "Giá thấp nhất cả hai dòng, đối tác ổn định", "NCC-0002": "Giá chỉ may thấp nhất" } });
  await call(A, "POST", `/rfqs/${r2.code}/selection`, { picks: { "PHU-020": "NCC-0003", "VAI-007": "NCC-0003" }, reasons: { "NCC-0003": "Giá tốt, giao nhanh nhất" } });
  await call(A, "POST", `/rfqs/${r3.code}/selection`, { picks: { "CHI-003": "NCC-0002" }, reasons: { "NCC-0002": "Giá thấp nhất" } });
  await call(A, "POST", `/rfqs/${r4.code}/selection`, { picks: { "PHU-014": "NCC-0003" }, reasons: { "NCC-0003": "Giá thấp nhất, đã hợp tác ổn định" } });

  const groups = await call(A, "GET", "/proposals/candidates");
  const linesOf = (sup, rfq) => groups.find((g) => g.supplier === sup).lines.filter((l) => l.rfq === rfq).map((l) => ({ selectionId: l.selectionId, qty: l.qty }));
  // Đề xuất bị trả lại để điều chỉnh
  const d1 = await call(A, "POST", "/proposals", { submit: true, lines: linesOf("NCC-0001", r1.code) });
  await call(Q, "POST", `/proposals/${d1.code}/reject`, { reason: "Số lượng vải vượt nhu cầu tháng 12, giảm còn 400 mét" });
  // Đề xuất chờ phê duyệt
  await call(A, "POST", "/proposals", { submit: true, note: "Duy nhất đáp ứng thời gian giao 5 ngày", lines: linesOf("NCC-0003", r2.code) });
  // Đề xuất được duyệt -> PO đã gửi -> nhận một phần
  const d3 = await call(A, "POST", "/proposals", { submit: true, lines: linesOf("NCC-0002", r3.code) });
  await call(Q, "POST", `/proposals/${d3.code}/approve`);
  const p1 = await call(A, "POST", "/pos", { proposal: d3.code, expectedDate: day(4), location: "Kho Tân Bình", additionalTerms: "Giao kèm phiếu giao hàng ghi rõ số đơn đặt hàng" });
  await call(A, "POST", `/pos/${p1.code}/send`, { method: "Email" });
  const pre = await call(K, "GET", `/grs/prefill?po=${p1.code}`);
  const lid = pre.rows[0].poLineId;
  const g1 = await call(K, "POST", "/grs", { po: p1.code, receivedAt: day(0), deliveryRef: "PGH-MV-0899", warehouse: "Kho Tân Bình", qty: { [lid]: 180 } });
  await call(K, "POST", `/grs/${g1.code}/inspect`, { lines: { [lid]: { passed: 175, reason: "Sai màu so với mẫu duyệt" } } });
  await call(K, "POST", "/grs", { po: p1.code, receivedAt: day(0), deliveryRef: "PGH-MV-0911", warehouse: "Kho Tân Bình", qty: { [lid]: 60 } });
  // Đề xuất được duyệt -> PO đã nhận đủ (hoàn tất)
  const d4 = await call(A, "POST", "/proposals", { submit: true, lines: linesOf("NCC-0002", r1.code) });
  await call(Q, "POST", `/proposals/${d4.code}/approve`);
  const p2 = await call(A, "POST", "/pos", { proposal: d4.code, expectedDate: day(2), location: "Kho Bình Dương" });
  await call(A, "POST", `/pos/${p2.code}/send`, { method: "Email" });
  const pre2 = await call(K, "GET", `/grs/prefill?po=${p2.code}`);
  const q2 = Object.fromEntries(pre2.rows.map((r) => [r.poLineId, r.left]));
  const g3 = await call(K, "POST", "/grs", { po: p2.code, receivedAt: day(0), deliveryRef: "PGH-MV-0905", warehouse: "Kho Bình Dương", qty: q2 });
  await call(K, "POST", `/grs/${g3.code}/inspect`, { lines: Object.fromEntries(pre2.rows.map((r) => [r.poLineId, { passed: r.left }])) });
  // Đề xuất được duyệt -> PO vừa tạo, chưa gửi
  const d5 = await call(A, "POST", "/proposals", { submit: true, lines: linesOf("NCC-0003", r4.code) });
  await call(Q, "POST", `/proposals/${d5.code}/approve`);
  await call(A, "POST", "/pos", { proposal: d5.code, expectedDate: day(7), location: "Kho Tân Bình", additionalTerms: "Đóng gói theo từng túi 500 cái" });
}

(async () => {
  console.log("Xóa dữ liệu cũ…"); await reset();
  console.log("Nạp danh mục và tài khoản…"); await master();
  const server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  try { console.log("Chạy kịch bản mua hàng mẫu…"); await scenario(); } finally { server.close(); }
  const c = async (m) => prisma[m].count();
  console.log(`Xong: ${await c("purchaseRequest")} PR, ${await c("rFQ")} RFQ, ${await c("quotation")} báo giá, ${await c("purchaseProposal")} đề xuất, ${await c("purchaseOrder")} PO, ${await c("goodsReceipt")} phiếu nhận hàng.`);
  await prisma.$disconnect();
})().catch(async (e) => { console.error("LỖI:", e.message); await prisma.$disconnect(); process.exit(1); });
