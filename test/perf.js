// Đo hiệu năng trên bộ dữ liệu lớn (~15.000 chứng từ): DATABASE_URL trỏ tới CSDL boo_perf
require("dotenv").config(); process.env.DATABASE_URL = process.env.PERF_DB;
const app = require("../src/app"); const prisma = require("../src/db");
(async () => {
  const s = app.listen(0); const base = `http://127.0.0.1:${s.address().port}/api`;
  const tok = {}; const login = async (u) => (tok[u] ||= (await (await fetch(base + "/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: u, password: "Boo@MuaHang26" }) })).json()).token);
  const call = async (u, m, p, b) => { const t0 = performance.now(); const r = await fetch(base + p, { method: m, headers: { authorization: "Bearer " + await login(u), "content-type": "application/json" }, body: b && JSON.stringify(b) }); const txt = await r.text(); return { st: r.status, ms: performance.now() - t0, kb: txt.length / 1024, j: (() => { try { return JSON.parse(txt); } catch { return null; } })() }; };
  const last = async (m) => (await prisma[m].findFirst({ orderBy: { code: "desc" } })).code;
  const [pr, rfq, dx, po, gr] = [await last("purchaseRequest"), await last("rFQ"), await last("purchaseProposal"), await last("purchaseOrder"), await last("goodsReceipt")];
  const reads = [["annv", "/prs"], ["annv", "/rfqs"], ["annv", "/quotations"], ["annv", "/proposals"], ["annv", "/pos"], ["hanhlt2", "/grs"], ["hanhlt2", "/rejected-items"], ["annv", "/suppliers"], ["annv", "/dashboard"],
    ["annv", `/prs/${pr}`], ["annv", `/rfqs/${rfq}`], ["annv", `/proposals/${dx}`], ["annv", `/pos/${po}`], ["hanhlt2", `/grs/${gr}`]];
  for (const [u, p] of reads) await call(u, "GET", p); // làm nóng
  const rows = []; const all = [];
  for (const [u, p] of reads) { const t = []; let kb = 0; for (let i = 0; i < 20; i++) { const r = await call(u, "GET", p); t.push(r.ms); kb = r.kb; } t.sort((a, b) => a - b); all.push(...t); rows.push({ p: p.replace(/\/[A-Z]+-2026-\d+/, "/<mã>"), avg: t.reduce((a, b) => a + b) / t.length, p95: t[18], kb }); }
  const w = []; for (let i = 0; i < 20; i++) { const r = await call("ngocttb", "POST", "/prs", { lines: [{ item: "VAI-001", qty: i + 1 }] }); w.push(r.ms); } w.sort((a, b) => a - b);
  const rep = []; for (let i = 0; i < 5; i++) rep.push((await call("quanghv", "GET", "/reports/summary?from=2025-11-21&to=2026-11-20")).ms); const rep2 = []; for (let i = 0; i < 5; i++) rep2.push((await call("quanghv", "GET", "/reports/po?from=2025-11-21&to=2026-11-20")).ms);
  all.sort((a, b) => a - b);
  console.log(JSON.stringify({ docs: 14897, rows: rows.map((r) => ({ ...r, avg: Math.round(r.avg), p95: Math.round(r.p95), kb: Math.round(r.kb) })), readP95: Math.round(all[Math.ceil(all.length * 0.95) - 1]), readN: all.length,
    writeP95: Math.round(w[18]), writeAvg: Math.round(w.reduce((a, b) => a + b) / 20), summaryMax: Math.round(Math.max(...rep)), poReportMax: Math.round(Math.max(...rep2)) }, null, 1));
  s.close(); await prisma.$disconnect();
})();
