// Yêu cầu báo giá, báo giá, so sánh và lựa chọn NCC (UC-06 – UC-09)
const router = require("express").Router();
const prisma = require("../db");
const { requireAuth } = require("../auth");
const { label, ROLE } = require("../enums");
const { wrap, bad, notFound, fmtDate, fmtDay, todayVN, parseDate, num, nextCode, history, codeTx, LIST } = require("../util");
const { refreshPRs } = require("../trace");

const MUA = requireAuth(ROLE.MUA);
const INC = {
  createdBy: true,
  lines: { include: { prLine: { include: { pr: true, item: true } } }, orderBy: { lineNo: "asc" } },
  suppliers: { include: { supplier: true, quotation: true }, orderBy: { id: "asc" } },
};
const rfqOut = (r) => ({
  code: r.code, createdAt: fmtDay(r.createdAt), deadline: fmtDate(r.responseDeadline), creator: r.createdBy.fullName, note: r.note || "",
  status: label("RFQStatus", r.status),
  sourcePRs: [...new Set(r.lines.map((l) => l.prLine.pr.code))],
  lines: r.lines.map((l) => ({ id: l.id, prLineId: l.prLineId, pr: l.prLine.pr.code, item: l.prLine.item.code, qty: num(l.quantity), needed: fmtDate(l.prLine.pr.neededDate) })),
  suppliers: r.suppliers.map((s) => s.supplier.code),
  supplierInfo: r.suppliers.map((s) => ({ code: s.supplier.code, sentAt: s.sentAt ? fmtDay(s.sentAt) : "", quote: s.quotation?.code || null })),
  quoteCount: r.suppliers.filter((s) => s.quotation).length,
});
// Gộp dòng RFQ theo mặt hàng (giao diện và báo giá làm việc theo mặt hàng)
function byItem(lines) {
  const m = new Map();
  for (const l of lines) {
    const code = l.prLine.item.code;
    if (!m.has(code)) m.set(code, { item: code, qty: 0, needed: fmtDate(l.prLine.pr.neededDate), lineIds: [] });
    const g = m.get(code); g.qty += num(l.quantity); g.lineIds.push(l.id);
  }
  return [...m.values()];
}

router.get("/rfqs", MUA, wrap(async (req, res) => {
  const list = await prisma.rFQ.findMany({ relationLoadStrategy: LIST, include: INC, orderBy: { code: "desc" } });
  res.json(list.map(rfqOut));
}));

// Dòng PR đã tổng hợp nhưng chưa nằm trong RFQ nào còn hiệu lực
async function poolLines(exceptRfqId) {
  const lines = await prisma.pRLine.findMany({
    where: { pr: { status: { in: ["DA_TONG_HOP", "DANG_XU_LY"] } }, NOT: { rfqLines: { some: { rfq: { status: { not: "DA_HUY" }, ...(exceptRfqId ? { id: { not: exceptRfqId } } : {}) } } } } },
    include: { pr: true, item: true }, orderBy: [{ prId: "asc" }, { lineNo: "asc" }],
  });
  return lines.map((l) => ({ id: l.id, pr: l.pr.code, item: l.item.code, qty: num(l.quantity), needed: fmtDate(l.pr.neededDate) }));
}
router.get("/rfqs/pool", MUA, wrap(async (req, res) => {
  let except;
  if (req.query.rfq) except = (await prisma.rFQ.findUnique({ where: { code: String(req.query.rfq) } }))?.id;
  res.json(await poolLines(except));
}));

router.get("/rfqs/:code", MUA, wrap(async (req, res) => {
  const r = await prisma.rFQ.findUnique({ where: { code: req.params.code }, include: INC });
  if (!r) throw notFound();
  res.json({ ...rfqOut(r), items: byItem(r.lines) });
}));

async function validateRFQ(b, send, exceptRfqId) {
  const lineIds = (Array.isArray(b.lineIds) ? b.lineIds : []).map(Number);
  const supCodes = Array.isArray(b.suppliers) ? b.suppliers : [];
  const deadline = parseDate(b.deadline, "Hạn trả lời báo giá");
  if (send && !deadline) throw bad("Vui lòng chọn hạn trả lời báo giá");
  if (deadline && deadline <= todayVN()) throw bad("Hạn trả lời phải sau ngày hôm nay");
  if (send && !lineIds.length) throw bad("Vui lòng chọn ít nhất một mặt hàng cần báo giá");
  if (send && !supCodes.length) throw bad("Vui lòng chọn ít nhất một nhà cung cấp");
  const pool = await poolLines(exceptRfqId);
  for (const id of lineIds) if (!pool.some((p) => p.id === id)) throw bad("Có mặt hàng đã nằm trong yêu cầu báo giá khác, vui lòng tải lại trang");
  const sups = await prisma.supplier.findMany({ where: { code: { in: supCodes } } });
  if (sups.length !== supCodes.length || sups.some((s) => s.status !== "DANG_HOAT_DONG")) throw bad("Chỉ chọn được nhà cung cấp đang hợp tác");
  const prLines = await prisma.pRLine.findMany({ where: { id: { in: lineIds } } });
  return { deadline, note: b.note || null, prLines, sups };
}

