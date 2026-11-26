"""Sinh dữ liệu fine-tune cho /v1/classify: data/finetune/classify_{train,eval}.jsonl.

Mỗi dòng: {"conversations": [{"role": "system"|"user"|"assistant", "content": ...}]}
- system  = đúng prompt + chỉ dẫn JSON schema mà LLMClient.chat_json gửi lúc chạy thật
- user    = "Giao dịch: [...]" (cùng hàm as_data với service)
- assistant = {"results":[{"id","category","confidence"}]}

Nhãn sinh theo mẫu (không gọi Gemini): mỗi giao dịch được tạo từ kho đơn vị/nội dung của đúng
một nhóm, nên nhãn đúng ngay từ đầu. Nhóm khớp với luật backend (server/src/common/categorize.ts).
Tập eval có thêm đơn vị lạ (EVAL_ONLY_MERCHANTS) và vài tên người không có trong train.

    python scripts/build_classify_data.py                    # 10.000 train + 600 eval
    python scripts/build_classify_data.py --train 2000 --eval 200 --seed 7
"""

from __future__ import annotations

import argparse
import json
import random
import string
import sys
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))

from app.llm.client import _schema_instruction  # noqa: E402
from app.prompts import load_prompt  # noqa: E402
from app.services import as_data  # noqa: E402
from app.services.classify import _ClassifyOut  # noqa: E402

OUT_DIR = SERVICE_DIR / "data" / "finetune"

# ---------------------------------------------------------------------------
# Kho dữ liệu theo nhóm. Mỗi phần tử merchant: (tên hiển thị, khoảng tiền min, max)
# ---------------------------------------------------------------------------

