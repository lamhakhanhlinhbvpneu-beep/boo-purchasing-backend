// Ứng dụng Express dùng chung cho chạy cục bộ (src/server.js) và Vercel (api/index.js)
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const prisma = require("./db");
const { login, requireAuth, me } = require("./auth");
const { AppError } = require("./util");

const app = express();
// Dữ liệu nghiệp vụ và mã phiên thay đổi liên tục: không cho trình duyệt hay CDN lưu tạm phản hồi API
app.set("etag", false);
app.use((req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
const origins = (process.env.CORS_ORIGIN || "*").split(",").map((s) => s.trim());
app.use(cors({ origin: origins.includes("*") ? "*" : origins, exposedHeaders: ["x-new-token"] }));
app.use(express.json({ limit: "1mb" }));

const api = express.Router();
// Kiểm tra máy chủ và giữ Supabase hoạt động (lịch chạy hằng ngày trong vercel.json)
api.get("/health", async (req, res, next) => {
  try { await prisma.$queryRaw`SELECT 1`; res.json({ ok: true, time: new Date().toISOString() }); } catch (e) { next(e); }
});
api.post("/auth/login", login);
api.get("/auth/me", requireAuth(), me);
api.use(require("./routes/master").router);
api.use(require("./routes/pr").router);
api.use(require("./routes/rfq").router);
api.use(require("./routes/proposal").router);
api.use(require("./routes/po").router);
api.use(require("./routes/gr").router);
api.use(require("./routes/report").router);
api.use((req, res) => res.status(404).json({ error: "Không tìm thấy chức năng" }));

app.use("/api", api);
app.get("/", (req, res) => res.json({ name: "BOO ERP · Module Mua hàng API", health: "/api/health" }));

// Lỗi nghiệp vụ trả thông báo thân thiện; lỗi khác ghi log và trả thông báo chung
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof AppError) return res.status(err.status).json({ error: err.message });
  if (err.code === "P2002") return res.status(409).json({ error: "Dữ liệu bị trùng, vui lòng thử lại" });
  if (err.code === "P2025") return res.status(404).json({ error: "Không tìm thấy dữ liệu" });
  console.error(err);
  res.status(500).json({ error: "Hệ thống đang gặp sự cố, vui lòng thử lại sau" });
});

module.exports = app;
