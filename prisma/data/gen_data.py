# -*- coding: utf-8 -*-
"""Sinh bộ dữ liệu mô phỏng hoạt động mua hàng của BOO Fashion từ 02/01/2026 đến 20/11/2026.

Cách làm: mô phỏng theo thời gian từng chứng từ (PR -> tổng hợp -> RFQ -> báo giá -> chọn NCC
-> đề xuất -> phê duyệt -> PO -> nhận hàng -> kiểm tra). Mỗi bước có xác suất và độ trễ ước lượng;
bước nào rơi sau thời điểm chốt dữ liệu (NOW) thì dừng, nên chứng từ gần đây ở trạng thái dở dang
giống thực tế. Hạt giống ngẫu nhiên cố định nên mỗi lần chạy cho cùng một bộ dữ liệu.

Chạy:  python gen_data.py   ->  tạo seed_data.json và in thống kê.
"""
import json, random, datetime as dt
from collections import defaultdict, Counter
from catalog import *  # noqa

import os, sys
SEED = int(os.environ.get("SEED", 488))
rng = random.Random(SEED)
START = dt.datetime(2026, 1, 2, 8, 0)
NOW = dt.datetime(2026, 11, 20, 15, 0)          # giờ Việt Nam
# Ngày nghỉ lễ 2026: Tết Dương lịch, Tết Nguyên đán (14–22/02), Giỗ Tổ (bù 27/04), 30/4–1/5, Quốc khánh (1–2/9)
HOLIDAYS = {dt.date(2026, 1, 1), *[dt.date(2026, 2, d) for d in range(14, 23)], dt.date(2026, 4, 27), dt.date(2026, 4, 30), dt.date(2026, 5, 1),
            dt.date(2026, 9, 1), dt.date(2026, 9, 2)}
D = dt.timedelta

# ---------------------------------------------------------------- tiện ích thời gian
def is_workday(d): return d.weekday() < 5 and d not in HOLIDAYS
def at(day, h, m=0): return dt.datetime(day.year, day.month, day.day, h, m)
def rand_time(day, h0=8.5, h1=16.5):
    x = rng.uniform(h0, h1); return at(day, int(x), int((x % 1) * 60))
def next_workday(t, n=1):
    d = t.date()
    while n > 0:
        d += D(days=1)
        if is_workday(d): n -= 1
    return d
def later(t, h0, h1):
    """Cộng thêm h0..h1 giờ làm việc (8h–17h, thứ 2–6)."""
    hrs = rng.uniform(h0, h1); cur = t
    while hrs > 0:
        if not is_workday(cur.date()) or cur.hour >= 17:
            d = next_workday(cur); cur = at(d, 8, rng.randint(0, 30)); continue
        if cur.hour < 8: cur = at(cur.date(), 8, rng.randint(0, 30))
        room = (at(cur.date(), 17) - cur).total_seconds() / 3600
        step = min(room, hrs); cur += D(hours=step); hrs -= step
        if hrs > 0: cur = at(next_workday(cur), 8, rng.randint(0, 30))
    return cur
def iso(t): return (t - D(hours=7)).strftime("%Y-%m-%dT%H:%M:%S.000Z")  # VN -> UTC
def dstr(d): return d.strftime("%Y-%m-%d")

# ---------------------------------------------------------------- bảng dữ liệu
T = defaultdict(list)
ids = Counter()
def add(table, row):
    ids[table] += 1; row["id"] = ids[table]; T[table].append(row); return row
def hist(kind, doc, frm, to, by, t, reason=None):
    add("StatusHistory", {"_kind": kind, "_doc": doc, "fromStatus": frm, "toStatus": to, "changedById": by, "changedAt": t, "reason": reason})

# ---------------------------------------------------------------- danh mục
dep = {c: add("Department", {"code": c, "name": n})["id"] for c, n in DEPARTMENTS}
users = {}
for u, n, role, d in USERS:
    users[u] = add("User", {"username": u, "fullName": n, "role": role, "departmentId": dep[d], "email": f"{u}@boofashion.vn"})
by_role = defaultdict(list)
for u in users.values(): by_role[u["role"]].append(u["id"])
by_dept = defaultdict(list)
for u, n, role, d in USERS:
    if role == "BO_PHAN_YEU_CAU": by_dept[d].append(users[u]["id"])
unit = {c: add("Unit", {"code": c, "name": n})["id"] for c, n in UNITS}
unit_name = dict(UNITS)
items = {}
for code, name, u, g, price, qmin, qmax, step, depts in ITEMS:
    r = add("Item", {"code": code, "name": name, "unitId": unit[u]})
    items[code] = dict(id=r["id"], code=code, name=name, unit=unit_name[u], group=g, price=price, qmin=qmin, qmax=qmax, step=step, depts=depts.split())
wh = {n: add("Warehouse", {"code": c, "name": n})["id"] for c, n in WAREHOUSES}
sups = []
for (code, name, groups, tax, contact, phone, email, addr, factor, lead, delay, defect, pay, stop) in SUPPLIERS:
    since = dt.datetime.fromisoformat(SUP_SINCE[code]) if code in SUP_SINCE else None
    r = add("Supplier", {"code": code, "name": name, "taxCode": tax, "contactPerson": contact, "phone": phone, "email": email, "address": addr,
                         "status": "NGUNG_HOAT_DONG" if stop else "DANG_HOAT_DONG",
                         "createdAt": since.replace(hour=9) if since else dt.datetime(2025, 12, 15, 9, 0)})
    sups.append(dict(id=r["id"], code=code, groups=groups.split(), factor=factor, lead=lead, delay=delay, defect=defect, pay=pay,
                     stop=dt.datetime.fromisoformat(stop) if stop else None, since=since, abbr=code[-2:]))
