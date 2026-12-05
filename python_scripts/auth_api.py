import requests
from utils import get_common_headers, get_timestamp

CUST_ORIGIN = "https://cust.adentrd.com"


def _get_auth_headers():
    headers = get_common_headers("")
    headers.pop("Authorization", None)
    headers.update({
        "Origin": CUST_ORIGIN,
        "Referer": f"{CUST_ORIGIN}/login",
        "User-Language": "CN",
    })
    return headers


def fetch_captcha():
    timestamp = get_timestamp()
    url = f"{CUST_ORIGIN}/trs-cust-gateway/trs-cust-auth/account/code?requestId={timestamp}"
    headers = _get_auth_headers()

    try:
        response = requests.get(url, headers=headers, timeout=10)
        response.raise_for_status()
        return {
            "success": True,
            "data": response.json(),
            "status_code": response.status_code,
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
        }


def do_login(username, password, code, uuid, lang="zh-CN"):
    url = f"{CUST_ORIGIN}/trs-cust-gateway/trs-cust-auth/account/doLogin"
    timestamp = get_timestamp()
    body_data = {
        "requestId": timestamp,
        "requestNo": timestamp,
        "username": (username or "").strip(),
        "password": password or "",
        "code": (code or "").strip(),
        "uuid": uuid or "",
        "lang": lang or "zh-CN",
    }
    headers = _get_auth_headers()

    try:
        response = requests.post(url, headers=headers, json=body_data, timeout=10)
        response.raise_for_status()
        return {
            "success": True,
            "data": response.json(),
            "status_code": response.status_code,
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
        }
