/**
 * 8D-Creator Universal Multi-Provider AI Service
 * Supports:
 * 1. Agnes AI (Endpoint: https://apihub.agnes-ai.com/v1, Model: agnes-3.0-flash, Bearer Auth)
 * 2. Google AI Studio (Endpoint: https://generativelanguage.googleapis.com, Gemini API free tier)
 * 3. Custom OpenAI-compatible / Proxy Gateways
 *
 * 相容既有 localStorage keys（ai-provider / agnes-api-key / gemini-api-key），
 * 新增 8D_AI_MODEL / 8D_AI_CUSTOM_MODEL / 8D_AI_BASE_URL / 8D_AI_API_KEY。
 */

export type AIProvider = "agnes" | "gemini" | "openai_compatible";

export interface AIModelOption {
  id: string;
  name: string;
  description?: string;
}

export interface CachedGeminiCatalog {
  models: AIModelOption[];
  syncedAt: number;
}

export interface AIConfig {
  /** 既有 provider 切換（Sidebar 快速切換 / 舊版相容） */
  provider: "agnes" | "gemini";
  apiKey: string;
  model: string;
  customModel?: string;
  baseUrl?: string;
}

export const AGNES_BASE_URL = "https://apihub.agnes-ai.com/v1";
export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";

export const OFFICIAL_MODELS = {
  agnes: [
    { id: "agnes-3.0-flash", name: "agnes-3.0-flash" }
  ],
  /** 無法連線或尚未輸入 API 金鑰時的 Google AI Studio 預設後備清單 */
  geminiFree: [
    { id: "gemini-3.8-flash", name: "gemini-3.8-flash（預設）" },
    { id: "gemini-3.5-flash-lite", name: "gemini-3.5-flash-lite" },
    { id: "gemini-3.1-flash-lite", name: "gemini-3.1-flash-lite" }
  ]
} as const;

// 預設模型直接取自可選清單首位（清單增刪時自動跟隨，無需另行維護）
export const DEFAULT_MODEL: string = OFFICIAL_MODELS.agnes[0].id;
export const DEFAULT_GEMINI_MODEL: string = OFFICIAL_MODELS.geminiFree[0].id;

// 僅轉換確定停用的舊版模型；實際可用清單以 Google AI Studio 即時回傳為準
const retiredModels: Record<string, string> = {
  "agnes-2.5-flash": DEFAULT_MODEL,
  "gemini-1.5-flash": DEFAULT_GEMINI_MODEL,
  "gemini-1.5-pro": DEFAULT_GEMINI_MODEL,
};

// 排除非文字產生或與 8D 報告不相容的專用模型
const GEMINI_NON_TEXT_RE =
  /(?:^|[-_])(embed|embedding|imagen|veo|lyria|aqa|tts|live|image|img|audio|video|robotics|computer-use|deep-research|transcribe|whisper|music|speech|bison|gecko|gemma|learnlm|nano-banana)(?:$|[-_])/i;

const DATED_SNAPSHOT_RE = /(?:^|[-_])(00\d|\d{2}-\d{2}|\d{4}|\d{8})(?:$|[-_])/;
const PREVIEW_TAG_RE = /(?:^|[-_])(preview|exp|experimental|beta|alpha)(?:$|[-_])/i;

export interface RawGeminiModelEntry {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
  supportedActions?: string[];
}

interface RawGeminiModelsResponse {
  models?: RawGeminiModelEntry[];
  nextPageToken?: string;
  error?: {
    message?: string;
    status?: string;
  };
}

export class GeminiCatalogError extends Error {
  readonly status?: number;
  readonly isAuthError: boolean;

  constructor(message: string, status?: number, isAuthError: boolean = false) {
    super(message);
    this.name = "GeminiCatalogError";
    this.status = status;
    this.isAuthError = isAuthError;
  }
}

function extractModelVersion(id: string): [number, number] {
  const match = id.match(/(?:^|[-_])(\d+)(?:\.(\d+))?(?:$|[-_])/);
  if (!match) return [0, 0];
  return [parseInt(match[1], 10), match[2] ? parseInt(match[2], 10) : 0];
}

function geminiTierRank(id: string): number {
  const lower = id.toLowerCase();
  if (/(?:^|[-_])lite(?:$|[-_])/.test(lower)) return 2;
  if (/(?:^|[-_])flash(?:$|[-_])/.test(lower)) return 0;
  return 1;
}

