# -*- coding: utf-8 -*-
"""Danh mục ước lượng cho BOO Fashion (thời trang đường phố, ~250 nhân sự, 13 cửa hàng,
>1.000 mẫu sản phẩm/năm, chất liệu chủ đạo cotton organic). Tên nhà cung cấp, người dùng,
mã số thuế đều là dữ liệu giả lập."""

DEPARTMENTS = [
    ("TKSP", "Thiết kế & Phát triển sản phẩm"),
    ("KHSX", "Kế hoạch sản xuất"),
    ("BL", "Bán lẻ & Chuỗi cửa hàng"),
    ("MKT", "Marketing"),
    ("TMDT", "Thương mại điện tử"),
    ("MH", "Mua hàng & Cung ứng"),
    ("KV", "Kho vận & Logistics"),
    ("BGD", "Ban Giám đốc"),
]

# (họ tên, vai trò, bộ phận) – tên đăng nhập là mã nhân sự, sinh tự động bên dưới
STAFF = [
    ("Trần Thị Bảo Ngọc", "BO_PHAN_YEU_CAU", "TKSP"),
    ("Phạm Minh Tuấn", "BO_PHAN_YEU_CAU", "TKSP"),
    ("Đặng Văn Phúc", "BO_PHAN_YEU_CAU", "KHSX"),
    ("Vũ Thị Thu", "BO_PHAN_YEU_CAU", "KHSX"),
    ("Lê Thanh Hạnh", "BO_PHAN_YEU_CAU", "BL"),
    ("Ngô Thanh Sơn", "BO_PHAN_YEU_CAU", "BL"),
    ("Đỗ Thị Hương", "BO_PHAN_YEU_CAU", "MKT"),
    ("Lý Quốc Bảo", "BO_PHAN_YEU_CAU", "TMDT"),
    ("Nguyễn Văn An", "NV_MUA_HANG", "MH"),
    ("Trần Thị Mai", "NV_MUA_HANG", "MH"),
    ("Lê Hoàng Nam", "NV_MUA_HANG", "MH"),
    ("Hoàng Văn Quang", "QUAN_LY", "BGD"),
    ("Phạm Thu Lan", "QUAN_LY", "BGD"),
    ("Lê Thị Hạnh", "NV_KHO_VAN", "KV"),
    ("Nguyễn Văn Đức", "NV_KHO_VAN", "KV"),
    ("Trần Anh Thư", "NV_KHO_VAN", "KV"),
]

def staff_code(full_name):
    """Mã nhân sự = tên + chữ cái đầu của họ và tên đệm, không dấu. VD: Phạm Minh Tuấn -> tuanpm"""
    import unicodedata
    plain = unicodedata.normalize("NFD", full_name.replace("Đ", "D").replace("đ", "d"))
    plain = "".join(ch for ch in plain if unicodedata.category(ch) != "Mn").lower().split()
    return plain[-1] + "".join(w[0] for w in plain[:-1])

def build_users(staff):
    """Nếu nhiều người trùng mã thì đánh số 1, 2, 3… theo thứ tự vào danh sách (VD: hanhlt1, hanhlt2)"""
    codes = [staff_code(n) for n, _, _ in staff]
    seen = {}
    out = []
    for (n, role, dept), c in zip(staff, codes):
        if codes.count(c) > 1:
            seen[c] = seen.get(c, 0) + 1
            c = f"{c}{seen[c]}"
        out.append((c, n, role, dept))
    return out

# (tên đăng nhập, họ tên, vai trò, bộ phận)
USERS = build_users(STAFF)

UNITS = [("M", "Mét"), ("KG", "Kg"), ("CAI", "Cái"), ("CHIEC", "Chiếc"), ("CUON", "Cuộn"), ("BO", "Bộ"), ("TO", "Tờ")]

WAREHOUSES = [("KHN", "Kho tổng Hà Nội"), ("KHCM", "Kho TP. Hồ Chí Minh")]

# Nhóm hàng -> nhóm nhà cung cấp
GROUPS = {
    "VAI": "Vải", "PL": "Phụ liệu may", "NM": "Nhãn mác & in ấn", "BB": "Bao bì",
    "GC": "Gia công thành phẩm", "CH": "Vật tư cửa hàng & marketing",
}

