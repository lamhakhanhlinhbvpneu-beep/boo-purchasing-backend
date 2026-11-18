// Cập nhật trạng thái PR theo tiến trình của các chứng từ phía sau
// (RFQ đã gửi -> "Đang xử lý mua hàng"; mọi dòng đã nhận đủ -> "Đã hoàn tất").
const { history } = require("./util");

async function refreshPRs(tx, prIds, userId) {
  const ids = [...new Set(prIds)].filter(Boolean);
  if (!ids.length) return;
  const prs = await tx.purchaseRequest.findMany({
    where: { id: { in: ids }, status: { in: ["DA_TONG_HOP", "DANG_XU_LY"] } },
    include: { lines: { include: { rfqLines: { include: { rfq: true, selection: { include: { proposalLines: { include: { proposal: true, poLine: { include: { po: true } } } } } } } } } } },
  });
  for (const pr of prs) {
    let sent = false;
    let allDone = pr.lines.length > 0;
    for (const l of pr.lines) {
      const rl = l.rfqLines.filter((r) => r.rfq.status !== "DA_HUY");
      if (rl.some((r) => r.rfq.status === "DA_GUI")) sent = true;
      const poLines = rl.flatMap((r) => (r.selection ? r.selection.proposalLines : []))
        .filter((p) => p.proposal.status !== "DA_HUY" && p.poLine && p.poLine.po.status !== "DA_HUY").map((p) => p.poLine);
      if (!poLines.length || poLines.some((p) => Number(p.receivedQty) < Number(p.orderedQty))) allDone = false;
    }
    const next = allDone ? "DA_HOAN_TAT" : sent ? "DANG_XU_LY" : pr.status;
    if (next !== pr.status) {
      await tx.purchaseRequest.update({ where: { id: pr.id }, data: { status: next } });
      const L = { DA_TONG_HOP: "Đã tổng hợp", DANG_XU_LY: "Đang xử lý mua hàng", DA_HOAN_TAT: "Đã hoàn tất" };
      await history(tx, { prId: pr.id }, L[pr.status], L[next], userId, allDone ? "Đã nhận đủ hàng" : "Đã gửi yêu cầu báo giá");
    }
  }
}

module.exports = { refreshPRs };
