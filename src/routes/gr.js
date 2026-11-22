// Nhận hàng, kiểm tra hàng và theo dõi hàng không đạt (UC-21 – UC-24)
const router = require("express").Router();
const prisma = require("../db");
const { requireAuth } = require("../auth");
const { label, ROLE } = require("../enums");
const { wrap, bad, notFound, fmtDate, fmtDay, todayVN, parseDate, num, nextCode, history, histOut, codeTx, LIST } = require("../util");
const { refreshPRs } = require("../trace");

const KHO = requireAuth(ROLE.KHO);
const LINE_INC = { poLine: { include: { proposalLine: { include: { selection: { include: { rfqLine: { include: { prLine: { include: { item: true } } } } } } } } } }, rejectedItem: true };
const itemOf = (poLine) => poLine.proposalLine.selection.rfqLine.prLine.item.code;
const INC = { po: { include: { proposal: { include: { supplier: true } } } }, warehouse: true, createdBy: true, lines: { include: LINE_INC, orderBy: { id: "asc" } },
  history: { where: { toStatus: "Đã kiểm tra" }, select: { toStatus: true, changedAt: true } } };

// Số lượng đạt đã ghi nhận trước phiếu này (để hiển thị "Đã nhận trước"); tính gộp cho cả danh sách
async function acceptedBeforeMany(grs) {
  const lineIds = [...new Set(grs.flatMap((g) => g.lines.map((l) => l.poLineId)))];
  const prev = await prisma.gRLine.findMany({ where: { poLineId: { in: lineIds }, gr: { status: "DA_KIEM_TRA" } }, include: { gr: { select: { createdAt: true } } } });
  // Gom theo dòng PO để mỗi phiếu chỉ duyệt các lần nhận của chính dòng hàng của nó
  const byLine = new Map();
  for (const l of prev) { if (!byLine.has(l.poLineId)) byLine.set(l.poLineId, []); byLine.get(l.poLineId).push([l.gr.createdAt.getTime(), num(l.acceptedQty) || 0]); }
  return (g) => {
    const m = {}; const t = g.createdAt.getTime();
    for (const id of new Set(g.lines.map((l) => l.poLineId))) for (const [at, q] of byLine.get(id) || []) if (at < t) m[id] = (m[id] || 0) + q;
    return m;
  };
}
function grOut(g, before) {
  return {
    code: g.code, po: g.po.code, supplier: g.po.proposal.supplier.code, receivedAt: fmtDate(g.receivedDate), warehouse: g.warehouse.name,
    deliveryRef: g.deliveryNoteNo || "", note: g.note || "", status: label("GRStatus", g.status), creator: g.createdBy.fullName,
    inspectedAt: ((h) => (h ? fmtDay(h.changedAt) : ""))(g.history?.find((h) => h.toStatus === "Đã kiểm tra")),
    lines: g.lines.map((l) => ({ poLineId: l.poLineId, item: itemOf(l.poLine), ordered: num(l.poLine.orderedQty), receivedBefore: before[l.poLineId] || 0,
      delivered: num(l.deliveredQty), passed: num(l.acceptedQty), failed: num(l.rejectedQty), reason: l.rejectedItem?.reason || "" })),
  };
}

router.get("/grs", KHO, wrap(async (req, res) => {
  const list = await prisma.goodsReceipt.findMany({ relationLoadStrategy: LIST, include: INC, orderBy: { code: "desc" } });
  const before = await acceptedBeforeMany(list);
  res.json(list.map((g) => grOut(g, before(g))));
}));

// Số còn phải nhận của từng dòng PO (trừ phần đang chờ kiểm tra ở phiếu khác)
async function remaining(poId, exceptGrId) {
  const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, include: { lines: { include: { ...LINE_INC.poLine.include, grLines: { include: { gr: true } } }, orderBy: { id: "asc" } } } });
  return po.lines.map((l) => {
    const wait = l.grLines.filter((x) => x.gr.status === "CHO_KIEM_TRA" && x.grId !== exceptGrId).reduce((s, x) => s + num(x.deliveredQty), 0);
    return { poLineId: l.id, item: itemOf(l), qty: num(l.orderedQty), received: num(l.receivedQty), wait, left: num(l.orderedQty) - num(l.receivedQty) - wait };
  });
}

