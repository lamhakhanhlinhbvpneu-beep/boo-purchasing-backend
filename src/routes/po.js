// Đơn mua hàng (UC-16 – UC-20)
const router = require("express").Router();
const prisma = require("../db");
const { requireAuth } = require("../auth");
const { label, ROLE } = require("../enums");
const { wrap, bad, notFound, fmtDate, fmtDay, fmtTime, todayVN, parseDate, num, nextCode, history, histOut, codeTx, LIST } = require("../util");
const { WAREHOUSE_ADDR } = require("../constants");

const INC = {
  createdBy: true,
  proposal: { include: { supplier: true, lines: { include: { selection: { include: { rfqLine: { include: { prLine: { include: { pr: true } } } }, quotationLine: { include: { quotation: true } } } } } } } },
  lines: { include: { proposalLine: { include: { selection: { include: { rfqLine: { include: { prLine: { include: { item: true, pr: true } } } } } } } } }, orderBy: { id: "asc" } },
  receipts: { include: { lines: true }, orderBy: { code: "asc" } },
};
const location = (addr) => (addr || "").split(" – ")[0];
function poOut(p) {
  return {
    code: p.code, proposal: p.proposal.code, supplier: p.proposal.supplier.code,
    sourcePRs: [...new Set(p.lines.map((l) => l.proposalLine.selection.rfqLine.prLine.pr.code))],
    createdAt: fmtDay(p.createdAt), expectedDate: fmtDate(p.expectedDeliveryDate), location: location(p.deliveryAddress), address: p.deliveryAddress,
    payment: p.paymentTerms || "", additionalTerms: p.additionalTerms || "", note: p.note || "", status: label("POStatus", p.status),
    sentAt: p.sentAt ? fmtTime(p.sentAt) : "", sendMethod: p.sendMethod || "", total: num(p.totalAmount), creator: p.createdBy.fullName,
    lines: p.lines.map((l) => ({ id: l.id, item: l.proposalLine.selection.rfqLine.prLine.item.code, qty: num(l.orderedQty), price: num(l.unitPrice), received: num(l.receivedQty) })),
    grs: p.receipts.map((g) => ({ code: g.code, receivedAt: fmtDate(g.receivedDate), deliveryRef: g.deliveryNoteNo || "", status: label("GRStatus", g.status),
      delivered: g.lines.reduce((s, l) => s + num(l.deliveredQty), 0), passed: g.lines.reduce((s, l) => s + (num(l.acceptedQty) || 0), 0) })),
  };
}
const KHO_STATUSES = ["DA_GUI_NCC", "NHAN_MOT_PHAN"];

router.get("/pos", requireAuth(ROLE.MUA, ROLE.KHO), wrap(async (req, res) => {
  const where = req.user.role === ROLE.KHO ? { status: { in: KHO_STATUSES } } : {};
  const list = await prisma.purchaseOrder.findMany({ where, relationLoadStrategy: LIST, include: INC, orderBy: { code: "desc" } });
  res.json(list.map(poOut));
}));

// Dữ liệu điền sẵn khi tạo PO từ đề xuất đã duyệt
router.get("/pos/prefill", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const p = await prisma.purchaseProposal.findUnique({ where: { code: String(req.query.proposal || "") },
    include: { supplier: true, lines: { include: { selection: { include: { rfqLine: { include: { prLine: { include: { item: true } } } }, quotationLine: { include: { quotation: true } } } } }, orderBy: { id: "asc" } } } });
  if (!p) throw notFound("Không tìm thấy đề xuất");
  if (p.status !== "DUOC_PHE_DUYET") throw bad("Chỉ tạo PO từ đề xuất đã được phê duyệt");
  const q = p.lines[0]?.selection.quotationLine.quotation;
  res.json({ proposal: p.code, supplier: p.supplier.code, payment: q?.paymentTerms || "", total: num(p.totalAmount),
    lines: p.lines.map((l) => ({ id: l.id, item: l.selection.rfqLine.prLine.item.code, qty: num(l.quantity), price: num(l.unitPrice) })) });
}));

router.get("/pos/:code", requireAuth(ROLE.MUA, ROLE.KHO), wrap(async (req, res) => {
  const p = await prisma.purchaseOrder.findUnique({ where: { code: req.params.code }, include: { ...INC, history: { include: { changedBy: true }, orderBy: { changedAt: "desc" } } } });
  if (!p || (req.user.role === ROLE.KHO && !KHO_STATUSES.includes(p.status) && p.status !== "HOAN_TAT")) throw notFound();
  res.json({ ...poOut(p), history: p.history.map(histOut) });
}));

