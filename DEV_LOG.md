# 8D Creator — 開發日誌 (DEV_LOG)

專案開發歷程、設計標準、失敗紀錄 (RCA) 與版更紀錄。本文件隨專案變更同步更新。

## 2026-12-25 Google AI Studio 動態模型選單

- 目的：取代固定的 Gemini 模型清單，改由 Google AI Studio 即時列舉目前可用的最新模型。
- 決策：呼叫 Google AI Studio `GET /v1beta/models`（支援分頁與自訂 API 基礎網址），過濾非文字模型並依版本與穩定性排序；結果快取於 `localStorage`（`8D_GEMINI_MODELS_CACHE`），無金鑰或離線時回退至內建清單。
- 已完成：於 `src/lib/ai_service.ts` 新增 `fetchGeminiModels`、`parseGeminiModelsList`、`compareGeminiModelOptions` 與快取管理；於 `src/components/AISettingsModal.tsx` 加入開啟時與輸入金鑰後的自動同步、手動「同步最新模型」按鈕及錯誤提示；同步調整 `src/components/ModelCatalogNotice.tsx` 說明文字並建立 `handoff.md`。通過 `tsc --noEmit`、`eslint`、`lint:terms`、`next build`、單元測試、Playwright 驗證與 GitHub Pages 自動部署（`Deploy Next.js site to Pages`）。
- 待處理：可視需求評估是否為 Agnes AI 補齊同樣的即時模型同步。

## 2026-11-12 用語與寫作

- 目的：統一開發溝通、介面和文件用語。
- 決策：採 ASD-STE100 務實模式。繁體中文使用短句、主動語態和固定術語。
- 已完成：更新操作指南、介面文案和 8D 提示詞。GitHub Actions 在建置前執行術語檢查。
- 待處理：新增文案時，人工核對術語、語意及操作步驟。

---

## 1. 專案目標 (Project Objectives)

建置企業級水準的 AI 8D 問題解決報告系統：

- 支援 Agnes AI 與 Gemini 雙 AI 引擎的 5-Why 引導分析
- 提供專業級報告匯出 (Word / HTML / PDF) 與品牌客製化
- 純前端架構，資料留存瀏覽器本地，無後端依賴

---

## 2. 設計標準 (Design Standards)

### Color Master Palette

| 模式 | 背景 | Surface | 主文字 | 次要文字 | 邊框 |
|------|------|---------|--------|---------|------|
| Light | `#F9FAFB` | `#FFFFFF` | `#111827` | `#6B7280` | `#E5E7EB` |
| Dark | `#0F172A` | `#1E293B` | `#F1F5F9` | `#94A3B8` | `#334155` |

- **字體規範**：全介面最小字體 13px（無障礙合規）
- **設計原則**：企業級乾淨介面、扁平配色、卡片分層、4px 格線
- **對比度**：深色模式達成 WCAG AAA（15.8:1）

### 行動端設計規範 (Mobile Design Standards)

| 項目 | 規範 |
|------|------|
| 最小目標視口 | 375px（驗證視口：375 / 390 / 768） |
| 觸控目標 | 按鈕/輸入框高度 ≥40px（建議 44px）；圖示按鈕 `w-9 h-9` 起跳 |
| 字體下限 | 14px（`text-sm` 以上）；13px 僅限輔助說明文字且須有 `sm:` 升級 |
| 斷點策略 | 手機單欄 `grid-cols-1` → 平板雙欄 `sm:grid-cols-2` → 桌面 `lg:grid-cols-2`；配色網格 `grid-cols-2 sm:grid-cols-3` |
| 側邊欄 | `<768px` 一律 Off-canvas Drawer（`-translate-x-full` + Backdrop + Mobile Header 漢堡鈕） |
| 操作列 | 一律 `flex flex-wrap`，手機端 `flex-1 sm:flex-none` 全寬堆疊 |
| 步驟指示器 | `overflow-x-auto pb-1 no-scrollbar` + 子項 `shrink-0` |
| Modal | 內容 `max-h-[70vh] overflow-y-auto`；底部操作 `flex-wrap`；鍵盤彈起不遮蔽 |
| 品質門禁 | 任何 UI 變更必須執行 `mobile-responsive-audit` skill 多視口驗證（含水平溢出檢查與截圖存證） |

---

## 3. 版更紀錄 (Changelog)

