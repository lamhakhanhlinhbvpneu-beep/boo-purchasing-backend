// Đề xuất mua hàng và phê duyệt (UC-10 – UC-15)
const router = require("express").Router();
const prisma = require("../db");
const { requireAuth } = require("../auth");
const { label, ROLE } = require("../enums");
const { wrap, bad, notFound, forbidden, fmtDay, fmtTime, num, nextCode, history, histOut, codeTx, LIST } = require("../util");

const SEL_INC = { rfqLine: { include: { rfq: true, prLine: { include: { pr: true, item: true } } } }, quotationLine: { include: { quotation: { include: { rfqSupplier: { include: { supplier: true } } } } } }, proposalLines: { include: { proposal: true } } };
const INC = {
  supplier: true, createdBy: true,
  lines: { include: { selection: { include: SEL_INC } }, orderBy: { id: "asc" } },
  history: { include: { changedBy: true }, orderBy: { changedAt: "desc" } },
  purchaseOrder: true,
};
// Số lượng còn được đề xuất của một lựa chọn (trừ các đề xuất còn hiệu lực khác)
const available = (sel, exceptProposalId) => num(sel.rfqLine.quantity) - sel.proposalLines
  .filter((p) => p.proposal.status !== "DA_HUY" && p.proposalId !== exceptProposalId).reduce((s, p) => s + num(p.quantity), 0);

function propOut(p) {
  const first = p.lines[0]?.selection;
  const q = first?.quotationLine.quotation;
  const rejects = p.history.filter((h) => h.toStatus === "Cần điều chỉnh");
  const last = rejects[0];
  return {
    code: p.code, supplier: p.supplier.code, quote: q?.code || "", rfq: first?.rfqLine.rfq.code || "",
    sourcePRs: [...new Set(p.lines.map((l) => l.selection.rfqLine.prLine.pr.code))],
    createdAt: fmtDay(p.createdAt), creator: p.createdBy.fullName, creatorId: p.createdById,
    submitCount: p.submitCount, rejectCount: rejects.length, status: label("ProposalStatus", p.status),
    reason: first?.reason || "", note: p.note || "", total: num(p.totalAmount),
    rejectReason: last?.reason || "", rejectBy: last?.changedBy?.fullName || "", rejectAt: last ? fmtTime(last.changedAt) : "",
    deliveryTerms: q ? [q.leadTimeDays != null ? `Giao ${q.leadTimeDays} ngày` : null, q.paymentTerms].filter(Boolean).join(" · ") : "",
    payment: q?.paymentTerms || "",
    po: p.purchaseOrder?.code || null,
    // Kết quả duyệt gần nhất của Quản lý (lịch sử xếp mới nhất trước) – để lọc theo kết quả duyệt gần nhất.
    // Đề xuất đã trình lại sau lần bị trả về thì đang chờ duyệt lại, chưa có kết quả mới -> null.
    lastDecision: ((h) => (h && h.toStatus !== "Chờ phê duyệt" ? { result: h.toStatus === "Được phê duyệt" ? "Được phê duyệt" : "Không phê duyệt", at: fmtDay(h.changedAt) } : null))(
      p.history.find((h) => ["Được phê duyệt", "Cần điều chỉnh", "Chờ phê duyệt"].includes(h.toStatus))),
    lines: p.lines.map((l) => ({ id: l.id, selectionId: l.selectionId, pr: l.selection.rfqLine.prLine.pr.code, item: l.selection.rfqLine.prLine.item.code,
      maxQty: available(l.selection, p.id), qty: num(l.quantity), price: num(l.unitPrice) })),
  };
}

router.get("/proposals", requireAuth(ROLE.MUA, ROLE.QL), wrap(async (req, res) => {
  const where = req.user.role === ROLE.QL ? { status: { not: "NHAP" } } : {};
  const list = await prisma.purchaseProposal.findMany({ where, relationLoadStrategy: LIST, include: INC, orderBy: { code: "desc" } });
  res.json(list.map(propOut));
}));