MERCHANTS: dict[str, list[tuple[str, int, int]]] = {
    "food": [
        ("GRABFOOD", 35_000, 350_000), ("SHOPEEFOOD", 30_000, 300_000), ("BAEMIN", 40_000, 300_000),
        ("HIGHLANDS COFFEE", 29_000, 150_000), ("PHUC LONG", 35_000, 180_000), ("STARBUCKS VN", 55_000, 250_000),
        ("THE COFFEE HOUSE", 35_000, 160_000), ("KATINAT", 35_000, 140_000), ("COMPASS COFFEE", 30_000, 120_000),
        ("KFC VIETNAM", 39_000, 400_000), ("LOTTERIA", 35_000, 300_000), ("JOLLIBEE", 35_000, 250_000),
        ("MCDONALDS", 40_000, 300_000), ("PIZZA HUT", 120_000, 600_000), ("DOMINOS PIZZA", 99_000, 500_000),
        ("GOGI HOUSE", 250_000, 1_500_000), ("KICHI KICHI", 200_000, 1_200_000), ("HADILAO", 400_000, 2_500_000),
        ("CIRCLE K", 15_000, 200_000), ("WINMART", 50_000, 1_500_000), ("WINMART+", 20_000, 500_000),
        ("BACH HOA XANH", 40_000, 1_200_000), ("CO.OPMART", 80_000, 2_000_000), ("GS25", 15_000, 200_000),
        ("FAMILYMART", 15_000, 200_000), ("MINISTOP", 15_000, 150_000), ("TOCOTOCO", 25_000, 120_000),
        ("GONG CHA", 40_000, 150_000), ("BANH MI HUYNH HOA", 30_000, 150_000), ("COM TAM BA GHIEN", 45_000, 200_000),
        ("PHO THIN", 50_000, 200_000), ("BUN CHA HUONG LIEN", 50_000, 200_000), ("LAU NAM ASHIMA", 300_000, 2_000_000),
        ("AEON MALL FOOD", 50_000, 800_000), ("TRA SUA MIXUE", 20_000, 80_000), ("PIZZA 4PS", 200_000, 1_500_000),
    ],
    "transport": [
        ("GRAB", 20_000, 250_000), ("GRABBIKE", 12_000, 90_000), ("GRABCAR", 40_000, 400_000),
        ("BE GROUP", 15_000, 300_000), ("XANH SM", 20_000, 400_000), ("GOJEK", 15_000, 150_000),
        ("PETROLIMEX", 50_000, 1_000_000), ("XANG DAU PVOIL", 50_000, 800_000), ("VETC", 50_000, 500_000),
        ("EPASS", 50_000, 500_000), ("VIETJET AIR", 600_000, 4_500_000), ("VIETNAM AIRLINES", 900_000, 6_000_000),
        ("BAMBOO AIRWAYS", 700_000, 4_000_000), ("DUONG SAT VIET NAM", 200_000, 1_500_000),
        ("FUTA BUS PHUONG TRANG", 150_000, 600_000), ("MAI LINH TAXI", 30_000, 400_000),
        ("VINASUN TAXI", 30_000, 400_000), ("BAI GUI XE VINCOM", 5_000, 50_000), ("GUI XE BENH VIEN", 5_000, 30_000),
        ("VINFAST CHARGING", 50_000, 400_000),
    ],
    "shopping": [
        ("SHOPEE", 25_000, 3_000_000), ("SHOPEEPAY SHOPEE", 25_000, 2_000_000), ("LAZADA", 30_000, 3_000_000),
        ("TIKI", 40_000, 3_000_000), ("TIKTOK SHOP", 25_000, 1_500_000), ("SENDO", 30_000, 800_000),
        ("UNIQLO", 199_000, 2_500_000), ("ZARA VIETNAM", 300_000, 3_000_000), ("H&M VIETNAM", 150_000, 2_000_000),
        ("THEGIOIDIDONG", 200_000, 30_000_000), ("DIEN MAY XANH", 300_000, 25_000_000),
        ("FPT SHOP", 200_000, 30_000_000), ("CELLPHONES", 200_000, 30_000_000), ("NGUYEN KIM", 500_000, 20_000_000),
        ("IKEA", 100_000, 5_000_000), ("MUJI", 100_000, 1_500_000), ("GUARDIAN", 50_000, 800_000),
        ("WATSONS", 50_000, 800_000), ("HASAKI", 80_000, 1_500_000), ("CANIFA", 150_000, 1_500_000),
        ("YODY", 150_000, 1_200_000), ("FAHASA", 50_000, 800_000), ("COOLMATE", 150_000, 1_000_000),
    ],
    "bills": [
        ("EVN HCMC", 150_000, 2_500_000), ("EVN HANOI", 150_000, 2_500_000), ("DIEN LUC THU DUC", 150_000, 2_000_000),
        ("CAP NUOC BEN THANH", 50_000, 500_000), ("NUOC SACH HA NOI", 50_000, 500_000),
        ("FPT TELECOM", 165_000, 450_000), ("VIETTEL TELECOM", 50_000, 500_000), ("VNPT", 100_000, 400_000),
        ("MOBIFONE", 50_000, 500_000), ("VINAPHONE", 50_000, 500_000), ("VIETTEL NAP THE", 10_000, 500_000),
        ("BQL CHUNG CU VINHOMES", 500_000, 3_000_000), ("PHI QUAN LY CHUNG CU", 300_000, 2_000_000),
        ("TRUONG DAI HOC BACH KHOA", 5_000_000, 20_000_000), ("HOC PHI ILA", 3_000_000, 15_000_000),
        ("TRUONG MAM NON HOA SEN", 2_000_000, 8_000_000), ("SCTV", 100_000, 300_000), ("K+ TRUYEN HINH", 125_000, 250_000),
    ],
    "entertainment": [
        ("NETFLIX", 74_000, 260_000), ("SPOTIFY", 59_000, 99_000), ("YOUTUBE PREMIUM", 79_000, 159_000),
        ("CGV CINEMAS", 75_000, 500_000), ("GALAXY CINEMA", 60_000, 400_000), ("LOTTE CINEMA", 60_000, 400_000),
        ("BHD STAR", 60_000, 400_000), ("STEAM", 50_000, 1_500_000), ("GARENA", 20_000, 1_000_000),
        ("APPLE ITUNES", 25_000, 500_000), ("GOOGLE PLAY", 20_000, 500_000), ("AGODA", 500_000, 8_000_000),
        ("TRAVELOKA", 500_000, 8_000_000), ("BOOKING.COM", 600_000, 10_000_000), ("VINPEARL", 1_000_000, 15_000_000),
        ("SUN WORLD BA NA HILLS", 500_000, 3_000_000), ("TICKETBOX", 200_000, 3_000_000), ("KARAOKE NICE", 200_000, 1_500_000),
        ("FPT PLAY", 50_000, 200_000), ("VIEON", 50_000, 200_000), ("CLB BI A", 50_000, 300_000),
    ],
    "health": [
        ("NHA THUOC LONG CHAU", 30_000, 1_500_000), ("PHARMACITY", 30_000, 1_000_000), ("AN KHANG PHARMACY", 30_000, 1_000_000),
        ("BENH VIEN CHO RAY", 100_000, 10_000_000), ("BENH VIEN BACH MAI", 100_000, 10_000_000),
        ("BENH VIEN VINMEC", 300_000, 20_000_000), ("BENH VIEN TAM ANH", 300_000, 20_000_000),
        ("PHONG KHAM DA KHOA MEDLATEC", 200_000, 3_000_000), ("NHA KHOA PARIS", 300_000, 15_000_000),
        ("BAO HIEM Y TE", 500_000, 1_500_000), ("BAO VIET HEALTH", 1_000_000, 10_000_000),
        ("CALIFORNIA FITNESS", 500_000, 3_000_000), ("ELITE FITNESS", 500_000, 3_000_000),
        ("PHONG KHAM NHI DONG", 150_000, 1_500_000), ("XET NGHIEM DIAG", 200_000, 2_000_000),
    ],
    "other": [
        ("CONG TY TNHH THUONG MAI DV ABC", 100_000, 20_000_000), ("CTY CP DAU TU MINH PHAT", 200_000, 50_000_000),
        ("CONG TY TNHH MTV HOANG GIA", 100_000, 10_000_000), ("HKD NGUYEN VAN THANH", 50_000, 5_000_000),
        ("MERCHANT 0098123", 10_000, 2_000_000), ("VNPAY QR", 10_000, 2_000_000), ("NAPAS 247", 10_000, 5_000_000),
        ("PAYOO", 20_000, 2_000_000), ("ONEPAY", 20_000, 3_000_000), ("THU HO", 50_000, 5_000_000),
        ("DOANH NGHIEP TU NHAN TAN LOC", 100_000, 10_000_000), ("CTY TNHH SX TM HUNG THINH", 100_000, 20_000_000),
    ],
}