export function compareGeminiModelOptions(a: AIModelOption, b: AIModelOption): number {
  const aPref = a.id.toLowerCase().startsWith("gemini-") ? 1 : 0;
  const bPref = b.id.toLowerCase().startsWith("gemini-") ? 1 : 0;
  if (aPref !== bPref) return bPref - aPref;

  const [aMaj, aMin] = extractModelVersion(a.id);
  const [bMaj, bMin] = extractModelVersion(b.id);
  if (aMaj !== bMaj) return bMaj - aMaj;
  if (aMin !== bMin) return bMin - aMin;

  const aLatest = /(?:^|[-_])latest$/i.test(a.id) ? 1 : 0;
  const bLatest = /(?:^|[-_])latest$/i.test(b.id) ? 1 : 0;
  if (aLatest !== bLatest) return bLatest - aLatest;

  const aDated = DATED_SNAPSHOT_RE.test(a.id) ? 1 : 0;
  const bDated = DATED_SNAPSHOT_RE.test(b.id) ? 1 : 0;
  if (aDated !== bDated) return aDated - bDated;

  const aPreview = PREVIEW_TAG_RE.test(a.id) ? 1 : 0;
  const bPreview = PREVIEW_TAG_RE.test(b.id) ? 1 : 0;
  if (aPreview !== bPreview) return aPreview - bPreview;

  const aTier = geminiTierRank(a.id);
  const bTier = geminiTierRank(b.id);
  if (aTier !== bTier) return aTier - bTier;

  return a.id.localeCompare(b.id);
}

function formatGeminiModelLabel(id: string, displayName?: string): string {
  const cleanDisplay = displayName?.trim();
  if (!cleanDisplay || cleanDisplay.toLowerCase() === id.toLowerCase()) {
    return id;
  }
  return `${cleanDisplay} (${id})`;
}

export function parseGeminiModelsList(rawModels: RawGeminiModelEntry[]): AIModelOption[] {
  const generateCapable: AIModelOption[] = [];
  const seen = new Set<string>();

  for (const entry of rawModels) {
    const id = (entry.name || "").replace(/^models\//, "").trim();
    if (!id || seen.has(id)) continue;

    const methods = Array.isArray(entry.supportedGenerationMethods)
      ? entry.supportedGenerationMethods
      : Array.isArray(entry.supportedActions)
        ? entry.supportedActions
        : [];
    if (methods.length > 0 && !methods.includes("generateContent")) continue;

    seen.add(id);
    generateCapable.push({
      id,
      name: formatGeminiModelLabel(id, entry.displayName),
      description: typeof entry.description === "string" ? entry.description : undefined,
    });
  }

  const textModels = generateCapable.filter(
    (item: AIModelOption): boolean => !GEMINI_NON_TEXT_RE.test(item.id)
  );
  const finalList = textModels.length > 0 ? textModels : generateCapable;
  return [...finalList].sort(compareGeminiModelOptions);
}

/**
 * 向 Google AI Studio 查詢目前可用的 Gemini 文字模型清單（支援分頁）。
 */
export async function fetchGeminiModels(
  apiKey: string,
  baseUrl: string = GEMINI_BASE_URL,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<AIModelOption[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiCatalogError("輸入 Google AI Studio API 金鑰。", 401, true);
  }

  const base = baseUrl.trim().replace(/\/+$/, "") || GEMINI_BASE_URL;
  const collected: RawGeminiModelEntry[] = [];
  const MAX_PAGES = 10;
  const MAX_MODELS = 500;
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ pageSize: "100" });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetchImpl(`${base}/v1beta/models?${params.toString()}`, {
      method: "GET",
      headers: {
        "x-goog-api-key": trimmedKey,
      },
      signal,
    });

    if (!res.ok) {
      const errBody = await res
        .json()
        .catch((): RawGeminiModelsResponse => ({}));
      const rawMsg = errBody.error?.message || `HTTP ${res.status}`;
      const isAuthError =
        res.status === 401 ||
        res.status === 403 ||
        (res.status === 400 &&
          /(API_KEY_INVALID|API key not valid|invalid api key)/i.test(rawMsg));
      throw new GeminiCatalogError(rawMsg, res.status, isAuthError);
    }

    const data = (await res.json()) as RawGeminiModelsResponse;
    if (Array.isArray(data.models)) {
      collected.push(...data.models);
    }

    if (!data.nextPageToken || collected.length >= MAX_MODELS) break;
    pageToken = data.nextPageToken;
  }

  return parseGeminiModelsList(collected.slice(0, MAX_MODELS));
}

