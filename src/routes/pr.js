// Yêu cầu mua hàng và tổng hợp nhu cầu (UC-01 – UC-04)
const router = require("express").Router();
const prisma = require("../db");
const { requireAuth } = require("../auth");
const { label, key, ROLE } = require("../enums");
const { wrap, bad, notFound, forbidden, fmtDate, fmtDay, todayVN, parseDate, num, nextCode, history, histOut, codeTx, LIST } = require("../util");

const INC = { department: true, createdBy: true, lines: { include: { item: true }, orderBy: { lineNo: "asc" } } };
const prOut = (p) => ({
  code: p.code, department: p.department.name, creator: p.createdBy.fullName, createdAt: fmtDay(p.createdAt),
  neededDate: fmtDate(p.neededDate), reason: p.reason || "", status: label("PRStatus", p.status),
  lines: p.lines.map((l) => ({ id: l.id, item: l.item.code, qty: num(l.quantity), note: l.note || "" })),
});

// Bộ phận yêu cầu chỉ thấy PR của bộ phận mình; Mua hàng thấy PR đã gửi của mọi bộ phận
function scope(u) {
  if (u.role === ROLE.BPYC) return { departmentId: u.departmentId };
  return { status: { not: "NHAP" } };
}

router.get("/prs", requireAuth(ROLE.BPYC, ROLE.MUA), wrap(async (req, res) => {
  const list = await prisma.purchaseRequest.findMany({ where: scope(req.user), relationLoadStrategy: LIST, include: INC, orderBy: { code: "desc" } });
  res.json(list.map(prOut));
}));

router.get("/prs/consolidation", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const list = await prisma.purchaseRequest.findMany({ where: { status: "DA_GUI" }, include: INC, orderBy: { code: "asc" } });
  res.json(list.map(prOut));
}));

router.post("/prs/consolidate", requireAuth(ROLE.MUA), wrap(async (req, res) => {
  const codes = Array.isArray(req.body?.codes) ? req.body.codes : [];
  if (!codes.length) throw bad("Vui lòng chọn ít nhất một PR để tổng hợp");
  await prisma.$transaction(async (tx) => {
    const prs = await tx.purchaseRequest.findMany({ where: { code: { in: codes } } });
    if (prs.length !== codes.length || prs.some((p) => p.status !== "DA_GUI")) throw bad("Có PR đã được tổng hợp hoặc không còn ở trạng thái Đã gửi, vui lòng tải lại trang");
    for (const p of prs) {
      await tx.purchaseRequest.update({ where: { id: p.id }, data: { status: "DA_TONG_HOP" } });
      await history(tx, { prId: p.id }, "Đã gửi", "Đã tổng hợp", req.user.id);
    }
  });
  res.json({ ok: true, count: codes.length });
}));

router.get("/prs/:code", requireAuth(ROLE.BPYC, ROLE.MUA), wrap(async (req, res) => {
  const p = await prisma.purchaseRequest.findFirst({
    where: { code: req.params.code, ...scope(req.user) },
    include: {
      ...INC,
      history: { include: { changedBy: true }, orderBy: { changedAt: "desc" } },
      lines: { include: { item: true, rfqLines: { include: { rfq: true, selection: { include: { proposalLines: { include: { proposal: true, poLine: { include: { po: true } } } } } } } } }, orderBy: { lineNo: "asc" } },
    },
  });
  if (!p) throw notFound();
  const rel = new Map();
  for (const l of p.lines) for (const r of l.rfqLines) {
    rel.set(r.rfq.code, { code: r.rfq.code, type: "Yêu cầu báo giá", status: label("RFQStatus", r.rfq.status), to: `/rfq/${r.rfq.code}` });
    for (const pl of r.selection?.proposalLines || []) {
      rel.set(pl.proposal.code, { code: pl.proposal.code, type: "Đề xuất mua hàng", status: label("ProposalStatus", pl.proposal.status), to: `/proposals/${pl.proposal.code}` });
      if (pl.poLine) rel.set(pl.poLine.po.code, { code: pl.poLine.po.code, type: "Đơn mua hàng", status: label("POStatus", pl.poLine.po.status), to: `/po/${pl.poLine.po.code}` });
    }
  }
  res.json({ ...prOut(p), history: p.history.map(histOut), related: [...rel.values()] });
}));

