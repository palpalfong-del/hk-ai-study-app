# 📱 香港中小學 AI 溫習及出卷助手 — 獨立 iOS / Android App ＋ 香港免 VPN AI 代理

本專案已將單檔 HTML 溫習工具完整封裝成 **Capacitor 獨立原生 App（支援 Android `.apk` 及 iOS Xcode 專案）**，並內置 **香港免 VPN 專屬 AI 中轉代理（同時支援 Google Gemini 與 OpenRouter / DeepSeek / 通義千問 / OpenAI）＋ App 存取密碼鎖**，徹底告別 Gemini Canvas 外框！

---

## 📁 專案目錄結構

```text
hk-study-app/
├── www/                         # App 前端網頁內容（已內置香港代理模式、密碼鎖、iPhone 雙頁切換與專注模式）
│   ├── index.html
│   ├── manifest.json
│   └── icons/                   # 高解析 PNG 圖示（零 SVG）
├── android/                     # Android 原生專案（已加入相機／相簿權限與 PNG 圖示）
├── ios/                         # iOS 原生 Xcode 專案（已加入相機／相簿權限說明與 AppIcon）
├── proxy/
│   ├── vercel/                  # ⭐ 推薦：Vercel 免費中轉代理（鎖定新加坡 sin1 節點，香港免 VPN 用 Gemini！）
│   └── cloudflare-worker/       # 備選：Cloudflare Workers 代理（適合 OpenRouter / DeepSeek / 通義千問）
├── .github/workflows/
│   └── build-apps.yml           # GitHub Actions 自動雲端打包 Android APK ＋ 驗證 iOS 專案
└── scripts/
    ├── generate-icons.py        # 重新生成高解析 PNG App 圖示
    └── test-proxy-local.mjs     # 代理自動化測試（密碼鎖、Gemini/OpenRouter 路由、零 SVG 驗證）
```

---

## 🚀 第一步：5 分鐘免費部署「香港可用 AI 中轉代理」

### 方案 A（⭐ 最推薦）：部署到 Vercel（支援 Google Gemini ＋ OpenRouter / DeepSeek / 通義千問）
> **點解用 Vercel？** 因為本專案 `proxy/vercel/vercel.json` 已鎖定 **`sin1`（新加坡節點）**，香港手機發送請求後會經新加坡節點調用 Google Gemini API，**無需 VPN、完全避開香港地區封鎖**！而且免費 Hobby 方案已非常夠家用／個人溫習。

1. 將本資料夾（`hk-study-app`）上傳到你的 GitHub 倉庫。
2. 登入 [Vercel](https://vercel.com) → 按 **Add New Project** → 匯入你的 GitHub 倉庫。
3. **Root Directory** 揀選：`proxy/vercel`。
4. 展開 **Environment Variables（環境變數）**，最少填入以下兩項：
   - `APP_ACCESS_CODE`：自訂你的 App 密碼（例如 `HKStudy2026!`），防止陌生人偷用你額度。
   - **AI API Key（任選一種或同時填多種，代理會自動偵測）**：
     - 想用 Google Gemini（推薦）：填 `GEMINI_API_KEY`（免費申請：[Google AI Studio](https://aistudio.google.com/apikey)）
     - 或想用 OpenRouter（可揀 Gemini / GPT / Claude）：填 `OPENROUTER_API_KEY`（選填 `OPENROUTER_MODEL`，預設 `google/gemini-2.5-flash`）
     - 或用 OpenAI：`OPENAI_API_KEY`
     - 或用通義千問 Qwen：`QWEN_API_KEY`
     - 或用 DeepSeek：`DEEPSEEK_API_KEY`
5. 按 **Deploy**！幾十秒後會取得你的專屬代理網址，例如：
   `https://hk-study-proxy.vercel.app`

### 方案 B（備選）：部署到 Cloudflare Workers（適合 OpenRouter / DeepSeek / 通義千問）
> ⚠️ 注意：Cloudflare Workers 在香港會於 HKG 節點執行，**直連 Google Gemini 仍會被 Google 封鎖**；如用 OpenRouter / DeepSeek / 通義千問則可直接使用 Cloudflare Workers。

```bash
cd proxy/cloudflare-worker
npx wrangler login
npx wrangler secret put APP_ACCESS_CODE
npx wrangler secret put OPENROUTER_API_KEY
npx wrangler deploy
```

---

## 🤖 第二步：自動產生 Android `.apk`（唔使裝 Android Studio！）

專案已內置 GitHub Actions 雲端打包腳本 `.github/workflows/build-apps.yml`：

1. 將整個 `hk-study-app` 推送到你的 GitHub 倉庫。
2. 打開 GitHub 倉庫 → 點擊頂部 **Actions** → 左側選 **Build HK AI Study App (Android APK & iOS Sync Check)**。
3. 按右側 **Run workflow**：
   - （選填）可填入你的 `proxy_url` 同 `proxy_passcode`，雲端會自動幫你預寫入 App 內，裝好開 App 即用！
   - 若留空，學生／家長裝完 App 後按右上角 **⚙️** 填一次網址同密碼即可（App 會自動記住）。
4. 等待約 3–5 分鐘完成後，喺頁底 **Artifacts** 下載 **`HK-AI-Study-Assistant-Android-APK`**，解壓取得 `app-debug.apk` 傳到 Android 手機安裝即可！

---

## 🍎 第三步：編譯 iOS App（iPhone / iPad）

由於 Apple 規定編譯實機 iOS App 必須於 macOS 使用 Xcode：

1. 在 Mac 打開終端機：
   ```bash
   cd hk-study-app
   npm install
   npx cap sync ios
   npx cap open ios
   ```
2. 在 Xcode 左側點擊 **App** → **Signing & Capabilities** → 選擇你的 Apple ID / Developer Team，並修改 **Bundle Identifier**（例如 `hk.edu.yourname.aistudy`）。
3. 用 USB 連接 iPhone / iPad，按左上角 **▶ Run** 即可直接安裝到你的 iPhone / iPad！（如需長期分享俾多位學生或上架 App Store / TestFlight，需具備 Apple Developer 帳號。）

---

## 🧪 本地驗證指令

```bash
# 1. 測試中轉代理（密碼鎖 401/200、Gemini 與 OpenRouter 路由、強制非向量 PNG 檢查）
npm run test:proxy

# 2. 同步最新單檔 HTML 至 Capacitor www/ 並更新原生專案
npm run sync:web
npm run cap:sync
```