# (mã, tên, đơn vị, nhóm, đơn giá tham khảo, SL min, SL max, bước, bộ phận hay yêu cầu)
ITEMS = [
    ("VAI-001", "Vải cotton organic 2 chiều 220gsm – trắng", "M", "VAI", 78000, 200, 1500, 50, "TKSP KHSX"),
    ("VAI-002", "Vải cotton organic 2 chiều 220gsm – đen", "M", "VAI", 80000, 200, 1500, 50, "TKSP KHSX"),
    ("VAI-003", "Vải cotton 4 chiều 250gsm", "M", "VAI", 72000, 200, 1200, 50, "KHSX"),
    ("VAI-004", "Vải nỉ bông organic 320gsm", "M", "VAI", 115000, 150, 1000, 50, "TKSP KHSX"),
    ("VAI-005", "Vải nỉ da cá 280gsm", "M", "VAI", 92000, 150, 1000, 50, "KHSX"),
    ("VAI-006", "Vải kaki cotton 2/1", "M", "VAI", 68000, 150, 1000, 50, "KHSX"),
    ("VAI-007", "Vải denim 12oz", "M", "VAI", 98000, 100, 800, 50, "TKSP KHSX"),
    ("VAI-008", "Vải thun cá sấu CVC", "M", "VAI", 64000, 200, 1200, 50, "KHSX"),
    ("VAI-009", "Vải dù chống thấm", "M", "VAI", 45000, 100, 800, 50, "KHSX"),
    ("VAI-010", "Vải lót lưới polyester", "M", "VAI", 18000, 100, 800, 50, "KHSX"),
    ("VAI-011", "Vải cotton tái chế 200gsm", "M", "VAI", 70000, 100, 800, 50, "TKSP KHSX"),
    ("PHU-001", "Bo cổ dệt kim 1x1", "CAI", "PL", 2500, 500, 5000, 100, "KHSX"),
    ("PHU-002", "Khóa kéo nhựa 18cm", "CAI", "PL", 6500, 200, 3000, 100, "KHSX"),
    ("PHU-003", "Khóa kéo kim loại 60cm", "CAI", "PL", 14000, 100, 1500, 50, "KHSX"),
    ("PHU-004", "Cúc dập kim loại 15mm", "BO", "PL", 1800, 500, 5000, 100, "KHSX"),
    ("PHU-005", "Cúc nhựa 4 lỗ 12mm", "CAI", "PL", 350, 1000, 10000, 500, "KHSX"),
    ("PHU-006", "Dây luồn mũ cotton 140cm", "CAI", "PL", 3200, 200, 2000, 100, "KHSX"),
    ("PHU-007", "Đầu dây luồn kim loại", "CAI", "PL", 900, 400, 4000, 100, "KHSX"),
    ("PHU-008", "Chỉ may polyester 40/2", "CUON", "PL", 32000, 20, 300, 10, "KHSX"),
    ("PHU-009", "Chun bản 3cm", "M", "PL", 4500, 200, 2000, 100, "KHSX"),
    ("NHA-001", "Nhãn dệt logo BOO", "CAI", "NM", 650, 2000, 20000, 500, "KHSX TKSP"),
    ("NHA-002", "Nhãn size dệt", "CAI", "NM", 220, 2000, 20000, 500, "KHSX"),
    ("NHA-003", "Nhãn hướng dẫn giặt", "CAI", "NM", 280, 2000, 20000, 500, "KHSX"),
    ("NHA-004", "Thẻ bài giấy tái chế", "CAI", "NM", 900, 2000, 15000, 500, "KHSX BL"),
    ("NHA-005", "Tem chống hàng giả", "CAI", "NM", 450, 2000, 20000, 500, "KHSX TMDT"),
    ("IN-001", "Mực in lụa gốc nước", "KG", "NM", 380000, 5, 60, 5, "TKSP KHSX"),
    ("IN-002", "Decal chuyển nhiệt PU", "M", "NM", 55000, 20, 200, 10, "TKSP"),
    ("BB-001", "Túi giấy kraft BOO size M", "CAI", "BB", 4800, 1000, 10000, 500, "BL"),
    ("BB-002", "Túi giấy kraft BOO size L", "CAI", "BB", 6200, 1000, 8000, 500, "BL"),
    ("BB-003", "Túi vải canvas tái chế", "CAI", "BB", 24000, 200, 2000, 100, "BL MKT"),
    ("BB-004", "Túi niêm phong tự hủy sinh học", "CAI", "BB", 1100, 2000, 20000, 1000, "TMDT"),
    ("BB-005", "Hộp carton đóng gói online 30x25x10", "CAI", "BB", 5600, 500, 6000, 500, "TMDT"),
    ("BB-006", "Thùng carton 5 lớp 60x40x40", "CAI", "BB", 18500, 100, 1000, 50, "TMDT BL"),
    ("BB-007", "Băng keo in logo BOO", "CUON", "BB", 21000, 50, 500, 10, "TMDT"),
    ("GC-001", "Gia công áo phông in BOO", "CHIEC", "GC", 68000, 300, 3000, 100, "KHSX"),
    ("GC-002", "Gia công áo hoodie nỉ", "CHIEC", "GC", 145000, 200, 1500, 50, "KHSX"),
    ("GC-003", "Gia công quần jogger nỉ", "CHIEC", "GC", 118000, 200, 1500, 50, "KHSX"),
    ("GC-004", "Gia công áo sơ mi kaki", "CHIEC", "GC", 128000, 150, 1000, 50, "KHSX"),
    ("GC-005", "Gia công quần short kaki", "CHIEC", "GC", 88000, 200, 1500, 50, "KHSX"),
    ("CH-001", "Móc treo gỗ logo BOO", "CAI", "CH", 18000, 200, 2000, 100, "BL"),
    ("CH-002", "Giấy in hóa đơn K80", "CUON", "CH", 9500, 100, 1000, 50, "BL"),
    ("CH-003", "Standee bộ sưu tập", "CAI", "CH", 450000, 5, 40, 1, "MKT"),
    ("CH-004", "Poster A1 in offset", "TO", "CH", 14000, 100, 1000, 50, "MKT"),
    ("CH-005", "Sticker logo BOO", "CAI", "CH", 600, 2000, 20000, 1000, "MKT TMDT"),
    ("CH-006", "Ma-nơ-canh nửa thân", "CAI", "CH", 1250000, 2, 20, 1, "BL"),
]