NOTES: dict[str, list[str]] = {
    "food": ["", "", "thanh toan don hang", "don an trua", "ca phe sang", "tra sua", "an toi", "dat do an",
             "com trua van phong", "mua do an", "an sang", "di cho", "mua do an vat"],
    "transport": ["", "", "chuyen di", "di lam", "do xang", "phi cau duong", "ve may bay", "ve xe tet",
                  "gui xe thang", "taxi ve nha", "nap tien etc"],
    "shopping": ["", "", "thanh toan don hang", "mua quan ao", "mua dien thoai", "don hang online", "mua giay",
                 "mua my pham", "thanh toan tra gop", "mua sach"],
    "bills": ["", "tien dien thang {m}", "tien nuoc thang {m}", "cuoc internet thang {m}", "nap tien dien thoai",
              "phi quan ly thang {m}", "hoc phi ky {k}", "cuoc truyen hinh", "thanh toan hoa don"],
    "entertainment": ["", "", "goi thang", "ve xem phim", "nap game", "dat phong khach san", "ve concert",
                      "du lich da lat", "goi premium", "mua game"],
    "health": ["", "", "mua thuoc", "kham benh", "tai kham", "phi xet nghiem", "goi tap gym", "nho rang",
               "bao hiem suc khoe", "thuoc cam"],
    "other": ["", "", "thanh toan", "TT HD {n}", "ma GD {n}", "chuyen tien", "QR {n}", "hoan tat giao dich"],
}