def active_sups(group, t):
    return [s for s in sups if group in s["groups"] and (s["stop"] is None or t < s["stop"]) and (s["since"] is None or t >= s["since"])]

def ctx_text(tpl, t):
    bst = [n for d0, n in COLLECTIONS if dt.datetime.fromisoformat(d0) <= t + D(days=40)][-1]
    sale = next((n for d0, n in SALES if dt.datetime.fromisoformat(d0) >= t), "12.12")
    return tpl.format(bst=bst, m=t.month, sale=sale)
def round_price(p): return round(p / 500) * 500 if p >= 10000 else (round(p / 50) * 50 if p >= 1000 else round(p / 10) * 10)
def rand_qty(it):
    q = rng.triangular(it["qmin"], it["qmax"], it["qmin"] + (it["qmax"] - it["qmin"]) * 0.55)
    return max(it["qmin"], int(round(q / it["step"]) * it["step"]))

# ---------------------------------------------------------------- 1. PR
DEPT_RATE = {"TKSP": 0.37, "KHSX": 0.57, "BL": 0.36, "MKT": 0.20, "TMDT": 0.33}   # ~2 PR mỗi ngày làm việc
SEASON = {1: 1.2, 2: 0.6, 3: 1.15, 4: 1.0, 5: 1.0, 6: 0.95, 7: 1.0, 8: 1.2, 9: 1.25, 10: 1.25, 11: 1.1, 12: 1.0}
NLINES = {"TKSP": (1, 4), "KHSX": (2, 6), "BL": (1, 3), "MKT": (1, 3), "TMDT": (1, 3)}
prs = []
day = START.date()
while day <= NOW.date():
    if is_workday(day):
        season = SEASON[day.month]
        for d, p in DEPT_RATE.items():
            if rng.random() >= p * season: continue
            t = rand_time(day)
            if t > NOW: continue
            allowed = [it for it in items.values() if d in it["depts"]]
            n = min(len(allowed), rng.randint(*NLINES[d]))
            chosen = rng.sample(allowed, n)
            pr = add("PurchaseRequest", {"departmentId": dep[d], "createdById": rng.choice(by_dept[d]), "createdAt": t,
                                         "neededDate": t.date() + D(days=rng.randint(12, 30)), "reason": ctx_text(rng.choice(PR_REASONS[d]), t), "status": "NHAP"})
            pr["_dept"] = d; pr["_lines"] = []
            for i, it in enumerate(chosen, 1):
                l = add("PRLine", {"prId": pr["id"], "lineNo": i, "itemId": it["id"], "quantity": rand_qty(it), "unit": it["unit"], "note": None})
                l["_item"] = it; l["_pr"] = pr; pr["_lines"].append(l)
            hist("pr", pr, None, "Nháp", pr["createdById"], t, "Tạo mới")
            recent = (NOW - t).days < 3
            sub = later(t, 0.2, 3) if rng.random() > 0.15 else later(t, 8, 10)
            if (recent and rng.random() < 0.35) or sub > NOW:
                pr["neededDate"] = None if rng.random() < 0.5 else pr["neededDate"]
            else:
                pr["status"] = "DA_GUI"; pr["_submitted"] = sub
                hist("pr", pr, "Nháp", "Đã gửi", pr["createdById"], sub)
            prs.append(pr)
    day += D(days=1)

# ---------------------------------------------------------------- 2–9. chuỗi mua hàng
MUA = by_role["NV_MUA_HANG"]; QL = by_role["QUAN_LY"]; KHO = by_role["NV_KHO_VAN"]
pool = []           # dòng PR chờ đưa vào RFQ (sau khi RFQ bị hủy): (available_from, line)
poline_done = {}    # id dòng PO -> thời điểm nhận đủ
pr_sent = {}        # id PR -> thời điểm RFQ đầu tiên được gửi

def mark_pr_processing(lines, t, by):
    for l in lines:
        pr = l["_pr"]
        if pr["id"] not in pr_sent:
            pr_sent[pr["id"]] = t; pr["status"] = "DANG_XU_LY"
            hist("pr", pr, "Đã tổng hợp", "Đang xử lý mua hàng", by, t, "Đã gửi yêu cầu báo giá")

