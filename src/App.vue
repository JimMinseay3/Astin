<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onUnmounted } from "vue";
import { 
  Home,
  LayoutDashboard, 
  History, 
  Search, 
  ChevronRight,
  Loader2,
  RefreshCw,
  Plus,
  X,
  Send,
  Info,
  Check,
  ShieldAlert,
  User,
  Lock,
  Eye,
  EyeOff,
  LogOut,
  Download,
  FileSpreadsheet,
  Sparkles,
  FileCheck2,
  Sun,
  Moon,
  ImagePlus
} from "lucide-vue-next";
import QuoteSheetPreview from "./components/QuoteSheetPreview.vue";
import ExportDailyModal from "./components/ExportDailyModal.vue";
import TradeOrderModal from "./components/TradeOrderModal.vue";
import AfterHoursQuoteBuilder from "./components/AfterHoursQuoteBuilder.vue";
import ToastContainer from "./components/ToastContainer.vue";
import AstinLogo from "./components/AstinLogo.vue";
import WindowControls from "./components/WindowControls.vue";
import { useToast } from "./composables/useToast";
import type { TradeOrderDirection } from "./utils/tradeOrder";
import {
  apiFetchCaptcha,
  apiLoginAccount,
  apiFetchSecurityPool,
  apiFetchQuoteList,
  apiFetchQuoteInfo,
  apiCreateInquiry,
} from "./utils/apiBridge";
import {
  buildQuoteSheetData,
  downloadQuoteSheetPng,
} from "./utils/quoteSheetCanvas";
import {
  calcQuoteValidity,
  formatFullSecurityCode,
  getSecurityMarketInfo,
  type EtfLimitTier,
} from "./utils/securityCode";
import { ensureDailyMarketLimits } from "./utils/marketLimitCache";

const STORAGE_TOKEN_KEY = "astin_auth_token";
const STORAGE_USER_KEY = "astin_auth_username";
const STORAGE_THEME_KEY = "astin_theme";
const STORAGE_GLOBAL_MARKUP_KEY = "astin_global_markup";
const STORAGE_STRUCTURES_KEY = "astin_adentrd_structures_v1";

const toast = useToast();

// Theme State ('dark' | 'light')
const theme = ref<"dark" | "light">(
  localStorage.getItem(STORAGE_THEME_KEY) === "light" ? "light" : "dark"
);

const applyTheme = (mode: "dark" | "light") => {
  theme.value = mode;
  document.documentElement.classList.toggle("light", mode === "light");
  localStorage.setItem(STORAGE_THEME_KEY, mode);
};

const toggleTheme = () => {
  applyTheme(theme.value === "dark" ? "light" : "dark");
};

// State
const currentTab = ref('home'); // 'home', 'inquiry'
const token = ref(localStorage.getItem(STORAGE_TOKEN_KEY) || '');
const loggedInUsername = ref(localStorage.getItem(STORAGE_USER_KEY) || '');
const isTokenExpired = ref(!token.value); // 若本地已有 Token 则先视为有效，首次请求 401 再置过期
const tokenExpiryMessage = ref(token.value ? "" : "请先登录亚丁账号或更新 Token 以获取数据");

// Account Login State
const loginForm = reactive({
  username: localStorage.getItem(STORAGE_USER_KEY) || "",
  password: "",
  code: "",
});
const showPassword = ref(false);
const captchaImage = ref("");
const captchaUuid = ref("");
const captchaLoading = ref(false);
const loginLoading = ref(false);
const loginError = ref("");
const loginSuccessMsg = ref("");

const loadCaptcha = async () => {
  captchaLoading.value = true;
  loginError.value = "";
  try {
    const res = await apiFetchCaptcha();
    if (res?.success && res.data) {
      const payload = res.data.data || res.data;
      const rawImg = payload?.img || res.data?.img || "";
      const uuid = payload?.uuid || res.data?.uuid || "";
      if (rawImg) {
        captchaImage.value = rawImg.startsWith("data:")
          ? rawImg
          : `data:image/gif;base64,${rawImg}`;
        captchaUuid.value = uuid;
      } else {
        loginError.value = res.data?.msg || "未能获取验证码图片";
      }
    } else {
      loginError.value = res?.error || "获取验证码失败，请检查网络连接";
    }
  } catch (err: any) {
    loginError.value = `获取验证码失败: ${err?.message || err}`;
  } finally {
    captchaLoading.value = false;
  }
};

const handleAccountLogin = async () => {
  loginError.value = "";
  loginSuccessMsg.value = "";
  if (!loginForm.username.trim() || !loginForm.password) {
    loginError.value = "请输入用户名和密码";
    return;
  }
  if (!loginForm.code.trim()) {
    loginError.value = "请输入图形验证码";
    return;
  }
  if (!captchaUuid.value) {
    loginError.value = "验证码已失效，请点击刷新后重试";
    loadCaptcha();
    return;
  }

  loginLoading.value = true;
  try {
    const res = await apiLoginAccount({
      username: loginForm.username.trim(),
      password: loginForm.password,
      code: loginForm.code.trim(),
      uuid: captchaUuid.value,
    });

    if (res?.success && res.data) {
      const apiRes = res.data;
      const rawToken = typeof apiRes.data === "string"
        ? apiRes.data
        : apiRes.data?.token || apiRes.token || "";
      const isOk = apiRes.success === true || apiRes.code === 200 || Boolean(rawToken);

      if (isOk && rawToken) {
        const formattedToken = rawToken.startsWith("Bearer ")
          ? rawToken
          : `Bearer ${rawToken}`;
        token.value = formattedToken;
        loggedInUsername.value = loginForm.username.trim();
        isTokenExpired.value = false;
        tokenExpiryMessage.value = "";
        localStorage.setItem(STORAGE_TOKEN_KEY, formattedToken);
        localStorage.setItem(STORAGE_USER_KEY, loggedInUsername.value);
        loginForm.password = "";
        loginForm.code = "";
        loginSuccessMsg.value = "登录成功，已自动同步认证凭证";
        await Promise.all([fetchHistory(), fetchStructureDict()]);
      } else {
        loginError.value = apiRes.msg || apiRes.message || "登录失败，请检查账号、密码或验证码";
        loginForm.code = "";
        await loadCaptcha();
      }
    } else {
      loginError.value = res?.error || "登录请求失败";
      loginForm.code = "";
      await loadCaptcha();
    }
  } catch (err: any) {
    loginError.value = `登录异常: ${err?.message || err}`;
    loginForm.code = "";
    await loadCaptcha();
  } finally {
    loginLoading.value = false;
  }
};

const handleLogout = () => {
  token.value = "";
  isTokenExpired.value = true;
  tokenExpiryMessage.value = "已退出登录，请重新认证";
  loginSuccessMsg.value = "";
  localStorage.removeItem(STORAGE_TOKEN_KEY);
  loadCaptcha();
};

const loading = ref(false);
const query = ref("");
const searchLoading = ref(false);
const searchBoxRef = ref<HTMLElement | null>(null);
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let searchSeq = 0;
const historySearchQuery = ref(""); // New state for history filtering
const securityPool = ref<any[]>([]);
const showDropdown = ref(false);
const history = ref<any[]>([]);
const totalHistory = ref(0);
const pageSize = ref(100); // Set to a large number to effectively disable pagination from UI perspective
const currentPage = ref(1);
const createLoading = ref(false);
const inquiryProgress = ref(0);
const currentInquiryTarget = ref("");
const showInquirySuccess = ref(false);
const expandedRows = ref<string[]>([]);

// Computed for filtered history
const filteredHistory = computed(() => {
  if (!historySearchQuery.value.trim()) return history.value;
  const q = historySearchQuery.value.toLowerCase().trim();
  return history.value.filter(item => 
    item.securityCode?.toLowerCase().includes(q) || 
    item.securityName?.toLowerCase().includes(q)
  );
});

const toggleRow = (id: string | number) => {
  const stringId = String(id);
  const index = expandedRows.value.indexOf(stringId);
  if (index > -1) {
    expandedRows.value.splice(index, 1);
  } else {
    expandedRows.value.push(stringId);
  }
};

const getRowId = (item: any, index: number) => {
  if (item.optInquiryBuyerId !== undefined && item.optInquiryBuyerId !== null && item.optInquiryBuyerId !== '') {
    return String(item.optInquiryBuyerId);
  }
  return `row-${index}`;
};

// Form State
const formData = reactive({
  securities: [] as any[], // Array of {code, name}
  notionalPrincipal: 500 as number | string, // In 万
  customNotional: null as number | null,
  dateLimits: [] as string[],
  structures: [] as string[],
  specialRequirements: [] as string[]
});

