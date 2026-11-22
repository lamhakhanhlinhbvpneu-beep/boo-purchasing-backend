// Trang chủ theo vai trò, báo cáo đơn mua hàng và thống kê tổng hợp (UC-25)
const router = require("express").Router();
const prisma = require("../db");
const { requireAuth } = require("../auth");
const { label, ROLE } = require("../enums");
const { wrap, bad, fmtDay, fmtTime, parseDate, num } = require("../util");

function monthStartVN() {
  const now = new Date(Date.now() + 7 * 3600e3);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 7 * 3600e3);
}

router.get("/dashboard", requireAuth(), wrap(async (req, res) => {
  const u = req.user;
  const m0 = monthStartVN();
  // Khoảng "tháng này" dạng YYYY-MM-DD~YYYY-MM-DD để trang danh sách tự đặt sẵn bộ lọc
  const ymd = (d) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
  const month = `${ymd(m0)}~${ymd(new Date())}`;
  const q = (path, params) => `${path}?${new URLSearchParams(params)}`;
  // Số đề xuất có quyết định GẦN NHẤT của Quản lý là `to` và quyết định đó nằm trong tháng này
  // (khớp bộ lọc "Kết quả duyệt gần nhất" ở danh sách đề xuất); đề xuất đã trình lại thì không tính
  const lastDecisionCount = async (to) => {
    const hs = await prisma.statusHistory.findMany({ where: { proposalId: { not: null }, toStatus: { in: ["Được phê duyệt", "Cần điều chỉnh", "Chờ phê duyệt"] } },
      orderBy: [{ changedAt: "desc" }, { id: "desc" }], select: { proposalId: true, toStatus: true, changedAt: true } });
    const seen = new Set(); let n = 0;
    for (const h of hs) { if (seen.has(h.proposalId)) continue; seen.add(h.proposalId); if (h.toStatus === to && h.changedAt >= m0) n++; }
    return n;
  };
  let cards = []; let recent = [];
  const hist = (where, take = 6) => prisma.statusHistory.findMany({ where, take, orderBy: { changedAt: "desc" },
    include: { pr: { include: { department: true } }, rfq: { include: { suppliers: true } }, proposal: { include: { supplier: true } }, po: { include: { proposal: { include: { supplier: true } } } }, gr: { include: { po: true } } } });
  const toRow = (h) => {
    if (h.pr) return { code: h.pr.code, type: "PR", target: h.pr.reason || `Phòng ${h.pr.department.name}`, at: fmtTime(h.changedAt), status: label("PRStatus", h.pr.status), to: `/pr/${h.pr.code}` };
    if (h.rfq) return { code: h.rfq.code, type: "RFQ", target: `${h.rfq.suppliers.length} nhà cung cấp`, at: fmtTime(h.changedAt), status: label("RFQStatus", h.rfq.status), to: `/rfq/${h.rfq.code}` };
    if (h.proposal) return { code: h.proposal.code, type: "Đề xuất", target: `${h.proposal.supplier.name} · ${num(h.proposal.totalAmount).toLocaleString("vi-VN")} đ`, at: fmtTime(h.changedAt), status: label("ProposalStatus", h.proposal.status), to: `/proposals/${h.proposal.code}` };
    if (h.po) return { code: h.po.code, type: "PO", target: h.po.proposal.supplier.name, at: fmtTime(h.changedAt), status: label("POStatus", h.po.status), to: `/po/${h.po.code}` };
    if (h.gr) return { code: h.gr.code, type: "Phiếu nhận hàng", target: h.gr.po.code, at: fmtTime(h.changedAt), status: label("GRStatus", h.gr.status), to: `/gr/${h.gr.code}` };
    return null;
  };
  const uniq = (rows) => { const s = new Set(); return rows.filter((r) => r && !s.has(r.code) && s.add(r.code)).slice(0, 6); };

  if (u.role === ROLE.BPYC) {
    const c = (status) => prisma.purchaseRequest.count({ where: { departmentId: u.departmentId, status } });
    cards = [["PR nháp", await c("NHAP"), q("/pr", { status: "Nháp" })], ["PR đã gửi", await c("DA_GUI"), q("/pr", { status: "Đã gửi" })],
      ["PR đang xử lý mua hàng", await c("DANG_XU_LY"), q("/pr", { status: "Đang xử lý mua hàng" })], ["PR đã hoàn tất", await c("DA_HOAN_TAT"), q("/pr", { status: "Đã hoàn tất" })]];
    recent = uniq((await hist({ pr: { departmentId: u.departmentId } }, 20)).map(toRow));
  } else if (u.role === ROLE.MUA) {
    // Chỉ tính RFQ còn hạn phản hồi và còn NCC chưa gửi báo giá (RFQ quá hạn không còn "chờ")
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const rfqs = await prisma.rFQ.findMany({ where: { status: "DA_GUI", responseDeadline: { gte: today } }, include: { suppliers: { include: { quotation: true } } } });
    cards = [
      ["PR chờ tổng hợp", await prisma.purchaseRequest.count({ where: { status: "DA_GUI" } }), "/consolidate"],
      ["RFQ chờ báo giá", rfqs.filter((r) => r.suppliers.some((s) => !s.quotation)).length, q("/rfq", { waiting: "1" })],
      ["Đề xuất cần điều chỉnh", await prisma.purchaseProposal.count({ where: { status: "CAN_DIEU_CHINH" } }), q("/proposals", { status: "Cần điều chỉnh" })],
      ["PO chờ phát hành", await prisma.purchaseOrder.count({ where: { status: "DA_TAO" } }), q("/po", { status: "Đã tạo" })],
    ];
    recent = uniq((await hist({ OR: [{ prId: { not: null } }, { rfqId: { not: null } }, { proposalId: { not: null } }, { poId: { not: null } }] }, 30)).map(toRow));
  } else if (u.role === ROLE.QL) {
    const poValue = await prisma.purchaseOrder.aggregate({ _sum: { totalAmount: true }, where: { createdAt: { gte: m0 }, status: { not: "DA_HUY" } } });
    cards = [
      ["Đề xuất chờ phê duyệt", await prisma.purchaseProposal.count({ where: { status: "CHO_PHE_DUYET" } }), q("/proposals", { status: "Chờ phê duyệt" })],
      // Đếm theo kết quả duyệt gần nhất của từng đề xuất, quyết định trong tháng này
      ["Đã duyệt trong tháng", await lastDecisionCount("Được phê duyệt"), q("/proposals", { decision: "Được phê duyệt", decided: month })],
      ["Không phê duyệt trong tháng", await lastDecisionCount("Cần điều chỉnh"), q("/proposals", { decision: "Không phê duyệt", decided: month })],
      ["Giá trị PO tháng này (triệu đồng)", ((num(poValue._sum.totalAmount) || 0) / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 }), q("/reports", { type: "po", range: month })],
    ];
    recent = uniq((await hist({ proposalId: { not: null }, proposal: { status: { not: "NHAP" } } }, 20)).map(toRow));
  } else {
    const rej = await prisma.rejectedItem.findMany({ include: { grLine: { include: { poLine: true } } } });
    cards = [
      ["PO cần nhận", await prisma.purchaseOrder.count({ where: { status: { in: ["DA_GUI_NCC", "NHAN_MOT_PHAN"] } } }), "/po"], // trang PO của Kho chỉ gồm PO cần nhận
      ["Phiếu chờ kiểm tra", await prisma.goodsReceipt.count({ where: { status: "CHO_KIEM_TRA" } }), q("/gr", { status: "Chờ kiểm tra" })],
      ["Phiếu đã kiểm tra tháng này", await prisma.statusHistory.count({ where: { grId: { not: null }, toStatus: "Đã kiểm tra", changedAt: { gte: m0 } } }), q("/gr", { status: "Đã kiểm tra", inspected: month })],
      ["Dòng hàng còn phải giao bù", rej.filter((r) => num(r.grLine.poLine.receivedQty) < num(r.grLine.poLine.orderedQty)).length, q("/returns", { pending: "1" })],
    ];
    const grs = await prisma.goodsReceipt.findMany({ where: { status: "CHO_KIEM_TRA" }, include: { po: true }, orderBy: { code: "desc" } });
    const pos = await prisma.purchaseOrder.findMany({ where: { status: { in: ["DA_GUI_NCC", "NHAN_MOT_PHAN"] } }, include: { proposal: { include: { supplier: true } } }, orderBy: { expectedDeliveryDate: "asc" } });
    recent = [
      ...grs.map((g) => ({ code: g.code, type: "Phiếu nhận hàng", target: g.po.code, at: fmtDay(g.createdAt), status: label("GRStatus", g.status), to: `/gr/${g.code}/inspect` })),
      ...pos.map((p) => ({ code: p.code, type: "PO", target: p.proposal.supplier.name, at: require("../util").fmtDate(p.expectedDeliveryDate), status: label("POStatus", p.status), to: `/po/${p.code}` })),
    ].slice(0, 8);
  }
  res.json({ cards, recent });
}));