# Giao dịch cho cá nhân: nhóm do nội dung quyết định
FAMILY_NOTES = ["gui me", "gui bo", "gui bo me", "tien cho me", "me tieu", "bo me tieu tet", "tien cho con",
                "tien sua cho be", "chuyen vo", "gui chong", "tien hoc cho em", "gui ong ba", "con gui me tien thuoc",
                "bieu bo me", "tien chi tieu gia dinh", "gui em gai", "li xi cho chau", "me oi con gui"]
TRANSFER_NOTES = ["", "", "", "chuyen tien", "tra tien an trua", "chia tien an", "tra no", "tra tien hom qua",
                  "gop quy lop", "gop tien sinh nhat", "tien phong tro chia", "hoan tien", "ck", "tra ban",
                  "tien di choi", "chia tien taxi", "tra tien ho", "gop tien du lich", "tien cafe hom truoc",
                  "muon tien", "tra lai tien muon"]
# Cá nhân nhưng nội dung lộ rõ nhóm khác (chủ nhà, người bán online, gia sư...)
PERSON_TOPIC_NOTES = {
    "bills": ["tien nha thang {m}", "tien phong thang {m}", "tien dien nuoc phong tro", "tien thue nha"],
    "shopping": ["mua ao tren facebook", "thanh toan don hang online", "mua giay cua ban", "coc mua do"],
    "food": ["tien com thang {m}", "dat banh sinh nhat", "mua trai cay", "tien an ca thang"],
    "health": ["tien kham rang", "phi kham bac si", "mua thuoc ho"],
}

HO = ["NGUYEN", "TRAN", "LE", "PHAM", "HOANG", "HUYNH", "PHAN", "VU", "VO", "DANG", "BUI", "DO", "HO", "NGO",
      "DUONG", "LY", "TRUONG", "DINH", "LAM", "MAI", "TRINH", "CAO", "LUONG", "TA", "THAI"]
DEM = ["VAN", "THI", "MINH", "NGOC", "THANH", "QUOC", "HOANG", "DUC", "THU", "KIM", "GIA", "BAO", "HUU", "XUAN",
       "ANH", "THUY", "TUAN", "HONG", "PHUONG", "DINH"]
TEN = ["AN", "BINH", "CHI", "DUNG", "GIANG", "HA", "HAI", "HANH", "HIEU", "HOA", "HUNG", "HUONG", "KHANH", "LAN",
       "LINH", "LONG", "MAI", "MINH", "NAM", "NGA", "NHUNG", "PHONG", "PHUC", "QUAN", "QUYEN", "SON", "TAM", "THAO",
       "THANG", "TRANG", "TRUNG", "TU", "TUAN", "VY", "YEN", "DAT", "KHOA", "LOC", "NHI", "TRINH", "VINH", "UYEN"]

CATEGORIES = ["food", "shopping", "bills", "transport", "family", "entertainment", "health", "transfer", "other"]
# Tỉ lệ nhóm gần với ví thật: ăn uống, chuyển khoản, mua sắm nhiều nhất
WEIGHTS = {"food": 22, "transfer": 16, "shopping": 14, "transport": 11, "bills": 9, "family": 8,
           "entertainment": 7, "health": 6, "other": 7}

# Đơn vị chỉ xuất hiện trong eval (train không thấy) để đo khả năng tổng quát.
# Kho MERCHANTS chính luôn nằm trong train: các đơn vị phổ biến (EVN, Lazada, Xanh SM...) phải được học.
EVAL_ONLY_MERCHANTS: dict[str, list[tuple[str, int, int]]] = {
    "food": [("BUN BO HUE O XUAN", 40_000, 150_000), ("TRA SUA PHUC TEA", 25_000, 90_000),
             ("CHE BA THIN", 20_000, 80_000), ("NHA HANG HAI SAN BIEN DONG", 300_000, 3_000_000)],
    "transport": [("TAXI GROUP HA NOI", 30_000, 300_000), ("XE KHACH HOANG LONG", 150_000, 500_000),
                  ("VIETRAVEL AIRLINES", 500_000, 3_000_000)],
    "shopping": [("PHONG VU COMPUTER", 300_000, 20_000_000), ("ANNAM GOURMET SHOP", 100_000, 2_000_000),
                 ("BITI'S", 200_000, 1_500_000)],
    "bills": [("DIEN LUC GIA DINH", 150_000, 2_000_000), ("CAP NUOC CHO LON", 50_000, 500_000),
              ("VIETNAMOBILE", 20_000, 300_000)],
    "entertainment": [("DISNEY PLUS", 70_000, 200_000), ("CINESTAR", 50_000, 300_000), ("KLOOK", 300_000, 5_000_000)],
    "health": [("BENH VIEN HOAN MY", 200_000, 10_000_000), ("NHA THUOC MINH CHAU", 30_000, 800_000),
               ("YOGA PLUS", 500_000, 2_500_000)],
    "other": [("CTY TNHH GIAI PHAP SO VIET", 100_000, 10_000_000), ("MERCHANT 0077451", 10_000, 2_000_000)],
}
EVAL_NEW_MERCHANT_RATE = 0.4