def make_rfq(lines, t, buyer):
    g = lines[0]["_item"]["group"]
    cands = active_sups(g, t)
    chosen = rng.sample(cands, min(len(cands), rng.choice([2, 3, 3])))
    note = rng.choice([None, None, "Giao hàng tại Kho tổng Hà Nội", "Báo giá đã gồm VAT và phí vận chuyển", "Gửi kèm mẫu vải/mẫu phụ liệu nếu có"])
    rfq = add("RFQ", {"createdById": buyer, "createdAt": t, "note": note, "status": "NHAP", "responseDeadline": None})
    rfq["_lines"] = []
    for i, l in enumerate(lines, 1):
        rl = add("RFQLine", {"rfqId": rfq["id"], "lineNo": i, "prLineId": l["id"], "quantity": l["quantity"]})
        rl["_pl"] = l; rfq["_lines"].append(rl)
    hist("rfq", rfq, None, "Nháp", buyer, t, "Tạo mới")
    rss = [add("RFQSupplier", {"rfqId": rfq["id"], "supplierId": s["id"], "sentAt": None, "_s": s}) for s in chosen]
    rfq["_rs"] = rss
    if (NOW - t).days < 3 and rng.random() < 0.6:
        rfq["responseDeadline"] = next_workday(t, rng.randint(4, 6)); return
    sent = t + D(minutes=rng.randint(5, 40))
    if sent > NOW: return
    rfq["status"] = "DA_GUI"; rfq["responseDeadline"] = next_workday(sent, rng.randint(4, 6))
    for rs in rss: rs["sentAt"] = sent
    hist("rfq", rfq, "Nháp", "Đã gửi", buyer, sent)
    mark_pr_processing(lines, sent, buyer)
    run_quotes(rfq, sent, buyer)

def cancel_rfq(rfq, t, by, reason):
    rfq["status"] = "DA_HUY"; hist("rfq", rfq, "Đã gửi", "Đã hủy", by, t, reason)
    for rl in rfq["_lines"]: pool.append((t, rl["_pl"]))

def run_quotes(rfq, sent, buyer):
    deadline = at(rfq["responseDeadline"], 17)
    if rng.random() < 0.025:                                   # hủy RFQ, lập lại ở đợt sau
        ct = later(sent, 8, 24)
        if ct <= NOW: return cancel_rfq(rfq, ct, buyer, rng.choice(["Bộ phận yêu cầu điều chỉnh quy cách, lập lại yêu cầu báo giá", "Sai quy cách trong yêu cầu báo giá, lập lại RFQ"]))
    groups = defaultdict(list)
    for rl in rfq["_lines"]: groups[rl["_pl"]["_item"]["code"]].append(rl)
    quotes = []
    for rs in rfq["_rs"]:
        s = rs["_s"]
        if rng.random() > 0.9: continue
        rt = later(sent, 4, max(6, (deadline - sent).days * 9))
        if rt > NOW or rt > deadline + D(days=1): continue
        lead = max(2, s["lead"] + rng.randint(-2, 2))
        q = add("Quotation", {"rfqSupplierId": rs["id"], "supplierRefNo": f"BG-{s['abbr']}/{rt.strftime('%m%d')}-{rng.randint(10, 99)}", "receivedDate": rt.date(),
                              "leadTimeDays": lead, "paymentTerms": s["pay"], "totalAmount": 0, "isSelected": False, "createdById": buyer, "createdAt": later(rt, 0.2, 2)})
        q["_s"] = s; q["_rs"] = rs; q["_prices"] = {}; q["_lines"] = {}
        for code, rls in groups.items():
            it = items[code]
            price = None if rng.random() < 0.07 else round_price(it["price"] * s["factor"] * rng.uniform(0.95, 1.06))
            q["_prices"][code] = price
        if all(v is None for v in q["_prices"].values()):
            k = next(iter(q["_prices"])); q["_prices"][k] = round_price(items[k]["price"] * s["factor"])
        quotes.append(q)
    # mỗi mặt hàng phải có ít nhất một giá
    for code in groups:
        if quotes and all(q["_prices"][code] is None for q in quotes):
            quotes[0]["_prices"][code] = round_price(items[code]["price"] * quotes[0]["_s"]["factor"])
    for q in quotes:
        tot = 0
        for code, rls in groups.items():
            for rl in rls:
                p = q["_prices"][code]; amt = None if p is None else p * rl["quantity"]; tot += amt or 0
                q["_lines"][rl["id"]] = add("QuotationLine", {"quotationId": q["id"], "rfqLineId": rl["id"], "unitPrice": p, "amount": amt, "noQuote": p is None})
        q["totalAmount"] = tot
    if not quotes:
        ct = at(next_workday(deadline, 2), 10)
        if ct <= NOW: cancel_rfq(rfq, ct, buyer, "Không nhận được báo giá, lập lại yêu cầu báo giá")
        return
    all_in = len(quotes) == len(rfq["_rs"])
    base = max(q["createdAt"] for q in quotes) if all_in else deadline
    decide = later(base, 1, 9)
    if decide > NOW: return
    # chọn NCC theo từng mặt hàng
    picks = {}
    for code in groups:
        cands = [q for q in quotes if q["_prices"][code] is not None]
        cheapest = min(cands, key=lambda q: q["_prices"][code])
        near = [q for q in cands if q["_prices"][code] <= cheapest["_prices"][code] * 1.06 and q["leadTimeDays"] < cheapest["leadTimeDays"]]
        if near and rng.random() < 0.25: picks[code] = (min(near, key=lambda q: q["leadTimeDays"]), "lead")
        else: picks[code] = (cheapest, "price")
    reasons = {}
    for code, (q, why) in picks.items():
        reasons.setdefault(q["id"], rng.choice(SELECT_REASONS[why]))
    by_sup = defaultdict(list)
    for code, (q, why) in picks.items():
        q["isSelected"] = True
        for rl in groups[code]:
            sel = add("SupplierSelection", {"rfqLineId": rl["id"], "quotationLineId": q["_lines"][rl["id"]]["id"], "reason": reasons[q["id"]], "selectedById": buyer, "selectedAt": decide})
            sel["_rl"] = rl; sel["_price"] = q["_prices"][code]
            by_sup[q["id"]].append(sel)
    for qid, sels in by_sup.items():
        q = next(x for x in quotes if x["id"] == qid)
        if (NOW - decide).days < 4 and rng.random() < 0.5: continue        # đã chọn NCC, chưa lập đề xuất
        run_proposal(q, sels, later(decide, 0.5, 8), buyer)