export class EightDAIService {
  private providerKey = "ai-provider";
  private agnesKey = "agnes-api-key";
  private geminiKey = "gemini-api-key";
  private customApiKeyKey = "8D_AI_API_KEY";
  private modelKey = "8D_AI_MODEL";
  private customModelKey = "8D_AI_CUSTOM_MODEL";
  private baseUrlKey = "8D_AI_BASE_URL";
  private geminiModelsCacheKey = "8D_GEMINI_MODELS_CACHE";

  getFallbackGeminiModels(): AIModelOption[] {
    return OFFICIAL_MODELS.geminiFree.map((item: { id: string; name: string }): AIModelOption => ({
      id: item.id,
      name: item.name,
    }));
  }

  getCachedGeminiModels(): CachedGeminiCatalog | null {
    if (typeof localStorage === "undefined") return null;
    try {
      const raw = localStorage.getItem(this.geminiModelsCacheKey);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      const record = parsed as { models?: unknown; syncedAt?: unknown };
      if (!Array.isArray(record.models)) return null;

      const valid = record.models.filter(
        (item: unknown): item is AIModelOption => {
          if (!item || typeof item !== "object") return false;
          const candidate = item as { id?: unknown; name?: unknown };
          return (
            typeof candidate.id === "string" &&
            candidate.id.trim().length > 0 &&
            typeof candidate.name === "string" &&
            candidate.name.trim().length > 0
          );
        }
      );
      if (valid.length === 0) return null;

      return {
        models: valid,
        syncedAt: typeof record.syncedAt === "number" ? record.syncedAt : Date.now(),
      };
    } catch {
      return null;
    }
  }

  saveCachedGeminiModels(models: AIModelOption[]): number {
    const syncedAt = Date.now();
    if (typeof localStorage === "undefined" || models.length === 0) return syncedAt;
    try {
      localStorage.setItem(this.geminiModelsCacheKey, JSON.stringify({ models, syncedAt }));
    } catch {
      // 略過儲存空間限制，記憶體狀態仍維持有效
    }
    return syncedAt;
  }

  async syncGeminiModels(
    apiKey: string,
    baseUrl: string = GEMINI_BASE_URL,
    signal?: AbortSignal
  ): Promise<CachedGeminiCatalog> {
    const models = await fetchGeminiModels(apiKey, baseUrl, signal);
    const syncedAt = models.length > 0 ? this.saveCachedGeminiModels(models) : Date.now();
    return { models, syncedAt };
  }

  getConfig(): AIConfig {
    const provider: "agnes" | "gemini" =
      localStorage.getItem(this.providerKey) === "gemini" ? "gemini" : "agnes";

    const cachedGemini = this.getCachedGeminiModels();
    const cachedGeminiIds = new Set<string>(
      (cachedGemini?.models ?? []).map((item: AIModelOption): string => item.id)
    );
    const fallbackGeminiModel = cachedGemini?.models[0]?.id ?? DEFAULT_GEMINI_MODEL;

    // 既有使用者未儲存模型時，依 provider 給預設（避免 gemini 使用者被導向 agnes）
    const storedModel = localStorage.getItem(this.modelKey);
    const isRetired =
      Boolean(storedModel) &&
      Object.hasOwn(retiredModels, storedModel as string) &&
      !cachedGeminiIds.has(storedModel as string);
    const model = isRetired
      ? (storedModel!.startsWith("gemini-") ? fallbackGeminiModel : retiredModels[storedModel!])
      : storedModel || (provider === "gemini" ? fallbackGeminiModel : DEFAULT_MODEL);
    const config = {
      model,
      customModel: localStorage.getItem(this.customModelKey) || "",
      baseUrl: localStorage.getItem(this.baseUrlKey) || ""
    };
    const effectiveProvider = this.getEffectiveProvider(config);
    return { ...config, provider: effectiveProvider === "gemini" ? "gemini" : "agnes", apiKey: this.getStoredApiKey(effectiveProvider) };
  }

  getStoredApiKey(provider: AIProvider): string {
    const key = provider === "gemini" ? this.geminiKey : provider === "agnes" ? this.agnesKey : this.customApiKeyKey;
    return localStorage.getItem(key) || "";
  }