router.get("/reports/po", requireAuth(ROLE.MUA, ROLE.QL), wrap(async (req, res) => {
  const from = parseDate(req.query.from, "Từ ngày"); const to = parseDate(req.query.to, "Đến ngày");
  if (!from || !to) throw bad("Vui lòng chọn khoảng thời gian");
  if (to < from) throw bad("Ngày kết thúc phải sau ngày bắt đầu");
  if ((to - from) / 86400e3 > 366) throw bad("Vui lòng chọn khoảng thời gian không quá 12 tháng");
  const where = { createdAt: { gte: new Date(from.getTime() - 7 * 3600e3), lt: new Date(to.getTime() + 17 * 3600e3) } };
  if (req.query.supplier) where.proposal = { supplier: { code: String(req.query.supplier) } };
  const pos = await prisma.purchaseOrder.findMany({ where, include: { proposal: { include: { supplier: true } } }, orderBy: { code: "asc" } });
  const KEYS = { DA_TAO: "created", DA_GUI_NCC: "sent", NHAN_MOT_PHAN: "partial", HOAN_TAT: "done", DA_HUY: "cancelled" };
  const status = req.query.status ? Object.entries(require("../enums").MAPS.POStatus).find(([, v]) => v === req.query.status)?.[0] : null;
  const m = new Map();
  for (const p of pos) {
    if (status && p.status !== status) continue;
    const s = p.proposal.supplier.code;
    if (!m.has(s)) m.set(s, { sup: s, created: 0, sent: 0, partial: 0, done: 0, cancelled: 0, value: 0, pos: [] });
    const r = m.get(s); r[KEYS[p.status]]++; r.pos.push(p.code);
    if (p.status !== "DA_HUY") r.value += num(p.totalAmount);
  }
  res.json([...m.values()].sort((a, b) => b.value - a.value));
}));