# (mã, tên, nhóm hàng, MST, liên hệ, điện thoại, email, địa chỉ, hệ số giá, thời gian giao, độ trễ, tỷ lệ lỗi, điều kiện TT, ngày ngừng)
SUPPLIERS = [
    ("NCC-0001", "Công ty TNHH Dệt Phúc An", "VAI", "0901234561", "Nguyễn Thị Hà", "0912 345 601", "kinhdoanh@detphucan.vn", "KCN Phố Nối A, Văn Lâm, Hưng Yên", 1.00, 8, 1, 0.05, "Chuyển khoản 30 ngày", None),
    ("NCC-0002", "Công ty CP Vải sợi Hòa Bình Xanh", "VAI", "0601234562", "Trần Văn Khải", "0912 345 602", "sales@hoabinhxanh.vn", "Đường Lê Đức Thọ, TP. Nam Định", 0.96, 10, 2, 0.08, "Chuyển khoản 30 ngày", None),
    ("NCC-0003", "Công ty TNHH Organic Cotton Minh Long", "VAI", "0301234563", "Lê Minh Long", "0908 345 603", "info@organicminhlong.vn", "Đường Tân Kỳ Tân Quý, Bình Tân, TP. Hồ Chí Minh", 1.06, 12, 1, 0.03, "Chuyển khoản 45 ngày", None),
    ("NCC-0004", "Công ty TNHH Dệt kim Đông Phương", "VAI", "3701234564", "Phạm Quốc Việt", "0908 345 604", "order@detkimdongphuong.vn", "KCN Sóng Thần, Dĩ An, Bình Dương", 0.98, 9, 2, 0.06, "Chuyển khoản 30 ngày", None),
    ("NCC-0005", "Công ty TNHH Phụ liệu May Tân Thành", "PL", "0101234565", "Đỗ Thu Trang", "0983 345 605", "phulieu@tanthanh.vn", "Phố Kim Ngưu, Hai Bà Trưng, Hà Nội", 1.00, 5, 1, 0.04, "Chuyển khoản 15 ngày", None),
    ("NCC-0006", "Công ty CP Phụ liệu Toàn Cầu Việt", "PL NM", "0101234566", "Vũ Đức Anh", "0983 345 606", "sales@toancauviet.vn", "Đường Phạm Văn Đồng, Bắc Từ Liêm, Hà Nội", 1.04, 6, 1, 0.03, "Chuyển khoản 30 ngày", None),
    ("NCC-0007", "Xưởng Phụ liệu Hoàng Gia", "PL", "0101234567", "Võ Văn E", "0912 654 321", "hoanggia.pl@gmail.com", "Đường Cầu Giấy, Cầu Giấy, Hà Nội", 0.93, 4, 2, 0.09, "Thanh toán khi nhận hàng", None),
    ("NCC-0008", "Công ty TNHH Nhãn mác Hải Âu", "NM", "2301234568", "Ngô Thị Lan", "0976 345 608", "nhanmac@haiau.vn", "KCN Quế Võ, Bắc Ninh", 0.97, 7, 1, 0.04, "Chuyển khoản 30 ngày", None),
    ("NCC-0009", "Công ty TNHH In ấn Sao Mai", "NM CH", "0101234569", "Bùi Văn Hùng", "0976 345 609", "inan@saomai.vn", "Đường Giải Phóng, Hoàng Mai, Hà Nội", 1.02, 5, 1, 0.05, "Chuyển khoản 15 ngày", None),
    ("NCC-0010", "Công ty CP Bao bì Xanh Việt", "BB", "0101234570", "Hoàng Thị Mơ", "0967 345 610", "baobi@xanhviet.vn", "KCN Quang Minh, Mê Linh, Hà Nội", 1.03, 7, 1, 0.03, "Chuyển khoản 30 ngày", None),
    ("NCC-0011", "Công ty TNHH Giấy & Bao bì Minh Tâm", "BB", "0901234571", "Ngô Văn M", "0967 345 611", "info@baobiminhtam.vn", "KCN Như Quỳnh, Văn Lâm, Hưng Yên", 0.95, 8, 2, 0.06, "Chuyển khoản 30 ngày", None),
    ("NCC-0012", "Công ty TNHH Thương mại Bao bì An Khang", "BB", "0101234572", "Lý Thị Ngọc", "0967 345 612", "sales@ankhangpack.vn", "Đường Nguyễn Văn Linh, Long Biên, Hà Nội", 0.99, 5, 1, 0.05, "Chuyển khoản 15 ngày", None),
    ("NCC-0013", "Công ty TNHH May mặc Phú Thịnh", "GC", "0701234573", "Trịnh Văn Phú", "0988 345 613", "xuongmay@phuthinh.vn", "KCN Đồng Văn, Duy Tiên, Hà Nam", 1.00, 15, 3, 0.05, "Chuyển khoản 30 ngày", None),
    ("NCC-0014", "Xưởng may Nam Tiến", "GC", "0101234574", "Nguyễn Nam Tiến", "0988 345 614", "maynamtien@gmail.com", "Đường Lĩnh Nam, Hoàng Mai, Hà Nội", 0.94, 12, 4, 0.09, "Chuyển khoản 15 ngày", None),
    ("NCC-0015", "Công ty CP May xuất khẩu Bắc Hà", "GC", "2401234575", "Đặng Thị Hoa", "0988 345 615", "kinhdoanh@maybacha.vn", "KCN Đình Trám, Việt Yên, Bắc Giang", 1.05, 14, 2, 0.03, "Chuyển khoản 45 ngày", None),
    ("NCC-0016", "Công ty TNHH Nội thất Cửa hàng Mộc Việt", "CH", "0101234576", "Phan Văn Mộc", "0936 345 616", "noithat@mocviet.vn", "Đường Hồ Tùng Mậu, Cầu Giấy, Hà Nội", 1.00, 10, 2, 0.04, "Chuyển khoản 30 ngày", None),
    ("NCC-0017", "Công ty TNHH Văn phòng phẩm Đại Phát", "CH BB", "0101234577", "Lê Thị Phát", "0936 345 617", "vpp@daiphat.vn", "Phố Tôn Đức Thắng, Đống Đa, Hà Nội", 0.98, 3, 1, 0.02, "Thanh toán khi nhận hàng", None),
    ("NCC-0018", "Công ty TNHH Quảng cáo Ánh Dương", "CH", "0101234578", "Vũ Ánh Dương", "0936 345 618", "quangcao@anhduong.vn", "Đường Trường Chinh, Thanh Xuân, Hà Nội", 1.04, 6, 1, 0.05, "Chuyển khoản 15 ngày", None),
    ("NCC-0019", "Công ty TNHH Dệt nhuộm Hưng Long", "VAI", "0901234579", "Trần Hưng Long", "0912 345 619", "detnhuom@hunglong.vn", "KCN Minh Đức, Mỹ Hào, Hưng Yên", 0.92, 11, 4, 0.12, "Chuyển khoản 30 ngày", "2026-08-15"),
    ("NCC-0020", "Công ty TNHH Phụ liệu Kim Sơn", "PL", "0101234580", "Đinh Kim Sơn", "0983 345 620", "kimson.pl@gmail.com", "Đường Ngọc Hồi, Thanh Trì, Hà Nội", 0.95, 6, 3, 0.10, "Thanh toán khi nhận hàng", "2026-09-30"),
]

