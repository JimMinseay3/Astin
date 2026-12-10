import requests
from utils import get_timestamp

SH_PREFIXES = ("60", "68", "50", "51", "52", "56", "58")
SZ_PREFIXES = ("00", "30", "15", "16", "18")
BJ_PREFIXES = ("43", "83", "87", "92")


def to_tencent_symbol(code):
    trimmed = (code or "").strip().upper()
    raw = trimmed.split(".")[0]
    if not raw:
        return "", ""
    if trimmed.endswith(".HK") or (len(raw) == 5 and raw.isdigit()):
        return raw, f"hk{raw}"
    if raw.startswith(SZ_PREFIXES):
        return raw, f"sz{raw}"
    if raw.startswith(SH_PREFIXES):
        return raw, f"sh{raw}"
    if raw.startswith(BJ_PREFIXES):
        return raw, f"bj{raw}"
    return raw, f"sh{raw}"


def _safe_float(val):
    try:
        f = float(val)
        return f if f > 0 else None
    except Exception:
        return None


def classify_limit_tier(prev_close, limit_up):
    if not prev_close or not limit_up or prev_close <= 0:
        return None, None
    ratio_pct = ((limit_up - prev_close) / prev_close) * 100.0
    if ratio_pct >= 25.0:
        return 30, round(ratio_pct, 2)
    if ratio_pct >= 15.0:
        return 20, round(ratio_pct, 2)
    if ratio_pct >= 7.0:
        return 10, round(ratio_pct, 2)
    if ratio_pct > 0:
        return 5, round(ratio_pct, 2)
    return None, None


def fetch_market_meta(codes):
    """
    批量从腾讯公开行情接口获取标的昨收价、现价、涨跌停价，并计算官方涨跌幅档位 (10 / 20 / 30 / 5)。
    """
    if isinstance(codes, str):
        code_list = [c.strip() for c in codes.split(",") if c.strip()]
    else:
        code_list = [str(c).strip() for c in (codes or []) if str(c).strip()]

    symbols = []
    seen = set()
    for c in code_list:
        raw, sym = to_tencent_symbol(c)
        if raw and raw not in seen:
            seen.add(raw)
            symbols.append(sym)

    if not symbols:
        return {"success": True, "data": {}, "timestamp": get_timestamp()}

    url = f"https://qt.gtimg.cn/q={','.join(symbols)}"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://gu.qq.com/",
    }

    try:
        resp = requests.get(url, headers=headers, timeout=8)
        resp.raise_for_status()
        resp.encoding = "gbk"

        result_map = {}
        for line in resp.text.strip().splitlines():
            if '="' not in line or "~" not in line:
                continue
            body = line.split('="', 1)[1].rsplit('"', 1)[0]
            parts = body.split("~")
            if len(parts) <= 48:
                continue

            code = parts[2].strip()
            name = parts[1].strip()
            current_price = _safe_float(parts[3])
            prev_close = _safe_float(parts[4])
            limit_up = _safe_float(parts[47])
            limit_down = _safe_float(parts[48])
            limit_tier, ratio_pct = classify_limit_tier(prev_close, limit_up)

            result_map[code] = {
                "code": code,
                "name": name,
                "currentPrice": current_price,
                "prevClose": prev_close,
                "limitUp": limit_up,
                "limitDown": limit_down,
                "limitPct": ratio_pct,
                "limitTier": limit_tier,
            }

        return {
            "success": True,
            "data": result_map,
            "timestamp": get_timestamp(),
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            "data": {},
        }


if __name__ == "__main__":
    import json
    import sys
    sample = sys.argv[1] if len(sys.argv) > 1 else "159915,510300,588000,159919,159966,600118,300750"
    print(json.dumps(fetch_market_meta(sample), ensure_ascii=False, indent=2))
