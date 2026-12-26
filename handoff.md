# Handoff — 8D Creator

最後更新：2026-12-26  
版本：`0.1.0`（`package.json`）

> 接手任何工作前，先讀本檔、[AGENTS.md](./AGENTS.md)、[docs/用語與寫作規範.md](./docs/用語與寫作規範.md) 與 [DEV_LOG.md](./DEV_LOG.md) 最新一筆更新紀錄。

---

## 1. 目前狀態

| 項目 | 狀態 |
| :--- | :--- |
| 分支 | `main` |
| 遠端 | `origin` → `https://github.com/Chun-Chieh-Chang/8D-Creator.git`（公開） |
| 最新 commit | 以 `git log -n 5 --oneline` 為準（本檔不硬寫 commit hash，避免過時） |
| 推送狀態 | 以 `git status -sb` 為準（`main...origin/main` 後方無 `ahead` 即已推送） |
| 線上部署 | GitHub Pages（<https://chun-chieh-chang.github.io/8D-Creator/>），推送至 `main` 由 `.github/workflows/nextjs.yml` 自動建置並驗證後發佈 |
| 已知阻擋 | 無 |

---

## 2. 專案架構與關鍵檔案

本專案採 Next.js 16.2.1 靜態匯出（`output: "export"`、`basePath: "/8D-Creator"`、React 19 + React Compiler），可直接部署於 GitHub Pages，並附帶選用的本機品質知識庫伺服器（`npm run local`）。

| 路徑 | 職責 |
| :--- | :--- |
| `src/lib/ai_service.ts` | 多供應商 AI 設定服務（Agnes AI、Google AI Studio、自訂 OpenAI-compatible）、Google AI Studio 即時模型列舉（`fetchGeminiModels`）、過濾排序與 `localStorage` 快取 |
| `src/components/AISettingsModal.tsx` | 唯一的 AI 設定彈窗入口：動態 Google AI Studio 模型選單、自動／手動同步、API 金鑰分槽儲存、API 基礎網址與連線測試 |
| `src/components/ModelCatalogNotice.tsx` | 本機工作區顯示官方免費模型核對提示（搭配 `scripts/quality-kb/modelCatalog.mjs`） |
| `src/lib/generate8D.ts` | 8D 報告產生流程：優先偵測本機專案 Agent，否則依設定呼叫 `geminiClient.ts` 或 `agnesClient.ts` |
| `src/components/Sidebar.tsx` | 側邊欄（桌面固定、行動端 Drawer）、AI 連線唯讀狀態卡、歷史報告搜尋與篩選 |
| `src/components/MainForm.tsx` | 5-Why 引導表單與報告產生介面 |
| `src/components/ProjectMap.tsx` | 互動式專案資料流程圖（`#map`），由 CI 測試保護 |
| `scripts/quality-kb/` | 本機品質知識庫 CLI 與伺服器（`kb.mjs`、`local.mjs`、`control.mjs`、`modelCatalog.mjs`） |
| `scripts/check-terms.mjs` | 術語一致性檢查腳本（CI 建置前強制執行） |

---

## 3. 最近完成工作（2026-12-25 ～ 2026-12-26）

### Google AI Studio 動態模型選單
- **即時列舉與排序**：於 `src/lib/ai_service.ts` 實作 `fetchGeminiModels`（呼叫 `GET {baseUrl}/v1beta/models`，支援 `pageToken` 分頁與自訂 API 基礎網址）、`parseGeminiModelsList`（保留支援 `generateContent` 的文字模型，過濾 embedding／imagen／veo／tts／audio／gemma 等非文字模型）與 `compareGeminiModelOptions`（新版穩定版優先，同世代依 `flash → pro → lite` 排序）。
- **快取與回退**：同步結果快取於 `localStorage`（`8D_GEMINI_MODELS_CACHE`）。無 API 金鑰或離線時回退至快取或 `OFFICIAL_MODELS.geminiFree`；本機工作區（`127.0.0.1`）無金鑰時亦會先參考 `/api/kb/model-check`。
- **設定視窗整合**：於 `src/components/AISettingsModal.tsx` 加入開啟時與輸入金鑰後的自動同步、手動「同步最新模型」按鈕、同步時間與錯誤訊息提示，以及原選模型停用時自動切換至最新可用模型；保留使用者已選用的即時 Gemini 模型，不再誤歸類為自訂模型。
- **驗證與部署**：通過 `tsc --noEmit`、`eslint`、`lint:terms`、`next build`、單元測試與 Playwright 端對端驗證（含 375px 行動視口零水平溢出），並已由 GitHub Actions 成功部署至 GitHub Pages。

---

## 4. 開發契約與防回歸規範

1. **相容既有 `localStorage` 鍵名**：維持 `ai-provider`、`agnes-api-key`、`gemini-api-key`、`8D_AI_API_KEY`、`8D_AI_MODEL`、`8D_AI_CUSTOM_MODEL`、`8D_AI_BASE_URL`，以及新增快取鍵 `8D_GEMINI_MODELS_CACHE`。
2. **尊重即時模型清單**：`ai_service.ts` 的 `retiredModels` 僅轉換確定停用的舊版模型（`agnes-2.5-flash`、`gemini-1.5-*`），不可覆寫存在於即時快取清單中的 Gemini 模型。
3. **TypeScript 與 React Compiler 嚴格規則**（詳見 `AGENTS.md`）：
   - 所有 `map`、`filter`、`reduce` 回調、函式參數與回傳值均需明確型別；避免使用 `any`。
   - 不可在 `useEffect` 內直接同步呼叫 `setState`（會觸發 `react-hooks/set-state-in-effect`）；初始化狀態改用 `useState` 惰性初始化函式或非同步回調。
4. **用語與寫作規範**（詳見 `docs/用語與寫作規範.md`）：
   - 使用繁體中文，短句、主動語態；按鈕用「動詞＋對象」，錯誤訊息先說明狀態再說明下一步。
   - 提交文案變更前必跑 `npm run lint:terms`。
5. **行動端視覺門禁**（詳見 `DEV_LOG.md` §2）：
   - 最小驗證視口 375px，禁止水平溢出；觸控目標高度 ≥40px，內文字體 ≥14px（輔助說明 ≥13px 並於 `sm:` 升級）。

---

## 5. 驗證指令（推送前必跑）

```bash
npx tsc --noEmit
npm run lint
npm run lint:terms
npm run build
node --test scripts/quality-kb/control.test.mjs scripts/quality-kb/kb.test.mjs
npm run test:project-map
```

> `npm run test:project-map` 需有 Playwright Chromium 環境；CI 於 `.github/workflows/nextjs.yml` 會自動安裝並執行。

---

## 6. 後續可選待辦

- 若 Agnes AI 端點（`/v1/models`）未來常態新增或替換模型，可比照 Google AI Studio 的同步與快取架構擴充至 Agnes 模型選單。
- 可將 `ai_service.ts` 的模型過濾、排序與快取單元測試正式收錄至 `scripts/` 並加入 GitHub Actions 工作流程。