WAREHOUSE_ADDR = {
    "Kho tổng Hà Nội": "Kho tổng Hà Nội – Lô C3, KCN Sài Đồng B, Long Biên, Hà Nội",
    "Kho TP. Hồ Chí Minh": "Kho TP. Hồ Chí Minh – Đường số 9, KCN Tân Thuận, Quận 7, TP. Hồ Chí Minh",
}

# Lý do PR theo bộ phận
PR_REASONS = {
    "TKSP": ["Làm mẫu cho {bst}", "Phát triển mẫu in mới cho {bst}", "Thử nghiệm chất liệu cho {bst}", "Chuẩn bị mẫu chào hàng {bst}"],
    "KHSX": ["Sản xuất đợt 1 {bst}", "Sản xuất bổ sung {bst}", "Đơn sản xuất áo phông in {bst}", "Bổ sung nguyên phụ liệu cho xưởng gia công", "Tái sản xuất mẫu bán chạy"],
    "BL": ["Bổ sung bao bì cho 13 cửa hàng", "Vật tư trưng bày {bst}", "Chuẩn bị khai trương cửa hàng mới", "Bổ sung vật tư bán hàng tháng {m}"],
    "MKT": ["Chiến dịch ra mắt {bst}", "Chiến dịch Tái chế cùng BOO", "Ấn phẩm trưng bày tại cửa hàng", "Sự kiện cộng đồng tháng {m}"],
    "TMDT": ["Đóng gói đơn hàng online tháng {m}", "Chuẩn bị mùa sale {sale}", "Bổ sung bao bì cho kho online", "Đóng gói đơn hàng sàn thương mại điện tử"],
}
COLLECTIONS = [("2026-06-01", "BST Hè 2026"), ("2026-07-20", "BST Back to School 2026"), ("2026-08-25", "BST Thu Đông 2026"), ("2026-10-15", "BST Tết Đinh Mùi 2027")]
SALES = [("2026-06-01", "6.6"), ("2026-07-01", "7.7"), ("2026-08-01", "8.8"), ("2026-09-01", "9.9"), ("2026-10-01", "10.10"), ("2026-10-25", "11.11"), ("2026-11-15", "12.12")]