const scaleOptions = [100, 500, 1000, 'custom'];
const tenorRows = [
  [
    { label: '2周', value: 'W2' },
    { label: '1个月', value: 'M1' },
    { label: '2个月', value: 'M2' },
    { label: '3个月', value: 'M3' }
  ],
  [
    { label: '6个月', value: 'M6' },
    { label: '9个月', value: 'M9' },
    { label: '12个月', value: 'M12' }
  ]
];
const specialOptions = [
  { label: '协商敲出 (主3/创2)', value: 'tripleKnockout' },
  { label: 'T+1可行权', value: 'tOneExecute' },
  { label: '分红调整期初价', value: 'dividendAdjust' }
];
interface StructureOption {
  code: string;
  name: string;
}

const ALLOWED_STRUCTURE_LABELS = [
  "100%call",
  "103%call",
  "105%call",
  "95%call",
  "110%call",
  "120%call",
  "80%call",
  "90%call",
  "70%call",
  "8080",
  "9090",
  "9080",
  "9070",
  "90K/KO DOC(70%PR)",
];

const normalizeStructureKey = (label: string) =>
  label.trim().toLowerCase().replace(/\s+/g, "");

const DEFAULT_STRUCTURES: StructureOption[] = [
  { code: "S100", name: "100%call" },
  { code: "S103", name: "103%call" },
  { code: "S105", name: "105%call" },
  { code: "S95", name: "95%call" },
  { code: "S110", name: "110%call" },
  { code: "S120", name: "120%call" },
  { code: "S80", name: "80%call" },
  { code: "S90", name: "90%call" },
  { code: "S70", name: "70%call" },
  { code: "D8080", name: "8080" },
  { code: "D9090", name: "9090" },
  { code: "D9080", name: "9080" },
  { code: "D9070", name: "9070" },
  { code: "DOC9070", name: "90K/KO DOC(70%PR)" },
];

const filterAndOrderStructures = (source: StructureOption[]): StructureOption[] => {
  const byKey = new Map<string, StructureOption>();
  for (const item of source) {
    if (!item || typeof item.code !== "string" || typeof item.name !== "string") continue;
    const key = normalizeStructureKey(item.name);
    if (key && !byKey.has(key)) {
      byKey.set(key, { code: item.code.trim(), name: item.name.trim() });
    }
  }
  const ordered: StructureOption[] = [];
  for (const label of ALLOWED_STRUCTURE_LABELS) {
    const key = normalizeStructureKey(label);
    const matched = byKey.get(key);
    if (matched) {
      ordered.push(matched);
    } else {
      const fallback = DEFAULT_STRUCTURES.find((d) => normalizeStructureKey(d.name) === key);
      if (fallback) ordered.push(fallback);
    }
  }
  return ordered;
};

const loadCachedStructures = (): StructureOption[] => {
  try {
    const raw = localStorage.getItem(STORAGE_STRUCTURES_KEY);
    if (!raw) return DEFAULT_STRUCTURES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return filterAndOrderStructures(parsed);
    }
  } catch {
    // fallback
  }
  return DEFAULT_STRUCTURES;
};

const availableStructures = ref<StructureOption[]>(loadCachedStructures());
const structureQuery = ref("");
const showStructureDropdown = ref(false);
const structureBoxRef = ref<HTMLElement | null>(null);

const structureNameMap = computed(() => {
  const m = new Map<string, string>();
  for (const s of availableStructures.value) {
    m.set(s.code, s.name);
  }
  return m;
});

const getStructureDisplayName = (code: string) => {
  return structureNameMap.value.get(code) || code;
};

const filteredStructures = computed(() => {
  const q = structureQuery.value.trim().toLowerCase();
  if (!q) return availableStructures.value;
  return availableStructures.value.filter(
    (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
  );
});

const quickStructureOptions = computed<StructureOption[]>(() => availableStructures.value);

const fetchStructureDict = async () => {
  if (!token.value || isTokenExpired.value) return;
  try {
    const res: any = await apiFetchQuoteInfo(token.value);
    const payload = res?.data?.data || res?.data;
    const rawList = payload?.structures;
    if (Array.isArray(rawList) && rawList.length > 0) {
      const parsed: StructureOption[] = [];
      for (const item of rawList) {
        const code = String(item?.structureCode || item?.code || "").trim();
        const name = String(item?.structureName || item?.name || code).trim();
        if (code && name) {
          parsed.push({ code, name });
        }
      }
      const filtered = filterAndOrderStructures(parsed);
      if (filtered.length > 0) {
        availableStructures.value = filtered;
        try {
          localStorage.setItem(STORAGE_STRUCTURES_KEY, JSON.stringify(filtered));
        } catch {
          // ignore storage quota errors
        }
      }
    }
  } catch (err) {
    console.warn("Failed to fetch Adentrd structure dict:", err);
  }
};

const removeSecurity = (code: string) => {
  formData.securities = formData.securities.filter(s => s.securityCode !== code);
};

const toggleSelection = (list: string[], val: string) => {
  const idx = list.indexOf(val);
  if (idx > -1) {
    list.splice(idx, 1);
  } else {
    list.push(val);
  }
};

const selectSecurity = (item: any) => {
  if (!formData.securities.find(s => s.securityCode === item.securityCode)) {
    formData.securities.push({
      securityCode: item.securityCode,
      securityName: item.securityName
    });
  }
  query.value = '';
  showDropdown.value = false;
};

const handleInputSearch = () => {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);

  const trimmed = query.value.trim();
  if (!trimmed) {
    showDropdown.value = false;
    securityPool.value = [];
    searchLoading.value = false;
    return;
  }

  if (isTokenExpired.value) {
    toast.warning("尚未登录", "请先在应用主页登录亚丁账号后再搜索标的");
    return;
  }

  searchLoading.value = true;
  const currentSeq = ++searchSeq;

  searchDebounceTimer = setTimeout(async () => {
    try {
      const response: any = await apiFetchSecurityPool(trimmed, token.value);
      if (currentSeq !== searchSeq) return; // 丢弃过期请求

      if (response.success) {
        const pythonResult = response.data;
        if (pythonResult.status_code === 401 || (pythonResult.error && pythonResult.error.includes("401"))) {
          isTokenExpired.value = true;
          tokenExpiryMessage.value = "Token 已过期或无效，请在主页更新。";
          toast.error("认证已过期", "请重新登录亚丁账号");
        }
        if (pythonResult.success && Array.isArray(pythonResult.data)) {
          securityPool.value = pythonResult.data;
          showDropdown.value = true;
          ensureDailyMarketLimits(pythonResult.data.map((item: any) => item.securityCode));
        } else {
          securityPool.value = [];
          showDropdown.value = true;
        }
      } else {
        console.error("API error:", response.error);
        securityPool.value = [];
        showDropdown.value = false;
      }
    } catch (error) {
      if (currentSeq !== searchSeq) return;
      console.error("Security search failed:", error);
      securityPool.value = [];
      showDropdown.value = false;
    } finally {
      if (currentSeq === searchSeq) {
        searchLoading.value = false;
      }
    }
  }, 260);
};

const handleDocumentClick = (e: MouseEvent) => {
  if (searchBoxRef.value && !searchBoxRef.value.contains(e.target as Node)) {
    showDropdown.value = false;
  }
  if (structureBoxRef.value && !structureBoxRef.value.contains(e.target as Node)) {
    showStructureDropdown.value = false;
  }
};

const estimatedCombinationCount = computed(() => {
  return formData.securities.length * formData.structures.length * formData.dateLimits.length;
});



const fetchHistory = async (isAuto = false) => {
  // 如果 Token 为空或已过期，不执行请求
  if (!token.value || isTokenExpired.value) {
    if (!isAuto) console.log("Token 未设置或已过期，跳过获取历史记录");
    return;
  }

  if (!isAuto) loading.value = true;
  try {
    const response: any = await apiFetchQuoteList({ 
      page: currentPage.value, 
      pageSize: pageSize.value,
      securityCode: "",
      token: token.value
    });
    console.log("History response:", response);
    
    if (response.success) {
      const pythonResult = response.data;
      if (pythonResult.status_code === 401 || (pythonResult.error && pythonResult.error.includes("401"))) {
        isTokenExpired.value = true;
        tokenExpiryMessage.value = "Token 已过期或无效，请在主页更新。";
      }
      if (pythonResult && pythonResult.success) {
        const remoteList = pythonResult.data.list || [];
        if (isDemoDataLoaded.value) {
          const existingDemos = history.value.filter((h) =>
            DEMO_IDS.includes(String(h.optInquiryBuyerId))
          );
          history.value = [
            ...existingDemos,
            ...remoteList.filter((r: any) => !DEMO_IDS.includes(String(r.optInquiryBuyerId))),
          ];
          totalHistory.value = (pythonResult.data.total || 0) + existingDemos.length;
        } else {
          history.value = remoteList;
          totalHistory.value = pythonResult.data.total || 0;
        }
        ensureDailyMarketLimits(history.value.map((h: any) => h.securityCode));
      } else {
        const errorMsg = pythonResult?.msg || "API 返回失败";
        console.error("API Error:", errorMsg);
        if (!isAuto) toast.error("获取历史记录失败", errorMsg);
      }
    } else {
      console.error("Script Error:", response.error);
      if (!isAuto) toast.error("执行脚本失败", String(response.error || ""));
    }
  } catch (error) {
    console.error("Failed to fetch history:", error);
    if (!isAuto) toast.error("网络或系统错误", String(error));
  } finally {
    if (!isAuto) loading.value = false;
  }
};