// Thống kê tổng hợp mua hàng: hoạt động theo tháng, chỉ số hiệu quả, cơ cấu giá trị theo nhóm hàng
const GROUPS = { VAI: "Vải", PHU: "Phụ liệu may", NHA: "Nhãn mác & in ấn", IN: "Nhãn mác & in ấn", BB: "Bao bì", GC: "Gia công thành phẩm", CH: "Vật tư cửa hàng & marketing" };
const vnMonth = (d) => { const x = new Date(d.getTime() + 7 * 3600e3); return `${String(x.getUTCMonth() + 1).padStart(2, "0")}/${x.getUTCFullYear()}`; };
const dateMonth = (d) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

router.get("/reports/summary", requireAuth(ROLE.MUA, ROLE.QL), wrap(async (req, res) => {
  const from = parseDate(req.query.from, "Từ ngày"); const to = parseDate(req.query.to, "Đến ngày");
  if (!from || !to) throw bad("Vui lòng chọn khoảng thời gian");
  if (to < from) throw bad("Ngày kết thúc phải sau ngày bắt đầu");
  if ((to - from) / 86400e3 > 366) throw bad("Vui lòng chọn khoảng thời gian không quá 12 tháng");
  const ts = { gte: new Date(from.getTime() - 7 * 3600e3), lt: new Date(to.getTime() + 17 * 3600e3) };   // mốc giờ VN
  const ds = { gte: from, lte: to };                                                                        // cột kiểu ngày

  // Danh sách tháng trong khoảng
  const months = [];
  for (let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); d <= to; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push(dateMonth(d));
  const row = Object.fromEntries(months.map((m) => [m, { month: m, prSent: 0, rfqSent: 0, quotes: 0, submitted: 0, returned: 0, approved: 0, poSent: 0, poValue: 0, grs: 0, delivered: 0, accepted: 0 }]));
  const bump = (m, k, v = 1) => { if (row[m]) row[m][k] += v; };

  const [hist, quotes, pos, grs] = await Promise.all([
    prisma.statusHistory.findMany({ where: { changedAt: ts, OR: [{ prId: { not: null }, toStatus: "Đã gửi" }, { rfqId: { not: null }, toStatus: "Đã gửi" }, { proposalId: { not: null }, toStatus: { in: ["Chờ phê duyệt", "Cần điều chỉnh", "Được phê duyệt"] } }] } }),
    prisma.quotation.findMany({ where: { receivedDate: ds }, select: { receivedDate: true } }),
    prisma.purchaseOrder.findMany({ where: { sentAt: ts, status: { not: "DA_HUY" } }, include: { lines: { include: { proposalLine: { include: { selection: { include: { rfqLine: { include: { prLine: { include: { item: true } } } } } } } } } } } }),
    prisma.goodsReceipt.findMany({ where: { receivedDate: ds, status: "DA_KIEM_TRA" }, include: { lines: true } }),
  ]);
  for (const h of hist) {
    const m = vnMonth(h.changedAt);
    if (h.prId) bump(m, "prSent"); else if (h.rfqId) bump(m, "rfqSent");
    else bump(m, h.toStatus === "Chờ phê duyệt" ? "submitted" : h.toStatus === "Cần điều chỉnh" ? "returned" : "approved");
  }
  for (const q of quotes) bump(dateMonth(q.receivedDate), "quotes");
  const groups = new Map();
  for (const p of pos) {
    const m = vnMonth(p.sentAt); bump(m, "poSent"); bump(m, "poValue", num(p.totalAmount));
    for (const l of p.lines) {
      const code = l.proposalLine.selection.rfqLine.prLine.item.code;
      const g = GROUPS[code.split("-")[0]] || "Khác";
      if (!groups.has(g)) groups.set(g, { group: g, lines: 0, value: 0 });
      const x = groups.get(g); x.lines++; x.value += num(l.amount);
    }
  }
  for (const g of grs) {
    const m = dateMonth(g.receivedDate); bump(m, "grs");
    for (const l of g.lines) { bump(m, "delivered", num(l.deliveredQty)); bump(m, "accepted", num(l.acceptedQty) || 0); }
  }

  // Thời gian xử lý: từ lúc PR được gửi đến lúc PO đầu tiên phục vụ PR đó được gửi NCC
  const prIds = [...new Set(pos.flatMap((p) => p.lines.map((l) => l.proposalLine.selection.rfqLine.prLine.prId)))];
  const firstPO = new Map();
  if (prIds.length) {
    const all = await prisma.pOLine.findMany({ where: { po: { sentAt: { not: null } }, proposalLine: { selection: { rfqLine: { prLine: { prId: { in: prIds } } } } } },
      select: { po: { select: { sentAt: true } }, proposalLine: { select: { selection: { select: { rfqLine: { select: { prLine: { select: { prId: true } } } } } } } } } });
    for (const l of all) { const id = l.proposalLine.selection.rfqLine.prLine.prId; const t = l.po.sentAt; if (!firstPO.has(id) || t < firstPO.get(id)) firstPO.set(id, t); }
  }
  const sent = prIds.length ? await prisma.statusHistory.findMany({ where: { prId: { in: prIds }, toStatus: "Đã gửi" }, orderBy: { changedAt: "asc" } }) : [];
  const prSentAt = new Map(); for (const h of sent) if (!prSentAt.has(h.prId)) prSentAt.set(h.prId, h.changedAt);
  const leads = [];
  for (const [id, t] of firstPO) if (t >= ts.gte && t < ts.lt && prSentAt.has(id)) leads.push((t - prSentAt.get(id)) / 86400e3);

  // Giao đúng hạn: PO có lần giao đầu tiên trong kỳ, lần giao đó không trễ hơn ngày giao dự kiến
  const delivered = await prisma.purchaseOrder.findMany({ where: { receipts: { some: {} } }, select: { expectedDeliveryDate: true, receipts: { select: { receivedDate: true } } } });
  let doneIn = 0, onTime = 0;
  for (const p of delivered) {
    const first = new Date(Math.min(...p.receipts.map((g) => g.receivedDate.getTime())));
    if (first < from || first > to) continue;
    doneIn++; if (!p.expectedDeliveryDate || first <= p.expectedDeliveryDate) onTime++;
  }

  const rows = months.map((m) => row[m]);
  const total = (k) => rows.reduce((s, r) => s + r[k], 0);
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  res.json({
    kpi: {
      poValue: total("poValue"), poSent: total("poSent"), prSent: total("prSent"),
      leadDays: leads.length ? Math.round((leads.reduce((a, b) => a + b, 0) / leads.length) * 10) / 10 : null, leadCount: leads.length,
      onTimeRate: pct(onTime, doneIn), doneCount: doneIn,
      acceptRate: pct(total("accepted"), total("delivered")),
      returnRate: pct(total("returned"), total("submitted")),
    },
    months: rows.map((r) => ({ ...r, acceptRate: pct(r.accepted, r.delivered) })),
    groups: [...groups.values()].sort((a, b) => b.value - a.value),
  });
}));

module.exports = { router };