PL = {"NHAP": "Nháp", "CHO_PHE_DUYET": "Chờ phê duyệt", "CAN_DIEU_CHINH": "Cần điều chỉnh", "DUOC_PHE_DUYET": "Được phê duyệt", "DA_TAO_PO": "Đã tạo PO"}
CANCEL_DX = {
    "NHAP": ["Chọn nhầm dòng hàng, lập lại đề xuất", "Gộp vào đề xuất khác cùng nhà cung cấp"],
    "CHO_PHE_DUYET": ["Nhà cung cấp báo điều chỉnh giá, rút đề xuất để lập lại", "Bộ phận yêu cầu đổi số lượng, rút đề xuất"],
    "CAN_DIEU_CHINH": ["Nhà cung cấp không đồng ý điều chỉnh, hủy để lập lại đề xuất", "Quản lý đề nghị tách đề xuất theo đợt giao hàng"],
    "DUOC_PHE_DUYET": ["Bộ phận yêu cầu thay đổi thời gian cần hàng, lập lại đề xuất", "Nhà cung cấp báo hết hàng tạm thời, lập lại khi có hàng"],
}
def cancel_proposal(p, q, t, by):
    """UC-15: hủy đề xuất chưa tạo PO, ghi lý do; các dòng hàng được lập lại thành đề xuất mới."""
    if t > NOW: return False
    why = rng.choice(CANCEL_DX[p["status"]])
    hist("proposal", p, PL[p["status"]], "Đã hủy", by, t, why); p["status"] = "DA_HUY"
    run_proposal(q, [pl["_sel"] for pl in p["_lines"]], later(t, 2, 16), by, note="Lập lại sau khi hủy đề xuất trước")
    return True

def run_proposal(q, sels, t, buyer, note=None):
    if t > NOW: return
    s = q["_s"]
    lines = [(sel, sel["_rl"]["quantity"], sel["_price"]) for sel in sels]
    total = sum(qty * p for _, qty, p in lines)
    p = add("PurchaseProposal", {"supplierId": s["id"], "totalAmount": total, "submitCount": 0, "note": note, "status": "NHAP", "createdById": buyer, "createdAt": t})
    p["_lines"] = [add("ProposalLine", {"proposalId": p["id"], "selectionId": sel["id"], "quantity": qty, "unitPrice": pr, "amount": qty * pr}) for sel, qty, pr in lines]
    for pl, (sel, _, _) in zip(p["_lines"], lines): pl["_sel"] = sel
    hist("proposal", p, None, "Nháp", buyer, t, "Tạo mới")
    sub = later(t, 0.1, 1.5)
    if sub > NOW or ((NOW - t).days < 3 and rng.random() < 0.5): return          # còn nháp

    if rng.random() < 0.007 and cancel_proposal(p, q, later(t, 0.1, 1), buyer): return
    def submit(at_t, frm, reason=None):
        p["status"] = "CHO_PHE_DUYET"; p["submitCount"] += 1; hist("proposal", p, frm, "Chờ phê duyệt", buyer, at_t, reason)
    submit(sub, "Nháp")
    cur = sub; rejected = 0
    while True:
        rv = later(cur, 4, 24 if total > 50_000_000 else 16)          # quản lý xem xét trong 0,5–3 ngày làm việc
        if rv > NOW or ((NOW - cur).days < 3 and rng.random() < 0.4): return       # quản lý chưa xem
        if rng.random() < 0.006 and cancel_proposal(p, q, later(cur, 0.5, max(1, (rv - cur).total_seconds() / 3600 * 0.6)), buyer): return
        mgr = rng.choice(QL)
        if rejected < 2 and rng.random() < (0.16 if rejected == 0 else 0.05):
            rj = rng.choice(PROPOSAL_REJECT)
            p["status"] = "CAN_DIEU_CHINH"; hist("proposal", p, "Chờ phê duyệt", "Cần điều chỉnh", mgr, rv, rj[0]); rejected += 1
            adj = later(rv, 8, 52)                      # NV mua hàng cần thời gian thương lượng lại với NCC
            if adj > NOW: return
            if rng.random() < 0.07 and cancel_proposal(p, q, adj, buyer): return
            p["note"] = rj[1]; submit(adj, "Cần điều chỉnh", rj[1]); cur = adj; continue
        p["status"] = "DUOC_PHE_DUYET"; hist("proposal", p, "Chờ phê duyệt", "Được phê duyệt", mgr, rv)
        if (NOW - rv).days < 3 and rng.random() < 0.4: return          # đã duyệt, chưa kịp tạo PO
        if rng.random() < 0.008 and cancel_proposal(p, q, later(rv, 1, 12), buyer): return
        run_po(p, q, later(rv, 2, 24), buyer); return