| 日期 | 版本 | 內容 |
|------|------|------|
| 2026-12-25 | v0.1.x | Google AI Studio 動態模型選單：於 `src/lib/ai_service.ts` 新增 `GET /v1beta/models` 分頁查詢、非文字模型過濾、版本與穩定性排序及 `localStorage` 快取（`8D_GEMINI_MODELS_CACHE`）；於 `src/components/AISettingsModal.tsx` 加入開啟時與輸入金鑰後的自動同步、手動「同步最新模型」按鈕、同步時間／錯誤提示與離線回退機制；同步更新 `ModelCatalogNotice.tsx` 並建立 `handoff.md`。通過 TypeScript、ESLint、術語檢查、`next build`、單元測試與 Playwright 驗證，已自動部署至 GitHub Pages |
| 2026-08-15 | v0.1.x | 行動裝置 (Mobile / Tablet) 響應式介面優化與 Drawer 導航重構：全面適配 375px~768px 行動螢幕；新增 Mobile Top Header Bar（漢堡選單、Logo、新建報告按鈕）；Sidebar 支援 Off-canvas Drawer 抽屜模式與遮罩點擊關閉；MainForm 表單由固定雙欄改為自適應單欄 (`grid-cols-1 sm:grid-cols-2`)，解決日期選擇器擠壓；5-Why 對話與即時預覽自適應小螢幕高度；報告完成頁操作按鈕列改為響應式 Flex-wrap；BrandSettingsPanel 與 AISettingsModal 彈窗優化配色網格 (`grid-cols-2 sm:grid-cols-3`)、按鈕排版與最大高度；全域字體維持 ≥14px，按鈕觸控區域提升至 ≥40-46px。TypeScript、ESLint 與 `npm run build` 零錯誤確效通過。（基準 Commit: `bc1f42a`） |
| 2026-08-15 | v0.1.x | PWA 相容整合：Web App Manifest（`manifest.ts`，force-static）+ 4 個自製圖示（192/512/maskable/apple-touch，深藍 `#1E3A5F` + 白色 8D）；Service Worker v2（自我發現預快取 index.html 內同源資源 + manifest/icons/favicon，network-first 導航、stale-while-revalidate 靜態資源、離線完整可用）；iOS 安裝支援（apple-touch-icon 相對路徑、apple-mobile-web-app-capable）；行動端 CSS 強化（safe-area-inset、tap-highlight、text-size-adjust）；Playwright 驗證：首次造訪全資產預快取（19 項）、瀏覽器重啟 + 伺服器離線重載 0 錯誤 |
| 2026-08-15 | v0.1.x | 多 Provider 模型適配整合：新增 `lib/ai_service.ts` 統一設定服務（Agnes 官方端點 + Google AI Studio Gemini 3.x/2.5/1.5 全系列 + 自訂 OpenAI-compatible 模型、Base URL 可設定、連線測試）；新增 `AISettingsModal` 進階設定（模型下拉 / API Key / Base URL / 測試連線）；agnes/gemini client 模型改為可設定（保留串流體驗）；相容既有 localStorage 設定；預設模型取自可選清單首位（Gemini 預設 gemini-3.7-flash）；AI 引擎設定收斂為單一入口（Sidebar 僅顯示唯讀狀態卡，符合 MECE） |
| 2026-08-14 | v0.1.x | 專案優化作業：全面清理死碼與冗餘資源（移除未用依賴 pdfjs-dist、AI 工具快取、預設 SVG、無關截圖、死碼 barrel 檔）；同步 README / Wiki / DEV_LOG；修復 19 項 ESLint 問題（未用 import、`any` 型別、setState-in-effect）；新增產品批號欄位與作者資訊；建立版本基準並推送 |
| 2026-08-13 | v0.1.x | 品牌設定面板重構為 CSS Design Tokens（AAA 對比度）；水平掃描對比度強化；企業級乾淨 UI 全面去除 AI 風格化設計 |
| 2026-08-13 | v0.1.x | 專業 HTML 匯出（版本追蹤、品牌客製化、深淺色主題）；結構化問題描述（5W2H 卡片） |
| 2026-08-13 | v0.1.x | P2 改善：8D Dashboard、PDF/Excel 附件解析、AI 風格設定、響應式佈局 |
| 2026-08-13 | v0.1.x | P0+P1：報告完整性檢查、UX 優化、agnes-2.5-flash 模型支援 |
| 2026-08-13 | v0.1.x | 一鍵系統重置與資料清理功能 |
| 2026-08-13 | v0.1.x | PDF 匯出改用瀏覽器列印引擎（絕對可靠性） |
| 2026-08-13 | v0.1.x | 草稿持久化（防重整資料遺失）；匯出檔名與 MIME 修正 |
| 2026-08-13 | v0.1.x | 動態 Ollama 模型選擇 → 改為雲端模型篩選 |
| 2026-08-13 | v0.1.x | 軟體驗證完成、UI 對齊 Color Master Palette、API 錯誤處理強化 |
| 2026-03-24 | v0.1.x | 作者資訊移至主內容頁尾；同步與驗證 (`git pull` + `npm run build`) |
| 2026-03-24 | v0.1.x | War Room 佈局：2 欄輸入表單、步驟導引置頂、使用說明移入側邊欄 |
| 2026-03-24 | v0.1.x | 3 欄 Dashboard 重構與 UI 打磨 |
| 2026-03-24 | v0.1.x | 統一主題系統（手動切換 + 對比度修正）；設定 GitHub Pages basePath |
| 2026-03-24 | v0.0.1 | 初始版本：Ollama + Gemini 本地/雲端雙引擎，3 欄式介面 |