REJECT_QUALITY = {
    "VAI": ["Vải bị loang màu", "Định lượng vải thấp hơn yêu cầu", "Lỗi dệt, thủng sợi", "Sai màu so với mẫu duyệt"],
    "PL": ["Khóa kéo kẹt, không trơn", "Sai màu so với mẫu duyệt", "Cúc bị nứt, mẻ cạnh"],
    "NM": ["In lệch logo", "Sai kích thước nhãn", "Màu in nhạt so với mẫu"],
    "BB": ["Túi rách quai", "In mờ logo", "Thùng carton móp méo"],
    "GC": ["Đường may bỏ mũi", "Hình in lụa bong tróc", "Sai thông số size", "Vết bẩn trên thành phẩm"],
    "CH": ["Hàng móp méo khi vận chuyển", "Sai kích thước so với bản vẽ", "Màu in không đúng file thiết kế"],
}
SELECT_REASONS = {
    "price": ["Giá thấp nhất trong các báo giá", "Giá tốt nhất, đáp ứng đủ số lượng", "Giá thấp nhất, chất lượng ổn định ở các đợt trước"],
    "lead": ["Giao nhanh hơn, giá chênh không đáng kể", "Đáp ứng thời gian cần hàng, giá chênh thấp"],
}
PROPOSAL_REJECT = [
    ("Đề nghị bổ sung so sánh với giá mua đợt trước", "Đã bổ sung so sánh: đơn giá tương đương đợt trước"),
    ("Đề nghị đàm phán lại điều khoản thanh toán", "NCC đồng ý giữ điều khoản thanh toán, đã ghi nhận vào điều khoản bổ sung"),
    ("Cần làm rõ lý do không chọn nhà cung cấp giá thấp hơn", "Đã giải trình: NCC giá thấp hơn không đáp ứng thời gian cần hàng"),
    ("Đề nghị kiểm tra lại mẫu chất liệu trước khi duyệt", "Đã nhận mẫu và bộ phận Thiết kế xác nhận đạt"),
]