class Generator:
    def __init__(self, rng: random.Random, split: str, eval_ten: set[str]):
        self.rng = rng
        self.split = split
        self.eval_ten = eval_ten

    # ----- tiện ích -----

    def _merchants(self, cat: str) -> list[tuple[str, int, int]]:
        if self.split == "eval" and self.rng.random() < EVAL_NEW_MERCHANT_RATE:
            return EVAL_ONLY_MERCHANTS[cat]
        return MERCHANTS[cat]

    def _person(self) -> str:
        r = self.rng
        ten_pool = sorted(self.eval_ten) if (self.split == "eval" and r.random() < 0.5) else [
            t for t in TEN if t not in self.eval_ten
        ]
        parts = [r.choice(HO), r.choice(DEM)]
        if r.random() < 0.35:
            parts.append(r.choice(DEM))
        parts.append(r.choice(ten_pool))
        return " ".join(parts)

    def _amount(self, lo: int, hi: int) -> int:
        r = self.rng
        v = r.uniform(lo, hi)
        step = r.choice([1_000, 1_000, 5_000, 10_000, 50_000]) if v >= 50_000 else 1_000
        return max(step, int(round(v / step)) * step)

    def _fill(self, note: str) -> str:
        r = self.rng
        return note.format(
            m=r.randint(1, 12), k=r.randint(1, 2), n="".join(r.choices(string.digits, k=r.randint(5, 9)))
        )

    def _style_name(self, name: str) -> str:
        r = self.rng
        x = r.random()
        if x < 0.65:
            name = name.upper()
        elif x < 0.8:
            name = name.title()
        elif x < 0.9:
            name = name.lower()
        if r.random() < 0.12:
            name = r.choice(["CN ", "CHI NHANH ", "SHOP ", ""]) + name
        if r.random() < 0.1:
            name = name + r.choice([" Q1", " HN", " HCM", " DN", " - " + str(r.randint(1, 99))])
        return name

    def _style_note(self, note: str) -> str:
        r = self.rng
        if not note:
            return note
        if r.random() < 0.15:
            note = note.upper()
        if r.random() < 0.15:
            prefix = r.choice(["MBVCB.", "IBFT ", "CT DEN:", "FT", "TKThe "]) + "".join(
                r.choices(string.digits, k=r.randint(6, 10))
            )
            note = f"{prefix} {note}"
        if r.random() < 0.05 and len(note) > 4:
            i = r.randrange(len(note) - 1)
            note = note[:i] + note[i + 1] + note[i] + note[i + 2 :]  # đảo 2 ký tự: lỗi gõ
        return note

    def _tx_id(self) -> str:
        r = self.rng
        style = r.random()
        if style < 0.5:
            return "c" + "".join(r.choices(string.ascii_lowercase + string.digits, k=24))
        if style < 0.8:
            return "tx_" + "".join(r.choices("0123456789abcdef", k=8))
        return str(r.randint(100000, 9999999))

    # ----- một giao dịch -----

    def transaction(self) -> tuple[dict, str, float]:
        r = self.rng
        cat = r.choices(list(WEIGHTS), weights=list(WEIGHTS.values()))[0]

        if cat == "family":
            note = r.choice(FAMILY_NOTES)
            tx = {"counterparty": self._person(), "note": note, "amount": self._amount(200_000, 10_000_000)}
            conf = 0.85 if note in {"gui me", "gui bo", "gui bo me", "tien cho me", "tien cho con"} else 0.8
        elif cat == "transfer":
            # Thỉnh thoảng là cá nhân nhưng nội dung lộ nhóm khác → nhãn theo nội dung
            if r.random() < 0.18:
                cat = r.choice(list(PERSON_TOPIC_NOTES))
                note = self._fill(r.choice(PERSON_TOPIC_NOTES[cat]))
                lo, hi = {"bills": (1_500_000, 8_000_000), "shopping": (100_000, 2_000_000),
                          "food": (50_000, 3_000_000), "health": (100_000, 3_000_000)}[cat]
                tx = {"counterparty": self._person(), "note": note, "amount": self._amount(lo, hi)}
                conf = 0.7
            else:
                note = r.choice(TRANSFER_NOTES)
                tx = {"counterparty": self._person(), "note": note, "amount": self._amount(20_000, 5_000_000)}
                conf = 0.6 if not note else 0.75
        else:
            name, lo, hi = r.choice(self._merchants(cat))
            note = self._fill(r.choice(NOTES[cat]))
            tx = {"counterparty": self._style_name(name), "note": note, "amount": self._amount(lo, hi)}
            conf = 0.35 if cat == "other" else (0.95 if r.random() < 0.8 else 0.9)

        tx["note"] = self._style_note(tx["note"])
        return tx, cat, conf

    # ----- một mẫu hội thoại -----

    def sample(self, system: str) -> dict:
        r = self.rng
        n = r.choices([1, r.randint(2, 5), r.randint(6, 12), r.randint(13, 25), r.randint(26, 50)],
                      weights=[8, 30, 35, 20, 7])[0]
        rows, results, seen = [], [], set()
        for _ in range(n):
            tx, cat, conf = self.transaction()
            tx_id = self._tx_id()
            while tx_id in seen:
                tx_id = self._tx_id()
            seen.add(tx_id)
            rows.append({"id": tx_id, **tx})
            results.append({"id": tx_id, "category": cat, "confidence": conf})
        # Cùng định dạng với app/services/classify.py
        user_rows = [{"id": x["id"], "counterparty": x["counterparty"], "note": x["note"], "amount": x["amount"]}
                     for x in rows]
        return {
            "conversations": [
                {"role": "system", "content": system},
                {"role": "user", "content": f"Giao dịch: {as_data(user_rows)}"},
                {"role": "assistant", "content": as_data({"results": results})},
            ]
        }