ADD_TERMS = [None, None, "Giao kèm phiếu giao hàng ghi rõ số đơn đặt hàng", "Đóng gói theo từng màu và size", "Giao trong giờ hành chính, báo trước 1 ngày",
             "Hàng phải đúng mẫu đã duyệt", "Thanh toán sau khi nhận đủ hàng đạt yêu cầu"]

def run_po(p, q, t, buyer):
    if t > NOW: return
    s = q["_s"]
    depts = [sel["_rl"]["_pl"]["_pr"]["_dept"] for sel in (pl["_sel"] for pl in p["_lines"])]
    wname = "Kho TP. Hồ Chí Minh" if ("BL" in depts and rng.random() < 0.3) else "Kho tổng Hà Nội"
    po = add("PurchaseOrder", {"proposalId": p["id"], "expectedDeliveryDate": (t + D(days=q["leadTimeDays"])).date(), "deliveryAddress": WAREHOUSE_ADDR[wname],
                               "paymentTerms": q["paymentTerms"], "totalAmount": p["totalAmount"], "sentAt": None, "sendMethod": None,
                               "additionalTerms": rng.choice(ADD_TERMS), "note": None, "status": "DA_TAO", "createdById": buyer, "createdAt": t})
    po["_wh"] = wname; po["_s"] = s
    po["_lines"] = []
    for pl in p["_lines"]:
        l = add("POLine", {"poId": po["id"], "proposalLineId": pl["id"], "orderedQty": pl["quantity"], "unitPrice": pl["unitPrice"], "amount": pl["amount"], "receivedQty": 0})
        l["_group"] = pl["_sel"]["_rl"]["_pl"]["_item"]["group"]; l["_step"] = pl["_sel"]["_rl"]["_pl"]["_item"]["step"]
        po["_lines"].append(l)
    p["status"] = "DA_TAO_PO"
    hist("proposal", p, "Được phê duyệt", "Đã tạo PO", buyer, t, None)
    hist("po", po, None, "Đã tạo", buyer, t, None)
    if rng.random() < 0.02:                                    # hủy PO trước khi gửi, lập lại
        ct = later(t, 1, 6)
        if ct <= NOW:
            po["status"] = "DA_HUY"; p["status"] = "DA_HUY"
            why = "Thay đổi địa điểm nhận hàng, lập lại đơn mua hàng"
            hist("po", po, "Đã tạo", "Đã hủy", buyer, ct, why); hist("proposal", p, "Đã tạo PO", "Đã hủy", buyer, ct, why)
            p["_relink"] = True
            return run_proposal(q, [pl["_sel"] for pl in p["_lines"]], later(ct, 1, 4), buyer, note="Lập lại sau khi hủy đơn mua hàng")
    snt = later(t, 1, 16)
    if snt > NOW or ((NOW - t).days < 3 and rng.random() < 0.45): return       # PO chưa gửi NCC
    po["status"] = "DA_GUI_NCC"; po["sentAt"] = snt; po["sendMethod"] = rng.choices(["Email", "Zalo / tin nhắn", "Gửi trực tiếp"], [80, 15, 5])[0]
    hist("po", po, "Đã tạo", "Đã gửi NCC", buyer, snt, f"Gửi qua {po['sendMethod']}")
    if rng.random() < 0.008:                                   # NCC báo không giao được trước khi giao hàng
        ct = later(snt, 4, 30)
        if ct <= NOW:
            po["status"] = "DA_HUY"; p["status"] = "DA_HUY"
            why = rng.choice(["Nhà cung cấp báo không giao kịp tiến độ, hủy đơn để đặt lại", "Nhà cung cấp báo thiếu nguyên liệu, không giao được đơn này"])
            hist("po", po, "Đã gửi NCC", "Đã hủy", buyer, ct, why); hist("proposal", p, "Đã tạo PO", "Đã hủy", buyer, ct, why)
            return run_proposal(q, [pl["_sel"] for pl in p["_lines"]], later(ct, 2, 12), buyer, note="Lập lại sau khi hủy đơn mua hàng")
    run_receipts(po, snt)