async function writeLines(tx, rfqId, v) {
  await tx.rFQLine.deleteMany({ where: { rfqId } });
  await tx.rFQSupplier.deleteMany({ where: { rfqId } });
  let i = 0;
  for (const l of v.prLines) await tx.rFQLine.create({ data: { rfqId, lineNo: ++i, prLineId: l.id, quantity: l.quantity } });
  for (const s of v.sups) await tx.rFQSupplier.create({ data: { rfqId, supplierId: s.id } });
}
async function doSend(tx, rfqId, userId) {
  await tx.rFQ.update({ where: { id: rfqId }, data: { status: "DA_GUI" } });
  await tx.rFQSupplier.updateMany({ where: { rfqId }, data: { sentAt: new Date() } });
  await history(tx, { rfqId }, "Nháp", "Đã gửi", userId);
  const lines = await tx.rFQLine.findMany({ where: { rfqId }, include: { prLine: true } });
  await refreshPRs(tx, lines.map((l) => l.prLine.prId), userId);
}

router.post("/rfqs", MUA, wrap(async (req, res) => {
  const send = !!req.body?.send;
  const v = await validateRFQ(req.body || {}, send);
  const r = await codeTx(async (tx) => {
    const code = await nextCode(tx, "rFQ", "RFQ");
    const r = await tx.rFQ.create({ data: { code, responseDeadline: v.deadline, note: v.note, createdById: req.user.id } });
    await writeLines(tx, r.id, v);
    await history(tx, { rfqId: r.id }, null, "Nháp", req.user.id, "Tạo mới");
    if (send) await doSend(tx, r.id, req.user.id);
    return r;
  });
  res.status(201).json({ code: r.code });
}));

router.put("/rfqs/:code", MUA, wrap(async (req, res) => {
  const r = await prisma.rFQ.findUnique({ where: { code: req.params.code } });
  if (!r) throw notFound();
  if (r.status !== "NHAP") throw bad("Yêu cầu báo giá đã gửi nên không chỉnh sửa được");
  const send = !!req.body?.send;
  const v = await validateRFQ(req.body || {}, send, r.id);
  await prisma.$transaction(async (tx) => {
    await tx.rFQ.update({ where: { id: r.id }, data: { responseDeadline: v.deadline, note: v.note } });
    await writeLines(tx, r.id, v);
    if (send) await doSend(tx, r.id, req.user.id);
  });
  res.json({ code: r.code });
}));

router.post("/rfqs/:code/cancel", MUA, wrap(async (req, res) => {
  const r = await prisma.rFQ.findUnique({ where: { code: req.params.code } });
  if (!r) throw notFound();
  if (r.status === "DA_HUY") throw bad("Yêu cầu báo giá này đã được hủy");
  const reason = String(req.body?.reason || "").trim();
  if (!reason) throw bad("Vui lòng nhập lý do hủy yêu cầu báo giá");
  await prisma.$transaction(async (tx) => {
    // RFQ Nháp được hủy; RFQ Đã gửi chỉ hủy được khi chưa ghi nhận báo giá nào (UC-06, A2–A3)
    const quotes = await tx.quotation.count({ where: { rfqSupplier: { rfqId: r.id } } });
    if (quotes > 0) throw bad("Yêu cầu báo giá đã có báo giá được ghi nhận nên không hủy được");
    const n = await tx.rFQ.updateMany({ where: { id: r.id, status: r.status }, data: { status: "DA_HUY" } });
    if (!n.count) throw bad("Yêu cầu báo giá vừa được cập nhật, vui lòng tải lại trang");
    await history(tx, { rfqId: r.id }, label("RFQStatus", r.status), "Đã hủy", req.user.id, reason);
  });
  res.json({ ok: true });
}));

