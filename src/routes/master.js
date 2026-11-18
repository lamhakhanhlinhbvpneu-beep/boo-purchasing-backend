// Danh mục dùng chung và nhà cung cấp (UC-05)
const router = require("express").Router();
const prisma = require("../db");
const { requireAuth } = require("../auth");
const { label, key, ROLE } = require("../enums");
const { wrap, bad, notFound, fmtDay, nextSupplierCode, num } = require("../util");

const supOut = (s) => ({ code: s.code, name: s.name, taxCode: s.taxCode || "", contact: s.contactPerson || "", phone: s.phone || "", email: s.email || "", address: s.address || "", status: label("SupplierStatus", s.status) });

router.get("/lookups", requireAuth(), wrap(async (req, res) => {
  const [items, suppliers, departments, warehouses] = await Promise.all([
    prisma.item.findMany({ include: { unit: true }, orderBy: { code: "asc" } }),
    prisma.supplier.findMany({ orderBy: { code: "asc" } }),
    prisma.department.findMany({ orderBy: { id: "asc" } }),
    prisma.warehouse.findMany({ orderBy: { id: "asc" } }),
  ]);
  res.json({
    items: items.map((i) => ({ code: i.code, name: i.name, spec: "", unit: i.unit.name })),
    suppliers: suppliers.map(supOut),
    departments: departments.map((d) => d.name),
    warehouses: warehouses.map((w) => w.name),
  });
}));

const MUA = requireAuth(ROLE.MUA);

router.get("/suppliers", MUA, wrap(async (req, res) => {
  const list = await prisma.supplier.findMany({ orderBy: { code: "asc" } });
  res.json(list.map(supOut));
}));

router.get("/suppliers/:code", MUA, wrap(async (req, res) => {
  const s = await prisma.supplier.findUnique({
    where: { code: req.params.code },
    include: { rfqs: { include: { rfq: true, quotation: { include: { lines: true } } }, orderBy: { id: "desc" } } },
  });
  if (!s) throw notFound("Không tìm thấy nhà cung cấp");
  const rfqs = s.rfqs.filter((x) => x.rfq.status !== "NHAP").map((x) => ({
    code: x.rfq.code, createdAt: fmtDay(x.sentAt || x.rfq.createdAt), deadline: x.rfq.responseDeadline ? fmtDayUTC(x.rfq.responseDeadline) : "",
    status: label("RFQStatus", x.rfq.status), quote: x.quotation?.code || null,
  }));
  const quotes = s.rfqs.filter((x) => x.quotation).map((x) => ({
    code: x.quotation.code, rfq: x.rfq.code, receivedAt: fmtDayUTC(x.quotation.receivedDate), leadDays: x.quotation.leadTimeDays, selected: x.quotation.isSelected,
  }));
  res.json({ ...supOut(s), rfqs, quotes });
}));
const fmtDayUTC = require("../util").fmtDate;

function supplierData(b) {
  const name = String(b.name || "").trim();
  if (!name) throw bad("Vui lòng nhập tên nhà cung cấp");
  const taxCode = String(b.taxCode || "").trim() || null;
  if (taxCode && !/^\d{10}(\d{3})?$/.test(taxCode)) throw bad("Mã số thuế gồm 10 hoặc 13 chữ số");
  return { name, taxCode, address: b.address || null, contactPerson: b.contact || null, phone: b.phone || null, email: b.email || null };
}
async function checkTax(taxCode, exceptCode) {
  if (!taxCode) return;
  const dup = await prisma.supplier.findUnique({ where: { taxCode } });
  if (dup && dup.code !== exceptCode) throw bad(`Mã số thuế này đã có trong danh sách (${dup.name})`);
}

router.post("/suppliers", MUA, wrap(async (req, res) => {
  const data = supplierData(req.body || {});
  await checkTax(data.taxCode);
  const s = await prisma.$transaction(async (tx) => tx.supplier.create({ data: { ...data, code: await nextSupplierCode(tx) } }));
  res.status(201).json(supOut(s));
}));

router.put("/suppliers/:code", MUA, wrap(async (req, res) => {
  const data = supplierData(req.body || {});
  await checkTax(data.taxCode, req.params.code);
  const s = await prisma.supplier.update({ where: { code: req.params.code }, data });
  res.json(supOut(s));
}));

router.post("/suppliers/:code/status", MUA, wrap(async (req, res) => {
  const status = key("SupplierStatus", req.body?.status);
  if (!status) throw bad("Trạng thái không hợp lệ");
  const s = await prisma.supplier.update({ where: { code: req.params.code }, data: { status } });
  res.json(supOut(s));
}));

module.exports = { router, supOut, num };
