"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Cpu,
  KeyRound,
  Link2,
  Zap,
  CheckCircle2,
  RefreshCw,
  X
} from "lucide-react";
import {
  aiService,
  OFFICIAL_MODELS,
  DEFAULT_MODEL,
  AGNES_BASE_URL,
  GEMINI_BASE_URL,
  GeminiCatalogError,
  compareGeminiModelOptions,
  type AIModelOption
} from "@/lib/ai_service";
import { kbRequest } from "@/lib/knowledgeWorkspace";

interface AISettingsModalProps {
  onClose: () => void;
  /** 儲存成功後通知父層刷新（Sidebar 的 provider / apiKey 狀態） */
  onSaved?: () => void;
}

interface TestResult {
  success: boolean;
  msg: string;
}

interface SyncNotice {
  kind: "success" | "error";
  msg: string;
}

type CatalogSource = "live" | "pricing" | "fallback";

interface LocalCatalogEntry {
  provider: "agnes" | "gemini";
  models: string[] | null;
}

interface LocalCatalogResponse {
  providers: LocalCatalogEntry[];
}

interface InitialModalState {
  apiKey: string;
  model: string;
  customModel: string;
  baseUrl: string;
  geminiModels: AIModelOption[];
  modelsSyncedAt: number | null;
  catalogSource: CatalogSource;
}

function readInitialModalState(): InitialModalState {
  const fallbackModels = aiService.getFallbackGeminiModels();
  if (typeof window === "undefined") {
    return {
      apiKey: "",
      model: DEFAULT_MODEL,
      customModel: "",
      baseUrl: AGNES_BASE_URL,
      geminiModels: fallbackModels,
      modelsSyncedAt: null,
      catalogSource: "fallback",
    };
  }

  const conf = aiService.getConfig();
  const cached = aiService.getCachedGeminiModels();
  const geminiModels: AIModelOption[] = cached?.models ?? fallbackModels;
  const knownAgnesIds = OFFICIAL_MODELS.agnes.map((m: { id: string }): string => m.id);
  const knownGeminiIds = geminiModels.map((m: AIModelOption): string => m.id);
  const isKnownBuiltIn = knownAgnesIds.includes(conf.model) || knownGeminiIds.includes(conf.model);
  const isGeminiModel = conf.model.startsWith("gemini-");

  let model = conf.model;
  let customModel = conf.customModel ?? "";
  if (!isKnownBuiltIn && !isGeminiModel) {
    model = "custom";
    customModel = conf.model === "custom" ? conf.customModel ?? "" : conf.model;
  }

  return {
    apiKey: conf.apiKey,
    model,
    customModel,
    baseUrl: aiService.getEffectiveBaseUrl(conf),
    geminiModels,
    modelsSyncedAt: cached?.syncedAt ?? null,
    catalogSource: cached ? "live" : "fallback",
  };
}

function formatSyncTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function AISettingsModal({ onClose, onSaved }: AISettingsModalProps) {
  const [initial] = useState<InitialModalState>(readInitialModalState);
  const [apiKey, setApiKey] = useState<string>(initial.apiKey);
  const [model, setModel] = useState<string>(initial.model);
  const [customModel, setCustomModel] = useState<string>(initial.customModel);
  const [baseUrl, setBaseUrl] = useState<string>(initial.baseUrl);
  const [geminiModels, setGeminiModels] = useState<AIModelOption[]>(initial.geminiModels);
  const [modelsSyncedAt, setModelsSyncedAt] = useState<number | null>(initial.modelsSyncedAt);
  const [catalogSource, setCatalogSource] = useState<CatalogSource>(initial.catalogSource);
  const [syncingModels, setSyncingModels] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<SyncNotice | null>(null);
  const [testing, setTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [mounted, setMounted] = useState<boolean>(false);

  const lastSyncedSignatureRef = useRef<string | null>(null);
  const manualAbortRef = useRef<AbortController | null>(null);
  const modelRef = useRef<string>(model);
  const geminiModelsRef = useRef<AIModelOption[]>(geminiModels);

  useEffect((): void => {
    modelRef.current = model;
  }, [model]);

  useEffect((): void => {
    geminiModelsRef.current = geminiModels;
  }, [geminiModels]);

  const isGeminiSelection = useCallback(
    (targetModel: string, targetCustomModel: string, targetBaseUrl: string): boolean => {
      if (targetModel === "custom") {
        const trimmedCustom = targetCustomModel.trim();
        const normalizedBase = targetBaseUrl.trim().toLowerCase().replace(/\/+$/, "");
        return trimmedCustom.startsWith("gemini-") || normalizedBase === GEMINI_BASE_URL;
      }
      if (targetModel.startsWith("gemini-")) return true;
      return geminiModelsRef.current.some((item: AIModelOption): boolean => item.id === targetModel);
    },
    []
  );

  const selectedProvider: "agnes" | "gemini" = isGeminiSelection(model, customModel, baseUrl)
    ? "gemini"
    : "agnes";

  const syncGeminiCatalog = useCallback(
    async (
      rawKey: string,
      targetBaseUrl: string,
      options: { silentIfMissingKey?: boolean; signal?: AbortSignal } = {}
    ): Promise<void> => {
      const trimmedKey = rawKey.trim();
      const normalizedBase = targetBaseUrl.trim().replace(/\/+$/, "") || GEMINI_BASE_URL;
      if (!trimmedKey) {
        if (!options.silentIfMissingKey) {
          setSyncNotice({
            kind: "error",
            msg: "請先輸入 Google AI Studio API 金鑰，再同步最新模型。",
          });
        }
        return;
      }

      setSyncingModels(true);
      setSyncNotice(null);

      try {
        const result = await aiService.syncGeminiModels(trimmedKey, normalizedBase, options.signal);
        if (options.signal?.aborted) return;

        if (result.models.length === 0) {
          setSyncNotice({
            kind: "error",
            msg: "Google AI Studio 未傳回可用的文字模型。目前沿用先前清單。",
          });
          return;
        }

        const previousIds = new Set<string>(
          geminiModelsRef.current.map((item: AIModelOption): string => item.id)
        );
        const liveIds = new Set<string>(
          result.models.map((item: AIModelOption): string => item.id)
        );

        setGeminiModels(result.models);
        setModelsSyncedAt(result.syncedAt);
        setCatalogSource("live");
        lastSyncedSignatureRef.current = `${trimmedKey}|${normalizedBase}`;

        const currentModel = modelRef.current;
        const wasGeminiModel =
          currentModel !== "custom" &&
          (currentModel.startsWith("gemini-") || previousIds.has(currentModel));

        if (wasGeminiModel && !liveIds.has(currentModel)) {
          const newestId = result.models[0].id;
          setModel(newestId);
          setSyncNotice({
            kind: "success",
            msg: `已同步 ${result.models.length} 款最新模型，並切換至 ${newestId}。`,
          });
        } else {
          setSyncNotice({
            kind: "success",
            msg: `已與 Google AI Studio 同步 ${result.models.length} 款模型（${formatSyncTime(result.syncedAt)}）。`,
          });
        }
      } catch (error: unknown) {
        if (options.signal?.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;

        if (error instanceof GeminiCatalogError && error.isAuthError) {
          setSyncNotice({
            kind: "error",
            msg: "Google AI Studio API 金鑰無效或無權限。請確認金鑰後重試。",
          });
        } else {
          setSyncNotice({
            kind: "error",
            msg: "無法連線取得最新模型清單。目前沿用先前清單，請稍後重試。",
          });
        }
      } finally {
        if (!options.signal?.aborted) {
          setSyncingModels(false);
        }
      }
    },
    []
  );

  // 淡入動畫 + 開啟設定視窗時自動與 Google AI Studio 同步最新模型
  useEffect((): (() => void) => {
    const frame = requestAnimationFrame((): void => setMounted(true));
    const controller = new AbortController();

    const storedGeminiKey = aiService.getStoredApiKey("gemini").trim();
    const initialGeminiKey =
      initial.model.startsWith("gemini-") || initial.baseUrl === GEMINI_BASE_URL
        ? initial.apiKey.trim() || storedGeminiKey
        : storedGeminiKey;
    const initialGeminiBase =
      initial.model.startsWith("gemini-") && initial.baseUrl && initial.baseUrl !== AGNES_BASE_URL
        ? initial.baseUrl
        : GEMINI_BASE_URL;

    if (initialGeminiKey) {
      void syncGeminiCatalog(initialGeminiKey, initialGeminiBase, {
        silentIfMissingKey: true,
        signal: controller.signal,
      });
    } else if (
      initial.catalogSource === "fallback" &&
      typeof window !== "undefined" &&
      window.location.hostname === "127.0.0.1"
    ) {
      // 本機工作區尚未輸入金鑰時，先參考官方定價頁目前清單
      void kbRequest<LocalCatalogResponse>("model-check", { signal: controller.signal })
        .then((catalog: LocalCatalogResponse): void => {
          if (controller.signal.aborted) return;
          const geminiEntry = catalog.providers.find(
            (entry: LocalCatalogEntry): boolean => entry.provider === "gemini"
          );
          if (!geminiEntry?.models?.length) return;
          const options: AIModelOption[] = geminiEntry.models
            .map((id: string): AIModelOption => ({ id, name: id }))
            .sort(compareGeminiModelOptions);
          setGeminiModels(options);
          setCatalogSource("pricing");
        })
        .catch((): void => {
          // 無法連線時維持預設清單
        });
    }

    return (): void => {
      cancelAnimationFrame(frame);
      controller.abort();
      manualAbortRef.current?.abort();
    };
  }, [initial, syncGeminiCatalog]);

  // 輸入或更新 Google AI Studio API 金鑰 / Base URL 時，自動防抖同步最新模型
  useEffect((): (() => void) | void => {
    if (selectedProvider !== "gemini") return;
    const trimmedKey = apiKey.trim();
    if (trimmedKey.length < 20) return;

    const normalizedBase = baseUrl.trim().replace(/\/+$/, "") || GEMINI_BASE_URL;
    const signature = `${trimmedKey}|${normalizedBase}`;
    if (lastSyncedSignatureRef.current === signature) return;

    const controller = new AbortController();
    const timer = window.setTimeout((): void => {
      void syncGeminiCatalog(trimmedKey, normalizedBase, {
        silentIfMissingKey: true,
        signal: controller.signal,
      });
    }, 650);

    return (): void => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [apiKey, baseUrl, selectedProvider, syncGeminiCatalog]);

  const handleManualSync = (): void => {
    manualAbortRef.current?.abort();
    const controller = new AbortController();
    manualAbortRef.current = controller;

    const effectiveKey =
      selectedProvider === "gemini"
        ? apiKey.trim()
        : aiService.getStoredApiKey("gemini").trim();
    const effectiveBase =
      selectedProvider === "gemini" && baseUrl.trim() && baseUrl.trim() !== AGNES_BASE_URL
        ? baseUrl.trim()
        : GEMINI_BASE_URL;

    if (!effectiveKey && selectedProvider !== "gemini") {
      setSyncNotice({
        kind: "error",
        msg: "請先選取 Google AI Studio 模型並輸入 API 金鑰，再同步最新模型。",
      });
      return;
    }

    void syncGeminiCatalog(effectiveKey, effectiveBase, {
      silentIfMissingKey: false,
      signal: controller.signal,
    });
  };

  const handleModelChange = (selectedModel: string): void => {
    const currentProvider = aiService.getEffectiveProvider({ model, customModel, baseUrl });
    const nextIsGemini =
      selectedModel !== "custom" &&
      (selectedModel.startsWith("gemini-") ||
        geminiModels.some((m: AIModelOption): boolean => m.id === selectedModel));
    const trimmedBase = baseUrl.trim().replace(/\/+$/, "");
    const nextBase = nextIsGemini
      ? (currentProvider === "gemini" && trimmedBase && trimmedBase !== AGNES_BASE_URL
          ? trimmedBase
          : GEMINI_BASE_URL)
      : selectedModel === "custom"
        ? ""
        : AGNES_BASE_URL;
    const nextProvider = aiService.getEffectiveProvider({
      model: selectedModel,
      customModel,
      baseUrl: nextBase,
    });
    setModel(selectedModel);
    setBaseUrl(nextBase);
    if (currentProvider !== nextProvider) {
      setApiKey(aiService.getStoredApiKey(nextProvider));
    }
  };

  const handleSave = (): void => {
    aiService.saveConfig({ apiKey, model, customModel, baseUrl });
    onSaved?.();
    onClose();
  };

  const handleTest = async (): Promise<void> => {
    setTesting(true);
    setTestResult(null);
    try {
      const normalizedBase = baseUrl.trim().replace(/\/+$/, "");
      const effectiveProvider = aiService.getEffectiveProvider({
        model,
        customModel,
        baseUrl: normalizedBase,
      });
      await aiService.testConnection({
        provider: effectiveProvider === "gemini" ? "gemini" : "agnes",
        apiKey: apiKey.trim(),
        model,
        customModel,
        baseUrl: normalizedBase,
      });
      setTestResult({ success: true, msg: "連線成功。" });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setTestResult({ success: false, msg: `連線失敗。 ${message}` });
    } finally {
      setTesting(false);
    }
  };

  // 若目前選中的 Gemini 模型不在清單中，仍保留於選單以避免跳回自訂模型
  const displayedGeminiModels: AIModelOption[] =
    model !== "custom" &&
    model.startsWith("gemini-") &&
    !geminiModels.some((item: AIModelOption): boolean => item.id === model)
      ? [{ id: model, name: `${model}（目前設定）` }, ...geminiModels]
      : geminiModels;

  const geminiGroupLabel =
    catalogSource === "live"
      ? `Google AI Studio（即時同步・${displayedGeminiModels.length} 款）`
      : catalogSource === "pricing"
        ? `Google AI Studio（官方最新・${displayedGeminiModels.length} 款）`
        : "Google AI Studio（預設清單）";

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${mounted ? "animate-in fade-in duration-200" : "opacity-0"}`}>
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[var(--accent)]/15 rounded-lg">
              <Cpu className="w-5 h-5 text-[var(--accent)]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">AI 設定</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉設定"
            className="p-2 hover:bg-[var(--bg-base)] rounded-lg transition-colors text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="px-4 sm:px-6 py-4 space-y-5 max-h-[70vh] overflow-y-auto">

          {/* Model Selection */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="ai-model-select" className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <Cpu className="w-4 h-4 text-[var(--accent)]" />
                AI 模型
              </label>
              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncingModels}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs sm:text-[13px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingModels ? "animate-spin" : ""}`} />
                {syncingModels ? "正在同步模型" : "同步最新模型"}
              </button>
            </div>
            <select
              id="ai-model-select"
              value={model}
              onChange={(e): void => handleModelChange(e.target.value)}
              className="w-full h-11 px-3.5 bg-[var(--bg-base)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg text-sm focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] outline-none"
            >
              <optgroup label="Agnes AI 模型">
                {OFFICIAL_MODELS.agnes.map((m: { id: string; name: string }) => (
                  <option key={m.id} value={m.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    {m.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label={geminiGroupLabel}>
                {displayedGeminiModels.map((m: AIModelOption) => (
                  <option key={m.id} value={m.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    {m.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="自訂模型">
                <option value="custom" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                  自訂模型
                </option>
              </optgroup>
            </select>

            {/* Live sync status / guidance */}
            {syncNotice ? (
              <p
                role="status"
                className={`text-xs sm:text-[13px] leading-relaxed ${
                  syncNotice.kind === "error"
                    ? "text-red-600 dark:text-red-400"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {syncNotice.msg}
              </p>
            ) : (
              <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                {modelsSyncedAt !== null
                  ? `上次同步 Google AI Studio 模型：${formatSyncTime(modelsSyncedAt)}（共 ${displayedGeminiModels.length} 款）。`
                  : "輸入 Google AI Studio API 金鑰後，系統會自動列舉目前最新可用模型。"}
              </p>
            )}
          </div>

          {/* Custom Model ID */}
          {model === "custom" && (
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <Cpu className="w-4 h-4 text-[var(--accent)]" />
                自訂模型 ID
              </label>
              <input
                type="text"
                value={customModel}
                onChange={(e): void => setCustomModel(e.target.value)}
                placeholder="例如: agnes-3.0-flash, custom-llm"
                className="w-full h-11 px-3.5 bg-[var(--bg-base)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] placeholder:opacity-80 border border-[var(--border-color)] rounded-lg text-sm focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] outline-none transition-all"
              />
            </div>
          )}

          {/* API Key */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <KeyRound className="w-4 h-4 text-[var(--accent)]" />
              API 金鑰或 Bearer Token
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e): void => setApiKey(e.target.value)}
              placeholder="輸入 AGNES_API_KEY 或 GEMINI_API_KEY..."
              className="w-full h-11 px-3.5 bg-[var(--bg-base)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] placeholder:opacity-80 border border-[var(--border-color)] rounded-lg text-sm focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] outline-none transition-all"
            />
            <p className="text-xs sm:text-[13px] text-[var(--text-secondary)]">
              {selectedProvider === "gemini" ? (
                <span>前往 <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-[var(--accent)] font-medium underline">Google AI Studio</a> 取得 API 金鑰</span>
              ) : (
                <span>前往 <a href="https://apihub.agnes-ai.com" target="_blank" rel="noreferrer" className="text-[var(--accent)] font-medium underline">Agnes AI Hub</a> 取得 API 金鑰</span>
              )}
            </p>
          </div>

          {/* Base URL */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Link2 className="w-4 h-4 text-[var(--accent)]" />
              API 基礎網址
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e): void => setBaseUrl(e.target.value)}
              placeholder="https://apihub.agnes-ai.com/v1"
              className="w-full h-11 px-3.5 bg-[var(--bg-base)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] placeholder:opacity-80 border border-[var(--border-color)] rounded-lg text-sm focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] outline-none transition-all"
            />
            <p className="text-xs sm:text-[13px] text-[var(--text-secondary)]">
              輸入服務的 API 基礎網址。
            </p>
          </div>

          {/* Test Result */}
          {testResult && (
            <div className={`p-3 rounded-lg text-sm border ${
              testResult.success
                ? "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/30"
                : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30"
            }`}>
              {testResult.msg}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-t border-[var(--border-color)] bg-[var(--bg-base)]">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors disabled:opacity-50 min-h-[40px]"
          >
            <Zap className="w-4 h-4" />
            {testing ? "正在測試連線" : "測試連線"}
          </button>

          <div className="flex items-center gap-2 sm:gap-3 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 sm:px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] rounded-lg transition-colors min-h-[40px]"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-2 px-4 sm:px-5 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold rounded-lg transition-colors shadow-md shadow-[var(--accent)]/20 min-h-[40px]"
            >
              <CheckCircle2 className="w-4 h-4" />
              儲存設定
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}