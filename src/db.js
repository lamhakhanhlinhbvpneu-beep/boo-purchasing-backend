// Kết nối Prisma dùng chung. Trên Vercel mỗi lần khởi động hàm dùng lại một client.
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

// Bỏ tham số "pgbouncer"/"sslmode" (cấu hình SSL đặt riêng bên dưới) trước khi đưa chuỗi kết nối cho thư viện pg
function connectionString() {
  const raw = process.env.DATABASE_URL || "";
  try { const u = new URL(raw); u.searchParams.delete("pgbouncer"); u.searchParams.delete("sslmode"); return u.toString(); } catch { return raw; }
}
const url = connectionString();
// Supabase yêu cầu kết nối mã hóa
const ssl = /supabase\.(com|co)/.test(url) ? { rejectUnauthorized: false } : undefined;

const g = globalThis;
if (!g.__prisma) {
  g.__prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url, max: 3, ssl }),
  });
}
module.exports = g.__prisma;