// Các dòng đã chọn NCC còn số lượng để đề xuất, nhóm theo nhà cung cấp
router.get("/proposals/candidates", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const sels = await prisma.supplierSelection.findMany({ where: { rfqLine: { rfq: { status: "DA_GUI" } } }, include: SEL_INC, orderBy: { id: "asc" } });
  const groups = new Map();
  for (const s of sels) {
    const left = available(s);
    if (left <= 0) continue;
    const q = s.quotationLine.quotation;
    const sup = q.rfqSupplier.supplier.code;
    if (!groups.has(sup)) groups.set(sup, { supplier: sup, quotes: new Set(), rfqs: new Set(), lines: [], reason: s.reason || "",
      terms: [q.leadTimeDays != null ? `Giao ${q.leadTimeDays} ngày` : null, q.paymentTerms].filter(Boolean).join(" · ") });
    const g = groups.get(sup);
    g.quotes.add(q.code); g.rfqs.add(s.rfqLine.rfq.code);
    g.lines.push({ selectionId: s.id, pr: s.rfqLine.prLine.pr.code, item: s.rfqLine.prLine.item.code, qty: left, price: num(s.quotationLine.unitPrice), quote: q.code, rfq: s.rfqLine.rfq.code });
  }
  res.json([...groups.values()].map((g) => ({ ...g, quotes: [...g.quotes], rfqs: [...g.rfqs] })));
}));

router.get("/proposals/:code", requireAuth(ROLE.MUA, ROLE.QL), wrap(async (req, res) => {
  const p = await prisma.purchaseProposal.findUnique({ where: { code: req.params.code }, include: INC });
  if (!p || (req.user.role === ROLE.QL && p.status === "NHAP")) throw notFound();
  res.json({ ...propOut(p), history: p.history.map(histOut) });
}));

// Kiểm tra danh sách dòng {selectionId, qty}: cùng NCC, không vượt số còn lại
async function buildLines(lines, exceptProposalId) {
  if (!Array.isArray(lines) || !lines.length) throw bad("Đề xuất cần ít nhất một mặt hàng");
  const sels = await prisma.supplierSelection.findMany({ where: { id: { in: lines.map((l) => Number(l.selectionId)) } }, include: SEL_INC });
  let supplierId = null; let total = 0;
  const data = lines.map((l) => {
    const s = sels.find((x) => x.id === Number(l.selectionId));
    if (!s) throw bad("Có mặt hàng không còn hợp lệ, vui lòng tải lại trang");
    const sup = s.quotationLine.quotation.rfqSupplier.supplierId;
    if (supplierId && supplierId !== sup) throw bad("Mỗi đề xuất chỉ dành cho một nhà cung cấp");
    supplierId = sup;
    const qty = Number(l.qty);
    const max = available(s, exceptProposalId);
    if (!(qty > 0) || qty > max) throw bad(`Số lượng ${s.rfqLine.prLine.item.code} phải từ 1 đến ${max.toLocaleString("vi-VN")}`);
    const price = num(s.quotationLine.unitPrice);
    total += qty * price;
    return { selectionId: s.id, quantity: qty, unitPrice: price, amount: qty * price };
  });
  return { data, supplierId, total };
}

router.post("/proposals", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const b = req.body || {};
  const v = await buildLines(b.lines);
  const p = await codeTx(async (tx) => {
    const code = await nextCode(tx, "purchaseProposal", "DX");
    const p = await tx.purchaseProposal.create({ data: { code, supplierId: v.supplierId, totalAmount: v.total, note: b.note || null, createdById: req.user.id,
      status: b.submit ? "CHO_PHE_DUYET" : "NHAP", submitCount: b.submit ? 1 : 0, lines: { create: v.data } } });
    await history(tx, { proposalId: p.id }, null, "Nháp", req.user.id, "Tạo mới");
    if (b.submit) await history(tx, { proposalId: p.id }, "Nháp", "Chờ phê duyệt", req.user.id);
    return p;
  });
  res.status(201).json({ code: p.code });
}));