def run_receipts(po, snt):
    s = po["_s"]
    first_day = po["expectedDeliveryDate"] + D(days=rng.randint(-2, s["delay"]))
    first_day = max(first_day, snt.date() + D(days=1))
    plan = []                                                  # (ngày giao, {line: qty})
    if rng.random() < 0.25:
        part = {}
        for l in po["_lines"]:
            frac = rng.uniform(0.5, 0.8); q1 = max(l["_step"], int(l["orderedQty"] * frac / l["_step"]) * l["_step"])
            part[l["id"]] = min(q1, l["orderedQty"])
        plan.append((first_day, part))
        rest = {l["id"]: l["orderedQty"] - part[l["id"]] for l in po["_lines"] if l["orderedQty"] - part[l["id"]] > 0}
        if rest: plan.append((first_day + D(days=rng.randint(2, 7)), rest))
    else:
        plan.append((first_day, {l["id"]: l["orderedQty"] for l in po["_lines"]}))
    queue = list(plan)
    while queue:
        queue.sort(key=lambda x: x[0])
        day, qty = queue.pop(0)
        while not is_workday(day) and day.weekday() != 5: day += D(days=1)   # nhận hàng cả thứ 7
        gt = rand_time(day, 8, 16)
        if gt > NOW: continue
        kho = rng.choice(KHO)
        gr = add("GoodsReceipt", {"poId": po["id"], "receivedDate": day, "deliveryNoteNo": f"PGH-{s['abbr']}-{rng.randint(1000, 9999)}", "warehouseId": wh[po["_wh"]],
                                  "note": None, "status": "CHO_KIEM_TRA", "createdById": kho, "createdAt": gt})
        hist("gr", gr, None, "Chờ kiểm tra", kho, gt, "Tạo mới")
        grl = []
        for lid, dq in qty.items():
            l = next(x for x in po["_lines"] if x["id"] == lid)
            g = add("GRLine", {"grId": gr["id"], "poLineId": lid, "deliveredQty": dq, "acceptedQty": None, "rejectedQty": None}); g["_l"] = l; grl.append(g)
        it = later(gt, 0.5, 30)
        if po.get("_last_insp") and it <= po["_last_insp"]: it = po["_last_insp"] + D(minutes=rng.randint(10, 90))   # kiểm tra theo thứ tự phiếu
        if it > NOW: continue
        po["_last_insp"] = it
        insp = rng.choice(KHO)
        all_bad = len(grl) == 1 and rng.random() < 0.012                  # cả lần giao không đạt
        for g in grl:
            l = g["_l"]; dq = g["deliveredQty"]; failed = 0
            if all_bad: failed = dq
            elif rng.random() < s["defect"] and dq >= 2:
                failed = max(1, int(dq * rng.uniform(0.01, 0.06)))
                failed = min(failed, dq - 1)
            g["acceptedQty"] = dq - failed; g["rejectedQty"] = failed
            l["receivedQty"] += dq - failed
            if failed:
                add("RejectedItem", {"grLineId": g["id"], "quantity": failed, "reason": rng.choice(REJECT_QUALITY[l["_group"]]), "note": None, "createdAt": it})
                queue.append((it.date() + D(days=rng.randint(3, 8)), {l["id"]: failed}))   # NCC giao bù
            if l["receivedQty"] >= l["orderedQty"] and l["id"] not in poline_done: poline_done[l["id"]] = (it, insp)
        gr["status"] = "DA_KIEM_TRA"; hist("gr", gr, "Chờ kiểm tra", "Đã kiểm tra", insp, it)
        done = all(x["receivedQty"] >= x["orderedQty"] for x in po["_lines"])
        new = "HOAN_TAT" if done else ("NHAN_MOT_PHAN" if any(x["receivedQty"] > 0 for x in po["_lines"]) else po["status"])
        if new != po["status"]:
            L = {"DA_GUI_NCC": "Đã gửi NCC", "NHAN_MOT_PHAN": "Nhận một phần", "HOAN_TAT": "Hoàn tất"}
            hist("po", po, L[po["status"]], L[new], insp, it, f"Kiểm tra phiếu nhận hàng")
            po["status"] = new

# Tổng hợp thứ 2 và thứ 5; lập RFQ buổi chiều cùng ngày
day = START.date()
while day <= NOW.date():
    if day.weekday() in (0, 3):
        ct = rand_time(day, 9, 10.5)
        if ct > NOW: break
        buyer = rng.choice(MUA)
        batch = [p for p in prs if p["status"] == "DA_GUI" and p["_submitted"] < ct]
        if day.weekday() == 3 and len(batch) < 4: day += D(days=1); continue
        for p in batch:
            p["status"] = "DA_TONG_HOP"; p["_consolidated"] = ct
            hist("pr", p, "Đã gửi", "Đã tổng hợp", buyer, ct)
        lines = [l for p in batch for l in p["_lines"]]
        rt = rand_time(day, 13.5, 16.5)
        lines += [l for (av, l) in pool if av <= rt]
        pool[:] = [(av, l) for (av, l) in pool if av > rt]
        if lines and rt <= NOW:
            byg = defaultdict(list)
            for l in lines: byg[l["_item"]["group"]].append(l)
            for g, ls in sorted(byg.items()):
                if (NOW - rt).days < 3 and rng.random() < 0.5: continue      # nhóm hàng chưa kịp lập RFQ
                make_rfq(ls, rt, buyer); rt += D(minutes=rng.randint(10, 35))
    day += D(days=1)