def build_system_prompt() -> str:
    # Giống hệt LLMClient.chat_json: prompt + "\n\n" + chỉ dẫn schema
    return f"{load_prompt('classify')}\n\n{_schema_instruction(_ClassifyOut)}"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--train", type=int, default=10_000)
    ap.add_argument("--eval", type=int, default=600)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    rng = random.Random(args.seed)
    eval_ten = set(rng.sample(TEN, 6))
    system = build_system_prompt()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    seen_users: set[str] = set()
    for split, count in (("train", args.train), ("eval", args.eval)):
        gen = Generator(random.Random(f"{args.seed}-{split}"), split, eval_ten)
        path = OUT_DIR / f"classify_{split}.jsonl"
        written = 0
        with path.open("w", encoding="utf-8", newline="\n") as f:
            while written < count:
                s = gen.sample(system)
                user = s["conversations"][1]["content"]
                if user in seen_users:
                    continue
                seen_users.add(user)
                f.write(json.dumps(s, ensure_ascii=False) + "\n")
                written += 1
        print(f"{path.relative_to(SERVICE_DIR)}: {written} mẫu")

    held = sorted(m[0] for pool in EVAL_ONLY_MERCHANTS.values() for m in pool)
    print(f"Đơn vị chỉ có trong eval ({len(held)}): {', '.join(held)}")
    print(f"Tên người chỉ có trong eval: {', '.join(sorted(eval_ten))}")


if __name__ == "__main__":
    main()