/* ---------- Báo giá ---------- */
async function loadRS(rfqCode, supCode) {
  const r = await prisma.rFQ.findUnique({ where: { code: rfqCode }, include: INC });
  if (!r) throw notFound();
  const rs = r.suppliers.find((s) => s.supplier.code === supCode);
  if (!rs) throw notFound("Nhà cung cấp này không nằm trong yêu cầu báo giá");
  const q = rs.quotation ? await prisma.quotation.findUnique({ where: { id: rs.quotation.id }, include: { lines: { include: { rfqLine: { include: { prLine: { include: { item: true } } } } } } } }) : null;
  return { r, rs, q };
}
function quoteOut(q) {
  const prices = {}; const skip = {};
  for (const l of q.lines) { const it = l.rfqLine.prLine.item.code; prices[it] = num(l.unitPrice); skip[it] = l.noQuote; }
  return { code: q.code, receivedAt: fmtDate(q.receivedDate), supplierRef: q.supplierRefNo || "", leadDays: q.leadTimeDays, payment: q.paymentTerms || "", prices, skip, selected: q.isSelected, total: num(q.totalAmount) };
}

router.get("/rfqs/:code/quotes/:sup", MUA, wrap(async (req, res) => {
  const { r, rs, q } = await loadRS(req.params.code, req.params.sup);
  res.json({ rfq: r.code, rfqStatus: label("RFQStatus", r.status), supplier: rs.supplier.code, rows: byItem(r.lines), quote: q ? quoteOut(q) : null });
}));

router.post("/rfqs/:code/quotes/:sup", MUA, wrap(async (req, res) => {
  const { r, rs, q } = await loadRS(req.params.code, req.params.sup);
  if (r.status !== "DA_GUI") throw bad("Chỉ nhập báo giá cho yêu cầu báo giá đã gửi");
  if (q?.isSelected) throw bad("Báo giá này đã được chọn để mua hàng nên không thể chỉnh sửa");
  const b = req.body || {};
  const receivedDate = parseDate(b.receivedAt, "Ngày nhận");
  if (!receivedDate) throw bad("Vui lòng chọn ngày nhận báo giá");
  if (receivedDate > todayVN()) throw bad("Ngày nhận không được sau ngày hôm nay");
  const leadTimeDays = b.leadDays === null || b.leadDays === undefined || b.leadDays === "" ? null : Number(b.leadDays);
  if (leadTimeDays !== null && !(leadTimeDays >= 0)) throw bad("Thời gian giao không hợp lệ");
  const groups = byItem(r.lines);
  let total = 0; let priced = 0;
  const lineData = [];
  for (const g of groups) {
    const skip = !!b.skip?.[g.item];
    const price = skip ? null : Number(b.prices?.[g.item]);
    if (!skip && !(price > 0)) throw bad(`Vui lòng nhập đơn giá lớn hơn 0 cho ${g.item}, hoặc đánh dấu "Không báo giá"`);
    if (!skip) priced++;
    for (const id of g.lineIds) {
      const rl = r.lines.find((l) => l.id === id);
      const amount = skip ? null : price * num(rl.quantity);
      total += amount || 0;
      lineData.push({ rfqLineId: id, unitPrice: price, amount, noQuote: skip });
    }
  }
  if (!priced) throw bad("Báo giá cần có đơn giá cho ít nhất một mặt hàng");
  const data = { supplierRefNo: b.supplierRef || null, receivedDate, leadTimeDays, paymentTerms: b.payment || null, totalAmount: total };
  const out = await codeTx(async (tx) => {
    if (q) {
      await tx.quotationLine.deleteMany({ where: { quotationId: q.id } });
      return tx.quotation.update({ where: { id: q.id }, data: { ...data, lines: { create: lineData } } });
    }
    const code = await nextCode(tx, "quotation", "BG");
    return tx.quotation.create({ data: { ...data, code, rfqSupplierId: rs.id, createdById: req.user.id, lines: { create: lineData } } });
  });
  res.json({ code: out.code });
}));

router.get("/quotations", MUA, wrap(async (req, res) => {
  const list = await prisma.quotation.findMany({ relationLoadStrategy: LIST,
    include: { rfqSupplier: { include: { rfq: { include: { lines: { include: { prLine: { include: { item: true, pr: true } } } } } }, supplier: true } }, lines: { include: { rfqLine: { include: { prLine: { include: { item: true, pr: true } } } } } } },
    orderBy: { code: "desc" },
  });
  res.json(list.map((q) => {
    const all = new Set(q.rfqSupplier.rfq.lines.map((l) => l.prLine.item.code));
    const quoted = new Set(q.lines.filter((l) => !l.noQuote).map((l) => l.rfqLine.prLine.item.code));
    return { code: q.code, rfq: q.rfqSupplier.rfq.code, supplier: q.rfqSupplier.supplier.code, receivedAt: fmtDate(q.receivedDate), leadDays: q.leadTimeDays, payment: q.paymentTerms || "",
      quotedLines: quoted.size, totalLines: all.size, total: num(q.totalAmount), selected: q.isSelected,
      prs: [...new Set(q.rfqSupplier.rfq.lines.map((l) => l.prLine.pr.code))], items: [...all] };
  }));
}));