// Auto Refresh Logic
const autoRefreshTimer = ref<any>(null);
const isAutoRefreshing = ref(true);
const lastRefreshTime = ref(new Date());

const startAutoRefresh = () => {
  if (autoRefreshTimer.value) clearTimeout(autoRefreshTimer.value);
  
  // 随机刷新间隔：3秒到10秒之间
  const minInterval = 3000;
  const maxInterval = 10000;
  const randomInterval = Math.floor(Math.random() * (maxInterval - minInterval + 1)) + minInterval;
  
  autoRefreshTimer.value = setTimeout(async () => {
    if (isAutoRefreshing.value) {
      console.log(`Auto refreshing... next in ${randomInterval/1000}s`);
      await fetchHistory(true);
      lastRefreshTime.value = new Date();
    }
    startAutoRefresh(); // 递归调用以维持循环
  }, randomInterval);
};

onMounted(() => {
  applyTheme(theme.value);
  document.addEventListener("click", handleDocumentClick);
  loadCaptcha();
  if (token.value) {
    fetchHistory();
    fetchStructureDict();
  }
  startAutoRefresh();
});

onUnmounted(() => {
  document.removeEventListener("click", handleDocumentClick);
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  if (autoRefreshTimer.value) clearTimeout(autoRefreshTimer.value);
});

const chunkArray = <T>(arr: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
};

const handleCreate = async () => {
  if (formData.securities.length === 0 || formData.structures.length === 0 || formData.dateLimits.length === 0) {
    toast.warning("参数不完整", "请至少选择一个标的、一个结构和一种期限");
    return;
  }
  
  createLoading.value = true;
  inquiryProgress.value = 0;
  currentInquiryTarget.value = "准备提交询价请求...";
  showInquirySuccess.value = false;
  
  // 强制 UI 刷新
  await new Promise(resolve => setTimeout(resolve, 50));
  let successCount = 0;
  let failCount = 0;
  let lastError = "";

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  try {
    // 准备基础参数
    let notional = 500;
    if (formData.notionalPrincipal === 'custom') {
      notional = Number(formData.customNotional) || 500;
    } else {
      notional = Number(formData.notionalPrincipal);
    }

    // 分拆逻辑：标的每 5 个一组，结构每 3 个一组
    const securityChunks = chunkArray(formData.securities, 5);
    const structureChunks = chunkArray(formData.structures, 3);
    
    const totalChunks = securityChunks.length * structureChunks.length;
    let completedChunks = 0;
    let isFirstRequest = true;

    for (const sChunk of securityChunks) {
      // 获取当前正在处理的标的名称列表
      const targetNames = sChunk.map(s => s.securityName).join(', ');
      
      for (const stChunk of structureChunks) {
        currentInquiryTarget.value = `正在提交: ${targetNames}...`;
        
        // 如果不是第一个请求，则添加随机延迟（1~2.5秒）
        if (!isFirstRequest) {
          const delay = Math.floor(Math.random() * (2500 - 1000 + 1)) + 1000;
          console.log(`Waiting ${delay}ms before next request...`);
          await sleep(delay);
        }
        isFirstRequest = false;

        const payload = {
          securities: sChunk.map(s => ({
            securityCode: s.securityCode,
            securityName: s.securityName
          })),
          notionalPrincipal: notional,
          dateLimits: formData.dateLimits,
          structures: stChunk,
          specialRequirements: formData.specialRequirements
        };
        
        const response: any = await apiCreateInquiry(payload, token.value);
        
        completedChunks++;
        inquiryProgress.value = Math.floor((completedChunks / totalChunks) * 100);

        if (response.success && response.data && response.data.success) {
          if (response.data.data && response.data.data.msgType === "A_STOCK_AFTERNOON_STOP") {
            lastError = "提示：沪深A股交易时间已结束，当前平台已停止询价。";
            failCount++;
          } else {
            successCount++;
          }
        } else {
          const pythonResult = response.data;
          if (pythonResult?.status_code === 401 || (pythonResult?.error && pythonResult?.error.includes("401"))) {
            isTokenExpired.value = true;
            tokenExpiryMessage.value = "Token 已过期或无效，请在主页更新。";
          }
          lastError = pythonResult?.msg || response.error || pythonResult?.error || "提交失败";
          failCount++;
        }
      }
    }
    
    if (successCount > 0) {
      showInquirySuccess.value = true;
      currentInquiryTarget.value = failCount === 0 ? "全部询价申请提交成功！" : `部分提交成功 (${successCount} 成功, ${failCount} 失败)`;
      
      // 清空已选标的
      formData.securities = [];
      
      // Refresh list
      fetchHistory();
      
      // 3秒后隐藏进度条成功状态
      setTimeout(() => {
        if (!createLoading.value) {
          showInquirySuccess.value = false;
          inquiryProgress.value = 0;
          currentInquiryTarget.value = "";
        }
      }, 5000);
    } else {
      toast.error("提交询价失败", lastError);
    }
  } catch (error) {
    console.error("Create inquiry failed:", error);
    toast.error("提交询价时发生系统错误", String(error));
  } finally {
    createLoading.value = false;
  }
};

const getBestQuote = (quoteItems: any[]) => {
  if (!quoteItems || quoteItems.length === 0) return null;
  const minPrice = Math.min(...quoteItems.map((q: any) => q.price));
  return quoteItems.find((q: any) => q.price === minPrice);
};

const loadStoredGlobalMarkup = (): number | null => {
  const raw = localStorage.getItem(STORAGE_GLOBAL_MARKUP_KEY);
  if (raw === null || raw === "") return 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
};
const globalMarkup = ref<number | null>(loadStoredGlobalMarkup());
watch(globalMarkup, (val) => {
  if (typeof val === "number" && Number.isFinite(val)) {
    localStorage.setItem(STORAGE_GLOBAL_MARKUP_KEY, String(val));
  } else {
    localStorage.setItem(STORAGE_GLOBAL_MARKUP_KEY, "0");
  }
});
const tOneEnabled = ref<Record<string, boolean>>({});
const dividendAdjustEnabled = ref<Record<string, boolean>>({});
const etfLimitOverrides = ref<Record<string, EtfLimitTier | null>>({});
const refPriceInputs = ref<Record<string, number | null>>({});
const currentPriceInputs = ref<Record<string, number | null>>({});
const isDemoDataLoaded = ref(false);
const showExportModal = ref(false);