  /**
   * 儲存設定（模型 / API Key / Base URL）。
   * - API Key 依 provider 分槽儲存（agnes-api-key / gemini-api-key / 8D_AI_API_KEY）
   * - 自動同步 ai-provider 與預設 Base URL
   */
  saveConfig(config: {
    apiKey?: string;
    model?: string;
    customModel?: string;
    baseUrl?: string;
  }): void {
    const current = this.getConfig();
    const model = (config.model ?? current.model).trim();
    const customModel = (config.customModel ?? current.customModel ?? "").trim();
    const baseUrl = (config.baseUrl ?? current.baseUrl ?? "").trim().replace(/\/+$/, "");

    const effectiveModel = model === "custom"
      ? customModel || current.customModel || DEFAULT_MODEL
      : model || current.model;
    const effectiveProvider = this.getEffectiveProvider({ model: effectiveModel, baseUrl });

    if (config.apiKey !== undefined) {
      this.setApiKey(effectiveProvider, config.apiKey.trim());
    }

    if (config.model !== undefined) {
      localStorage.setItem(this.modelKey, model);
      localStorage.setItem(this.providerKey, effectiveProvider === "gemini" ? "gemini" : "agnes");
    }

    if (config.customModel !== undefined) {
      if (customModel) localStorage.setItem(this.customModelKey, customModel);
      else localStorage.removeItem(this.customModelKey);
    }

    if (config.baseUrl !== undefined) {
      if (baseUrl) localStorage.setItem(this.baseUrlKey, baseUrl);
      else localStorage.removeItem(this.baseUrlKey);
    }
  }

  clearConfig(): void {
    localStorage.removeItem(this.customApiKeyKey);
    localStorage.removeItem(this.customModelKey);
    localStorage.removeItem(this.baseUrlKey);
  }

  getEffectiveModel(config: Pick<AIConfig, "model" | "customModel">): string {
    if (config.model === "custom") {
      return config.customModel?.trim() || DEFAULT_MODEL;
    }
    return config.model || DEFAULT_MODEL;
  }

  getEffectiveProvider(config: Pick<AIConfig, "model" | "customModel" | "baseUrl">): AIProvider {
    const model = this.getEffectiveModel(config);
    const base = (config.baseUrl || "").toLowerCase();

    if (model.startsWith("agnes-")) return "agnes";
    if (model.startsWith("gemini-")) return "gemini";
    if (base === AGNES_BASE_URL) return "agnes";
    if (base === GEMINI_BASE_URL) return "gemini";
    return "openai_compatible";
  }

  getEffectiveBaseUrl(config: AIConfig): string {
    const provider = this.getEffectiveProvider(config);
    const defaultBase = provider === "gemini" ? GEMINI_BASE_URL : AGNES_BASE_URL;
    const base = config.baseUrl?.trim().replace(/\/+$/, "");
    return !base || base === AGNES_BASE_URL || base === GEMINI_BASE_URL ? defaultBase : base;
  }

  /**
   * 連線測試 (相容 Google AI Studio & Agnes AI / OpenAI-compatible)
   */
  async testConnection(conf: AIConfig = this.getConfig()): Promise<boolean> {
    if (!conf.apiKey) throw new Error("輸入 API 金鑰或 Bearer Token。");

    const provider = this.getEffectiveProvider(conf);
    const model = this.getEffectiveModel(conf);
    const base = this.getEffectiveBaseUrl(conf);

    if (provider === "gemini") {
      const endpoint = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": conf.apiKey
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: 'Reply "OK"' }] }],
          generationConfig: { maxOutputTokens: 64 }
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({} as { error?: { message?: string } }));
        throw new Error(`Google AI Studio 連線失敗 [${model}]: ${err.error?.message || res.status}`);
      }
      return true;
    }

    // Agnes AI / OpenAI-compatible（Bearer Auth）
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${conf.apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: 'Reply "OK"' }],
        max_tokens: 10,
        temperature: 0.1
      })
    });

    if (!res.ok) {
      const err = await res
        .json()
        .catch(() => ({} as { error?: { message?: string }; message?: string }));
      throw new Error(`連線失敗 [${model}]: ${err.error?.message || err.message || res.status}`);
    }
    return true;
  }

  private setApiKey(provider: AIProvider, apiKey: string): void {
    if (provider === "gemini") {
      if (apiKey) localStorage.setItem(this.geminiKey, apiKey);
      else localStorage.removeItem(this.geminiKey);
    } else if (provider === "agnes") {
      if (apiKey) localStorage.setItem(this.agnesKey, apiKey);
      else localStorage.removeItem(this.agnesKey);
    } else {
      if (apiKey) localStorage.setItem(this.customApiKeyKey, apiKey);
      else localStorage.removeItem(this.customApiKeyKey);
    }
  }
}

export const aiService = new EightDAIService();