// Kiểm tra dữ liệu PR; submit = true khi gửi (bắt buộc đủ thông tin)
async function validate(b, submit) {
  const lines = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && l.item);
  if (!lines.length) throw bad("PR cần ít nhất một dòng hàng");
  const items = await prisma.item.findMany({ where: { code: { in: lines.map((l) => l.item) } }, include: { unit: true } });
  const out = lines.map((l, i) => {
    const it = items.find((x) => x.code === l.item);
    if (!it) throw bad(`Dòng ${i + 1}: mặt hàng không tồn tại`);
    const q = Number(l.qty);
    if (!(q > 0)) throw bad(`Dòng ${i + 1}: số lượng phải lớn hơn 0`);
    return { lineNo: i + 1, itemId: it.id, quantity: q, unit: it.unit.name, note: l.note || null };
  });
  const neededDate = parseDate(b.neededDate, "Ngày cần hàng");
  if (neededDate && neededDate < todayVN()) throw bad("Ngày cần hàng phải từ hôm nay trở đi");
  if (submit && !neededDate) throw bad("Vui lòng chọn ngày cần hàng");
  const reason = String(b.reason || "").trim();
  if (submit && !reason) throw bad("Vui lòng nhập lý do mua hàng");
  return { lines: out, neededDate, reason: reason || null };
}

router.post("/prs", requireAuth(ROLE.BPYC), wrap(async (req, res) => {
  const submit = !!req.body?.submit;
  const v = await validate(req.body || {}, submit);
  const pr = await codeTx(async (tx) => {
    const code = await nextCode(tx, "purchaseRequest", "PR");
    const p = await tx.purchaseRequest.create({
      data: { code, departmentId: req.user.departmentId, neededDate: v.neededDate, reason: v.reason, status: submit ? "DA_GUI" : "NHAP", createdById: req.user.id, lines: { create: v.lines } },
    });
    await history(tx, { prId: p.id }, null, "Nháp", req.user.id, "Tạo mới");
    if (submit) await history(tx, { prId: p.id }, "Nháp", "Đã gửi", req.user.id);
    return p;
  });
  res.status(201).json({ code: pr.code });
}));

router.put("/prs/:code", requireAuth(ROLE.BPYC), wrap(async (req, res) => {
  const p = await prisma.purchaseRequest.findUnique({ where: { code: req.params.code } });
  if (!p || p.departmentId !== req.user.departmentId) throw notFound();
  if (p.status !== "NHAP") throw bad("PR đã gửi nên không chỉnh sửa được nữa");
  const submit = !!req.body?.submit;
  const v = await validate(req.body || {}, submit);
  await prisma.$transaction(async (tx) => {
    await tx.pRLine.deleteMany({ where: { prId: p.id } });
    await tx.purchaseRequest.update({ where: { id: p.id }, data: { neededDate: v.neededDate, reason: v.reason, status: submit ? "DA_GUI" : "NHAP", lines: { create: v.lines } } });
    if (submit) await history(tx, { prId: p.id }, "Nháp", "Đã gửi", req.user.id);
  });
  res.json({ code: p.code });
}));

router.post("/prs/:code/submit", requireAuth(ROLE.BPYC), wrap(async (req, res) => {
  const p = await prisma.purchaseRequest.findUnique({ where: { code: req.params.code }, include: INC });
  if (!p || p.departmentId !== req.user.departmentId) throw notFound();
  if (p.status !== "NHAP") throw bad("PR này đã được gửi");
  await validate({ neededDate: p.neededDate && p.neededDate.toISOString(), reason: p.reason, lines: p.lines.map((l) => ({ item: l.item.code, qty: num(l.quantity), note: l.note })) }, true);
  await prisma.$transaction(async (tx) => {
    await tx.purchaseRequest.update({ where: { id: p.id }, data: { status: "DA_GUI" } });
    await history(tx, { prId: p.id }, "Nháp", "Đã gửi", req.user.id);
  });
  res.json({ ok: true });
}));

module.exports = { router, forbidden, key };
