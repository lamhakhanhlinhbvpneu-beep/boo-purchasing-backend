// Chạy trong bước build trên Vercel: chỉ nạp lại dữ liệu khi seed_data.json đổi nội dung.
// Mã băm của bộ dữ liệu đã nạp được ghi vào chú thích (COMMENT) của bảng "StatusHistory",
// nên các lần build sau với cùng bộ dữ liệu sẽ bỏ qua, không xóa dữ liệu người dùng đã nhập.
// Lỗi ở đây không làm hỏng bản build (bản đang chạy vẫn giữ nguyên dữ liệu cũ).
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

(async () => {
  if (!process.env.DATABASE_URL) { console.log("[seed] Không có DATABASE_URL, bỏ qua."); return; }
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") { console.log("[seed] Không phải bản production, bỏ qua."); return; }
  const file = path.join(__dirname, "data", "seed_data.json");
  const hash = "seed:" + crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 16);
  const prisma = require("../src/db");
  try {
    const [{ c }] = await prisma.$queryRawUnsafe(`SELECT obj_description('"StatusHistory"'::regclass, 'pg_class') AS c`);
    if (c === hash) { console.log(`[seed] Bộ dữ liệu ${hash} đã được nạp, bỏ qua.`); return; }
    console.log(`[seed] Dữ liệu trên CSDL (${c || "chưa đánh dấu"}) khác ${hash} → nạp lại.`);
    execFileSync(process.execPath, [path.join(__dirname, "seed-full.js")], { stdio: "inherit" });
    await prisma.$executeRawUnsafe(`COMMENT ON TABLE "StatusHistory" IS '${hash}'`);
    console.log("[seed] Hoàn tất.");
  } finally { await prisma.$disconnect(); }
})().catch((e) => { console.error("[seed] LỖI (bỏ qua, không dừng build):", e.message); });
