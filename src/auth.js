// Đăng nhập bằng JWT. Mã thông báo hết hạn sau 30 phút không thao tác:
// mỗi yêu cầu hợp lệ trả kèm mã mới ở header "x-new-token" (gia hạn trượt).
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const prisma = require("./db");
const { label } = require("./enums");
const { AppError, forbidden, wrap } = require("./util");

const SECRET = () => {
  if (!process.env.JWT_SECRET) throw new AppError(500, "Máy chủ chưa cấu hình JWT_SECRET");
  return process.env.JWT_SECRET;
};
const TTL = process.env.TOKEN_TTL || "30m";
// "pv": dấu vân tay của mật khẩu hiện tại. Khi mật khẩu đổi, dấu vân tay đổi theo nên mọi phiên cũ hết hiệu lực.
const pwStamp = (u) => crypto.createHash("sha256").update(u.passwordHash).digest("hex").slice(0, 12);
const sign = (u) => jwt.sign({ sub: u.id, role: u.role, pv: pwStamp(u) }, SECRET(), { expiresIn: TTL });

const userOut = (u) => ({ id: u.id, username: u.username, fullName: u.fullName, email: u.email, role: label("UserRole", u.role), roleKey: u.role, department: u.department?.name ?? "" });

const login = wrap(async (req, res) => {
  const { username = "", password = "" } = req.body || {};
  const u = await prisma.user.findUnique({ where: { username: String(username).trim() }, include: { department: true } });
  if (!u || !(await bcrypt.compare(String(password), u.passwordHash))) throw new AppError(401, "Tên đăng nhập hoặc mật khẩu không đúng");
  res.json({ token: sign(u), user: userOut(u) });
});

// Bắt buộc đăng nhập; roles = danh sách khóa vai trò được phép (để trống = mọi vai trò)
const requireAuth = (...roles) => wrap(async (req, res, next) => {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) throw new AppError(401, "Vui lòng đăng nhập");
  const secret = SECRET();
  let payload;
  try { payload = jwt.verify(token, secret); } catch (e) {
    if (e.name === "TokenExpiredError") throw new AppError(401, "Bạn đã không thao tác quá 30 phút nên hệ thống tự đăng xuất để bảo mật. Vui lòng đăng nhập lại.");
    throw new AppError(401, "Phiên đăng nhập không còn hợp lệ, vui lòng đăng nhập lại");
  }
  const u = await prisma.user.findUnique({ where: { id: payload.sub }, include: { department: true } });
  if (!u) throw new AppError(401, "Vui lòng đăng nhập");
  if (payload.pv !== pwStamp(u)) throw new AppError(401, "Mật khẩu tài khoản vừa được thay đổi. Vui lòng đăng nhập lại bằng mật khẩu mới.");
  if (roles.length && !roles.includes(u.role)) throw forbidden();
  req.user = u;
  res.setHeader("x-new-token", sign(u));
  next();
});

const me = (req, res) => res.json({ user: userOut(req.user) });

module.exports = { login, requireAuth, me, userOut };
