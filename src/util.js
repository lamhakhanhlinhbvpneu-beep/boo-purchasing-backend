// Tiện ích chung: định dạng ngày, sinh mã chứng từ, ghi lịch sử, lỗi nghiệp vụ.
const TZ = "Asia/Ho_Chi_Minh";

class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => new AppError(400, msg);
const notFound = (msg = "Không tìm thấy chứng từ") => new AppError(404, msg);
const forbidden = (msg = "Tài khoản của bạn chưa được cấp quyền dùng chức năng này") => new AppError(403, msg);

const pad = (n) => String(n).padStart(2, "0");
// Cột @db.Date lưu 00:00 UTC -> đọc theo UTC
const fmtDate = (d) => (d ? `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` : "");
// Mốc thời gian (timestamp) -> giờ Việt Nam
function vnParts(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return p;
}
const fmtDay = (d) => { if (!d) return ""; const p = vnParts(d); return `${p.day}/${p.month}/${p.year}`; };
const fmtTime = (d) => { if (!d) return ""; const p = vnParts(d); return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`; };
// Ngày hôm nay theo giờ Việt Nam, dạng Date 00:00 UTC để so với cột @db.Date
function todayVN() { const p = vnParts(new Date()); return new Date(Date.UTC(+p.year, +p.month - 1, +p.day)); }
// Nhận "YYYY-MM-DD" hoặc "DD/MM/YYYY"
function parseDate(s, label = "Ngày") {
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  throw bad(`${label} không hợp lệ`);
}
const num = (d) => (d === null || d === undefined ? null : Number(d));

// Sinh mã tuần tự theo năm: PR-2026-0104
async function nextCode(tx, model, prefix) {
  const year = vnParts(new Date()).year;
  const head = `${prefix}-${year}-`;
  const last = await tx[model].findFirst({ where: { code: { startsWith: head } }, orderBy: { code: "desc" }, select: { code: true } });
  const n = last ? parseInt(last.code.slice(head.length), 10) + 1 : 1;
  return head + String(n).padStart(4, "0");
}
// Chạy giao dịch có sinh mã chứng từ. Khi nhiều người tạo chứng từ cùng lúc, hai giao dịch có thể lấy trùng
// một mã kế tiếp; giao dịch đến sau bị CSDL từ chối (P2002) và được chạy lại để lấy mã mới (tối đa 5 lần).
// Cách nạp quan hệ cho các trang DANH SÁCH: tách thành vài truy vấn gộp (IN …) thay vì một truy vấn JOIN lồng nhiều tầng.
// Với hàng nghìn chứng từ, JOIN lồng sâu chậm hơn nhiều (đo trên ~15.000 chứng từ: danh sách PO 3,5 s -> 0,9 s).
// Trang chi tiết (một chứng từ) vẫn dùng JOIN mặc định để chỉ cần một lượt truy vấn.
const LIST = "query";
async function codeTx(fn, tries = 5) {
  const prisma = require("./db");
  for (let i = 1; ; i++) {
    try { return await prisma.$transaction(fn); } catch (e) {
      if (e.code !== "P2002" || i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * i));
    }
  }
}
async function nextSupplierCode(tx) {
  const last = await tx.supplier.findFirst({ where: { code: { startsWith: "NCC-" } }, orderBy: { code: "desc" }, select: { code: true } });
  const n = last ? parseInt(last.code.slice(4), 10) + 1 : 1;
  return "NCC-" + String(n).padStart(4, "0");
}

// Ghi một dòng lịch sử trạng thái cho đúng một chứng từ
function history(tx, doc, from, to, userId, reason) {
  return tx.statusHistory.create({ data: { ...doc, fromStatus: from ?? null, toStatus: to, changedById: userId, reason: reason || null } });
}
const histOut = (h) => ({ at: fmtTime(h.changedAt), by: h.changedBy?.fullName ?? "", from: h.fromStatus, to: h.toStatus, note: h.reason || "" });

// Bọc handler async để lỗi đi về middleware xử lý lỗi
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { AppError, bad, notFound, forbidden, fmtDate, fmtDay, fmtTime, todayVN, parseDate, num, nextCode, nextSupplierCode, codeTx, LIST, history, histOut, wrap };