router.put("/proposals/:code", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const b = req.body || {};
  const p = await prisma.purchaseProposal.findUnique({ where: { code: req.params.code } });
  if (!p) throw notFound();
  if (!["NHAP", "CAN_DIEU_CHINH"].includes(p.status)) throw bad("Đề xuất đang chờ duyệt hoặc đã duyệt nên không chỉnh sửa được");
  if (b.submit && p.status === "CAN_DIEU_CHINH" && !String(b.note || "").trim()) throw bad("Vui lòng ghi rõ nội dung đã điều chỉnh");
  const v = await buildLines(b.lines, p.id);
  if (v.supplierId !== p.supplierId) throw bad("Mỗi đề xuất chỉ dành cho một nhà cung cấp");
  await prisma.$transaction(async (tx) => {
    await tx.proposalLine.deleteMany({ where: { proposalId: p.id } });
    await tx.purchaseProposal.update({ where: { id: p.id }, data: { totalAmount: v.total, note: b.note || null, lines: { create: v.data },
      ...(b.submit ? { status: "CHO_PHE_DUYET", submitCount: { increment: 1 } } : {}) } });
    if (b.submit) await history(tx, { proposalId: p.id }, label("ProposalStatus", p.status), "Chờ phê duyệt", req.user.id, b.note);
  });
  res.json({ code: p.code });
}));

async function transition(req, from, to, roleCheck, reason) {
  const p = await prisma.purchaseProposal.findUnique({ where: { code: req.params.code } });
  if (!p) throw notFound();
  if (roleCheck) roleCheck(p);
  if (!from.includes(p.status)) throw bad(`Đề xuất đang ở trạng thái "${label("ProposalStatus", p.status)}" nên không thực hiện được thao tác này`);
  await prisma.$transaction(async (tx) => {
    await tx.purchaseProposal.update({ where: { id: p.id }, data: { status: to, ...(to === "CHO_PHE_DUYET" ? { submitCount: { increment: 1 } } : {}) } });
    await history(tx, { proposalId: p.id }, label("ProposalStatus", p.status), label("ProposalStatus", to), req.user.id, reason);
  });
}

router.post("/proposals/:code/submit", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  await transition(req, ["NHAP", "CAN_DIEU_CHINH"], "CHO_PHE_DUYET"); res.json({ ok: true });
}));
const notOwn = (req) => (p) => { if (p.createdById === req.user.id) throw forbidden("Bạn không thể tự phê duyệt đề xuất do mình lập"); };
router.post("/proposals/:code/approve", requireAuth(ROLE.QL), wrap(async (req, res) => {
  await transition(req, ["CHO_PHE_DUYET"], "DUOC_PHE_DUYET", notOwn(req)); res.json({ ok: true });
}));
router.post("/proposals/:code/reject", requireAuth(ROLE.QL), wrap(async (req, res) => {
  const reason = String(req.body?.reason || "").trim();
  if (!reason) throw bad("Vui lòng nhập lý do để người lập biết cần điều chỉnh gì");
  await transition(req, ["CHO_PHE_DUYET"], "CAN_DIEU_CHINH", notOwn(req), reason); res.json({ ok: true });
}));
router.post("/proposals/:code/cancel", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  // UC-15: hủy đề xuất chưa tạo PO, bắt buộc ghi lý do
  const reason = String(req.body?.reason || "").trim();
  if (!reason) throw bad("Vui lòng nhập lý do hủy đề xuất");
  await transition(req, ["NHAP", "CHO_PHE_DUYET", "CAN_DIEU_CHINH", "DUOC_PHE_DUYET"], "DA_HUY", null, reason); res.json({ ok: true });
}));

module.exports = { router };