router.get("/grs/prefill", KHO, wrap(async (req, res) => {
  const po = await prisma.purchaseOrder.findUnique({ where: { code: String(req.query.po || "") }, include: { proposal: { include: { supplier: true } } } });
  if (!po) throw notFound("Không tìm thấy đơn mua hàng");
  if (!["DA_GUI_NCC", "NHAN_MOT_PHAN"].includes(po.status)) throw bad("Đơn mua hàng này không ở trạng thái chờ nhận hàng");
  let gr = null;
  if (req.query.gr) gr = await prisma.goodsReceipt.findUnique({ where: { code: String(req.query.gr) }, include: INC });
  res.json({ po: po.code, status: label("POStatus", po.status), supplier: po.proposal.supplier.code, location: (po.deliveryAddress || "").split(" – ")[0],
    rows: await remaining(po.id, gr?.id), gr: gr ? grOut(gr, (await acceptedBeforeMany([gr]))(gr)) : null });
}));

router.get("/grs/:code", KHO, wrap(async (req, res) => {
  const g = await prisma.goodsReceipt.findUnique({ where: { code: req.params.code }, include: { ...INC, history: { include: { changedBy: true }, orderBy: { changedAt: "desc" } } } });
  if (!g) throw notFound();
  res.json({ ...grOut(g, (await acceptedBeforeMany([g]))(g)), history: g.history.map(histOut) });
}));

async function grFields(b, po, exceptGrId) {
  const receivedDate = parseDate(b.receivedAt, "Ngày nhận");
  if (!receivedDate) throw bad("Vui lòng chọn ngày nhận");
  if (receivedDate > todayVN()) throw bad("Ngày nhận không được sau ngày hôm nay");
  if (po.sentAt) { const s = new Date(Date.UTC(po.sentAt.getUTCFullYear(), po.sentAt.getUTCMonth(), po.sentAt.getUTCDate())); if (receivedDate < s) throw bad("Ngày nhận không được trước ngày gửi PO cho nhà cung cấp"); }
  const wh = await prisma.warehouse.findFirst({ where: { name: String(b.warehouse || "") } });
  if (!wh) throw bad("Vui lòng chọn kho tiếp nhận");
  const rows = await remaining(po.id, exceptGrId);
  const lines = [];
  for (const r of rows) {
    const q = Number(b.qty?.[r.poLineId] ?? 0);
    if (!(q >= 0)) throw bad(`Số lượng giao của ${r.item} không hợp lệ`);
    if (q > r.left) throw bad(`Số lượng giao của ${r.item} vượt quá số còn phải nhận (tối đa ${r.left.toLocaleString("vi-VN")})`);
    if (q > 0) lines.push({ poLineId: r.poLineId, deliveredQty: q });
  }
  if (!lines.length) throw bad("Vui lòng nhập số lượng giao cho ít nhất một mặt hàng");
  return { data: { receivedDate, deliveryNoteNo: b.deliveryRef || null, warehouseId: wh.id, note: b.note || null }, lines };
}

router.post("/grs", KHO, wrap(async (req, res) => {
  const b = req.body || {};
  const po = await prisma.purchaseOrder.findUnique({ where: { code: String(b.po || "") } });
  if (!po) throw notFound("Không tìm thấy đơn mua hàng");
  if (!["DA_GUI_NCC", "NHAN_MOT_PHAN"].includes(po.status)) throw bad("Đơn mua hàng này không ở trạng thái chờ nhận hàng");
  const f = await grFields(b, po);
  const g = await codeTx(async (tx) => {
    const code = await nextCode(tx, "goodsReceipt", "GR");
    const g = await tx.goodsReceipt.create({ data: { ...f.data, code, poId: po.id, createdById: req.user.id, lines: { create: f.lines } } });
    await history(tx, { grId: g.id }, null, "Chờ kiểm tra", req.user.id, "Tạo mới");
    return g;
  });
  res.status(201).json({ code: g.code });
}));