---

## 4. 部署資訊 (Deployment)

- **GitHub Pages**: <https://chun-chieh-chang.github.io/8D-Creator/>
- **Next.js Config**: `output: "export"` + `basePath: "/8D-Creator"`
- **CI/CD**: GitHub Actions (`nextjs.yml`) — 推送到 `main` 即建置部署
- **本地開發**: `npm run dev` → <http://localhost:3000>

---

## 5. 失敗紀錄與 RCA (Failure Logs)

### 案例 A：Cascading Renders 警告
- **現象**：`useEffect` 內同步呼叫 setState 觸發 React 級聯渲染警告
- **修正**：遵循 `page.tsx` 既有模式，將初始化的 setState 延遲至 `requestAnimationFrame` 內執行
- **預防**：ESLint `react-hooks/set-state-in-effect` 規則常駐檢查

### 案例 B：CI Build 失敗 (TS2304)
- **現象**：GitHub Actions build 失敗，`MainForm.tsx` 引用未定義的 `chatEndRef`
- **修正**：補上 `useRef<HTMLDivElement>(null)` 宣告與捲動邏輯
- **預防**：推送前強制執行 `npx tsc --noEmit` + `npm run build`（見 AGENTS.md TypeScript 規則）

### 案例 C：檔案編碼損毀
- **現象**：README 等文件以錯誤編碼提交導致亂碼
- **修正**：全面重寫為 UTF-8 編碼，並納入本次版本基準
- **預防**：文件一律以 UTF-8 撰寫，避免從非 UTF-8 來源直接複製

### 案例 D：行動端響應式破版 (Mobile Responsive Regression)
- **現象**：375px~768px 行動視口下 UI 嚴重破版——Sidebar 佔 77% 寬度、主表單僅剩 87px、報告完成頁 5 按鈕爆版重疊、Modal 被虛擬鍵盤遮蔽、雙欄表單過窄
- **RCA (5-Why)**：
  1. 為何破版？→ 元件以桌面優先寫法開發（固定 `w-72`、`grid-cols-2`、橫排按鈕列、`max-h-[60vh]`），無響應式前綴
  2. 為何用桌面優先寫法？→ 開發與驗證皆在桌面視口進行，從未以行動視口檢視
  3. 為何未以行動視口測試？→ 品質驗證流程（tsc/lint/build + 功能測試）不含多視口視覺檢查；Playwright 固定桌面 viewport
  4. 為何流程不含視覺檢查？→ 設計標準僅定義色彩/字體/對比度，無行動端規範（斷點、觸控目標、Drawer 模式）
  5. **根本原因**→ 品質門禁只涵蓋「功能與型別」，不涵蓋「視覺與響應式」；無強制觸發的行動端審查機制，破版只能靠外部審查事後發現
- **矯正 (Corrective, 基準 `bc1f42a`)**：Drawer + Backdrop + Mobile Header；表單 `grid-cols-1 sm:grid-cols-2`；按鈕列 `flex-wrap`；步驟指示器 `overflow-x-auto`；全域 14px 字體 + 40-46px 觸控目標；Modal `max-h-[70vh]` + 底部 `flex-wrap`
- **預防 (Preventive)**：行動端設計規範明文化（見 §2）；建立 `mobile-responsive-audit` skill（375/390/768 三視口 + 水平溢出檢查 + 截圖存證，UI 變更自動觸發）；品質閘門增加視覺驗證環節

---

## 6. 維護事項 (Maintenance)

- **Git 追蹤**：`.gitignore` 排除 AI 工具執行快取 (`/.agnes/`)、建置產物 (`/.next/` `/out/` `*.tsbuildinfo`)、環境變數 (`.env*`)、產生檔 (`*.docx`)
- **品質閘門**：推送前依序執行 `npx tsc --noEmit` → `npm run lint` → `npm run lint:terms` → `npm run build`；**UI 變更另須執行 `mobile-responsive-audit` skill**（375/390/768 三視口驗證 + 水平溢出檢查 + 截圖存證）
- **文件同步**：功能變更後同步更新 `README.md` / `walkthrough.md` / `DEV_LOG.md` / `handoff.md`

---

*Developed by Wesley Chang @Mouldex, Aug-2026.*