# PR hoàn tất khi mọi dòng đã nhận đủ hàng
plines_by_pr = defaultdict(list)
for l in T["PRLine"]: plines_by_pr[l["prId"]].append(l)
rfq_by_id = {r["id"]: r for r in T["RFQ"]}
prop_by_id = {p["id"]: p for p in T["PurchaseProposal"]}
po_by_prop = {p["proposalId"]: p for p in T["PurchaseOrder"]}
sel_by_rl = {s["rfqLineId"]: s for s in T["SupplierSelection"]}
pl_by_sel = defaultdict(list)
for pl in T["ProposalLine"]: pl_by_sel[pl["selectionId"]].append(pl)
pol_by_pl = {l["proposalLineId"]: l for l in T["POLine"]}
rl_by_pl = defaultdict(list)
for rl in T["RFQLine"]: rl_by_pl[rl["prLineId"]].append(rl)
for pr in prs:
    if pr["status"] != "DANG_XU_LY": continue
    times = []
    for l in plines_by_pr[pr["id"]]:
        done = None
        for rl in rl_by_pl[l["id"]]:
            if rfq_by_id[rl["rfqId"]]["status"] == "DA_HUY": continue
            sel = sel_by_rl.get(rl["id"])
            if not sel: continue
            for pl in pl_by_sel[sel["id"]]:
                if prop_by_id[pl["proposalId"]]["status"] == "DA_HUY": continue
                pol = pol_by_pl.get(pl["id"])
                if pol and pol["id"] in poline_done: done = poline_done[pol["id"]]
        if not done: times = None; break
        times.append(done)
    if times:
        t, by = max(times)
        pr["status"] = "DA_HOAN_TAT"; hist("pr", pr, "Đang xử lý mua hàng", "Đã hoàn tất", by, t, "Đã nhận đủ hàng")

# ---------------------------------------------------------------- mã chứng từ theo thứ tự thời gian
for table, prefix in [("PurchaseRequest", "PR"), ("RFQ", "RFQ"), ("Quotation", "BG"), ("PurchaseProposal", "DX"), ("PurchaseOrder", "PO"), ("GoodsReceipt", "GR")]:
    for i, r in enumerate(sorted(T[table], key=lambda r: (r["createdAt"], r["id"])), 1): r["code"] = f"{prefix}-2026-{i:04d}"

# updatedAt = lần đổi trạng thái gần nhất
last = {}
FK = {"pr": "prId", "rfq": "rfqId", "proposal": "proposalId", "po": "poId", "gr": "grId"}
TB = {"pr": "PurchaseRequest", "rfq": "RFQ", "proposal": "PurchaseProposal", "po": "PurchaseOrder", "gr": "GoodsReceipt"}
for h in T["StatusHistory"]:
    k = (h["_kind"], h["_doc"]["id"]); last[k] = max(last.get(k, h["changedAt"]), h["changedAt"])
    h[FK[h["_kind"]]] = h["_doc"]["id"]
for kind, table in TB.items():
    for r in T[table]: r["updatedAt"] = last.get((kind, r["id"]), r["createdAt"])

# ---------------------------------------------------------------- đánh lại ID theo thứ tự thời gian
# Mô phỏng chạy theo từng chuỗi PR nên ID sinh ra lộn xộn so với mã và thời gian. Đánh lại để ID tăng dần
# cùng mã chứng từ / thời điểm (xem trên Supabase hoặc Excel theo ID sẽ đúng trình tự), cập nhật mọi khóa ngoại.
REF = {"prId": "PurchaseRequest", "prLineId": "PRLine", "rfqId": "RFQ", "rfqLineId": "RFQLine", "rfqSupplierId": "RFQSupplier",
       "quotationId": "Quotation", "quotationLineId": "QuotationLine", "selectionId": "SupplierSelection", "proposalId": "PurchaseProposal",
       "proposalLineId": "ProposalLine", "poId": "PurchaseOrder", "poLineId": "POLine", "grId": "GoodsReceipt", "grLineId": "GRLine"}
newid = {}
def nid(col, v): return newid[REF[col]][v] if v is not None else None
SORT = [
    ("PurchaseRequest", lambda r: (r["code"],)), ("PRLine", lambda r: (nid("prId", r["prId"]), r["lineNo"])),
    ("RFQ", lambda r: (r["code"],)), ("RFQLine", lambda r: (nid("rfqId", r["rfqId"]), r["lineNo"])), ("RFQSupplier", lambda r: (nid("rfqId", r["rfqId"]), r["id"])),
    ("Quotation", lambda r: (r["code"],)), ("QuotationLine", lambda r: (nid("quotationId", r["quotationId"]), nid("rfqLineId", r["rfqLineId"]))),
    ("SupplierSelection", lambda r: (r["selectedAt"], nid("rfqLineId", r["rfqLineId"]))),
    ("PurchaseProposal", lambda r: (r["code"],)), ("ProposalLine", lambda r: (nid("proposalId", r["proposalId"]), r["id"])),
    ("PurchaseOrder", lambda r: (r["code"],)), ("POLine", lambda r: (nid("poId", r["poId"]), nid("proposalLineId", r["proposalLineId"]))),
    ("GoodsReceipt", lambda r: (r["code"],)), ("GRLine", lambda r: (nid("grId", r["grId"]), nid("poLineId", r["poLineId"]))),
    ("RejectedItem", lambda r: (r["createdAt"], nid("grLineId", r["grLineId"]))), ("StatusHistory", lambda r: (r["changedAt"], r["id"])),
]
for table, key in SORT:
    newid[table] = {r["id"]: i for i, r in enumerate(sorted(T[table], key=key), 1)}
for table, _ in SORT:
    for r in T[table]:
        for col in REF:
            if col in r and r[col] is not None: r[col] = newid[REF[col]][r[col]]
        r["id"] = newid[table][r["id"]]
    T[table].sort(key=lambda r: r["id"])

# ---------------------------------------------------------------- xuất JSON
ORDER = ["Department", "User", "Unit", "Item", "Warehouse", "Supplier", "PurchaseRequest", "PRLine", "RFQ", "RFQLine", "RFQSupplier", "Quotation",
         "QuotationLine", "SupplierSelection", "PurchaseProposal", "ProposalLine", "PurchaseOrder", "POLine", "GoodsReceipt", "GRLine", "RejectedItem", "StatusHistory"]