const extractNumField = (obj: any, keys: string[]): number | null => {
  if (!obj) return null;
  for (const k of keys) {
    const v = Number(obj[k]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return null;
};

const getPriceInfo = (item: any, id: string): { refPrice: number | null; currentPrice: number | null } => {
  const manualRef = refPriceInputs.value[id];
  const manualCur = currentPriceInputs.value[id];
  const refPrice =
    typeof manualRef === "number" && Number.isFinite(manualRef) && manualRef > 0
      ? manualRef
      : extractNumField(item, ["refPrice", "initPrice", "preClosePrice", "closePrice", "spotPrice"]);
  const currentPrice =
    typeof manualCur === "number" && Number.isFinite(manualCur) && manualCur > 0
      ? manualCur
      : extractNumField(item, ["currentPrice", "lastPrice", "latestPrice"]);
  return { refPrice, currentPrice };
};

const getRowQuoteValidity = (item: any, id: string) => {
  const { refPrice, currentPrice } = getPriceInfo(item, id);
  return calcQuoteValidity({
    code: item.securityCode || "",
    name: item.securityName || "",
    etfLimitOverride: etfLimitOverrides.value[id] ?? null,
    refPrice,
    currentPrice,
  });
};

// Trade Order Modal State
const showTradeOrderModal = ref(false);
const tradeOrderDirection = ref<TradeOrderDirection>("open");
const tradeOrderRecord = ref<any | null>(null);
const tradeOrderInquiry = ref<any | null>(null);
const tradeOrderRowId = ref<string>("");

const openTradeOrderModal = (
  direction: TradeOrderDirection,
  record: any | null = null,
  inquiry: any | null = null,
  rowId = ""
) => {
  tradeOrderDirection.value = direction;
  tradeOrderRecord.value = record;
  tradeOrderInquiry.value = inquiry;
  tradeOrderRowId.value = rowId;
  showTradeOrderModal.value = true;
};

const handleQuickDownloadImage = async (item: any, id: string) => {
  try {
    const { refPrice, currentPrice } = getPriceInfo(item, id);
    const sheetData = buildQuoteSheetData(item, {
      markup: getMarkup(id),
      tOneEnabled: Boolean(tOneEnabled.value[id]),
      dividendAdjust: Boolean(dividendAdjustEnabled.value[id]),
      etfLimitOverride: etfLimitOverrides.value[id] ?? null,
      refPrice,
      currentPrice,
    });
    await downloadQuoteSheetPng(sheetData);
  } catch (err) {
    console.error("Failed to export quote image:", err);
  }
};

const DEMO_IDS = ["demo-600118", "demo-510300", "demo-159915"];

const loadDemoQuoteRecord = () => {
  const demoItems = [
    {
      optInquiryBuyerId: "demo-600118",
      createTime: "2026-11-23 10:30:00",
      securityCode: "600118",
      securityName: "中国卫星",
      notionalValue: 5000000,
      refPrice: 28.0,
      currentPrice: 29.68,
      inquiryItems: [
        {
          optInquiryBuyerId: "demo-1",
          structureName: "S100",
          dateLimit: "M1",
          quoteItems: [{ price: 8.3, sellerFundid: "01", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2026-12-23" }],
        },
        {
          optInquiryBuyerId: "demo-2",
          structureName: "S100",
          dateLimit: "M2",
          quoteItems: [{ price: 10.2, sellerFundid: "02", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2027-01-23" }],
        },
        {
          optInquiryBuyerId: "demo-3",
          structureName: "S100",
          dateLimit: "M3",
          quoteItems: [{ price: 13.14, sellerFundid: "01", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2027-02-23" }],
        },
        {
          optInquiryBuyerId: "demo-4",
          structureName: "S103",
          dateLimit: "M1",
          quoteItems: [{ price: 7.49, sellerFundid: "03", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2026-12-23" }],
        },
        {
          optInquiryBuyerId: "demo-5",
          structureName: "S90",
          dateLimit: "M2",
          quoteItems: [{ price: 17.6, sellerFundid: "02", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2027-01-23" }],
        },
        {
          optInquiryBuyerId: "demo-6",
          structureName: "S110",
          dateLimit: "M3",
          quoteItems: [{ price: 10.02, sellerFundid: "03", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2027-02-23" }],
        },
      ],
    },
    {
      optInquiryBuyerId: "demo-510300",
      createTime: "2026-11-23 10:35:00",
      securityCode: "510300",
      securityName: "沪深300ETF",
      notionalValue: 10000000,
      refPrice: 4.1,
      currentPrice: 4.162,
      inquiryItems: [
        {
          optInquiryBuyerId: "demo-etf10-1",
          structureName: "S100",
          dateLimit: "M1",
          quoteItems: [{ price: 3.15, sellerFundid: "01", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2026-12-23" }],
        },
        {
          optInquiryBuyerId: "demo-etf10-2",
          structureName: "S100",
          dateLimit: "M2",
          quoteItems: [{ price: 4.45, sellerFundid: "02", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2027-01-23" }],
        },
        {
          optInquiryBuyerId: "demo-etf10-3",
          structureName: "S100",
          dateLimit: "M3",
          quoteItems: [{ price: 5.6, sellerFundid: "01", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2027-02-23" }],
        },
      ],
    },
    {
      optInquiryBuyerId: "demo-159915",
      createTime: "2026-11-23 10:40:00",
      securityCode: "159915",
      securityName: "创业板ETF",
      notionalValue: 5000000,
      refPrice: 2.2,
      currentPrice: 2.345,
      inquiryItems: [
        {
          optInquiryBuyerId: "demo-etf20-1",
          structureName: "S100",
          dateLimit: "M1",
          quoteItems: [{ price: 5.2, sellerFundid: "02", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2026-12-23" }],
        },
        {
          optInquiryBuyerId: "demo-etf20-2",
          structureName: "S100",
          dateLimit: "M2",
          quoteItems: [{ price: 7.35, sellerFundid: "03", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2027-01-23" }],
        },
        {
          optInquiryBuyerId: "demo-etf20-3",
          structureName: "S100",
          dateLimit: "M3",
          quoteItems: [{ price: 9.1, sellerFundid: "01", busType: "OTC", earliestExerciseDate: "2026-11-30", refExpDate: "2027-02-23" }],
        },
      ],
    },
  ];

  history.value = [
    ...demoItems,
    ...history.value.filter((h) => !DEMO_IDS.includes(String(h.optInquiryBuyerId))),
  ];
  totalHistory.value = history.value.length;
  if (!expandedRows.value.includes("demo-159915")) {
    expandedRows.value.push("demo-159915");
  }
  isDemoDataLoaded.value = true;
  ensureDailyMarketLimits(demoItems.map((d) => d.securityCode));
};

const clearDemoQuoteRecord = () => {
  history.value = history.value.filter((h) => !DEMO_IDS.includes(String(h.optInquiryBuyerId)));
  totalHistory.value = history.value.length;
  expandedRows.value = expandedRows.value.filter((id) => !DEMO_IDS.includes(id));
  isDemoDataLoaded.value = false;
};

const getMarkup = (_id?: string) => {
  const val = globalMarkup.value;
  if (typeof val === "number" && !isNaN(val)) {
    return val;
  }
  return 0;
};

const getGroupedInquiryItems = (inquiryItems: any[]) => {
  const groups: Record<string, any[]> = {};
  inquiryItems.forEach(item => {
    if (!groups[item.structureName]) {
      groups[item.structureName] = [];
    }
    groups[item.structureName].push(item);
  });
  // 保持结构名称排序，如 S100, S103...
  return Object.keys(groups).sort().map(name => ({
    name,
    items: groups[name]
  }));
};

</script>

<template>
  <div class="flex flex-col h-screen app-canvas text-zinc-200 overflow-hidden font-sans selection:bg-zinc-700 selection:text-white">
    <!-- Top Horizontal Navigation Bar & Integrated Custom Window Titlebar -->
    <header
      data-tauri-drag-region
      class="h-12 w-full bg-[#111113] border-b border-zinc-800 z-20 shrink-0 pl-5 pr-0 select-none"
    >
      <div data-tauri-drag-region class="w-full h-full flex items-center justify-between gap-3">
        <!-- Left: Brand + Primary Horizontal Nav -->
        <div data-tauri-drag-region class="flex items-center gap-4 min-w-0">
          <!-- Brand -->
          <div data-tauri-drag-region class="flex items-center gap-2.5 shrink-0">
            <AstinLogo :size="24" />
            <div data-tauri-drag-region class="flex items-center gap-2">
              <h1 data-tauri-drag-region class="text-sm font-bold tracking-[0.12em] text-zinc-100">ASTIN</h1>
              <span data-tauri-drag-region class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800 font-mono">v1.3.0</span>
            </div>
          </div>

          <div class="h-4 w-px bg-zinc-800 hidden sm:block"></div>

          <!-- Horizontal Nav Tabs -->
          <nav class="flex items-center gap-1">
            <button
              @click="currentTab = 'home'"
              :class="currentTab === 'home'
                ? 'bg-zinc-800 text-zinc-100 border-zinc-700'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900'"
              class="flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap transition-colors"
            >
              <Home class="w-3.5 h-3.5" />
              <span>应用主页</span>
            </button>
            <button
              @click="currentTab = 'inquiry'"
              :class="currentTab === 'inquiry'
                ? 'bg-zinc-800 text-zinc-100 border-zinc-700'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900'"
              class="flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap transition-colors"
            >
              <LayoutDashboard class="w-3.5 h-3.5" />
              <span>实时询价</span>
              <span
                v-if="history.length > 0"
                class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-zinc-900 text-zinc-400 border border-zinc-700/80 tabular-nums"
              >
                {{ history.length }}
              </span>
            </button>
            <button
              @click="currentTab = 'afterHours'"
              :class="currentTab === 'afterHours'
                ? 'bg-zinc-800 text-zinc-100 border-zinc-700'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900'"
              class="flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap transition-colors"
            >
              <ImagePlus class="w-3.5 h-3.5" />
              <span>盘后报价图</span>
            </button>
          </nav>
        </div>

        <!-- Center Drag Spacer -->
        <div data-tauri-drag-region class="flex-1 h-full min-w-[24px]"></div>

        <!-- Right: Quick Tools + Connection Status + Window Controls -->
        <div class="flex items-center h-full shrink-0">
          <div class="flex items-center gap-2 pr-2">
            <button
              @click="openTradeOrderModal('open', null, null, '')"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-transparent hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 text-xs font-medium whitespace-nowrap transition-colors"
            >
              <FileCheck2 class="w-3.5 h-3.5 text-zinc-400" />
              <span>开平仓指令</span>
            </button>
            <button
              @click="showExportModal = true"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-transparent hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 text-xs font-medium whitespace-nowrap transition-colors"
            >
              <FileSpreadsheet class="w-3.5 h-3.5 text-zinc-400" />
              <span>导出每日记录</span>
            </button>

            <div class="h-4 w-px bg-zinc-800 mx-0.5 hidden md:block"></div>

            <!-- Theme Toggle Button (Dark / Light) -->
            <button
              @click="toggleTheme"
              class="p-1.5 rounded-md bg-transparent hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-100 transition-colors"
              :title="theme === 'dark' ? '切换为亮色模式' : '切换为暗色模式'"
            >
              <Sun v-if="theme === 'dark'" class="w-4 h-4" />
              <Moon v-else class="w-4 h-4" />
            </button>

            <!-- Account Status Pill -->
            <button
              @click="currentTab = 'home'"
              class="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
            >
              <span
                class="w-2 h-2 rounded-full shrink-0"
                :class="!isTokenExpired ? 'bg-emerald-500' : 'bg-amber-500'"
              ></span>
              <span class="text-xs font-medium text-zinc-200 max-w-[110px] truncate hidden sm:inline">
                {{ !isTokenExpired ? (loggedInUsername || '已登录') : '未登录' }}
              </span>
            </button>
          </div>

          <!-- Custom Native Window Controls -->
          <WindowControls />
        </div>
      </div>
    </header>

    <!-- Main Content -->
    <main class="flex-1 flex flex-col overflow-hidden min-w-0">
      <!-- Scrollable Content -->
      <div class="flex-1 overflow-y-auto px-6 py-6 custom-scrollbar">
        <Transition name="page-fade" mode="out-in">
          <!-- Home Tab: Vertical Account Login Only -->
          <div v-if="currentTab === 'home'" key="home" class="max-w-md mx-auto pt-10">
            <div class="linear-panel rounded-lg p-6">
              <div class="flex items-center justify-between pb-4 mb-5 border-b border-zinc-800">
                <div class="flex items-center gap-2.5">
                  <User class="w-4 h-4 text-zinc-400" />
                  <h3 class="text-sm font-semibold text-zinc-100">登录</h3>
                </div>
                <button
                  v-if="!isTokenExpired"
                  @click="handleLogout"
                  class="flex items-center gap-1.5 px-2.5 py-1 bg-transparent hover:bg-zinc-900 text-zinc-400 hover:text-red-400 border border-zinc-800 hover:border-red-500/40 rounded-md text-xs font-medium transition-colors"
                >
                  <LogOut class="w-3.5 h-3.5" />
                  <span>退出</span>
                </button>
              </div>

              <!-- Feedback Banners -->
              <div v-if="loginError" class="mb-4 px-3 py-2 rounded-md bg-red-950/50 border border-red-900 text-red-400 text-xs flex items-center gap-2">
                <ShieldAlert class="w-4 h-4 shrink-0" />
                <span>{{ loginError }}</span>
              </div>
              <div v-if="loginSuccessMsg" class="mb-4 px-3 py-2 rounded-md bg-emerald-950/50 border border-emerald-900 text-emerald-400 text-xs flex items-center gap-2">
                <Check class="w-4 h-4 shrink-0" />
                <span>{{ loginSuccessMsg }}</span>
              </div>

              <!-- Vertical Account Password Form -->
              <form @submit.prevent="handleAccountLogin" class="space-y-4">
                <div class="space-y-1.5">
                  <label class="text-xs font-medium text-zinc-400 block">用户名</label>
                  <div class="relative">
                    <User class="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      v-model="loginForm.username"
                      type="text"
                      autocomplete="username"
                      placeholder="请输入用户名"
                      class="w-full bg-[#09090b] border border-zinc-800 rounded-md py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                    />
                  </div>
                </div>

                <div class="space-y-1.5">
                  <label class="text-xs font-medium text-zinc-400 block">密码</label>
                  <div class="relative">
                    <Lock class="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      v-model="loginForm.password"
                      :type="showPassword ? 'text' : 'password'"
                      autocomplete="current-password"
                      placeholder="请输入密码"
                      class="w-full bg-[#09090b] border border-zinc-800 rounded-md py-2 pl-9 pr-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                    />
                    <button
                      type="button"
                      @click="showPassword = !showPassword"
                      class="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors"
                    >
                      <EyeOff v-if="showPassword" class="w-4 h-4" />
                      <Eye v-else class="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div class="space-y-1.5">
                  <label class="text-xs font-medium text-zinc-400 block">图形验证码</label>
                  <div class="flex items-center gap-2">
                    <input
                      v-model="loginForm.code"
                      type="text"
                      placeholder="请输入验证码"
                      class="flex-1 min-w-0 bg-[#09090b] border border-zinc-800 rounded-md py-2 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                    />
                    <button
                      type="button"
                      @click="loadCaptcha"
                      class="h-[38px] w-28 rounded-md bg-white border border-zinc-700 overflow-hidden flex items-center justify-center cursor-pointer hover:opacity-95 transition-opacity shrink-0"
                    >
                      <Loader2 v-if="captchaLoading" class="w-4 h-4 text-zinc-700 animate-spin" />
                      <img v-else-if="captchaImage" :src="captchaImage" alt="验证码" class="h-full w-full object-contain" />
                      <span v-else class="text-xs text-zinc-500 font-medium">点击获取</span>
                    </button>
                    <button
                      type="button"
                      @click="loadCaptcha"
                      :disabled="captchaLoading"
                      class="p-2 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
                    >
                      <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': captchaLoading }" />
                    </button>
                  </div>
                </div>

                <div class="flex justify-center pt-4">
                  <button
                    type="submit"
                    :disabled="loginLoading"
                    class="w-full sm:w-48 py-2 bg-zinc-100 hover:bg-white disabled:opacity-40 text-zinc-950 rounded-md text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                  >
                    <Loader2 v-if="loginLoading" class="w-4 h-4 animate-spin" />
                    <span>{{ loginLoading ? '正在登录...' : '立即登录' }}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          <!-- Inquiry Tab -->
          <div v-else-if="currentTab === 'inquiry'" key="inquiry" class="space-y-6">
          <section class="w-full">
            <div class="linear-panel rounded-lg p-6">
              <div class="space-y-6">
                <!-- Section Header -->
                <div class="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-800">
                  <div class="flex items-center gap-2.5">
                    <Plus class="w-4 h-4 text-zinc-300" />
                    <h3 class="text-sm font-semibold text-zinc-100">新建询价</h3>
                  </div>

                  <!-- Live Selection Summary -->
                  <div class="flex items-center gap-2 text-xs text-zinc-400 bg-[#0c0c0e] border border-zinc-800 rounded-md px-3 py-1 tabular-nums">
                    <span>已选组合</span>
                    <span class="text-zinc-100 font-mono">{{ formData.securities.length }} 标的</span>
                    <span class="text-zinc-600">×</span>
                    <span class="text-zinc-100 font-mono">{{ formData.structures.length }} 结构</span>
                    <span class="text-zinc-600">×</span>
                    <span class="text-zinc-100 font-mono">{{ formData.dateLimits.length }} 期限</span>
                    <span v-if="estimatedCombinationCount > 0" class="ml-1 pl-2 border-l border-zinc-800 text-emerald-400 font-mono font-medium">
                      共 {{ estimatedCombinationCount }} 项
                    </span>
                  </div>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  <!-- Left Column (5 cols): Security Search + Added Securities Panel -->
                  <div class="lg:col-span-5 flex flex-col space-y-5">
                    <!-- 询价标的搜索 -->
                    <div ref="searchBoxRef" class="space-y-2 relative">
                      <label class="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                        <Search class="w-3.5 h-3.5 text-zinc-500" />
                        <span>询价标的</span>
                      </label>
                      <div class="relative">
                        <Search class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                        <input 
                          v-model="query"
                          @input="handleInputSearch"
                          @keydown.esc="showDropdown = false"
                          type="text" 
                          placeholder="输入个股或 ETF 代码/名称搜索添加..." 
                          class="w-full bg-[#09090b] border border-zinc-800 rounded-md py-2.5 pl-9 pr-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                        >
                        <Loader2 v-if="searchLoading" class="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 animate-spin" />
                        
                        <!-- Dropdown Preview -->
                        <Transition name="dropdown-pop">
                          <div v-if="showDropdown" class="absolute left-0 right-0 mt-1 bg-[#111113] border border-zinc-700 rounded-md shadow-xl z-50 overflow-hidden">
                            <div v-if="securityPool.length > 0" class="max-h-80 overflow-y-auto custom-scrollbar divide-y divide-zinc-800/80">
                              <div 
                                v-for="item in securityPool" 
                                :key="item.securityCode"
                                @click="selectSecurity(item)"
                                class="px-3.5 py-2 hover:bg-zinc-800/70 cursor-pointer flex items-center justify-between group/item transition-colors"
                              >
                                <div class="flex items-center gap-2.5">
                                  <span class="text-zinc-100 font-mono text-xs font-semibold">{{ formatFullSecurityCode(item.securityCode) }}</span>
                                  <span class="text-sm text-zinc-300">{{ item.securityName }}</span>
                                  <span
                                    v-if="getSecurityMarketInfo(item.securityCode, item.securityName).isEtf"
                                    class="px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-900 text-zinc-400 border border-zinc-700"
                                  >
                                    {{ getSecurityMarketInfo(item.securityCode, item.securityName).marketLabel }}
                                  </span>
                                </div>
                                <Plus class="w-4 h-4 text-zinc-500 group-hover/item:text-zinc-100 transition-colors" />
                              </div>
                            </div>
                            <div v-else class="p-6 text-center text-zinc-500 text-xs">
                              未找到相关标的
                            </div>
                          </div>
                        </Transition>
                      </div>
                    </div>

                    <!-- 已添加的标的 -->
                    <div class="flex-1 flex flex-col space-y-2">
                      <div class="flex items-center justify-between">
                        <label class="text-xs font-medium text-zinc-400">
                          已添加的标的
                          <span v-if="formData.securities.length > 0" class="ml-1 text-zinc-200 font-mono">({{ formData.securities.length }})</span>
                        </label>
                        <button
                          v-if="formData.securities.length > 0"
                          type="button"
                          @click="formData.securities = []"
                          class="text-xs text-zinc-500 hover:text-red-400 transition-colors"
                        >
                          清空
                        </button>
                      </div>

                      <div class="flex-1 min-h-[156px] linear-subpanel rounded-md p-3.5">
                        <TransitionGroup
                          v-if="formData.securities.length > 0"
                          name="tag-list"
                          tag="div"
                          class="flex flex-wrap gap-2"
                        >
                          <div 
                            v-for="s in formData.securities" 
                            :key="s.securityCode"
                            class="flex items-center gap-1.5 px-2.5 py-1 bg-zinc-900 border border-zinc-700 rounded-md text-xs"
                          >
                            <span class="font-semibold text-zinc-100 font-mono">{{ formatFullSecurityCode(s.securityCode) }}</span>
                            <span class="text-zinc-300">{{ s.securityName }}</span>
                            <span
                              v-if="getSecurityMarketInfo(s.securityCode, s.securityName).isEtf"
                              class="px-1 py-0.5 rounded text-[9px] font-medium bg-zinc-800 text-zinc-400"
                            >
                              {{ getSecurityMarketInfo(s.securityCode, s.securityName).marketLabel }}
                            </span>
                            <button @click="removeSecurity(s.securityCode)" class="text-zinc-500 hover:text-red-400 transition-colors ml-0.5">
                              <X class="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </TransitionGroup>
                        <div v-else class="h-full min-h-[120px] flex items-center justify-center text-xs text-zinc-600">
                          暂无已添加标的
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- Right Column (7 cols): Scale, Flat Structures, Flat Tenors, Requirements -->
                  <div class="lg:col-span-7 space-y-5">
                    <!-- 询价规模 -->
                    <div class="space-y-2">
                      <label class="text-xs font-medium text-zinc-400 block">询价规模</label>
                      <div class="flex flex-wrap items-center gap-2">
                        <button
                          v-for="opt in scaleOptions.filter(o => o !== 'custom')"
                          :key="opt"
                          type="button"
                          @click="formData.notionalPrincipal = opt"
                          class="px-4 py-2 rounded-md border text-xs font-medium transition-colors tabular-nums"
                          :class="formData.notionalPrincipal === opt
                            ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                            : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'"
                        >
                          {{ opt }}万
                        </button>
                        <button
                          type="button"
                          @click="formData.notionalPrincipal = 'custom'"
                          class="px-4 py-2 rounded-md border text-xs font-medium transition-colors"
                          :class="formData.notionalPrincipal === 'custom'
                            ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                            : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'"
                        >
                          自定义
                        </button>
                        <div v-if="formData.notionalPrincipal === 'custom'" class="relative">
                          <input 
                            v-model.number="formData.customNotional" 
                            type="number" 
                            placeholder="输入金额" 
                            class="bg-[#09090b] border border-zinc-600 rounded-md py-1.5 pl-3 pr-7 text-xs text-zinc-100 focus:outline-none focus:border-zinc-400 w-28 tabular-nums"
                          >
                          <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500">万</span>
                        </div>
                      </div>
                    </div>

                    <!-- 询价结构 (支持检索下拉多选 + 常用标签一键点选) -->
                    <div class="space-y-2.5">
                      <div class="flex items-center justify-between">
                        <label class="text-xs font-medium text-zinc-400">询价结构</label>
                        <span class="text-[11px] font-mono text-zinc-500 tabular-nums">
                          已选 {{ formData.structures.length }} / 共 {{ availableStructures.length }} 种
                        </span>
                      </div>

                      <!-- Searchable Multi-Select Box -->
                      <div ref="structureBoxRef" class="relative">
                        <div
                          @click="showStructureDropdown = true"
                          class="min-h-[38px] w-full bg-[#09090b] border rounded-md px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 cursor-text transition-colors"
                          :class="showStructureDropdown ? 'border-zinc-500' : 'border-zinc-800 hover:border-zinc-700'"
                        >
                          <span
                            v-for="code in formData.structures"
                            :key="code"
                            class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-xs font-mono text-zinc-100"
                          >
                            <span>{{ getStructureDisplayName(code) }}</span>
                            <button
                              type="button"
                              @click.stop="toggleSelection(formData.structures, code)"
                              class="text-zinc-400 hover:text-red-400 transition-colors"
                            >
                              <X class="w-3 h-3" />
                            </button>
                          </span>
                          <input
                            v-model="structureQuery"
                            @focus="showStructureDropdown = true"
                            @input="showStructureDropdown = true"
                            type="text"
                            placeholder="搜索或选择结构（如 100%call / 9070 / DOC）..."
                            class="flex-1 min-w-[140px] bg-transparent border-none outline-none text-xs text-zinc-200 placeholder:text-zinc-600 py-0.5"
                          />
                        </div>

                        <!-- Searchable Dropdown List -->
                        <Transition name="dropdown-pop">
                          <div
                            v-if="showStructureDropdown"
                            class="absolute z-30 left-0 right-0 top-full mt-1 bg-[#111113] border border-zinc-700 rounded-md shadow-xl max-h-64 overflow-y-auto custom-scrollbar py-1"
                          >
                            <div
                              v-if="filteredStructures.length === 0"
                              class="px-3 py-4 text-center text-xs text-zinc-500"
                            >
                              未找到匹配的结构
                            </div>
                            <button
                              v-for="opt in filteredStructures"
                              :key="opt.code"
                              type="button"
                              @click.stop="toggleSelection(formData.structures, opt.code)"
                              class="w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-zinc-800/80 transition-colors"
                              :class="formData.structures.includes(opt.code) ? 'bg-zinc-900 text-zinc-100' : 'text-zinc-300'"
                            >
                              <div class="flex items-center gap-2.5 min-w-0">
                                <span
                                  class="w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors"
                                  :class="
                                    formData.structures.includes(opt.code)
                                      ? 'bg-zinc-100 border-zinc-100 text-zinc-950'
                                      : 'border-zinc-600 bg-transparent'
                                  "
                                >
                                  <Check v-if="formData.structures.includes(opt.code)" class="w-2.5 h-2.5" />
                                </span>
                                <span class="font-mono truncate">{{ opt.name }}</span>
                              </div>
                              <span class="text-[10px] font-mono text-zinc-500 shrink-0">{{ opt.code }}</span>
                            </button>
                          </div>
                        </Transition>
                      </div>

                      <!-- Quick-Select Common Structure Tags -->
                      <div class="flex flex-wrap gap-1.5">
                        <button
                          v-for="opt in quickStructureOptions"
                          :key="opt.code"
                          type="button"
                          @click="toggleSelection(formData.structures, opt.code)"
                          :class="formData.structures.includes(opt.code)
                            ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-semibold'
                            : 'bg-[#09090b] text-zinc-400 border-zinc-800 hover:border-zinc-600 hover:text-zinc-200'"
                          class="px-3 py-1.5 rounded-md border text-xs font-mono transition-colors"
                        >
                          {{ opt.name }}
                        </button>
                      </div>
                    </div>

                    <!-- 询价期限 (平铺) -->
                    <div class="space-y-2">
                      <label class="text-xs font-medium text-zinc-400 block">询价期限</label>
                      <div class="flex flex-wrap gap-2">
                        <button
                          v-for="opt in tenorRows.flat()"
                          :key="opt.value"
                          type="button"
                          @click="toggleSelection(formData.dateLimits, opt.value)"
                          class="px-3.5 py-2 rounded-md border text-xs font-medium transition-colors flex items-center gap-1.5"
                          :class="formData.dateLimits.includes(opt.value)
                            ? 'bg-zinc-100 border-zinc-100 text-zinc-950 font-semibold'
                            : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'"
                        >
                          <Check v-if="formData.dateLimits.includes(opt.value)" class="w-3.5 h-3.5" />
                          <span>{{ opt.label }}</span>
                        </button>
                      </div>
                    </div>

                    <!-- 特殊要求 -->
                    <div class="space-y-2">
                      <label class="text-xs font-medium text-zinc-400 block">特殊要求</label>
                      <div class="flex flex-wrap gap-2">
                        <button
                          v-for="opt in specialOptions"
                          :key="opt.value"
                          type="button"
                          @click="toggleSelection(formData.specialRequirements, opt.value)"
                          class="px-3.5 py-2 rounded-md border text-xs font-medium transition-colors flex items-center gap-1.5"
                          :class="formData.specialRequirements.includes(opt.value)
                            ? 'bg-zinc-800 border-zinc-500 text-zinc-100'
                            : 'bg-[#09090b] border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'"
                        >
                          <Check v-if="formData.specialRequirements.includes(opt.value)" class="w-3.5 h-3.5 text-zinc-100" />
                          <span>{{ opt.label }}</span>
                          <Info v-if="opt.value === 'tripleKnockout'" class="w-3.5 h-3.5 text-zinc-500" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Submit Button & Progress -->
                <div class="pt-5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-6">
                  <!-- Progress UI -->
                  <div v-if="createLoading || showInquirySuccess" class="flex-1 min-w-[260px] max-w-xl">
                    <div class="flex items-center justify-between mb-1.5">
                      <div class="flex items-center gap-2 overflow-hidden">
                        <div v-if="createLoading" class="w-2 h-2 rounded-full bg-zinc-200 animate-pulse shrink-0"></div>
                        <Check v-else class="w-4 h-4 text-emerald-400 shrink-0" />
                        <span class="text-xs font-medium text-zinc-200 truncate">
                          {{ currentInquiryTarget }}
                        </span>
                      </div>
                      <span class="text-xs font-mono font-semibold text-zinc-200 tabular-nums">{{ inquiryProgress }}%</span>
                    </div>
                    <div class="h-1.5 w-full bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
                      <div 
                        class="h-full bg-zinc-100 transition-all duration-300 ease-out"
                        :style="{ width: `${inquiryProgress}%` }"
                      ></div>
                    </div>
                  </div>
                  <div v-else class="flex-1"></div>

                  <button 
                    @click="handleCreate"
                    :disabled="createLoading || formData.securities.length === 0 || formData.dateLimits.length === 0 || formData.structures.length === 0"
                    class="bg-zinc-100 hover:bg-white disabled:opacity-30 text-zinc-950 px-6 py-2.5 rounded-md font-semibold text-sm flex items-center gap-2 transition-colors"
                  >
                    <Loader2 v-if="createLoading" class="w-4 h-4 animate-spin" />
                    <Send v-else class="w-4 h-4" />
                    <span>{{ createLoading ? '正在批量提交...' : '立即开始询价' }}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- History Section -->
          <section class="w-full pb-12">
            <div class="flex flex-wrap items-center justify-between gap-4 mb-4 pt-2">
              <h3 class="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <History class="w-4 h-4 text-zinc-400" />
                <span>最近询价记录</span>
              </h3>
              
              <div class="flex flex-wrap items-center gap-2.5">
                <!-- Global Markup Control -->
                <div
                  class="flex items-center bg-[#111113] border border-zinc-800 rounded-md px-2.5 py-1.5 shrink-0"
                  title="全局加价（应用于所有报价单预览与导出）"
                >
                  <span class="text-[11px] font-medium text-zinc-400 mr-1.5 whitespace-nowrap">全局加价</span>
                  <span class="text-[11px] font-mono text-zinc-500 mr-0.5">+</span>
                  <input
                    v-model.number="globalMarkup"
                    type="number"
                    step="0.1"
                    placeholder="0.0"
                    class="w-11 bg-transparent border-none outline-none text-xs font-mono font-semibold text-zinc-100 text-center tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <span class="text-[11px] font-mono text-zinc-500 ml-0.5">%</span>
                </div>

                <!-- Demo Quote Sheet Preview Toggle -->
                <button
                  v-if="!isDemoDataLoaded"
                  @click="loadDemoQuoteRecord"
                  class="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-transparent hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                >
                  <Sparkles class="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span>报价单示例预览</span>
                </button>
                <button
                  v-else
                  @click="clearDemoQuoteRecord"
                  class="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                >
                  <X class="w-3.5 h-3.5 shrink-0" />
                  <span>清除示例</span>
                </button>

                <!-- Search Input -->
                <div class="relative">
                  <Search class="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500" />
                  <input 
                    v-model="historySearchQuery"
                    type="text" 
                    placeholder="搜索代码或名称..." 
                    class="w-52 bg-[#111113] border border-zinc-800 rounded-md py-1.5 pl-8 pr-3 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
                  >
                </div>

                <!-- Auto Refresh Switch & Sync Time -->
                <div class="flex items-center gap-2 bg-[#111113] px-2.5 py-1.5 rounded-md border border-zinc-800 shrink-0">
                  <div 
                    @click="isAutoRefreshing = !isAutoRefreshing; if(isAutoRefreshing) startAutoRefresh()"
                    class="relative w-7 h-4 rounded-full cursor-pointer transition-colors duration-200"
                    :class="isAutoRefreshing ? 'bg-zinc-200' : 'bg-zinc-700'"
                  >
                    <div 
                      class="absolute top-0.5 left-0.5 w-3 h-3 rounded-full transition-transform duration-200"
                      :class="isAutoRefreshing ? 'translate-x-3 bg-zinc-950' : 'translate-x-0 bg-zinc-400'"
                    ></div>
                  </div>
                  <span class="text-[10px] font-mono uppercase tracking-wider whitespace-nowrap" :class="isAutoRefreshing ? 'text-zinc-200' : 'text-zinc-500'">
                    {{ isAutoRefreshing ? 'Auto Sync' : 'Manual' }}
                  </span>
                </div>

                <div class="flex items-center gap-1.5 text-zinc-400 shrink-0">
                  <button 
                    @click="fetchHistory()" 
                    class="p-1.5 hover:text-zinc-100 hover:bg-zinc-900 border border-transparent hover:border-zinc-800 rounded-md transition-colors"
                    title="立即刷新"
                  >
                    <RefreshCw class="w-3.5 h-3.5" :class="{'animate-spin': loading}" />
                  </button>
                  <span class="text-xs tabular-nums font-mono text-zinc-500">{{ lastRefreshTime.toLocaleTimeString() }}</span>
                </div>
              </div>
            </div>

            <div class="linear-panel rounded-lg overflow-hidden">
              <table class="w-full text-left table-fixed">
                <thead>
                  <tr class="bg-[#0c0c0e] border-b border-zinc-800">
                    <th class="w-[195px] px-5 py-3 text-[11px] font-medium text-zinc-500 uppercase tracking-wider">询价时间</th>
                    <th class="w-[140px] px-5 py-3 text-[11px] font-medium text-zinc-500 uppercase tracking-wider">标的代码</th>
                    <th class="w-[130px] px-5 py-3 text-[11px] font-medium text-zinc-500 uppercase tracking-wider">标的名称</th>
                    <th class="w-[130px] px-5 py-3 text-[11px] font-medium text-zinc-500 uppercase tracking-wider">名义本金</th>
                    <th class="px-5 py-3 text-[11px] font-medium text-zinc-500 uppercase tracking-wider">报价项</th>
                    <th class="w-[100px] px-5 py-3 text-[11px] font-medium text-zinc-500 uppercase tracking-wider text-right">操作</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-zinc-800/80">
                  <!-- Empty State -->
                  <tr v-if="filteredHistory.length === 0">
                    <td colspan="6" class="px-6 py-14 text-center">
                      <div class="max-w-sm mx-auto space-y-3">
                        <div class="w-10 h-10 mx-auto rounded-md bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500">
                          <History class="w-5 h-5" />
                        </div>
                        <div class="text-sm font-medium text-zinc-400">
                          {{ history.length === 0 ? '暂无询价记录' : '没有匹配的筛选结果' }}
                        </div>
                        <div v-if="history.length === 0" class="pt-1 flex items-center justify-center gap-2">
                          <button
                            v-if="isTokenExpired"
                            @click="currentTab = 'home'"
                            class="px-4 py-1.5 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors"
                          >
                            前往登录
                          </button>
                          <button
                            @click="loadDemoQuoteRecord"
                            class="px-4 py-1.5 rounded-md bg-transparent hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
                          >
                            <Sparkles class="w-3.5 h-3.5 text-zinc-400" />
                            <span>体验示例报价单</span>
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                  <template v-for="(item, index) in filteredHistory" :key="getRowId(item, index)">
                    <tr 
                      @click="toggleRow(getRowId(item, index))"
                      class="hover:bg-zinc-900/60 transition-colors group cursor-pointer"
                      :class="{'bg-zinc-900/50': expandedRows.includes(getRowId(item, index))}"
                    >
                      <td class="px-5 py-3.5 text-xs text-zinc-400 font-mono truncate tabular-nums">
                        <div class="flex items-center gap-2">
                          <ChevronRight 
                            class="w-3.5 h-3.5 text-zinc-500 flex-shrink-0 transition-transform"
                            :class="{'rotate-90 text-zinc-200': expandedRows.includes(getRowId(item, index))}"
                          />
                          <span class="truncate">{{ item.createTime }}</span>
                        </div>
                      </td>
                      <td class="px-5 py-3.5 text-xs font-semibold text-zinc-100 truncate font-mono">
                        {{ formatFullSecurityCode(item.securityCode) }}
                      </td>
                      <td class="px-5 py-3.5 text-sm font-medium text-zinc-200 truncate whitespace-nowrap">
                        {{ item.securityName }}
                      </td>
                      <td class="px-5 py-3.5 text-xs font-mono text-zinc-300 truncate tabular-nums">¥{{ item.notionalValue.toLocaleString() }}</td>
                      <td class="px-5 py-3.5">
                        <div class="flex flex-wrap items-center gap-2.5">
                          <div v-for="group in getGroupedInquiryItems(item.inquiryItems).slice(0, 3)" :key="group.name" class="flex flex-col gap-1">
                            <span v-for="inquiry in group.items" :key="inquiry.optInquiryBuyerId" 
                              class="px-2 py-0.5 rounded text-[11px] font-mono bg-[#09090b] text-zinc-300 border border-zinc-800 whitespace-nowrap flex items-center gap-1.5 w-32 tabular-nums">
                              <span class="text-zinc-500 flex-1">{{ inquiry.structureName }}/{{ inquiry.dateLimit }}</span>
                              <span v-if="getBestQuote(inquiry.quoteItems)" class="text-emerald-400 font-semibold border-l border-zinc-800 pl-1.5">
                                {{ getBestQuote(inquiry.quoteItems).price.toFixed(2) }}%
                              </span>
                            </span>
                          </div>
                          <!-- More indicator if structures > 3 -->
                          <div v-if="getGroupedInquiryItems(item.inquiryItems).length > 3" class="flex items-center">
                            <span class="text-[11px] text-zinc-400 font-medium bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800 whitespace-nowrap">
                              +{{ getGroupedInquiryItems(item.inquiryItems).length - 3 }} 更多结构
                            </span>
                          </div>
                          <!-- Invalidated Badge (after more structures) -->
                          <div v-if="getRowQuoteValidity(item, getRowId(item, index)).status === 'invalid'" class="flex items-center">
                            <span
                              class="px-2 py-0.5 rounded text-[10px] font-semibold bg-red-950/60 text-red-400 border border-red-900 whitespace-nowrap"
                            >
                              已失效
                            </span>
                          </div>
                        </div>
                      </td>
                      <td class="px-5 py-3.5 text-right">
                        <div class="flex items-center justify-end gap-1.5">
                          <button 
                            @click.stop="handleQuickDownloadImage(item, getRowId(item, index))"
                            class="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                            title="下载报价单 PNG 图片"
                          >
                            <Download class="w-4 h-4" />
                          </button>
                          <button 
                            @click.stop="openTradeOrderModal('open', item, null, getRowId(item, index))"
                            class="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                            title="生成开仓/平仓指令"
                          >
                            <FileCheck2 class="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    <!-- Expanded Row Content -->
                    <tr v-if="expandedRows.includes(getRowId(item, index))" class="bg-[#0c0c0e]">
                      <td colspan="6" class="px-6 py-6">
                        <div class="grid grid-cols-1 lg:grid-cols-12 gap-8">
                          <!-- Best Quote Cards (Left: 6/12 width) -->
                          <div class="lg:col-span-6 space-y-3">
                            <h5 class="text-xs font-medium text-zinc-500 uppercase tracking-wider">最优报价明细</h5>
                            <div class="grid grid-cols-1 gap-2.5">
                              <div v-for="inquiry in item.inquiryItems" :key="inquiry.optInquiryBuyerId" 
                                class="bg-[#111113] rounded-md border border-zinc-800 hover:border-zinc-700 transition-colors">
                                <div v-if="getBestQuote(inquiry.quoteItems)" class="px-5 py-3.5 flex items-center justify-between gap-6">
                                  <!-- Structure Info -->
                                  <div class="w-28 flex-shrink-0">
                                    <div class="text-xs font-mono font-medium text-zinc-400">{{ inquiry.structureName }}</div>
                                    <div class="text-base font-semibold text-zinc-100">{{ inquiry.dateLimit }}</div>
                                  </div>

                                  <!-- Best Quote Price -->
                                  <div class="w-32 flex-shrink-0">
                                    <div class="text-[10px] text-zinc-500 uppercase font-medium mb-0.5">最优价格</div>
                                    <div class="flex items-baseline gap-0.5">
                                      <span class="text-xl font-bold font-mono text-emerald-400 tabular-nums">{{ getBestQuote(inquiry.quoteItems).price.toFixed(2) }}</span>
                                      <span class="text-xs text-zinc-500">%</span>
                                    </div>
                                  </div>

                                  <!-- Estimated Fee -->
                                  <div class="flex-1 text-right">
                                    <div class="text-[10px] text-zinc-500 uppercase font-medium mb-0.5">预估期权费</div>
                                    <div class="text-sm font-mono font-semibold text-zinc-200 tabular-nums">¥{{ ((item.notionalValue * getBestQuote(inquiry.quoteItems).price) / 100).toLocaleString() }}</div>
                                  </div>
                                </div>
                                <div v-else class="p-6 text-center">
                                  <Loader2 class="w-4 h-4 animate-spin inline-block text-zinc-600 mb-1" />
                                  <div class="text-xs text-zinc-500">正在等待最优报价...</div>
                                </div>
                              </div>
                            </div>
                          </div>

                          <!-- Editable Quote Sheet Preview (Right: 6/12 width) -->
                          <div class="lg:col-span-6">
                            <QuoteSheetPreview
                              :item="item"
                              :markup="getMarkup(getRowId(item, index))"
                              :t-one-enabled="Boolean(tOneEnabled[getRowId(item, index)])"
                              :dividend-adjust="Boolean(dividendAdjustEnabled[getRowId(item, index)])"
                              :etf-limit-override="etfLimitOverrides[getRowId(item, index)] ?? null"
                              :ref-price="getPriceInfo(item, getRowId(item, index)).refPrice"
                              :current-price="getPriceInfo(item, getRowId(item, index)).currentPrice"
                              @update:t-one-enabled="(val) => { tOneEnabled[getRowId(item, index)] = val }"
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  </template>
                </tbody>
              </table>
              
              <!-- Pagination -->
              <div class="px-5 py-3 bg-[#0c0c0e] border-t border-zinc-800 flex items-center justify-between">
                <span class="text-xs text-zinc-500 tabular-nums">共 {{ totalHistory }} 条记录</span>
                <div class="flex items-center gap-1.5">
                  <button 
                    @click="currentPage--; fetchHistory()" 
                    :disabled="currentPage === 1"
                    class="p-1.5 rounded-md bg-[#111113] border border-zinc-800 text-zinc-400 disabled:opacity-30 hover:text-zinc-100 hover:border-zinc-700 transition-colors"
                  >
                    <ChevronRight class="w-4 h-4 rotate-180" />
                  </button>
                  <span class="px-3 py-1 text-xs font-mono text-zinc-300 bg-[#09090b] border border-zinc-800 rounded-md tabular-nums">{{ currentPage }}</span>
                  <button 
                    @click="currentPage++; fetchHistory()" 
                    :disabled="history.length < pageSize"
                    class="p-1.5 rounded-md bg-[#111113] border border-zinc-800 text-zinc-400 disabled:opacity-30 hover:text-zinc-100 hover:border-zinc-700 transition-colors"
                  >
                    <ChevronRight class="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

          <!-- After-Hours Quote Sheet Builder Tab -->
          <div v-else-if="currentTab === 'afterHours'" key="afterHours">
            <AfterHoursQuoteBuilder
              :history-records="history"
              :token="token"
              :global-markup="getMarkup()"
            />
          </div>
        </Transition>
      </div>
    </main>

    <!-- Daily Inquiry Export Modal -->
    <ExportDailyModal
      :open="showExportModal"
      :records="history"
      :get-row-id="getRowId"
      :get-markup="getMarkup"
      :get-t-one-enabled="(id) => Boolean(tOneEnabled[id])"
      :get-etf-limit-override="(id) => etfLimitOverrides[id] ?? null"
      :get-price-info="getPriceInfo"
      @close="showExportModal = false"
    />

    <!-- Open / Close Trade Order Modal -->
    <TradeOrderModal
      :open="showTradeOrderModal"
      :initial-direction="tradeOrderDirection"
      :record="tradeOrderRecord"
      :inquiry="tradeOrderInquiry"
      :markup="getMarkup(tradeOrderRowId)"
      :t-one-enabled="tradeOrderRowId ? Boolean(tOneEnabled[tradeOrderRowId]) : false"
      :history-records="history"
      :token="token"
      @close="showTradeOrderModal = false"
    />

    <!-- Global Toast Notifications -->
    <ToastContainer />
  </div>
</template>