/* ---------- So sánh và lựa chọn NCC ---------- */
async function loadCompare(code) {
  const r = await prisma.rFQ.findUnique({
    where: { code },
    include: {
      lines: { include: { prLine: { include: { item: true, pr: true } }, selection: { include: { quotationLine: { include: { quotation: { include: { rfqSupplier: { include: { supplier: true } } } } } }, proposalLines: { include: { proposal: true } } } } }, orderBy: { lineNo: "asc" } },
      suppliers: { include: { supplier: true, quotation: { include: { lines: true } } } },
    },
  });
  if (!r) throw notFound();
  return r;
}
router.get("/rfqs/:code/compare", MUA, wrap(async (req, res) => {
  const r = await loadCompare(req.params.code);
  const rows = byItem(r.lines);
  const quotes = r.suppliers.filter((s) => s.quotation).map((s) => {
    const prices = {};
    for (const g of rows) { const ql = s.quotation.lines.find((l) => l.rfqLineId === g.lineIds[0]); prices[g.item] = ql && !ql.noQuote ? num(ql.unitPrice) : null; }
    return { supplier: s.supplier.code, code: s.quotation.code, leadDays: s.quotation.leadTimeDays, payment: s.quotation.paymentTerms || "", prices };
  });
  const picks = {}; const locked = {}; const reasons = {};
  for (const g of rows) {
    const ls = r.lines.filter((l) => g.lineIds.includes(l.id));
    const sel = ls.find((l) => l.selection)?.selection;
    picks[g.item] = sel ? sel.quotationLine.quotation.rfqSupplier.supplier.code : null;
    locked[g.item] = ls.some((l) => l.selection?.proposalLines.some((p) => p.proposal.status !== "DA_HUY"));
    if (sel?.reason) reasons[picks[g.item]] = sel.reason;
  }
  res.json({ code: r.code, status: label("RFQStatus", r.status), rows, quotes, picks, locked, reasons });
}));

router.post("/rfqs/:code/selection", MUA, wrap(async (req, res) => {
  const r = await loadCompare(req.params.code);
  if (r.status !== "DA_GUI") throw bad("Chỉ chọn nhà cung cấp cho yêu cầu báo giá đã gửi");
  const picks = req.body?.picks || {};
  const reasons = req.body?.reasons || {};
  const rows = byItem(r.lines);
  const chosen = new Set(Object.values(picks).filter(Boolean));
  for (const s of chosen) if (!String(reasons[s] || "").trim()) throw bad("Vui lòng nhập lý do chọn cho từng nhà cung cấp");
  if (!chosen.size) throw bad("Vui lòng chọn nhà cung cấp cho ít nhất một mặt hàng");
  await prisma.$transaction(async (tx) => {
    for (const g of rows) {
      const ls = r.lines.filter((l) => g.lineIds.includes(l.id));
      const isLocked = ls.some((l) => l.selection?.proposalLines.some((p) => p.proposal.status !== "DA_HUY"));
      if (isLocked) continue; // mặt hàng đã nằm trong đề xuất: giữ nguyên lựa chọn
      const sup = picks[g.item];
      if (!sup) {
        // Bỏ chọn: chỉ xóa được lựa chọn chưa từng đưa vào đề xuất nào
        for (const l of ls) if (l.selection && !l.selection.proposalLines.length) await tx.supplierSelection.delete({ where: { id: l.selection.id } });
        continue;
      }
      const rs = r.suppliers.find((s) => s.supplier.code === sup && s.quotation);
      if (!rs) throw bad(`Nhà cung cấp được chọn cho ${g.item} chưa có báo giá`);
      for (const l of ls) {
        const ql = rs.quotation.lines.find((x) => x.rfqLineId === l.id);
        if (!ql || ql.noQuote) throw bad(`Nhà cung cấp được chọn không báo giá ${g.item}`);
        const data = { quotationLineId: ql.id, reason: String(reasons[sup]).trim(), selectedById: req.user.id, selectedAt: new Date() };
        if (l.selection) await tx.supplierSelection.update({ where: { id: l.selection.id }, data });
        else await tx.supplierSelection.create({ data: { ...data, rfqLineId: l.id } });
      }
    }
    // Cập nhật cờ "được chọn" của từng báo giá
    for (const s of r.suppliers.filter((x) => x.quotation)) {
      const n = await tx.supplierSelection.count({ where: { quotationLine: { quotationId: s.quotation.id } } });
      await tx.quotation.update({ where: { id: s.quotation.id }, data: { isSelected: n > 0 } });
    }
  });
  res.json({ ok: true });
}));

module.exports = { router };