DATE_COLS = {"neededDate", "responseDeadline", "receivedDate", "expectedDeliveryDate"}
def clean(r):
    out = {}
    for k, v in r.items():
        if k.startswith("_"): continue
        if isinstance(v, dt.datetime): v = iso(v)
        elif isinstance(v, dt.date): v = dstr(v)
        out[k] = v
    return out
data = {t: [clean(r) for r in T[t]] for t in ORDER}
for h in data["StatusHistory"]:
    for k in FK.values(): h.setdefault(k, None)
json.dump({"generatedAt": iso(NOW), "seed": SEED, "tables": data}, open("seed_data.json", "w", encoding="utf-8"), ensure_ascii=False)

# ---------------------------------------------------------------- thống kê
def cnt(table, key="status"): return dict(Counter(r[key] for r in T[table]))
print("PR", len(T["PurchaseRequest"]), cnt("PurchaseRequest"))
print("PR lines", len(T["PRLine"]))
print("RFQ", len(T["RFQ"]), cnt("RFQ"), "| báo giá", len(T["Quotation"]))
print("Đề xuất", len(T["PurchaseProposal"]), cnt("PurchaseProposal"))
print("PO", len(T["PurchaseOrder"]), cnt("PurchaseOrder"), "| tổng giá trị (tỷ):", round(sum(p["totalAmount"] for p in T["PurchaseOrder"] if p["status"] != "DA_HUY") / 1e9, 2))
print("GR", len(T["GoodsReceipt"]), cnt("GoodsReceipt"), "| hàng không đạt", len(T["RejectedItem"]))
print("Lịch sử", len(T["StatusHistory"]))
by_month = Counter(p["createdAt"].strftime("%m/%Y") for p in T["PurchaseOrder"] if p["status"] != "DA_HUY")
val_month = defaultdict(float)
for p in T["PurchaseOrder"]:
    if p["status"] != "DA_HUY": val_month[p["createdAt"].strftime("%m/%Y")] += p["totalAmount"] / 1e6
print("PO theo tháng:", {k: (by_month[k], round(val_month[k])) for k in sorted(by_month)})

# kiểm tra độ phủ trạng thái (dùng khi chọn hạt giống)
pending_return = sum(1 for g in T["GRLine"] if (g["rejectedQty"] or 0) > 0 and g["_l"]["receivedQty"] < g["_l"]["orderedQty"])
cov = {"PR_NHAP": cnt("PurchaseRequest").get("NHAP", 0), "PR_DA_GUI": cnt("PurchaseRequest").get("DA_GUI", 0), "RFQ_NHAP": cnt("RFQ").get("NHAP", 0),
       "DX_CHO": cnt("PurchaseProposal").get("CHO_PHE_DUYET", 0), "DX_CAN": cnt("PurchaseProposal").get("CAN_DIEU_CHINH", 0), "DX_DUOC": cnt("PurchaseProposal").get("DUOC_PHE_DUYET", 0),
       "PO_TAO": cnt("PurchaseOrder").get("DA_TAO", 0), "PO_PHAN": cnt("PurchaseOrder").get("NHAN_MOT_PHAN", 0), "GR_CHO": cnt("GoodsReceipt").get("CHO_KIEM_TRA", 0),
       "GIAO_BU": pending_return, "RFQ": len(T["RFQ"]), "PO": len(T["PurchaseOrder"]),
       "PR_TH": cnt("PurchaseRequest").get("DA_TONG_HOP", 0),
       "DX_NHAP": cnt("PurchaseProposal").get("NHAP", 0),
       "HUY_DX_NHAP": sum(1 for h in T["StatusHistory"] if h["_kind"] == "proposal" and h["fromStatus"] == "Nháp" and h["toStatus"] == "Đã hủy"),
       "HUY_DX_CHO": sum(1 for h in T["StatusHistory"] if h["_kind"] == "proposal" and h["fromStatus"] == "Chờ phê duyệt" and h["toStatus"] == "Đã hủy"),
       "HUY_DX_CAN": sum(1 for h in T["StatusHistory"] if h["_kind"] == "proposal" and h["fromStatus"] == "Cần điều chỉnh" and h["toStatus"] == "Đã hủy"),
       "HUY_DX_DUOC": sum(1 for h in T["StatusHistory"] if h["_kind"] == "proposal" and h["fromStatus"] == "Được phê duyệt" and h["toStatus"] == "Đã hủy"),
       "HUY_PO_GUI": sum(1 for h in T["StatusHistory"] if h["_kind"] == "po" and h["fromStatus"] == "Đã gửi NCC" and h["toStatus"] == "Đã hủy"),
       "GR_ZERO": sum(1 for g in T["GoodsReceipt"] if g["status"] == "DA_KIEM_TRA" and all((l["acceptedQty"] or 0) == 0 for l in T["GRLine"] if l["grId"] == g["id"])), "CAND": sum(1 for x in T["SupplierSelection"] if not any(pl["selectionId"] == x["id"] for pl in T["ProposalLine"]))}
print("COVERAGE", json.dumps(cov))
