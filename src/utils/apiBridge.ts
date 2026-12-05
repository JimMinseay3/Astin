import { invoke } from "@tauri-apps/api/core";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function getAuthHeader(token: string): string {
  if (!token) return "";
  return token.startsWith("Bearer ") ? token : `Bearer ${token}`;
}

export async function apiFetchCaptcha(): Promise<any> {
  if (isTauriRuntime()) {
    return await invoke("fetch_captcha");
  }
  const ts = Date.now();
  const res = await fetch(
    `/adentrd-api/trs-cust-gateway/trs-cust-auth/account/code?requestId=${ts}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json, text/plain, */*",
        "User-Language": "CN",
      },
    }
  );
  const data = await res.json();
  return { success: res.ok, data, status_code: res.status };
}

export async function apiLoginAccount(payload: {
  username: string;
  password: string;
  code: string;
  uuid: string;
}): Promise<any> {
  if (isTauriRuntime()) {
    return await invoke("login_account", { body: JSON.stringify(payload) });
  }
  const ts = Date.now();
  const res = await fetch(
    `/adentrd-api/trs-cust-gateway/trs-cust-auth/account/doLogin`,
    {
      method: "POST",
      headers: {
        Accept: "application/json, text/plain, */*",
        "Content-Type": "application/json;charset=UTF-8",
        "User-Language": "CN",
      },
      body: JSON.stringify({
        requestId: ts,
        requestNo: ts,
        username: payload.username.trim(),
        password: payload.password,
        code: payload.code.trim(),
        uuid: payload.uuid,
        lang: "zh-CN",
      }),
    }
  );
  const data = await res.json();
  return { success: res.ok, data, status_code: res.status };
}

export async function apiFetchSecurityPool(query: string, token: string): Promise<any> {
  if (isTauriRuntime()) {
    return await invoke("fetch_price", { query, token });
  }
  const ts = Date.now();
  const res = await fetch(
    `/adentrd-api/trs-cust-gateway/trs-option-core/quote-order/security`,
    {
      method: "POST",
      headers: {
        Accept: "application/json, text/plain, */*",
        Authorization: getAuthHeader(token),
        "Content-Type": "application/json;charset=UTF-8",
        "User-Language": "CN",
      },
      body: JSON.stringify({
        requestId: ts,
        requestNo: ts,
        page: 1,
        pageSize: 10,
        input: query,
      }),
    }
  );
  const data = await res.json();
  return { success: res.ok, data, status_code: res.status };
}

export async function apiFetchQuoteList(params: {
  page: number;
  pageSize: number;
  securityCode: string;
  token: string;
}): Promise<any> {
  if (isTauriRuntime()) {
    return await invoke("fetch_quote_list", params);
  }
  const ts = Date.now();
  const res = await fetch(
    `/adentrd-api/trs-cust-gateway/trs-option-core/quote-order/list`,
    {
      method: "POST",
      headers: {
        Accept: "application/json, text/plain, */*",
        Authorization: getAuthHeader(params.token),
        "Content-Type": "application/json;charset=UTF-8",
        "User-Language": "CN",
      },
      body: JSON.stringify({
        requestId: ts,
        requestNo: ts,
        page: params.page,
        pageSize: params.pageSize,
        securityCode: params.securityCode,
        userKey: "",
        pageNum: params.page,
        limit: params.pageSize,
      }),
    }
  );
  const data = await res.json();
  return { success: res.ok, data, status_code: res.status };
}

export async function apiCreateInquiry(payload: any, token: string): Promise<any> {
  if (isTauriRuntime()) {
    return await invoke("create_inquiry", {
      body: JSON.stringify(payload),
      token,
    });
  }
  return {
    success: false,
    error: "浏览器预览模式下暂不支持直接提交真实询价单，请在桌面端使用",
  };
}
