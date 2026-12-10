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

export async function apiFetchQuoteInfo(token: string): Promise<any> {
  if (isTauriRuntime()) {
    return await invoke("fetch_quote_info", { token });
  }
  const ts = Date.now();
  const res = await fetch(
    `/adentrd-api/trs-cust-gateway/trs-option-core/quote-order/info`,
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
        pageSize: 50,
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

function toTencentSymbol(code: string): string {
  const trimmed = (code || "").trim().toUpperCase();
  const raw = trimmed.split(".")[0];
  if (!raw) return "";
  if (trimmed.endsWith(".HK") || /^\d{5}$/.test(raw)) return `hk${raw}`;
  if (/^(00|30|15|16|18)/.test(raw)) return `sz${raw}`;
  if (/^(43|83|87|92)/.test(raw)) return `bj${raw}`;
  return `sh${raw}`;
}

function classifyLimitTier(prevClose: number | null, limitUp: number | null): number | null {
  if (!prevClose || !limitUp || prevClose <= 0) return null;
  const pct = ((limitUp - prevClose) / prevClose) * 100;
  if (pct >= 25) return 30;
  if (pct >= 15) return 20;
  if (pct >= 7) return 10;
  if (pct > 0) return 5;
  return null;
}

export interface MarketMetaItem {
  code: string;
  name?: string;
  currentPrice: number | null;
  prevClose: number | null;
  limitUp: number | null;
  limitDown: number | null;
  limitTier: number | null;
}

export async function apiFetchMarketMeta(
  codes: string[]
): Promise<{ success: boolean; data: Record<string, MarketMetaItem>; error?: string }> {
  const normalized = Array.from(
    new Set(codes.map((c) => (c || "").trim().toUpperCase().split(".")[0]).filter(Boolean))
  );
  if (normalized.length === 0) {
    return { success: true, data: {} };
  }

  if (isTauriRuntime()) {
    return await invoke("fetch_market_meta", { codes: normalized.join(",") });
  }

  try {
    const symbols = normalized.map(toTencentSymbol).filter(Boolean);
    const res = await fetch(`/qt-api/q=${symbols.join(",")}`);
    if (!res.ok) {
      return { success: false, data: {}, error: `HTTP ${res.status}` };
    }
    const buf = await res.arrayBuffer();
    const text = new TextDecoder("gbk").decode(buf);
    const resultMap: Record<string, MarketMetaItem> = {};

    for (const line of text.trim().split(/\r?\n/)) {
      const idx = line.indexOf('="');
      if (idx === -1 || !line.includes("~")) continue;
      const body = line.slice(idx + 2).replace(/";?\s*$/, "");
      const parts = body.split("~");
      if (parts.length <= 48) continue;

      const code = (parts[2] || "").trim();
      const currentPrice = Number(parts[3]) > 0 ? Number(parts[3]) : null;
      const prevClose = Number(parts[4]) > 0 ? Number(parts[4]) : null;
      const limitUp = Number(parts[47]) > 0 ? Number(parts[47]) : null;
      const limitDown = Number(parts[48]) > 0 ? Number(parts[48]) : null;
      const limitTier = classifyLimitTier(prevClose, limitUp);

      if (code) {
        resultMap[code] = {
          code,
          name: (parts[1] || "").trim(),
          currentPrice,
          prevClose,
          limitUp,
          limitDown,
          limitTier,
        };
      }
    }

    return { success: true, data: resultMap };
  } catch (err: any) {
    return { success: false, data: {}, error: err?.message || String(err) };
  }
}
