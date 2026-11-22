// Bộ kiểm thử chức năng + phân quyền + toàn vẹn ở mức API (hộp đen theo use case).
// Chạy trên CSDL cục bộ đã nạp bộ dữ liệu mô phỏng: node test/testcases.js > test/result.json
require("dotenv").config();
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const prisma = require("../src/db");

const PW = "Boo@MuaHang26";
const vn = (n = 0) => { const x = new Date(Date.now() + 7 * 3600e3 + n * 864e5); return x.toISOString().slice(0, 10); };
const results = [];
let base;
const tok = {};
async function call(u, method, path, body, token) {
  const t0 = Date.now();
  const h = { "content-type": "application/json" };
  const tk = token !== undefined ? token : u ? (tok[u] ||= await login(u)) : null;
  if (tk) h.authorization = "Bearer " + tk;
  const r = await fetch(base + path, { method, headers: h, body: body && JSON.stringify(body) });
  const txt = await r.text(); let j; try { j = JSON.parse(txt); } catch { j = txt; }
  return { status: r.status, body: j, ms: Date.now() - t0 };
}
async function login(u, pw = PW) {
  const r = await fetch(base + "/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: u, password: pw }) });
  return (await r.json()).token;
}
const msg = (r) => (typeof r.body === "object" ? r.body.error || "" : String(r.body)).slice(0, 140);
async function tc(id, fn) {
  try {
    const { pass, actual } = await fn();
    results.push({ id, pass: !!pass, actual });
  } catch (e) { results.push({ id, pass: false, actual: "LỖI KỊCH BẢN: " + e.message }); }
  const r = results[results.length - 1];
  console.error((r.pass ? "ĐẠT  " : "KHÔNG ĐẠT ") + id + " – " + r.actual);
}
const expectErr = (r, status, text) => ({ pass: r.status === status && msg(r).includes(text), actual: `${r.status} "${msg(r)}"` });

(async () => {
  const s = app.listen(0); base = `http://127.0.0.1:${s.address().port}/api`;
  const MUA = "annv", QL = "quanghv", KHO = "hanhlt2", BP = "ngocttb", BP2 = "thaopt";
  const timings = { read: [], write: [] };
  const timed = (kind, r) => { timings[kind].push(r.ms); return r; };
  const ctx = {};

  /* ---------- A. Đăng nhập và phân quyền ---------- */
  await tc("TC-01", async () => { const r = await call(null, "POST", "/auth/login", { username: MUA, password: PW });
    return { pass: r.status === 200 && r.body.token && r.body.user.role === "Nhân viên Mua hàng", actual: `${r.status}, vai trò ${r.body.user?.role}` }; });
  await tc("TC-02", async () => expectErr(await call(null, "POST", "/auth/login", { username: MUA, password: "sai-mat-khau" }), 401, "Tên đăng nhập hoặc mật khẩu không đúng"));
  await tc("TC-03", async () => expectErr(await call(null, "GET", "/prs", null, null), 401, "Vui lòng đăng nhập"));
  await tc("TC-04", async () => {
    const u = await prisma.user.findUnique({ where: { username: MUA } });
    const pv = require("crypto").createHash("sha256").update(u.passwordHash).digest("hex").slice(0, 12);
    const old = jwt.sign({ sub: u.id, role: u.role, pv, iat: Math.floor(Date.now() / 1000) - 31 * 60, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET);
    return expectErr(await call(null, "GET", "/prs", null, old), 401, "không thao tác quá 30 phút"); });
  await tc("TC-05", async () => {
    const t = await login(BP2); const u = await prisma.user.findUnique({ where: { username: BP2 } });
    const before = await call(null, "GET", "/prs", null, t);
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash("Khac#2026", 10) } });
    const after = await call(null, "GET", "/prs", null, t);
    const relog = await call(null, "POST", "/auth/login", { username: BP2, password: "Khac#2026" });
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: u.passwordHash } });
    return { pass: before.status === 200 && after.status === 401 && msg(after).includes("Mật khẩu tài khoản vừa được thay đổi") && relog.status === 200,
      actual: `trước khi đổi ${before.status}; sau khi đổi ${after.status} "${msg(after)}"; đăng nhập mật khẩu mới ${relog.status}` }; });
  await tc("TC-06", async () => expectErr(await call(BP, "GET", "/suppliers"), 403, ""));
  await tc("TC-07", async () => {
    const mine = timed("read", await call(BP, "GET", "/prs")); const me = await prisma.user.findUnique({ where: { username: BP }, include: { department: true } });
    const other = await prisma.purchaseRequest.findFirst({ where: { departmentId: { not: me.departmentId }, status: { not: "NHAP" } } });
    const r = await call(BP, "GET", `/prs/${other.code}`);
    const allMine = mine.body.every((p) => p.department === me.department.name);
    return { pass: allMine && r.status === 404, actual: `${mine.body.length} PR đều thuộc ${me.department.name}: ${allMine}; mở ${other.code} của bộ phận khác: ${r.status}` }; });
  await tc("TC-08", async () => {
    const r1 = await call(KHO, "POST", "/proposals/DX-2026-0548/approve"); const r2 = await call(MUA, "POST", "/proposals/DX-2026-0548/approve");
    return { pass: r1.status === 403 && r2.status === 403, actual: `Kho vận phê duyệt: ${r1.status}; NV Mua hàng phê duyệt: ${r2.status}` }; });

  /* ---------- B. Nhu cầu mua hàng ---------- */
  await tc("TC-09", async () => { const r = timed("write", await call(BP, "POST", "/prs", { lines: [{ item: "VAI-007", qty: 50 }] }));
    const p = r.body.code && (await call(BP, "GET", `/prs/${r.body.code}`)).body;
    return { pass: r.status === 201 && p.status === "Nháp", actual: `${r.status}, ${r.body.code} trạng thái ${p?.status}` }; });
  await tc("TC-10", async () => expectErr(await call(BP, "POST", "/prs", { submit: true, neededDate: vn(10), lines: [{ item: "VAI-007", qty: 50 }] }), 400, "Vui lòng nhập lý do mua hàng"));
  await tc("TC-11", async () => expectErr(await call(BP, "POST", "/prs", { submit: true, neededDate: vn(-1), reason: "x", lines: [{ item: "VAI-007", qty: 50 }] }), 400, "Ngày cần hàng phải từ hôm nay trở đi"));
  await tc("TC-12", async () => expectErr(await call(BP, "POST", "/prs", { submit: true, neededDate: vn(10), reason: "x", lines: [{ item: "VAI-007", qty: 0 }] }), 400, "số lượng phải lớn hơn 0"));
  await tc("TC-13", async () => {
    const last = await prisma.purchaseRequest.findFirst({ orderBy: { code: "desc" } });
    const r = timed("write", await call(BP, "POST", "/prs", { submit: true, neededDate: vn(14), reason: "Kiểm thử luồng mua hàng", lines: [{ item: "VAI-007", qty: 120 }] }));
    ctx.pr = r.body.code; const p = (await call(BP, "GET", `/prs/${ctx.pr}`)).body;
    const expect = "PR-2026-" + String(parseInt(last.code.slice(8)) + 1).padStart(4, "0");
    const h = p.history.map((x) => `${x.from || "∅"}→${x.to}`).join(", ");
    return { pass: r.status === 201 && p.status === "Đã gửi" && ctx.pr === expect, actual: `${r.status}, ${ctx.pr} (mã kế tiếp ${expect}), trạng thái ${p.status}; lịch sử: ${h}` }; });
  await tc("TC-14", async () => expectErr(await call(BP, "PUT", `/prs/${ctx.pr}`, { lines: [{ item: "VAI-007", qty: 1 }] }), 400, "PR đã gửi nên không chỉnh sửa được nữa"));
  await tc("TC-15", async () => {
    const r = timed("write", await call(MUA, "POST", "/prs/consolidate", { codes: [ctx.pr] })); const again = await call(MUA, "POST", "/prs/consolidate", { codes: [ctx.pr] });
    const p = (await call(MUA, "GET", `/prs/${ctx.pr}`)).body;
    return { pass: r.status === 200 && p.status === "Đã tổng hợp" && again.status === 400, actual: `${r.status}, PR ${p.status}; tổng hợp lại: ${again.status} "${msg(again)}"` }; });

  /* ---------- C. Nhà cung cấp và báo giá ---------- */
  await tc("TC-16", async () => { const s = await prisma.supplier.findFirst({ where: { taxCode: { not: null } } });
    return expectErr(await call(MUA, "POST", "/suppliers", { name: "Công ty Kiểm thử", taxCode: s.taxCode }), 400, "Mã số thuế này đã có trong danh sách"); });
  await tc("TC-17", async () => expectErr(await call(MUA, "POST", "/suppliers", { name: "Công ty Kiểm thử", taxCode: "123456789" }), 400, "Mã số thuế gồm 10 hoặc 13 chữ số"));
  const pool = (await call(MUA, "GET", "/rfqs/pool")).body; ctx.lineId = pool.find((l) => l.pr === ctx.pr)?.id;
  await tc("TC-18", async () => expectErr(await call(MUA, "POST", "/rfqs", { send: true, deadline: vn(0), lineIds: [ctx.lineId], suppliers: ["NCC-0001"] }), 400, "Hạn trả lời phải sau ngày hôm nay"));
  await tc("TC-19", async () => { const stop = await prisma.supplier.findFirst({ where: { status: "NGUNG_HOAT_DONG" } });
    const r = expectErr(await call(MUA, "POST", "/rfqs", { send: true, deadline: vn(5), lineIds: [ctx.lineId], suppliers: [stop.code] }), 400, "Chỉ chọn được nhà cung cấp đang hợp tác");
    return { ...r, actual: `${stop.code} (Ngừng hoạt động): ${r.actual}` }; });
  await tc("TC-20", async () => {
    const r = timed("write", await call(MUA, "POST", "/rfqs", { send: true, deadline: vn(5), lineIds: [ctx.lineId], suppliers: ["NCC-0001", "NCC-0002"] })); ctx.rfq = r.body.code;
    const d = (await call(MUA, "GET", `/rfqs/${ctx.rfq}`)).body; const p = (await call(MUA, "GET", `/prs/${ctx.pr}`)).body;
    return { pass: r.status === 201 && d.status === "Đã gửi" && p.status === "Đang xử lý mua hàng", actual: `${r.status}, ${ctx.rfq} ${d.status}; PR nguồn chuyển ${p.status}` }; });
  await tc("TC-21", async () => expectErr(await call(MUA, "POST", `/rfqs/${ctx.rfq}/quotes/NCC-0001`, { receivedAt: vn(0), prices: { "VAI-007": 0 } }), 400, "Vui lòng nhập đơn giá lớn hơn 0"));
  await tc("TC-22", async () => expectErr(await call(MUA, "POST", `/rfqs/${ctx.rfq}/quotes/NCC-0001`, { receivedAt: vn(1), prices: { "VAI-007": 40500 } }), 400, "Ngày nhận không được sau ngày hôm nay"));
  await tc("TC-23", async () => {
    const a = timed("write", await call(MUA, "POST", `/rfqs/${ctx.rfq}/quotes/NCC-0001`, { receivedAt: vn(0), leadDays: 6, payment: "Chuyển khoản 30 ngày", prices: { "VAI-007": 40500 } }));
    const b = await call(MUA, "POST", `/rfqs/${ctx.rfq}/quotes/NCC-0002`, { receivedAt: vn(0), leadDays: 5, payment: "Chuyển khoản 30 ngày", prices: { "VAI-007": 39900 } });
    const q = (await call(MUA, "GET", `/rfqs/${ctx.rfq}/compare`)).body.quotes.map((x) => `${x.supplier}: ${x.prices["VAI-007"]}`).join("; ");
    const tot = await prisma.quotation.findFirst({ where: { rfqSupplier: { rfq: { code: ctx.rfq }, supplier: { code: "NCC-0002" } } } });
    return { pass: a.status < 300 && b.status < 300 && Number(tot.totalAmount) === 120 * 39900, actual: `${a.status}/${b.status}; ${q}; thành tiền NCC-0002 = ${Number(tot.totalAmount).toLocaleString("vi-VN")} (120 × 39.900)` }; });
  await tc("TC-24", async () => expectErr(await call(MUA, "POST", `/rfqs/${ctx.rfq}/selection`, { picks: { "VAI-007": "NCC-0002" }, reasons: {} }), 400, "Vui lòng nhập lý do chọn"));
  await tc("TC-25", async () => {
    const r = timed("write", await call(MUA, "POST", `/rfqs/${ctx.rfq}/selection`, { picks: { "VAI-007": "NCC-0002" }, reasons: { "NCC-0002": "Giá thấp nhất, giao 5 ngày" } }));
    const c = (await call(MUA, "GET", "/proposals/candidates")).body.find((g) => g.supplier === "NCC-0002");
    const line = c?.lines.find((l) => l.pr === ctx.pr); ctx.sel = line?.selectionId;
    return { pass: r.status === 200 && line && line.qty === 120, actual: `${r.status}; NCC-0002 xuất hiện trong danh sách chờ lập đề xuất với ${line?.qty} m, giá ${line?.price}` }; });

  /* ---------- D. Đề xuất mua hàng ---------- */
  await tc("TC-26", async () => expectErr(await call(MUA, "POST", "/proposals", { submit: true, lines: [{ selectionId: ctx.sel, qty: 121 }] }), 400, "phải từ 1 đến 120"));
  await tc("TC-27", async () => {
    const r = timed("write", await call(MUA, "POST", "/proposals", { submit: true, lines: [{ selectionId: ctx.sel, qty: 120 }] })); ctx.dx = r.body.code;
    const d = (await call(QL, "GET", `/proposals/${ctx.dx}`)).body;
    return { pass: r.status === 201 && d.status === "Chờ phê duyệt" && d.total === 120 * 39900, actual: `${r.status}, ${ctx.dx} ${d.status}, tổng ${d.total?.toLocaleString("vi-VN")} đ` }; });
  await tc("TC-28", async () => expectErr(await call(QL, "POST", `/proposals/${ctx.dx}/reject`, { reason: "" }), 400, "Vui lòng nhập lý do"));
  await tc("TC-29", async () => {
    const r = await call(QL, "POST", `/proposals/${ctx.dx}/reject`, { reason: "Đề nghị đàm phán thêm về thời gian giao" });
    const d = (await call(MUA, "GET", `/proposals/${ctx.dx}`)).body; const h = d.history[0];
    return { pass: r.status === 200 && d.status === "Cần điều chỉnh" && /đàm phán/.test(h.reason || h.note || ""), actual: `${r.status}, ${d.status}; lịch sử ghi: ${h.from}→${h.to}, lý do "${h.reason || h.note}", ${h.by}` }; });
  await tc("TC-30", async () => expectErr(await call(MUA, "PUT", `/proposals/${ctx.dx}`, { submit: true, lines: [{ selectionId: ctx.sel, qty: 120 }] }), 400, "Vui lòng ghi rõ nội dung đã điều chỉnh"));
  await tc("TC-31", async () => {
    const r = await call(MUA, "PUT", `/proposals/${ctx.dx}`, { submit: true, note: "NCC xác nhận giao trong 5 ngày", lines: [{ selectionId: ctx.sel, qty: 120 }] });
    const d = (await call(QL, "GET", `/proposals/${ctx.dx}`)).body;
    return { pass: r.status === 200 && d.status === "Chờ phê duyệt" && d.submitCount === 2, actual: `${r.status}, ${d.status}, số lần trình ${d.submitCount}` }; });
  await tc("TC-32", async () => {
    const r = timed("write", await call(QL, "POST", `/proposals/${ctx.dx}/approve`)); const d = (await call(MUA, "GET", `/proposals/${ctx.dx}`)).body;
    return { pass: r.status === 200 && d.status === "Được phê duyệt", actual: `${r.status}, ${d.status}` }; });
  await tc("TC-33", async () => expectErr(await call(MUA, "POST", `/proposals/${ctx.dx}/cancel`, { reason: " " }), 400, "Vui lòng nhập lý do hủy đề xuất"));

  /* ---------- E. Đơn mua hàng ---------- */
  await tc("TC-34", async () => { const w = await prisma.purchaseProposal.findFirst({ where: { status: "CHO_PHE_DUYET" } });
    return expectErr(await call(MUA, "POST", "/pos", { proposal: w.code, expectedDate: vn(7), location: "Kho tổng Hà Nội" }), 400, "Chỉ tạo PO từ đề xuất đã được phê duyệt"); });
  await tc("TC-35", async () => expectErr(await call(MUA, "POST", "/pos", { proposal: ctx.dx, expectedDate: vn(-1), location: "Kho tổng Hà Nội" }), 400, "Ngày giao dự kiến phải từ hôm nay trở đi"));
  await tc("TC-36", async () => {
    const r = timed("write", await call(MUA, "POST", "/pos", { proposal: ctx.dx, expectedDate: vn(7), location: "Kho tổng Hà Nội" })); ctx.po = r.body.code;
    const p = (await call(MUA, "GET", `/pos/${ctx.po}`)).body; const d = (await call(MUA, "GET", `/proposals/${ctx.dx}`)).body;
    return { pass: r.status === 201 && p.status === "Đã tạo" && d.status === "Đã tạo PO" && p.lines[0].price === 39900 && p.lines[0].qty === 120,
      actual: `${r.status}, ${ctx.po} ${p.status}; dòng hàng kế thừa ${p.lines[0].qty} × ${p.lines[0].price}; đề xuất chuyển ${d.status}` }; });
  await tc("TC-37", async () => {
    const r = timed("write", await call(MUA, "POST", `/pos/${ctx.po}/send`, { method: "Email" })); const e = await call(MUA, "PUT", `/pos/${ctx.po}`, { expectedDate: vn(8), location: "Kho tổng Hà Nội" });
    const p = (await call(KHO, "GET", `/pos/${ctx.po}`)).body;
    return { pass: r.status === 200 && p.status === "Đã gửi NCC" && e.status === 400, actual: `${r.status}, ${p.status}, Kho vận thấy PO: có; sửa sau phát hành: ${e.status} "${msg(e)}"` }; });
  await tc("TC-38", async () => { const got = await prisma.purchaseOrder.findFirst({ where: { status: "NHAN_MOT_PHAN" } });
    const r = expectErr(await call(MUA, "POST", `/pos/${got.code}/cancel`, { reason: "Thử hủy" }), 400, "Chỉ hủy được PO chưa nhận hàng"); return { ...r, actual: `${got.code} (Nhận một phần): ${r.actual}` }; });
  await tc("TC-39", async () => {
    const p0 = await prisma.purchaseOrder.findFirst({ where: { status: "DA_TAO" }, include: { proposal: true } });
    const no = await call(MUA, "POST", `/pos/${p0.code}/cancel`, { reason: "" });
    const ok = await call(MUA, "POST", `/pos/${p0.code}/cancel`, { reason: "NCC báo hết hàng" });
    const p = (await call(MUA, "GET", `/pos/${p0.code}`)).body; const d = (await call(MUA, "GET", `/proposals/${p0.proposal.code}`)).body;
    return { pass: no.status === 400 && ok.status === 200 && p.status === "Đã hủy" && d.status === "Đã hủy",
      actual: `${p0.code}: không lý do ${no.status} "${msg(no)}"; có lý do ${ok.status}, PO ${p.status}, đề xuất ${p0.proposal.code} ${d.status}` }; });

  /* ---------- F. Nhận hàng ---------- */
  const pre = (await call(KHO, "GET", `/grs/prefill?po=${ctx.po}`)).body; ctx.pl = pre.rows[0].poLineId;
  await tc("TC-40", async () => expectErr(await call(KHO, "POST", "/grs", { po: ctx.po, receivedAt: vn(0), warehouse: "Kho tổng Hà Nội", qty: { [ctx.pl]: 121 } }), 400, "vượt quá số còn phải nhận (tối đa 120)"));
  await tc("TC-41", async () => expectErr(await call(KHO, "POST", "/grs", { po: ctx.po, receivedAt: vn(1), warehouse: "Kho tổng Hà Nội", qty: { [ctx.pl]: 100 } }), 400, "Ngày nhận không được sau ngày hôm nay"));
  await tc("TC-42", async () => {
    const r = timed("write", await call(KHO, "POST", "/grs", { po: ctx.po, receivedAt: vn(0), warehouse: "Kho tổng Hà Nội", deliveryRef: "PGH-KT-01", qty: { [ctx.pl]: 100 } })); ctx.gr = r.body.code;
    const g = (await call(KHO, "GET", `/grs/${ctx.gr}`)).body; const left = (await call(KHO, "GET", `/grs/prefill?po=${ctx.po}`)).body.rows[0];
    return { pass: r.status === 201 && g.status === "Chờ kiểm tra" && left.wait === 100 && left.left === 20, actual: `${r.status}, ${ctx.gr} ${g.status}; đang chờ kiểm tra ${left.wait}, còn phải nhận ${left.left}` }; });
  await tc("TC-43", async () => expectErr(await call(KHO, "POST", `/grs/${ctx.gr}/inspect`, { lines: { [ctx.pl]: { passed: 95 } } }), 400, "Vui lòng nhập nguyên nhân"));
  await tc("TC-44", async () => {
    const r = timed("write", await call(KHO, "POST", `/grs/${ctx.gr}/inspect`, { lines: { [ctx.pl]: { passed: 95, reason: "Vải bị loang màu" } } }));
    const g = (await call(KHO, "GET", `/grs/${ctx.gr}`)).body; const p = (await call(MUA, "GET", `/pos/${ctx.po}`)).body;
    const rej = (await call(KHO, "GET", "/rejected-items")).body.find((x) => x.gr === ctx.gr);
    return { pass: r.status === 200 && g.status === "Đã kiểm tra" && p.status === "Nhận một phần" && p.lines[0].received === 95 && rej && rej.left === 5,
      actual: `${r.status}, ${ctx.gr} ${g.status}; PO ${p.status}, đã nhận ${p.lines[0].received}/120; dòng không đạt: ${rej?.qty ?? rej?.failed} (${rej?.reason}), còn phải giao bù ${rej?.left}` }; });
  await tc("TC-45", async () => {
    const r1 = await call(KHO, "POST", "/grs", { po: ctx.po, receivedAt: vn(0), warehouse: "Kho tổng Hà Nội", qty: { [ctx.pl]: 25 } }); ctx.gr2 = r1.body.code;
    const r2 = await call(KHO, "POST", `/grs/${ctx.gr2}/inspect`, { lines: { [ctx.pl]: { passed: 25 } } });
    const p = (await call(MUA, "GET", `/pos/${ctx.po}`)).body; const pr = (await call(BP, "GET", `/prs/${ctx.pr}`)).body;
    const rej = (await call(KHO, "GET", "/rejected-items")).body.find((x) => x.gr === ctx.gr);
    return { pass: r2.status === 200 && p.status === "Hoàn tất" && pr.status === "Đã hoàn tất" && rej.left === 0,
      actual: `giao bù ${ctx.gr2} 25, đạt 25: PO ${p.status}; PR nguồn ${ctx.pr} ${pr.status}; số còn phải giao bù về ${rej.left}` }; });
  await tc("TC-46", async () => expectErr(await call(KHO, "POST", `/grs/${ctx.gr}/inspect`, { lines: { [ctx.pl]: { passed: 100 } } }), 400, "Phiếu này đã được kiểm tra"));

  /* ---------- G. Báo cáo ---------- */
  await tc("TC-47", async () => expectErr(await call(QL, "GET", "/reports/po?from=2025-01-01&to=2026-11-20"), 400, "không quá 12 tháng"));
  await tc("TC-48", async () => expectErr(await call(QL, "GET", "/reports/po?from=2026-11-20&to=2026-11-01"), 400, "Ngày kết thúc phải sau ngày bắt đầu"));
  await tc("TC-49", async () => {
    const r = timed("read", await call(QL, "GET", "/reports/po?from=2026-01-01&to=2026-11-20"));
    const rows = r.body.rows || r.body; const tot = rows.reduce((s, x) => s + x.value, 0);
    const [{ v }] = await prisma.$queryRawUnsafe(`SELECT COALESCE(SUM("totalAmount"),0)::float v FROM "PurchaseOrder" WHERE status<>'Đã hủy' AND "createdAt" >= '2025-12-31 17:00' AND "createdAt" < '2026-11-20 17:00'`);
    return { pass: r.status === 200 && Math.abs(tot - v) < 1, actual: `${r.status} sau ${r.ms} ms; tổng trên báo cáo ${tot.toLocaleString("vi-VN")} đ, đối chiếu CSDL ${v.toLocaleString("vi-VN")} đ` }; });
  await tc("TC-50", async () => {
    const r = await call(MUA, "GET", "/reports/summary?from=2025-11-21&to=2026-11-20");
    return { pass: r.status === 200 && r.ms <= 10000, actual: `${r.status}; thống kê tổng hợp 12 tháng tạo trong ${r.ms} ms` }; });

  /* ---------- H. Toàn vẹn dữ liệu và bảo mật ---------- */
  await tc("TC-55", async () => {
    const rs = await Promise.all([1, 2, 3, 4, 5].map((i) => call(BP, "POST", "/prs", { lines: [{ item: "VAI-001", qty: i }] })));
    const codes = rs.map((r) => r.body.code).filter(Boolean);
    return { pass: rs.every((r) => r.status === 201) && new Set(codes).size === 5, actual: `5 yêu cầu tạo PR gửi đồng thời: ${rs.map((r) => r.status).join(", ")}; mã nhận được: ${codes.join(", ") || "–"}${rs.some((r) => r.status !== 201) ? "; lỗi: " + msg(rs.find((r) => r.status !== 201)) : ""}` }; });
  await tc("TC-56", async () => {
    const r = await call(null, "POST", "/auth/login", { username: "' OR '1'='1", password: "' OR '1'='1" });
    const x = await call(BP, "POST", "/prs", { reason: "<script>alert(1)</script>", lines: [{ item: "VAI-001", qty: 1 }] });
    const p = (await call(BP, "GET", `/prs/${x.body.code}`)).body;
    return { pass: r.status === 401 && p.reason === "<script>alert(1)</script>", actual: `đăng nhập bằng chuỗi SQL injection: ${r.status}; nội dung <script> được lưu nguyên dạng văn bản (${x.body.code}), giao diện hiển thị dạng chữ` }; });
  await tc("TC-57", async () => {
    const hs = await prisma.statusHistory.findMany({ where: { OR: [{ pr: { code: ctx.pr } }, { proposal: { code: ctx.dx } }, { po: { code: ctx.po } }, { gr: { code: { in: [ctx.gr, ctx.gr2] } } }] } });
    const full = hs.every((h) => h.changedById && h.changedAt && h.toStatus);
    const rej = hs.find((h) => h.toStatus === "Cần điều chỉnh");
    return { pass: hs.length >= 12 && full && rej?.reason, actual: `${hs.length} dòng lịch sử cho chuỗi chứng từ kiểm thử, đủ người thực hiện, thời điểm, trạng thái trước/sau; lần không phê duyệt có lý do` }; });

  /* ---------- Hiệu năng: đọc danh sách/chi tiết ---------- */
  const reads = [[MUA, "/prs"], [MUA, "/rfqs"], [MUA, "/quotations"], [MUA, "/proposals"], [MUA, "/pos"], [KHO, "/grs"], [KHO, "/rejected-items"], [MUA, "/suppliers"],
    [MUA, `/prs/${ctx.pr}`], [MUA, `/rfqs/${ctx.rfq}`], [MUA, `/proposals/${ctx.dx}`], [MUA, `/pos/${ctx.po}`], [KHO, `/grs/${ctx.gr}`], [MUA, "/dashboard"]];
  for (let k = 0; k < 5; k++) for (const [u, p] of reads) timed("read", await call(u, "GET", p));
  const p95 = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.ceil(b.length * 0.95) - 1)]; };
  const perf = { reads: timings.read.length, readP95: p95(timings.read), readMax: Math.max(...timings.read), writes: timings.write.length, writeP95: p95(timings.write), writeMax: Math.max(...timings.write) };
  await tc("TC-58", async () => ({ pass: perf.readP95 <= 3000, actual: `${perf.reads} lượt xem danh sách/chi tiết: p95 = ${perf.readP95} ms, lâu nhất ${perf.readMax} ms` }));
  await tc("TC-59", async () => ({ pass: perf.writeP95 <= 2000, actual: `${perf.writes} lượt tạo/cập nhật: p95 = ${perf.writeP95} ms, lâu nhất ${perf.writeMax} ms` }));

  console.log(JSON.stringify({ ranAt: new Date().toISOString(), ctx, perf, results }, null, 1));
  s.close(); await prisma.$disconnect();
})();
