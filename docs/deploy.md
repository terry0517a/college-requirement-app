# 部署說明

以下手動步驟只需由儲存庫擁有者做一次。

1. 到 [supabase.com](https://supabase.com) 建立免費專案。Region 請選美國區域（例如 East US）：GitHub Actions 的執行機器在美國，而 pipeline 每次執行會發出數萬次小型查詢，資料庫離得越近越快。（目前的正式專案建在首爾區域，執行較慢但可正常運作。）
2. 在專案 Settings → Database 取得連線字串，選 Session pooler 模式。
3. 本機執行 `supabase link --project-ref <ref>`，再執行 `supabase db push` 套用 migration。
4. 到 GitHub 儲存庫 Settings → Secrets and variables → Actions 新增三個 secrets：
   - `DATABASE_URL`：步驟 2 的連線字串。
   - `OPENALEX_API_KEY`：到 <https://openalex.org/settings/api> 申請。
   - `SCORECARD_API_KEY`：到 <https://api.data.gov/signup/> 填 email 即可立即取得，免費，每小時 1,000 次請求。
5. 到 Actions 頁面，對 `pipeline` workflow 以 `workflow_dispatch` 手動依序執行 `hipo` → `scorecard` → `uac` → `openalex`，做初始資料載入。

### 首次執行檢查清單

初始載入完成後，到 Supabase 專案的 SQL Editor（左側選單 SQL Editor → New query）逐項確認：

1. 手動執行 `scorecard`，確認耗時遠低於 workflow 上限 120 分鐘。
2. `scorecard` 那筆 `fetch_log` 的 `rows_written` 約 1,579。
3. `select count(*) from admission_requirement` 約 900×3。
4. `select count(*) from institution_stat where median_earnings is not null` 在最新年度不為 0。
5. Actions log 中年度探測沒有 HTTP 400。
6. 確認 `fetch_log` 的 `error` 欄位不含 api_key。
7. 執行 `select count(*) from institution where country_code='US' and scorecard_id is null`，記下重複的 Hipo 列數量（計畫 3 會隱藏）。
8. Scorecard 的科系旗標值 1（有開設）與 2（只以遠距方式開設）都算「有開設」；值 0 才是沒有。例如紐約大學的資訊、商管、數學領域是 2。

## 網站（Vercel）

網站與管線共用同一個 Supabase 資料庫。公開頁面只讀資料（使用 `web_reader`）；使用統計、案例投稿與管理後台則透過另一個權限很窄的身分 `web_writer` 寫入，它只能寫入統計、案例與後台用的資料表，不能改動學校資料。以下步驟由儲存庫擁有者做一次。

1. **Supabase：建立網站專用的讀取帳號。** 到 Supabase 專案，左側選單 SQL Editor → New query，貼上下面這行，把 `<自訂強密碼>` 換成自己想的強密碼（請記下來），按 Run：

   ```sql
   alter role web_reader with login password '<自訂強密碼>';
   ```

   `web_reader` 角色已由 migration 0006 建立，它不繼承 `anon`，只被明確授予讀取公開資料表的權限（每張表另有一條專屬的 RLS 讀取政策）；內部資料表 `fetch_log`、`cac_fetch` 則依賴 Row Level Security（資料列層級權限）保護，目前每張資料表都已啟用 RLS。

   接著取得連線字串：到 Supabase 專案 → Settings → Database → Connection string，Method 選 **Transaction pooler**（port 6543）。使用者名稱格式為 `web_reader.<project-ref>`（`<project-ref>` 就是 Supabase 網址中的那一串英數字），把密碼換成上面設定的強密碼，得到的字串即為 `DATABASE_URL`。

   **網站只能用 `web_reader`（`DATABASE_URL`）和 `web_writer`（`DATABASE_WRITE_URL`）這兩個身分執行，任何情況都不要改用 `postgres`，暫時的也不行。** `postgres` 會略過資料列層級權限（RLS），已下架案例與管理連結雜湊在資料庫層就不受保護，也不受 5 秒查詢時限約束。若 pooler 拒絕 `web_reader` 登入，改用 Direct connection 字串（使用者名稱仍是 `web_reader`）；仍不行就先停下來，不要部署。（GitHub Actions 的管線是另一回事：它要寫入學校資料，用的是自己的 `DATABASE_URL` secret，不要填到 Vercel。）

2. **Vercel：匯入專案並設定環境變數。** 到 [vercel.com](https://vercel.com) 用 GitHub 帳號登入 → 首頁按 Add New → Project → 在 Import Git Repository 找到 `college-requirement`，按 Import → Root Directory 按 Edit，選 `web` → 展開 Environment Variables，新增兩個變數：
   - `DATABASE_URL`：步驟 1 得到的連線字串。
   - `SITE_URL`：Vercel 給的網址，例如 `https://college-requirement.vercel.app`（結尾不要加 `/`）。

   確認後按 Deploy。部署完成後，到專案 Settings → Domains 可看到實際網址；若與 `SITE_URL` 不同，回到 Settings → Environment Variables 修改 `SITE_URL`，再到 Deployments 頁重新部署一次。

3. **Vercel：設定資料庫同區的執行區域。** 到 Vercel 專案 Settings → Functions → Region，選美國區域 Washington, D.C., USA（East）（代號 `iad1`），與建立 Supabase 專案時選的區域相同（例如 East US），網站每次查詢才會快。

4. **首次部署前，必須已完成管線的初始載入**（見本文件上方第一節的第 5 步）。網站在建置時會讀取資料庫，若資料庫還是空的，頁面會沒有內容。

5. **每週資料更新後，網站最慢一天內反映。** 網站頁面有快取，管線寫入新資料後不會立即顯示；多數頁面數小時內更新，最慢一天內反映。

### 之後更新網站時的順序

`supabase/migrations/` 有新檔案時，**先套用資料庫變更，再推程式**。Vercel 在 `main` 有新 commit 時會立刻自動部署，程式比資料庫先到的話，新頁面會查不到新的資料表。

1. 在專案資料夾執行 `supabase db push --linked --dry-run`，確認列出來的是預期的新檔案；再執行 `supabase db push --linked` 套用。
2. 把程式推上 `main`，等 Vercel 部署完成。
3. 資料格式有變時（說明會寫在該次更新裡），到 Actions 手動重跑對應的 pipeline 工作。

## 寫入身分與後台

使用統計、案例投稿與 `/admin` 管理後台需要寫入資料庫，因此要多設定一個寫入身分 `web_writer`。三個環境變數（`DATABASE_WRITE_URL`、`ADMIN_PASSWORD`、`APP_SECRET`）任一沒設定時：公開頁面（包含案例列表與詳情）照常瀏覽，但不計人數、投稿頁（`/zh/cases/new`）直接顯示「投稿功能暫時無法使用，請稍後再試。」而不顯示表單、也無法登入後台（送出密碼後顯示「後台尚未設定」）。以下步驟由儲存庫擁有者做一次。

> **部署順序：先在正式資料庫套用 0007 與 0008，再合併／部署計畫 4b 的程式。** 案例詳情頁與 sitemap 在建置時就會查詢 `case_public`，若程式先上線而 0008 尚未套用，Vercel 的建置會失敗。兩個遷移都只新增東西（新角色、新資料表、新檢視表），在程式上線前先套用是安全的。

前置：先在正式資料庫套用 `supabase/migrations/0007_web_writer_usage.sql` 與 `supabase/migrations/0008_cases.sql`（做法同本文件第一節第 3 步的 `supabase db push`）。0007 建立 `web_writer` 角色與統計用資料表；0008 建立案例資料表與公開檢視表 `case_public`（`web_reader` 只能讀這個檢視表，讀不到管理連結雜湊與內容雜湊）。

1. **Supabase：為 `web_writer` 設密碼並開啟登入。** 左側選單 SQL Editor → New query，貼上下面這行，把 `<自訂強密碼>` 換成自己想的強密碼（請記下來，不要與其他密碼相同），按 Run：

   ```sql
   alter role web_writer with login password '<自訂強密碼>';
   ```

2. **取得連線字串。** Supabase 專案 → Settings → Database → Connection string，Method 選 **Transaction pooler**（port 6543）。使用者名稱格式為 `web_writer.<project-ref>`（`<project-ref>` 就是 Supabase 網址中的那一串英數字），把密碼換成步驟 1 的強密碼，得到的字串即為 `DATABASE_WRITE_URL`。

3. **產生 `APP_SECRET`。** 在終端機執行：

   ```bash
   openssl rand -hex 32
   ```

   印出的那串英數字就是 `APP_SECRET`，請另外存放在密碼管理員。**`APP_SECRET` 設定後不要更換**：它用來計算訪客代碼，換掉之後舊的代碼對不上，累計人數會重複計算。

4. **Vercel：新增三個環境變數並重新部署。** Vercel 專案 → Settings → Environment Variables，新增：
   - `DATABASE_WRITE_URL`：步驟 2 的連線字串。
   - `ADMIN_PASSWORD`：後台登入密碼，自己想一個 `<自訂強密碼>`（建議與資料庫密碼不同）。
   - `APP_SECRET`：步驟 3 的結果。

   每個變數的 Environments 勾選 Production 即可，不要勾 Preview／Development（否則預覽部署的瀏覽會寫進正式統計）；變數名稱不要加 `NEXT_PUBLIC_`。存檔後到 Deployments 頁，對最新一筆按 Redeploy。

5. **確認。** 開啟 `https://<你的網址>/admin`，用 `ADMIN_PASSWORD` 登入，能看到後台即設定完成。

   登入保護的規則：
   - 同一個網路在 15 分鐘內輸錯 5 次會鎖定，等 15 分鐘再試；IPv6 以前 64 位元（通常是同一戶）算同一個網路。
   - 沒有「全站鎖定」，所以別人在其他網路亂猜密碼，不會害擁有者自己登不進去。急著登入又被鎖住時，換一個網路（例如手機行動網路）即可。
   - 每次失敗只記下時間與次數，不記是誰；近 24 小時的次數顯示在 `/admin/usage`。數字異常高代表有人在猜密碼。因為換網路就能繼續猜，真正的防線是密碼本身：請用密碼管理員產生 20 個字元以上的隨機密碼。
   - 按「登出」會讓那次登入在伺服器端立刻失效，被複製走的 cookie 也不能再用；沒登出的話 12 小時後自動失效。

**更換後台密碼：** 在 Vercel 改掉 `ADMIN_PASSWORD` 並重新部署後，所有已登入的後台工作階段都會失效、需要重新登入；要讓所有人登出時請用這個方法，不要為此更換 `APP_SECRET`（換掉它會讓累計人數重複計算）。

**連線池拒絕 `web_writer` 時：** 若步驟 2 的連線字串無法登入，改用 Supabase 的直接連線（Direct connection，不經連線池）字串，使用者名稱仍是 `web_writer`，作為 `DATABASE_WRITE_URL`。若直接連線也不行，請停下來、不要往下做，並把狀況告訴維護者；**不得改用 `postgres` 身分寫入**，因為 `postgres` 會略過資料列層級權限（RLS），權限限制就失去作用。

**關於來源辨識：** 訪客計數、投稿頻率限制與登入鎖定是從 Vercel 設定的 `x-forwarded-for` 標頭辨識來源。若日後網站改放在別的主機，該主機必須自行覆寫這個標頭，否則來源可被偽造；也必須保留原本的 `Host` 標頭，否則跨站檢查（比對 `Origin` 與 `Host`）會把所有造訪都丟掉，統計會一直是零。

### 使用統計的上限、彙總與每日排程

**部署順序：先在正式資料庫套用 `0018_usage_guards.sql`，再合併／部署用到它的程式。** 順序反過來時，造訪不會被計入，後台也打不開。0018 只新增資料表、函式與角色設定，不會改動既有的統計數字；先套用時，舊版程式照常運作。

計數規則（程式裡的唯一來源是 `web/src/lib/usage/limits.ts`，後台與匯出檔會自動顯示同樣的數字）：

- 同一網路每天最多計入 30 位新訪客。
- 同一訪客、同一類頁面每天最多計 40 次瀏覽（0018 之前是 500 次）。
- 同一網路每天合計最多計 1,500 次瀏覽。
- 超過上限的造訪不計入，只依日期與原因累計次數，顯示在 `/admin/usage`，匯出的 CSV 也有（`not_counted` 一節）。
- 對外引用時，建議用「每日不重複訪客」。這種統計無法完全防止灌水或漏算，CSV 的 `notes` 一節有中英文說明。

彙總與刪除：每個台北日的第一次造訪，會把前幾天的資料彙總成每日數字，並刪除那些天的訪客代碼與防灌水代碼。沒有人造訪的日子由 Vercel Cron 補上：`web/vercel.json` 設定每天 16:05 UTC（台北 00:05）呼叫 `/api/usage-rollup`。免費方案每天可執行一次，實際時間會落在台北 00:00–00:59 之間。這個網址不需要密鑰：它不收參數、不回傳資料，當天做過之後再呼叫只會查一次資料庫就結束。

部署後請確認：

1. Vercel 專案的 Cron Jobs 頁面有 `/api/usage-rollup`。隔天到 Supabase SQL Editor 執行 `select * from usage_rollup_run order by day desc limit 5;`，每天應各有一列。Vercel 不保證每次排程都會執行，漏掉時由下一次造訪或隔天的排程補做。
2. 執行 `select rolname, rolconfig from pg_roles where rolname in ('web_reader', 'web_writer');`，兩列都應有 `statement_timeout=5s`（網站的單一查詢最多跑 5 秒）。這個設定只對新連線生效。

### 日常管理：審核案例、處理回報、下架或刪除

**部署順序：先在正式資料庫套用 `0017_case_review_and_reports.sql`，再合併／部署用到它的程式。** 0017 只放寬案例狀態（新增「待審核」）並新增 `error_report` 資料表，不會改動任何既有案例。

登入 `https://<你的網址>/admin`，首頁「等你處理」會列出「待審核的案例」與「未處理的回報」各有幾則。

- **待審核的案例（`/admin/cases`）：** 有寫文字的投稿不會直接公開，要由擁有者看過。確認沒有人名、聯絡方式或廣告後按「通過」，它才會出現在公開頁面；不適合就「下架」或「永久刪除」。只有選項和成績的投稿會直接公開，不進這個清單。
- **錯誤回報（`/admin/reports`）：** 訪客從每一頁頁尾的「回報錯誤」送出的內容，沒有姓名與聯絡方式（含聯絡方式或網址的回報會被退回），所以無法回覆。處理完按「標為已處理」，不需要的可以刪除。
- **已公開的案例：** 可依狀態與校名關鍵字找到案例，按「下架」（公開頁面立刻看不到，可「恢復」）或「永久刪除」（需二次確認，無法復原）。發現案例含個資或廣告時請先下架。
- 0017 上線前就已公開的案例沒有經過人工審核，請到 `/admin/cases?status=published` 全部看過一次。

### 關於外部連結

美國學校頁有一個連到 Reddit 搜尋的外部連結，由訪客自己點開；本站不抓取、不呼叫 Reddit，也沒有任何 Reddit 的金鑰或設定。

### 上線前請擁有者確認

以下項目需要由擁有者在正式環境手動確認，不可略過：

1. 到 Vercel 專案 Settings → Environment Variables 查看 `DATABASE_URL`，使用者名稱必須是 `web_reader.` 開頭。若是 `postgres.` 開頭，`postgres` 會略過資料列層級權限（RLS），已下架案例與兩個雜湊欄的保護就只剩程式層；請立刻改回 `web_reader`（做法見上方「網站（Vercel）」步驟 1）。`DATABASE_WRITE_URL` 同理，必須是 `web_writer.` 開頭。
2. **在合併或部署計畫 4b 之前**，先在正式資料庫套用 `0007_web_writer_usage.sql` 與 `0008_cases.sql`（建置時會查詢 `case_public`，順序反過來會讓 Vercel 建置失敗；兩者都只新增東西，可以提前套用），再依本節步驟 1–5 完成設定。
3. 上線後開 `/admin/usage`，自己瀏覽幾個頁面後重新整理，確認「今天」的數字有增加，並記下畫面上的統計起始日。
4. 上線後自己投一則測試案例（內容不含個資；只填選項和成績，不寫文字，這樣會直接公開），確認它出現在該校系頁；有寫文字的測試案例要先到 `/admin/cases` 按「通過」才會出現。用成功頁的管理連結刪除它；再到 `/admin/usage` 確認累計投稿數有計入這一則（刪除後累計數不減少，目前公開數則減少）。
5. 確認 `https://<你的網址>/zh/cases/manage/<任意字串>` 顯示找不到，且回應標頭含 `Referrer-Policy: no-referrer`。

## 排程

| Job | cron | 說明 |
| --- | --- | --- |
| `hipo` | `0 3 * * 1` | 每週一 03:00（UTC） |
| `openalex` | `0 4 * * 2` | 每週二 04:00（UTC）；一次讀完台灣與美國大學的整份名單（約 12 次請求，遠低於免費額度），在程式裡比對學校後全部更新；若比對到的學校比已經連結的少一半以上，視為來源有問題，不寫入並自動開 Issue |
| `uac` | `0 5 * * 3` | 每週三 05:00（UTC）；每次重新下載最近三個學年的 PDF，放榜後的新年度會自動納入 |
| `scorecard` | `0 6 * * 4` | 每週四 06:00（UTC）；每次重抓最新三個資料年，每次約 16 頁請求加最多 6 次年度探測 |
| `cac_sieve` | `0 3 * * 5` | 每週五 03:00（UTC）；甄選會「篩選標準」圖片 OCR。額度制：每次最多處理 10 所學校、最長 75 分鐘（`CAC_MAX_SCHOOLS`、`CAC_TIME_BUDGET_MINUTES`；時間額度上限 90 分鐘，設更大會被降為 90），已完成的學校／學年記在 `cac_fetch`，累積完成、不重抓。初次載入請到 Actions 手動執行並設 `time_budget_minutes=90` 多跑幾次（`max_schools` 可設 30，但通常先用完的是時間額度：圖片下載約 5 KB/s，一張圖 6–7 分鐘，每次約 10–13 張）：三個學年約 195 張圖 → 約 15–20 次 |
| `cac_rules` | `0 3 * * 6` | 每週六 03:00（UTC）；當年度校系分則頁面。同為額度制、累積完成；初次載入同樣手動設 `max_schools=30`、`time_budget_minutes=90`：約 64 所，每頁間隔 3 秒、一所約 70 頁（約 4 分鐘），每次約 20–25 所 → 約 3 次 |
| `cac_star` | `0 6 * * 1` | 每週一 06:00（UTC）；甄選會「繁星推薦」錄取標準 PDF。最近三個學年、每年約 75 個檔案，每次最多 80 個、最長 60 分鐘，每個檔案間隔 3 秒以上；抓過的不重抓，初次載入執行 3 次 |
| `jctv` | `0 3 * * 0` | 每週日 03:00（UTC）；技專校院招聯會「四技申請入學」最近三個學年的招生規定（xlsx）與第一階段最低標準（PDF），共約 6 次請求 |
| `moe` | `0 6 * * 0` | 每週日 06:00（UTC）；教育部的學校名錄（縣市）與各校學雜費收費基準（CSV），共約 5 次請求。排在 `jctv` 之後，因為 `jctv` 可能新增學校 |
| `tw_tidy` | 接在 `uac`、`cac_sieve`、`cac_rules`、`cac_star`、`jctv` 之後自動執行 | 把同一個校系的不同寫法併成一列，說明見下方「整理台灣校系名稱」 |

三個 cac job、`jctv`、`moe` 與 `tw_tidy` 不需要額外 secret，只用 `DATABASE_URL`。

來源網站或資料庫暫時連不上（逾時、HTTP 429 或 5xx）時，job 會等 10 分鐘再跑一次；第二次還是失敗才算失敗、才會開 issue 通知。資料格式改變之類的真正錯誤不會重試，會直接通知。

另有兩個獨立的 workflow：`owner-notice`（每天 01:30 UTC，見下方「有內容等你處理時的通知」）與 `keepalive`（每週一，見最後一節）。

## 整理台灣校系名稱（tw_tidy）

台灣校系的名稱來自幾個地方：分則頁面、分發結果、繁星推薦與四技申請是文字，篩選標準是圖片辨識出來的。同一個校系會被寫成好幾種樣子（臺／台、全形半形括號、有沒有空格），圖片辨識偶爾也會看錯一個字，結果同一個校系的不同年度被分到兩個頁面。`tw_tidy` 把它們併回一列：

1. 寫法不同但其實相同的名稱，算同一個校系。
2. 只在圖片上出現過、而且跟文字來源的某個名稱只差一個字的，視為看錯，併到那個名稱。
3. 併完之後沒有任何資料、也沒有案例指向它的空名稱會被刪掉。
4. 兩列在同一年都有結果時不會合併（除非兩列的校系代碼相同，代表是同一列被讀了兩次）。

它也會替台灣校系填上英文名稱（`program.name_en`）。這是本站依 `pipeline/config/tw_program_terms_en.csv` 的詞彙表逐段翻譯的，不是學校公布的官方英文名；有任何一段查不到就留空，英文頁會顯示中文原名。要修正譯名，改詞彙表後重跑 `tw_tidy` 即可。

每一個動作都會寫進執行紀錄。想先看它會做什麼、不要真的改：到 Actions → `pipeline` → Run workflow，`job` 選 `tw_tidy`，勾選 `dry_run`，執行後打開紀錄，每一行 `tw_tidy: … joins …`（合併）、`… renamed …`（改名）、`… removed …`（刪除空名稱）就是它會做的事，最後一行是總數與 `dry run, nothing was changed`；確認沒問題再不勾 `dry_run` 執行一次。平常不用手動跑，台灣招生來源的工作結束後會自動接著執行。

## 重抓甄選會資料

`cac_sieve`、`cac_rules` 以 `cac_fetch` 表記錄已完成的項目，已完成者不會再抓。若要強制重抓某學年，到 Supabase SQL Editor 刪除該筆紀錄，下次執行就會重抓，例如：

```sql
delete from cac_fetch where job = 'cac_sieve' and roc_year = 115;
```

失敗（`failed`）的學校會在之後的執行重試，但排在從未嘗試過的學校之後；`attempts` 欄記錄嘗試次數，同一學校／學年累計 3 次仍失敗就不再自動重試。修好原因後（例如補了 `tw_institutions.csv`、或解析器已修正），刪除該筆紀錄即可讓它重新排入（嘗試次數也一併歸零）。查看目前失敗的項目：

```sql
select job, roc_year, school_code, status, attempts, error from cac_fetch where status = 'failed' order by roc_year desc, school_code;
```

甄選會網站回「流量過大」時，job 會提早結束：只要本次至少有一所學校成功，就不算失敗，下次排程接續；若一所都沒成功，job 失敗並自動開 Issue。

## 失敗通知

排程或手動執行失敗時，workflow 會自動建立標題為 `[pipeline] <job> failed on <日期>` 的 Issue，內含該次執行的連結，並指派給儲存庫擁有者，因此 GitHub 會寄 email 通知擁有者。

## 有內容等你處理時的通知（owner-notice）

有寫文字的投稿與訪客的錯誤回報都要等擁有者處理，網站本身不會寄信。`owner-notice` workflow 每天 01:30（UTC，台北 09:30）查一次資料庫：

- 有「待審核的案例」或「未處理的回報」時，建立一則標題為 `[admin] 有內容等你處理` 的 Issue 並指派給儲存庫擁有者，GitHub 會寄 email。
- Issue 開著的期間，數量增加時會在同一則 Issue 留言（會再寄一次 email）；數量減少只會默默更新數字；全部處理完會自動關閉。
- 儲存庫是公開的，所以 Issue 裡只有兩個數字，不會出現任何投稿或回報的內容。
- 只用到 `DATABASE_URL` 這個既有的 secret。想讓 Issue 裡直接有後台連結，可到 GitHub 儲存庫 Settings → Secrets and variables → Actions → Variables 新增一個變數 `SITE_URL`（網站網址，結尾不要加 `/`）；不設也可以。

## 保持運作（keepalive）

`keepalive` workflow 每週一 02:00（UTC）自動執行一次，也可手動 `workflow_dispatch`，原因有二：

1. GitHub 會在公開儲存庫連續 60 天沒有 commit 時自動停用排程 workflow。keepalive 每週透過 API 重新啟用 `pipeline.yml`、`keepalive.yml` 與 `owner-notice.yml`，排程因此不會被停用。
2. Supabase 免費專案約 7 天沒有活動就會暫停。keepalive 每週以 `DATABASE_URL` 連線並執行 `select 1`，讓資料庫保持活動。