async function poFields(b) {
  const expected = parseDate(b.expectedDate, "Ngày giao dự kiến");
  if (!expected) throw bad("Vui lòng chọn ngày giao dự kiến");
  if (expected < todayVN()) throw bad("Ngày giao dự kiến phải từ hôm nay trở đi");
  const wh = await prisma.warehouse.findFirst({ where: { name: String(b.location || "") } });
  if (!wh) throw bad("Vui lòng chọn địa điểm giao hàng");
  return { expectedDeliveryDate: expected, deliveryAddress: WAREHOUSE_ADDR[wh.name] || wh.name, additionalTerms: b.additionalTerms || null, note: b.note || null };
}

router.post("/pos", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const b = req.body || {};
  const prop = await prisma.purchaseProposal.findUnique({ where: { code: String(b.proposal || "") }, include: { lines: { include: { selection: { include: { quotationLine: { include: { quotation: true } } } } } } } });
  if (!prop) throw notFound("Không tìm thấy đề xuất");
  if (prop.status !== "DUOC_PHE_DUYET") throw bad("Chỉ tạo PO từ đề xuất đã được phê duyệt");
  const f = await poFields(b);
  const po = await codeTx(async (tx) => {
    const code = await nextCode(tx, "purchaseOrder", "PO");
    const po = await tx.purchaseOrder.create({ data: { ...f, code, proposalId: prop.id, paymentTerms: prop.lines[0]?.selection.quotationLine.quotation.paymentTerms || null,
      totalAmount: prop.totalAmount, createdById: req.user.id,
      lines: { create: prop.lines.map((l) => ({ proposalLineId: l.id, orderedQty: l.quantity, unitPrice: l.unitPrice, amount: l.amount })) } } });
    await tx.purchaseProposal.update({ where: { id: prop.id }, data: { status: "DA_TAO_PO" } });
    await history(tx, { proposalId: prop.id }, "Được phê duyệt", "Đã tạo PO", req.user.id, `Tạo ${code}`);
    await history(tx, { poId: po.id }, null, "Đã tạo", req.user.id, `Tạo từ ${prop.code}`);
    return po;
  });
  res.status(201).json({ code: po.code });
}));

router.put("/pos/:code", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const p = await prisma.purchaseOrder.findUnique({ where: { code: req.params.code } });
  if (!p) throw notFound();
  if (p.status !== "DA_TAO") throw bad("PO đã gửi cho nhà cung cấp nên không chỉnh sửa được");
  await prisma.purchaseOrder.update({ where: { id: p.id }, data: await poFields(req.body || {}) });
  res.json({ code: p.code });
}));

router.post("/pos/:code/send", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const p = await prisma.purchaseOrder.findUnique({ where: { code: req.params.code } });
  if (!p) throw notFound();
  if (p.status !== "DA_TAO") throw bad("PO này đã được gửi hoặc đã hủy");
  const sentAt = req.body?.sentAt ? new Date(req.body.sentAt) : new Date();
  if (isNaN(sentAt) || sentAt > new Date(Date.now() + 60000)) throw bad("Thời điểm gửi không được sau thời điểm hiện tại");
  await prisma.$transaction(async (tx) => {
    await tx.purchaseOrder.update({ where: { id: p.id }, data: { status: "DA_GUI_NCC", sentAt, sendMethod: req.body?.method || null } });
    await history(tx, { poId: p.id }, "Đã tạo", "Đã gửi NCC", req.user.id, req.body?.method ? `Gửi qua ${req.body.method}` : null);
  });
  res.json({ ok: true });
}));

router.post("/pos/:code/cancel", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  // UC-20: hủy PO Đã tạo hoặc Đã gửi NCC khi chưa có phiếu nhận hàng nào, bắt buộc ghi lý do
  const p = await prisma.purchaseOrder.findUnique({ where: { code: req.params.code }, include: { _count: { select: { receipts: true } } } });
  if (!p) throw notFound();
  if (!["DA_TAO", "DA_GUI_NCC"].includes(p.status)) throw bad("Chỉ hủy được PO chưa nhận hàng");
  if (p._count.receipts > 0) throw bad("PO đã có phiếu nhận hàng nên không hủy được");
  const reason = String(req.body?.reason || "").trim();
  if (!reason) throw bad("Vui lòng nhập lý do hủy PO");
  await prisma.$transaction(async (tx) => {
    await tx.purchaseOrder.update({ where: { id: p.id }, data: { status: "DA_HUY" } });
    await history(tx, { poId: p.id }, label("POStatus", p.status), "Đã hủy", req.user.id, reason);
    // Mỗi đề xuất gắn với một PO: hủy PO thì đề xuất cũng hủy, các mặt hàng được đưa vào đề xuất mới
    await tx.purchaseProposal.update({ where: { id: p.proposalId }, data: { status: "DA_HUY" } });
    await history(tx, { proposalId: p.proposalId }, "Đã tạo PO", "Đã hủy", req.user.id, `Hủy ${p.code}`);
  });
  res.json({ ok: true });
}));

module.exports = { router };