router.put("/grs/:code", KHO, wrap(async (req, res) => {
  const g = await prisma.goodsReceipt.findUnique({ where: { code: req.params.code }, include: { po: true } });
  if (!g) throw notFound();
  if (g.status !== "CHO_KIEM_TRA") throw bad("Phiếu đã kiểm tra thì không chỉnh sửa được");
  const f = await grFields(req.body || {}, g.po, g.id);
  await prisma.$transaction(async (tx) => {
    await tx.gRLine.deleteMany({ where: { grId: g.id } });
    await tx.goodsReceipt.update({ where: { id: g.id }, data: { ...f.data, lines: { create: f.lines } } });
  });
  res.json({ code: g.code });
}));

// Kiểm tra hàng: cập nhật phiếu, PO, PR trong cùng một giao dịch (NFR-DAT-03)
router.post("/grs/:code/inspect", KHO, wrap(async (req, res) => {
  const g = await prisma.goodsReceipt.findUnique({ where: { code: req.params.code }, include: { lines: { include: { poLine: { include: { proposalLine: { include: { selection: { include: { rfqLine: { include: { prLine: { include: { item: true } } } } } } } } } } } } } });
  if (!g) throw notFound();
  if (g.status !== "CHO_KIEM_TRA") throw bad("Phiếu này đã được kiểm tra");
  const input = req.body?.lines || {};
  const results = g.lines.map((l) => {
    const it = itemOf(l.poLine);
    const v = input[l.poLineId] || input[it] || {};
    const passed = Number(v.passed);
    const delivered = num(l.deliveredQty);
    if (!(passed >= 0) || passed > delivered) throw bad(`Số lượng đạt của ${it} phải từ 0 đến ${delivered.toLocaleString("vi-VN")}`);
    const failed = delivered - passed;
    const reason = String(v.reason || "").trim();
    if (failed > 0 && !reason) throw bad(`Vui lòng nhập nguyên nhân cho hàng không đạt của ${it}`);
    return { l, passed, failed, reason };
  });
  await prisma.$transaction(async (tx) => {
    for (const r of results) {
      await tx.gRLine.update({ where: { id: r.l.id }, data: { acceptedQty: r.passed, rejectedQty: r.failed } });
      if (r.failed > 0) await tx.rejectedItem.create({ data: { grLineId: r.l.id, quantity: r.failed, reason: r.reason } });
      await tx.pOLine.update({ where: { id: r.l.poLineId }, data: { receivedQty: { increment: r.passed } } });
    }
    await tx.goodsReceipt.update({ where: { id: g.id }, data: { status: "DA_KIEM_TRA" } });
    await history(tx, { grId: g.id }, "Chờ kiểm tra", "Đã kiểm tra", req.user.id);
    const po = await tx.purchaseOrder.findUnique({ where: { id: g.poId }, include: { lines: { include: { proposalLine: { include: { selection: { include: { rfqLine: { include: { prLine: true } } } } } } } } } });
    const done = po.lines.every((l) => num(l.receivedQty) >= num(l.orderedQty));
    const anyReceived = po.lines.some((l) => num(l.receivedQty) > 0);
    const next = done ? "HOAN_TAT" : anyReceived ? "NHAN_MOT_PHAN" : po.status;
    if (next !== po.status) {
      await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: next } });
      await history(tx, { poId: po.id }, label("POStatus", po.status), label("POStatus", next), req.user.id, `Kiểm tra ${g.code}`);
    }
    await refreshPRs(tx, po.lines.map((l) => l.proposalLine.selection.rfqLine.prLine.prId), req.user.id);
  });
  res.json({ ok: true });
}));

// Hàng không đạt cần đổi trả / giao bù (UC-24, mức thiết kế)
router.get("/rejected-items", KHO, wrap(async (req, res) => {
  const list = await prisma.rejectedItem.findMany({ relationLoadStrategy: LIST, include: { grLine: { include: { gr: { include: { po: { include: { proposal: { include: { supplier: true } } } } } }, poLine: { include: LINE_INC.poLine.include } } } }, orderBy: { createdAt: "desc" } });
  res.json(list.map((r) => {
    const pl = r.grLine.poLine;
    return { at: fmtDay(r.createdAt), gr: r.grLine.gr.code, po: r.grLine.gr.po.code, sup: r.grLine.gr.po.proposal.supplier.code, item: pl.proposalLine.selection.rfqLine.prLine.item.code,
      failed: num(r.quantity), reason: r.reason, left: Math.max(0, Math.min(num(r.quantity), num(pl.orderedQty) - num(pl.receivedQty))) };
  }));
}));

module.exports = { router };
