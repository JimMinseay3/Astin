import requests
from utils import get_common_headers, get_timestamp

def fetch_security_pool(input_query="", token=None):
    url = "https://cust.adentrd.com/trs-cust-gateway/trs-option-core/quote-order/security"
    
    timestamp = get_timestamp()
    body_data = {
        "requestId": timestamp,
        "requestNo": timestamp,
        "page": 1,
        "pageSize": 50,
        "input": input_query
    }
    
    headers = get_common_headers(token)

    try:
        response = requests.post(url, headers=headers, json=body_data, timeout=10)
        response.raise_for_status()
        return {
            "success": True,
            "data": response.json(),
            "status_code": response.status_code
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def fetch_quote_info(token=None):
    url = "https://cust.adentrd.com/trs-cust-gateway/trs-option-core/quote-order/info"
    timestamp = get_timestamp()
    body_data = {
        "requestId": timestamp,
        "requestNo": timestamp,
    }
    headers = get_common_headers(token)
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
