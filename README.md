# BOO ERP · Module Mua hàng – Backend (API)

Express + Prisma 7 + PostgreSQL (Supabase). Triển khai trên Vercel dưới dạng hàm serverless.

## Chạy trên máy
1. Sao chép `.env.example` thành `.env`, điền `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`.
   Tạo JWT_SECRET: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
2. `npm.cmd install` (tự chạy `prisma generate`)
3. `npm.cmd run db:migrate` – tạo/cập nhật bảng trên Supabase
4. `npm.cmd run db:seed` – **xóa toàn bộ dữ liệu cũ** rồi nạp bộ dữ liệu mô phỏng 01/01 – 20/11/2026 (mật khẩu chung `Boo@MuaHang26`)
5. `npm.cmd run dev` → http://localhost:4000/api/health

## Cấu trúc
| Đường dẫn | Nội dung |
|---|---|
| `src/app.js` | Ứng dụng Express, đăng ký các nhóm API |
| `src/auth.js` | Đăng nhập (bcrypt + JWT, hết hạn sau 30 phút không thao tác), kiểm tra vai trò |
| `src/routes/*.js` | API theo nhóm: danh mục & NCC, PR, RFQ & báo giá, đề xuất, PO, nhận hàng, báo cáo |
| `src/trace.js` | Cập nhật trạng thái PR theo tiến trình chứng từ phía sau |
| `prisma/schema.prisma`, `prisma/migrations` | Lược đồ CSDL và các migration |
| `prisma/data/catalog.py` | Danh mục giả định: phòng ban, 30 người dùng, 120 mặt hàng, 45 NCC (tên hư cấu), 2 kho |
| `prisma/data/gen_data.py` | Mô phỏng toàn chuỗi PR → RFQ → báo giá → đề xuất → PO → nhận & kiểm tra hàng; xuất `seed_data.json` |
| `prisma/seed-full.js` | Nạp `seed_data.json` vào CSDL (`npm run db:seed`) |
| `prisma/seed-if-new.js` | Chạy khi Vercel build: tự nạp lại dữ liệu nếu `seed_data.json` thay đổi (chỉ bản production) |
| `api/index.js`, `vercel.json` | Điểm vào Vercel, lịch gọi `/api/health` mỗi ngày để Supabase không tạm dừng |

## Biến môi trường trên Vercel
`DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CORS_ORIGIN` (địa chỉ frontend, ví dụ `https://boo-mua-hang.vercel.app`).

## Sinh lại bộ dữ liệu (tùy chọn)
Cần Python 3, không cần thư viện ngoài:
```
cd prisma/data
python gen_data.py          # mặc định SEED=488, ra đúng bộ dữ liệu đang dùng
```
Đổi `SEED` (biến môi trường) sẽ ra một bộ dữ liệu khác nhưng cùng quy luật.
