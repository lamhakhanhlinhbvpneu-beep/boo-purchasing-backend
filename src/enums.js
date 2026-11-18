// Ánh xạ giữa tên hằng enum của Prisma và nhãn tiếng Việt (Bảng 3.38).
// API luôn trả và nhận nhãn tiếng Việt để giao diện dùng trực tiếp.
const MAPS = {
  PRStatus: { NHAP: "Nháp", DA_GUI: "Đã gửi", DA_TONG_HOP: "Đã tổng hợp", DANG_XU_LY: "Đang xử lý mua hàng", DA_HOAN_TAT: "Đã hoàn tất" },
  SupplierStatus: { DANG_HOAT_DONG: "Đang hoạt động", NGUNG_HOAT_DONG: "Ngừng hoạt động" },
  RFQStatus: { NHAP: "Nháp", DA_GUI: "Đã gửi", DA_HUY: "Đã hủy" },
  ProposalStatus: { NHAP: "Nháp", CHO_PHE_DUYET: "Chờ phê duyệt", CAN_DIEU_CHINH: "Cần điều chỉnh", DUOC_PHE_DUYET: "Được phê duyệt", DA_TAO_PO: "Đã tạo PO", DA_HUY: "Đã hủy" },
  POStatus: { DA_TAO: "Đã tạo", DA_GUI_NCC: "Đã gửi NCC", NHAN_MOT_PHAN: "Nhận một phần", HOAN_TAT: "Hoàn tất", DA_HUY: "Đã hủy" },
  GRStatus: { CHO_KIEM_TRA: "Chờ kiểm tra", DA_KIEM_TRA: "Đã kiểm tra" },
  UserRole: { BO_PHAN_YEU_CAU: "Bộ phận yêu cầu", NV_MUA_HANG: "Nhân viên Mua hàng", QUAN_LY: "Quản lý", NV_KHO_VAN: "Nhân viên Kho vận" },
};
const label = (type, key) => MAPS[type][key] ?? key;
const key = (type, lbl) => {
  if (!lbl) return undefined;
  const e = Object.entries(MAPS[type]).find(([, v]) => v === lbl);
  return e ? e[0] : undefined;
};
const ROLE = { BPYC: "BO_PHAN_YEU_CAU", MUA: "NV_MUA_HANG", QL: "QUAN_LY", KHO: "NV_KHO_VAN" };
module.exports = { MAPS, label, key, ROLE };
