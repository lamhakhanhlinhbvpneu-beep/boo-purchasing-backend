// Trang chủ theo vai trò và báo cáo đơn mua hàng (UC-25)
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
    cards = [["PR nháp", await c("NHAP"), "/pr"], ["PR đã gửi", await c("DA_GUI"), "/pr"], ["PR đang xử lý mua hàng", await c("DANG_XU_LY"), "/pr"], ["PR đã hoàn tất", await c("DA_HOAN_TAT"), "/pr"]];
    recent = uniq((await hist({ pr: { departmentId: u.departmentId } }, 20)).map(toRow));
  } else if (u.role === ROLE.MUA) {
    const rfqs = await prisma.rFQ.findMany({ where: { status: "DA_GUI" }, include: { suppliers: { include: { quotation: true } } } });
    cards = [
      ["PR chờ tổng hợp", await prisma.purchaseRequest.count({ where: { status: "DA_GUI" } }), "/consolidate"],
      ["RFQ chờ báo giá", rfqs.filter((r) => r.suppliers.some((s) => !s.quotation)).length, "/rfq"],
      ["Đề xuất cần điều chỉnh", await prisma.purchaseProposal.count({ where: { status: "CAN_DIEU_CHINH" } }), "/proposals"],
      ["PO chờ phát hành", await prisma.purchaseOrder.count({ where: { status: "DA_TAO" } }), "/po"],
    ];
    recent = uniq((await hist({ OR: [{ prId: { not: null } }, { rfqId: { not: null } }, { proposalId: { not: null } }, { poId: { not: null } }] }, 30)).map(toRow));
  } else if (u.role === ROLE.QL) {
    const poValue = await prisma.purchaseOrder.aggregate({ _sum: { totalAmount: true }, where: { createdAt: { gte: m0 }, status: { not: "DA_HUY" } } });
    cards = [
      ["Đề xuất chờ phê duyệt", await prisma.purchaseProposal.count({ where: { status: "CHO_PHE_DUYET" } }), "/proposals"],
      ["Đã duyệt trong tháng", await prisma.statusHistory.count({ where: { proposalId: { not: null }, toStatus: "Được phê duyệt", changedAt: { gte: m0 } } }), "/proposals"],
      ["Không phê duyệt trong tháng", await prisma.statusHistory.count({ where: { proposalId: { not: null }, toStatus: "Cần điều chỉnh", changedAt: { gte: m0 } } }), "/proposals"],
      ["Giá trị PO tháng này (triệu đồng)", ((num(poValue._sum.totalAmount) || 0) / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 }), "/reports"],
    ];
    recent = uniq((await hist({ proposalId: { not: null }, proposal: { status: { not: "NHAP" } } }, 20)).map(toRow));
  } else {
    const rej = await prisma.rejectedItem.findMany({ include: { grLine: { include: { poLine: true } } } });
    cards = [
      ["PO cần nhận", await prisma.purchaseOrder.count({ where: { status: { in: ["DA_GUI_NCC", "NHAN_MOT_PHAN"] } } }), "/po"],
      ["Phiếu chờ kiểm tra", await prisma.goodsReceipt.count({ where: { status: "CHO_KIEM_TRA" } }), "/gr"],
      ["Phiếu đã kiểm tra tháng này", await prisma.statusHistory.count({ where: { grId: { not: null }, toStatus: "Đã kiểm tra", changedAt: { gte: m0 } } }), "/gr"],
      ["Dòng hàng còn phải giao bù", rej.filter((r) => num(r.grLine.poLine.receivedQty) < num(r.grLine.poLine.orderedQty)).length, "/returns"],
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

module.exports = { router };
