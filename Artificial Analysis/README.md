# Artificial Analysis Leaderboard Helper — 2.27.0

## 2.27.0 — Instant Active/Reorder Fast Paths, 60fps Scroll & UI/UX Polish

- **Instant Add to Active, Pin Priority & Reordering (no more full-table rebuilds):**
  - Added dedicated fast paths (`fastSyncActiveRows`, `fastSyncPriorityOrder`, `fastSyncColumnOrder`) so clicking `⚡`, `📌`, `↑`/`↓`, or dragging rows/columns updates only the affected rows/columns in place instead of re-harvesting 6,000+ cells, re-filtering, and re-scanning variants.
  - Fixed `activeNeedsVariants` triggering repeated full-table variant scans for standalone/non-expandable Active models, and deferred Priority drawer rebuilds via `requestAnimationFrame` so the table updates immediately on the first frame.
- **60fps scroll performance:**
  - Removed GPU-heavy `filter: grayscale(1)` from 600+ row action buttons, hid unhovered `.aa-row-actions` with `display: none`, replaced thousands of `inset box-shadow` paints on Important columns with crisp borders, and fixed the `bodyObserver` fast-path guard (`Boolean(dataset.aaHelperAttached)`).
  - Added passive scroll-idle hover suppression (`aa-is-scrolling`) so sweeping the pointer across rows during scroll triggers zero hover repaints.
- **UI/UX polish:**
  - Added a subtle pulse highlight on newly added/moved Active & Priority rows, clearer 3 px drag-drop target lines, dimmed dragging-row state, a wider easier-to-grab `⋮⋮` handle, a cleaner `Active · N` pill badge, and reserved right padding so `⚡` never overlaps model names.

## 2.26.1 — Performance Optimization & Sticky Header Seam Fix

- **Eliminated scroll/sync lag:**
  - Filtered `tableObserver` to ignore non-structural cell/tooltip/helper mutations and added an O(1) fast-path exit to `bodyObserver` when the leaderboard table is already attached.
  - Memoized Zakki cell HTML, width, sort value, tooltip, heatmap background, and row action-bar signatures so unchanged cells and row buttons are skipped instead of torn down and recreated on every sync.
  - Memoized external model tokenizing (`splitModelTokens`) and per-board lookup results (`matchExternalModelRecord`), debounced `resize` layout with `requestAnimationFrame`, and removed per-frame `backdrop-filter: blur(8px)` GPU readback on the floating dock.
- **Fixed sticky header seam while scrolling:** Row 2 (`metricRow`) now aligns dynamically to row 1 (`superRow`) with a 1 px overlap (`--zkt-super-h`), preventing scrolling rows from peeking through the horizontal gap between the two sticky header rows at fractional DPI scaling.

## 2.26.0 — External Leaderboards (Intelligence.ai & Arena.ai)

- **Intelligence.ai (DesignArena) columns (`@connect intelligence.ai`):** Added lazy-fetched Code & Office leaderboards (Human Intelligence Index, DesignArena Agentic/HTML, Website, Frontend, Fullstack, Game & Mobile Dev, 3D & Art/SVG, Office Slides/Spreadsheet/PDF) plus Website, SVG, and Slides micro subcategories in **Fields → Intelligence.ai (DesignArena)** with 6-hour local caching and manual refresh.
- **Arena.ai (LMArena) cross-tab sync (`@match https://arena.ai/leaderboard*`, `@connect arena.ai`):** Added a lightweight floating sync bridge on `arena.ai/leaderboard*` that captures visible leaderboard tables (and sweeps visible subcategory tabs on demand) into shared GM Storage, automatically updating WebDev Frontend, Text, Code, Vision, Search, and dynamically discovered boards on Artificial Analysis.
- **Full integration across helper features:** External columns support smart model/variant matching (rejecting effort and reasoning/non-reasoning mismatches), sorting, numeric filtering, relative-value heatmap, Command Palette (`Alt+Shift+K`), Excel (`.xlsx`) numeric formatting, and Interactive HTML snapshot serialization.

## 2.25.1 — Scrollable Active Rows by Default & Bug Fixes

- **Active rows now scroll normally by default** instead of sticking to the top of the table while scrolling. If you want the top Active rows to stay pinned under the header, turn on the opt-in **Sticky** toggle in `Priority` or `View ▾ → Sticky Active rows` (with a crisp bottom divider on the last sticky row).
- **Fixed Excel (`.xlsx`) export** duplicating synthetic Active rows at the top of the sheet.
- **Fixed React table reconciliation guards** by clearing synthetic Active rows before Expand/Collapse All, Variant Scan, Interactive HTML export, and SPA table detach.
- **Fixed disabled primary custom sort column** staying stuck active when the sorted Zakki column is hidden.
- **Fixed Analysis History delete** resurrecting the last deleted snapshot as `"Migrated Baseline"`, and hardened Gist history pull against invalid or truncated (>1 MB) JSON.
- **Fixed smaller UI/filter bugs:** cancelled Active drags no longer leave `.is-dragging` stuck, Command Palette `Shift+Enter` works on expanded models, Pareto & Palette compare limits count only visible selected variants, manual keyword re-add respects the current Include/Exclude mode, clearing the Creator chip preserves its combinator, and the sticky Model column keeps `!important` z-index priority.

## 2.25.0 — Active Rows Stay Visible

- Active rows stay below the header while you scroll the table, with a small `Active · N` label. They use at most half of the table height; further Active rows scroll normally.
- The `Zakki` group title stays next to the Model column, so the site's floating buttons no longer cover it.
- Fixed Active rows disappearing after sorting a native column in an exported HTML file.

## 2.24.0 — Easier Clicking, Undo & Selectable Text

- Row shortcut buttons and the header `★` are now 24 px.
- Removing one Active or Priority model shows an **Undo** button that puts it back in its old position.
- Active and Priority rows are dragged by the `⋮⋮` handle only, so table text can be selected and copied.
- Fixed Active rows that could not be reordered by dragging when the same model was also a Priority model.

## 2.23.0 — Clearer Icons, Heatmap Toggle & Color Legend

- Priority models now use `📌`. `★` only means an Important column.
- `View ▾` has a **Heatmap** switch and a small legend for the table colors.
- The heatmap skips values that are neither better nor worse: total and active parameters, coding agent count and total output tokens.
- `⚡` / `📌` row buttons are gray until they are on.

## 2.22.0 — Sync Crash Fix, Readable Table Colors & No More Stale Drawer

- **Fixed a sync crash when a model is expanded (since 2.19.0):** the sync stopped with `Cannot access 'colId' before initialization`, so Active rows disappeared. The same faulty code also broke header sorting in exported interactive HTML files.
- **Table colors now have one role each and can be combined:**
  - `★ Important` = amber column edges and bold values, `Heatmap` = cell fill, `⚡ Active` = green row bar and Model cell, `Priority` = amber row bar.
  - The heatmap is no longer hidden on Important columns and Active rows, and the extra lime color for Active + Important cells is gone.
  - With 20 or more values the heatmap uses the 5th–95th percentile range, so one outlier no longer flattens the column. Active rows are not counted twice.
  - The divider below the Active rows is visible again.
- **Fixed a stale open drawer (since 2.21.2):** a refresh that is skipped while you scroll or drag is now retried afterwards.
- Jumping from an Active row goes to the exact reasoning variant when that row is visible, and the table shortcut buttons show a keyboard focus outline.

## 2.21.2 — Root Fix for Drawer Random Scroll-to-Top Bugs

- **Eliminated unnecessary background drawer re-renders:**
  - Added state-key deduplication (`getActivePanelRenderKey`) in `syncOnce()` so background table mutations or async data fetches no longer wipe and rebuild open drawer tabs (`Fields`, `Filters`, `Priority`, `Analysis`, `Config`) when the panel's displayed state has not changed.
  - Paused background drawer refreshes while the user is actively scrolling (`scroll` guard) or holding pointer down inside the drawer.
- **Universal scroll-position preservation:**
  - Upgraded `withPreservedFocus` to automatically snapshot and restore `scrollTop` / `scrollLeft` across **all** scrollable containers inside any drawer tab (before and after focus restoration) so no panel or sub-list jumps back to the top.

## 2.21.1 — Bug Fixes: Active Row Data & Alignment, Safety Refusal & Reward Hacking Parsing

- **Fixed Active Rows showing `--` and misaligned columns:**
  - `syncActiveRows` now harvests React variant snapshots on demand, resolves generic/default Active entries (e.g. `High` or `Default`) to each model's real canonical variant name (e.g. `Adaptive Reasoning, High`), skips empty `__default__` cache shells, and always clones a non-expanded row with the full native column structure so every cell aligns cleanly with the table below.
  - Opening the `Priority` drawer now harvests React variant snapshots immediately so real reasoning pills appear right away; reorder buttons (`⋮⋮`, `↑`, `↓`) on Active/Priority table rows reveal on hover so they never overlap model names at rest.
- **Fixed Safety Refusal & Reward Hacking empty data (`--`):**
  - Updated `extractSafetyRefusalRate` to read `row.safety.rate` (and equal-weight `row.evals[*].safety.rate` fallback) matching the live `/agents/coding-agents` RSC schema.
  - Updated `extractRewardHackingRate` to unwrap nested `evals[*].rewardHacking.rate` objects on FrontierCode-AA 2.0.

## 2.21.0 — Upgraded Batch Active Models Picker UX

- **Batch Quick-Add Picker for `⚡ Active` (`Priority` drawer):**
  - Replaced the single dropdown picker with a live **multi-query search** (`comma = OR`, `space = AND`, e.g. `opus 5.6, opus 5.5, sonnet 5.6`) plus `All` / `Visible` / `Active` scope filters and a 1-click **Scan variants** button.
  - Each matching model displays clickable **reasoning/variant toggle pills** (`Medium`, `High`, `Xhigh`, etc.) — click multiple pills across multiple models rapidly without losing search text or scroll position.
  - Added a **Batch add** bar (`+ Add all`) to add every matching model with a chosen reasoning level (or all known variants) in one click, plus `⤒` (Move to #1) and drag edge auto-scrolling in the Active order list.

## 2.20.0 — Creator-Scoped Variant / Effort Filtering

- **Variant / Effort → Apply only to creators (`variants.onlyCreators`):**
  - Optionally restrict the Variant / Effort filter so it only applies to selected creators (e.g. `Google`, `Anthropic`, `OpenAI`), while models from all other creators pass through without being restricted by the Variant / Effort filter.
  - Supports searching & toggling creators inside **Filters → Variant / Effort**, quick `All creators` reset, filter chip & preset summaries, full config/preset roundtrip, and backward-compatible config hashes.

## 2.19.0 — Important Score Column Highlight & Smoother Field Reordering UX

- **Important Column Highlight (`★` without changing column order):**
  - Mark any Zakki score/metric column as **Important** via the `★` button in **Fields → Column order** or directly on the top-right corner of the column header in the table.
  - Highlighted columns receive a distinct warm amber background on their data cells (and subtle header accent) so key metrics stand out immediately without moving them out of order; persisted in `analysisPrefs.importantFields` with full config sync & snapshot support.
- **Fixed Scroll-Jump Bug & Upgraded Field Reordering UX:**
  - Fixed `#aa-zf-order-list` (and Active/Priority order lists) jumping back to `scrollTop = 0` after every reorder/toggle click, and paused background panel re-renders while dragging.
  - Upgraded the Fields order list with a taller scrollable container (`320px`), compact `#1`–`#N` position badges, 1-click **Move to top (`⤒`)**, smooth edge auto-scrolling while dragging, clearer drop indicators, instant local re-render with focus preservation, and a brief highlight on moved items.

## 2.18.0 — Active (Model + Reasoning), 1-Click Table Shortcuts & Direct Table Reordering

- **Active Models (`⚡ Active` — Model + Reasoning):**
  - Pin specific `(model, reasoning/variant)` combinations (e.g. `Claude 3.7 Sonnet (High)`) to a dedicated **Active** section placed **above Priority**.
  - **Non-destructive:** Active rows appear as cloned summary rows at the top of the table without removing or hiding the original models/variants below (click the model name to jump straight to its row below).
  - Supports **ON/OFF** toggle (in `View ▾`, the `Priority` drawer, and Command Palette), custom ordering, full config export/import, GitHub Gist sync, and Interactive HTML snapshot export.
- **1-Click Row Shortcuts on the Leaderboard Table:**
  - Hover any row in the leaderboard table to reveal compact inline **`⚡` (Active)** and **`★` (Priority)** shortcut buttons right inside the Model cell — works on parent rows, substituted variant rows, and expanded child reasoning rows.
- **Direct In-Table Reordering (No Config Drawer Needed):**
  - Drag and drop **Active** rows or **Priority** rows directly in the table (or use the inline `↑` / `↓` buttons on pinned rows) to reorder them immediately.
  - Drag and drop **Zakki column headers** directly in the table header to reorder columns on the fly.

## 2.17.0 — Reliability, safe exports & release checks

- **Storage and config import:** validate recognized schema/field types before writing, stage normalized settings, roll back storage on a failed import, and show storage failures rather than reporting success. Legacy v1/v2 and partial backups remain supported.
- **GitHub requests and updates:** bound requests with timeouts and cancellation, recognize rate limits and defer requests during cooldown, reject unexpected GitHub request destinations, and reuse ETags for update checks. Failed update installs close the temporary tab.
- **HTML and CSV exports:** sanitize copied markup and URL attributes, omit executable elements and unsafe attributes, apply snapshot Content Security Policy, and neutralize spreadsheet formula prefixes in CSV without changing signed numbers.
- **SPA and listener lifecycle:** share document-level handlers, detach old tables and pending activation work when navigating, and unregister GM listeners on actual page unload. Back/forward-cache pages retain their listeners.
- **Quality gates:** expanded regression tests, a Chromium fixture smoke test, correctness-focused ESLint, and release metadata/README consistency checks available locally.

Existing pairing code format, normal cloud sync behavior, update URLs, stored settings and main UI layout are retained. A new `GM_removeValueChangeListener` grant enables explicit listener cleanup.

## 2.16.2 / 2.16.0 — 1-Click Device Pairing & Streamlined Public-Repo Updates

- **1-Click Device Pairing (`Config → Cloud Config Sync`):**
  - Click **Copy Pairing Code** on your primary configured device to generate a compact `AA-PAIR-1:...` pairing string containing your Secret Gist/Repo sync settings.
  - On any additional device, paste the Pairing Code and click **Pair & Sync** (or press `Enter`) — automatically saves your sync connection, enables **2-way Auto-Sync**, and immediately pulls your latest remote configuration.
- **Cleaner Public-Repo Script Updates (`Config → Script updates`):**
  - With the repository public, native Tampermonkey updates (`@updateURL` / `@downloadURL`) work across all devices with zero tokens; the optional **Private repository token** field is now neatly tucked into a collapsible `<details>` section unless already configured.

## 2.15.0 — Compact Floating Dock, Views, Command Palette, Private-Repo Updates & Fixes

- **Compact Single-Row Floating Dock & Cleaner 5-Tab Drawer:**
  - Consolidated the bottom-right dock into one compact row: `Zakki · visible/total`, Filter split-button (`[switch | Filters]`), `View ▾` popover (Zakki columns, Hide native, Compact 1-word headers, Priority toggle, Expand/Collapse all, Manage columns/priority, Coding Agents refresh), `Analysis`, `🔍` Quick Search, `Export ▾`, and `Sync ▾`.
  - Trimmed the drawer tab bar to 5 roomy tabs (`Filters`, `Fields`, `Priority`, `Analysis`, `Config`); `Interactive HTML…` continues to open cleanly from `Export ▾`.
- **Views (`Filters → Views & Presets`):**
  - Save filters together with active Zakki columns, Hide Native, Compact headers, and custom sort under one name (optional *"Also save columns & sort (full View)"* checkbox).
  - Fully backward compatible with legacy filter-only presets and existing config backup hashes.
- **Quick Command Palette (`Alt+Shift+K` or `🔍` button):**
  - Search and jump to models (`Enter`), add/remove from Compare (`Shift+Enter`), pin/unpin Priority (`Alt+Enter`), switch Views/Presets, toggle any column, or trigger exports and actions — without overriding the site's native `Ctrl+K`.
- **Tabbed Analysis Drawer & Better Charts (`Analysis`):**
  - Split Analysis into 4 clean sub-tabs: **Pareto**, **Compare**, **History**, and **Formulas**.
  - **Pareto SVG:** nice linear/log ticks with scale padding, anti-overlap point labels, floating nearest-point tooltip, click-to-inspect card, consistent table-wide Creator colors, log-axis `> 0` guard, and one-click *Compare best-value*.
  - **Compare:** keyboard-navigable quick-add model autocomplete, wider Radar Chart SVG with dynamic label anchors (up to 30 characters), and *Best value* fill button.
- **Private-Repo In-Script Updates (`Config → Script updates` & `Sync ▾`):**
  - Supports a dedicated read-only fine-grained GitHub **Update token** (*Contents: Read-only*, stored locally and never exported/synced) for private repositories where `@updateURL` returns 404.
  - Checks every 6 hours and on tab visibility return, uses GitHub Contents API short-lived authenticated `download_url` to open Tampermonkey's install/update confirmation tab (with `.user.js` download fallback and popup-blocker recovery), and avoids re-rendering Config while typing.
- **Bug Fixes:**
  - Fixed **Restore History from Secret Gist** (`res.json?.files` and `res.json?.message` instead of `res.data` / `res.error`).
  - Fixed sort order, variant grouping, and HTML export when two leaderboard entries share the same name (distinct `group` vs `single` keys in `getReactOrderMap`).
  - Exported HTML snapshots now load SheetJS with `async` so they open immediately without waiting on CDN downloads.
  - Filtered zero-delta rows out of the History score-change table and guarded `getTable()` against internal helper tables.

## 2.14.0 — Creator Country Custom Field

- **Creator Country (`Fields → Custom Metrics → Creator Country`):**
  - Displays the country of each model's creator/organization (e.g., `United States`, `China`, `France`, `Canada`, `South Korea`, `United Arab Emirates`) resolved from Artificial Analysis's official creator metadata (`country` ISO 3166-1 alpha-2 code) on `/models` and representative `/models/<slug>` pages.
  - Supports alphabetical sorting (missing values always sort last), tooltip with creator name + ISO code, 24-hour local/GM caching, progressive loading, and full compatibility with XLSX, HTML Snapshot, Markdown, CSV, and JSON exports.

## 2.13.0 — Focused Improvements to Filters, Analysis & Export

- **Release Date Filter (`Filters → Release date`):**
  - Filter the existing `Release Date` column with quick presets (`Last 30d`, `Last 90d`, `Last 6m`, `Last 1y`, `2026+`, `Custom From–To`) plus `Include models with unknown release date`, synced with the active filter chips bar.
- **Interactive Pareto Scatterplot (`Analysis → Pareto frontier`):**
  - Added **Log X** / **Log Y** scale toggles, **Color by** (`Pareto`, `Creator`, `License`) with legend, live hover readout, **click-to-jump-and-highlight** row in the table, and **Shift+Click-to-compare**.
  - Also improved relative-value heatmap shading to respect lower-is-better fields (better values darker).
- **Compare Radar Chart & Copy Markdown (`Analysis → Compare models`):**
  - Added a multi-polygon SVG **Radar Chart** (up to 6 auto-normalized axes) above the side-by-side comparison table and a one-click **Copy MD** button.
- **Multi-Snapshot Historical Timeline & Secret Gist Backup (`Analysis → Historical Timeline & Diff`):**
  - Upgraded the single local baseline to a 20-snapshot timeline with custom labels, automatic legacy baseline migration, **NEW** / **Removed** model detection, quality/cost delta table, and **Gist ↑ / Gist ↓** backup & merge via `aa-leaderboard-history.json` in your existing Secret Gist.
- **Clipboard Exports (`Export ▾`):**
  - Added **Copy as Markdown table**, **Copy as CSV**, and **Copy as JSON** directly inside the existing dock `Export ▾` menu.

## 2.12.1 — Time per Task Seconds-to-Minutes Fix & Configurable Auto-Sync Timer

- **Bug fix (`Time per Task` 60× inflation):**
  - Artificial Analysis's React payload stores `intelligenceIndexTimePerTask` in **seconds** (e.g. `3032.75` s = `50.5` min) and divides by 60 in its cell renderer. Previously, the helper read the raw seconds value directly as minutes, inflating `Time per Task`, `Estimated Total Token Output` (60× too high), and `Cost per Task / Time per Task` (60× too low).
  - Added `normalizeTimePerTaskMinutes()` and DOM calibration in `resolveDomNumeric()` so raw seconds are accurately converted to minutes while never double-dividing already-converted minute values.
- **Configurable Auto-Sync debounce timer:**
  - Added a `Delay (s)` setting (`2`–`300` seconds, default `6` s) next to **Auto-Sync (2-way)** in `Config → Cloud Config Sync` so you can tune how quickly local edits are auto-pushed.

## 2.12.0 — Smart Secret Gist Auto-Sync, Guided Setup & Multi-Tab Live Sync

- **Secret Gist Sync (Recommended) + Guided In-App Setup:**
  - Added **Secret Gist** as the default sync provider so config sync never pollutes your main repository's git history.
  - Built a **2-step guided setup** directly inside `Config → Cloud Config Sync` with a one-click GitHub Token link (`https://github.com/settings/tokens/new?scopes=gist&description=AA%20Leaderboard%20Helper%20Sync` — scope `gist` pre-checked!) and a **Connect & Auto-Setup** button that automatically creates or discovers your Secret Gist.
  - Supports pasting a full Gist URL or Gist ID, plus a direct **Open Gist ↗** link once connected.
- **Smart 2-Way Auto-Sync & Conflict Safety:**
  - Uses deterministic canonical config hashing (ignoring volatile `exportedAt` timestamps) and `ETag` (`If-None-Match` / `304 Not Modified`) to eliminate blind overwrites, table flicker, and redundant commits.
  - Optional **Auto-Sync (2-way)** automatically pulls remote updates on page load and debounces auto-push (6s) after local edits.
  - Detects genuine simultaneous conflicts and presents a one-click resolution card: **Merge presets + Pull & Push**, **Use Remote (Pull)**, or **Keep Local (Push)**.
- **Sync UX & Reliability:**
  - Live status indicator dot on the dock `Sync ▾` button (green = synced, amber = unsynced local changes, red = conflict/error, indigo = syncing) plus **Smart Sync now** at the top of the `Sync ▾` menu.
  - Preserves unsaved form input drafts in `Config` across background table syncs, adds a **Test connection** button, fixes `importUserConfigObject()` to reset stale `analysisDraft`, and adds a `download_url` fallback for `checkScriptUpdateFromGitHub()` so update checks keep working even above GitHub's 1 MB Base64 limit.
  - Passive 24-hour script update check automatically surfaces the `vX.Y.Z` badge on `Sync ▾`.
- **Real-Time Multi-Tab Sync (`GM_addValueChangeListener`):**
  - Changes saved in another browser tab (or pulled in the background by Tampermonkey Cloud Sync) immediately propagate to open leaderboard tabs without reloading.

## 2.8.0 — Direct In-Page GitHub Sync (Config & Script Update)

- **Dock `Sync ▾` menu (direct on-page access):**
  - Added a `Sync ▾` popover menu right next to `Export ▾` with one-click actions: **Pull config from GitHub**, **Push config to GitHub**, **Check script update**, **Open / Install script from GitHub**, and **GitHub Sync settings…**.
  - Displays an update badge (`vX.Y.Z`) directly on the `Sync ▾` button whenever a newer userscript version is detected on GitHub.
- **`Config` tab GitHub Sync card & security:**
  - Configure repository (`owner/repo`, defaults to `ahmadfauzanm/z-tm`), branch (`main`), config JSON path, userscript path, Fine-grained GitHub PAT (`Contents: Read & Write`), and optional **Auto-pull config on page load**.
  - Uses `GM_xmlhttpRequest` (`@connect api.github.com`, `@connect raw.githubusercontent.com`) so requests bypass host page CSP cleanly, with UTF-8 Base64 encoding and a 10-second **Undo** toast on Pull.
  - **Token privacy:** GitHub PAT is stored strictly locally on the device and is **never** included in JSON config exports, GitHub pushes, or HTML snapshots.
- **Script auto-update headers & in-page update checker:**
  - Added `@updateURL` and `@downloadURL` headers pointing to `ahmadfauzanm/z-tm` for native Tampermonkey updates on public repos, plus an in-page **Check script update** & **Install / Download `.user.js`** flow that works for both public and private repos.

## 2.7.0 — Per-Model Include/Exclude, Preset Preview & Filter Chips Fix

- **Simultaneous per-model `Include` & `Exclude` rules:**
  - Each selected model in `Filters → Model names` now stores its own `mode` (`include` or `exclude`, falling back cleanly to `filterState.manual.includeMode` for legacy presets).
  - The `Add as: Include | Exclude` segmented control sets the rule for newly checked models without overwriting existing selections.
  - Clicking the rule badge (`INC·OR`, `INC·AND`, `EXC`) on any chip in the **Active rules** list toggles that individual model between `Include` and `Exclude` in one click.
  - Summary badges, Active Filter Rules summary, and Filter Chips bar display mixed counts cleanly (e.g. `2 INC · 1 EXC`).
- **Preset Summary / Preview & `Modified` indicator:**
  - `Filters → Presets` now displays a concise summary of the active saved preset (`Creators`, `Variants`, `License`, `Models`, `Params`, `Numeric`, `Special`) plus option tooltips and a **`Modified`** badge whenever filters diverge from the loaded preset.
- **Bug fix:**
  - Fixed `renderFilterChipsBar()` referencing `splitRules.otherRules` instead of `splitRules.otherNumericRules`, which previously threw and prevented the Filter Chips bar from rendering when filters were enabled.

## 2.6.1 — Export Index Version Info, Active Model Rules List & Menu Bug Fixes

- **Intelligence Index version in all exports:**
  - Automatically detects the active Artificial Analysis Intelligence Index version (e.g. `v5.1`) from the live page.
  - **XLSX export:** Adds an `Export Info` sheet containing Intelligence Index version, Coding Agent Index version, export mode, model status filter, exported row count, timestamp, active filters summary, and source URL, plus a toast showing the index version.
  - **Interactive HTML snapshot:** Displays the detected Intelligence Index version badge in the `HTML export` panel and in the exported snapshot banner, and persists it in `EXPORT_CONFIG.initialIndexVersion`.
  - **Config JSON:** Includes an informative `intelligenceIndexVersion` metadata field.
- **Dedicated Active Rules list in `Filters → Model names` & `Active filter rules` summary:**
  - Shows all selected models in a dedicated **Active rules** box above the search grid with explicit `INCLUDE • OR`, `INCLUDE • AND`, or `EXCLUDE` badges and one-click `×` removal per model.
  - Hides the inapplicable `Manual link (AND/OR)` toggle when `Mode = Exclude` and replaces it with an explicit `Always filters out` badge.
  - Added an **Active filter rules** summary card at the top of the `Filters` drawer and a selected-creator chip strip in `Filters → Creator`.
- **Bug fixes:**
  - Fixed `Filters → Numeric ranges` mixing `Total/Active Parameters` into its count/list and wiping out parameter rules when clicking **Clear all**; also clears `Min`/`Max` inputs after adding a rule and displays `AND`/`OR` combinator badges between numeric rules.
  - Fixed `formatParameterChipSummary()` mislabeling `custom:active-parameters` as `Params (Total)` instead of `Params (Active)`.

## 2.6.0 — Tampermonkey Cloud Sync (GM Storage)

- **GM Storage backend (`@grant GM_getValue`, `GM_setValue`, `GM_deleteValue`, `GM_listValues`, `unsafeWindow`):**
  - Persists all helper settings, presets, Zakki fields, priority models, and analysis preferences in Tampermonkey's `GM_setValue` storage so **Tampermonkey Script Sync** (Google Drive, Dropbox, OneDrive, WebDAV, or Browser Sync) automatically syncs both the script and its config across devices.
  - **Non-destructive auto-migration:** On first load after upgrading from v2.5.0, existing `localStorage` keys are automatically migrated to GM storage. If a key already exists in GM storage (e.g. synced from another device), GM storage always wins.
  - **Seamless fallback:** Exported standalone HTML snapshots and environments without GM APIs continue using `localStorage` automatically.
  - **Cross-browser sandbox safety:** Added `unwrapDomNode()` (`wrappedJSObject`) for React fiber inspection so `@grant` sandbox works cleanly on both Chromium and Firefox.
- **Config tab Cloud Sync card:**
  - Displays live storage backend status (`Cloud Sync Ready` / `GM Storage`), synced key count, a one-click **Reload from GM Storage** button (with Undo toast), and a collapsible 3-step guide to enable Tampermonkey Script Sync.

## 2.5.0 — Intelligence Index v5.1, Persistent Variant, Status Awareness & Agent Safety Metrics

- **Canonical `Persistent` variant & compound variant normalization:**
  - Added `Persistent` (e.g. `GPT-6.3 Astra (Persistent)`) to `BASE_VARIANT_ORDER` and `CANONICAL_VARIANT_MAP`.
  - Improved `getVariantCategories()` to normalize compound variant suffixes (`Full Max`, `Quasar 1.2 358B Max, Based on GLM-5.3`, `HyperNova 60B 2605 High, Based on gpt-oss-120b`, `Daybreak Blue, max`, `Default Fallback`) while keeping `Xhigh`/`High` and `Non-reasoning`/`Reasoning` strictly isolated.
- **Intelligence Index v5.1 & 57-column support:**
  - Expanded `PERCENT_METRIC_COLS`, `INT_INDEX_COLS`, `HEADER_PREFIX_TO_COL_ID`, and versioned Omniscience percent detection to cover the 44 Intelligence columns (including `AA-Briefcase v1.1`, `AutomationBench-AA`, `Terminal-Bench-Science 0.1`, `FrontierPhysics`, `HLE-Diamond`, `GDP.pdf v1.1`, `AA-AnalystAgent`, `Harvey LAB-AA v1.1`, `VIALS-AA`, `ATLAS-Finance-AA`, `GDPval-AA v2.1`, `AA-3D v2`, `ITBench-AA`, `APEX-Agents-AA`, etc.).
  - Added a one-click **II v5.1** preset button (with Undo toast) and native **group filter pills** (`All`, `Intelligence`, `Price`, `Speed`, `Latency`, `Features`, `Other`) in the `Fields` tab.
- **`Status: Current` (`?status=all`) awareness & URL auto-resync:**
  - Displays a live `Status: Current` / `Status: All` badge in the Filters panel and warns when saved Manual Include, Special Case, or Priority models are hidden by `Status: Current`, with a one-click **Show all (`?status=all`)** button.
  - Detects URL query changes (`popstate` and Next.js router transitions) to automatically invalidate stale caches and re-sync the table.
- **Coding Agents `Reward Hacking` & `Safety Refusal` metrics:**
  - Extracts optional `Reward Hacking` and `Safety Refusal` rates from `/agents/coding-agents` RSC payloads (supporting both per-row fields and dedicated RSC tables), exposes them as optional Zakki custom fields (`custom:reward-hacking`, `custom:safety-refusal`), enriches `Coding Agent Index` tooltips, persists them in HTML snapshots, and marks them lower-is-better in aggregation and side-by-side comparisons (while keeping `non-hallucination` higher-is-better).
- **Trillion-scale parameters & quick size buckets:**
  - Formats parameter counts `>= 1000 B` cleanly as `T` (e.g. `2.8 T` with exact `2,800 B` in tooltip while keeping canonical billions in numeric/XLSX export).
  - Added one-click **Total size** quick buckets (`Tiny <4B`, `Small 4–40B`, `Medium 40–150B`, `Large >150B`, `1T+`) in `Filters → Model parameters`.

## 2.4.1 — Analysis, Filter Chips, Keyboard & Toast Polish

- **Analysis panel state & comparison upgrades:**
  - Unsaved Analysis preference edits (`analysisDraft`) are now preserved across panel re-renders (e.g. toggling Compare checkboxes, saving a baseline, or background table syncs) instead of being silently reset while the `Unsaved changes` badge remains visible.
  - Column width field selection persists across re-renders.
  - Filtered-out models in `comparisonKeys` no longer lock out the 8-variant comparison cap; the badge displays visible selections (`X / 8 selected`) and notes any hidden selections.
  - Pareto scatterplot draws frontier points above non-frontier points, adds a one-click **Compare Pareto** button (selects up to 8 nondominated variants), and the side-by-side comparison table highlights the best value per metric row (highest for scores/speed, lowest for cost/time).
- **Enhanced Filter Chips bar:**
  - Splits Parameter filters (`Params (Total): 7–70B` / `Params: N rules`) and Numeric filters (`Numeric: N`) into separate chips with independent clear + Undo actions.
  - Displays an active **Preset** badge and an active **Custom Sort** chip (including multi-key count) with a one-click `×` reset back to native order.
  - Clicking a filter chip label opens the Filters drawer directly to that section and expands it; focus inside the chips bar is preserved across re-renders.
- **Keyboard, Accessibility & Safety:**
  - WAI-ARIA keyboard navigation in the Export popover menu (`ArrowDown`/`ArrowUp`/`Home`/`End`, `Tab` to close, `ArrowDown`/`ArrowUp` on the Export button to open and focus first item, and reposition on window resize).
  - Additional shortcuts: `Alt+Shift+P` (Priority) and `Alt+Shift+Z` (Zakki Fields) alongside `Alt+Shift+A`, `Alt+Shift+F`, and `Alt+Shift+E`.
  - Pressing `Enter` in the preset name input saves the preset immediately.
  - Toast auto-dismiss timers pause on hover/focus (so Undo actions don't vanish under the cursor) and stack size is capped at 4.
  - Config import now shows a 10-second **Undo** toast to restore the previous configuration.
  - Drawer sets `aria-hidden="true"` when auto-hidden on table unmount.

## 2.4.0 — UI/UX redesign (Light-only)

- **Light-only design system:** Scoped `--zk-*` design tokens with high-contrast white/slate surfaces and indigo accents (`#4f46e5`). Removed dark-mode helper overrides so the helper UI stays light and comfortable for the eyes even if the host site is in dark mode. Exported HTML snapshots strip `dark` classes and use a light banner.
- **Compact dock & Export menu:** Bottom-right dock with switch toggles (`Filter`, `Priority`, `Zakki columns`, `Hide native`), live row count badge, persistent collapse state, dedicated busy status pill (`#aa-helper-status`), and an `Export ▾` popover menu (`Excel — current view`, `Excel — all matching variants`, `Interactive HTML…`, `Config backup / restore…`).
- **Tabbed side drawer:** Single slide-over drawer (`Filters`, `Fields`, `Priority`, `Analysis`, `HTML export`, `Config`) with `ArrowLeft`/`ArrowRight`/`Home`/`End` tab navigation, `Escape` hierarchy (closes export menu first, then drawer), focus restoration on close, and `withPreservedFocus` across re-renders.
- **Redesigned panels:** Collapsible `<details>` filter sections with segmented `AND`/`OR` and `Include`/`Exclude` controls; searchable 8-max checkbox picker replacing the Ctrl-click `<select multiple>` in Analysis; light-mode Pareto SVG chart with gridlines, frontier polyline, and axis titles; and live `Unsaved changes` indicator.
- **Undo toasts:** Destructive actions (Reset all filters, chip clears, manual/special/numeric clears, delete preset, reset Zakki fields, clear priority, clear baseline) show an Undo toast to restore the previous state.
- **Bug fixes (B1–B8):**
  - **B1:** `Reset filters` button on the chips bar now appears whenever at least 1 filter chip is active (previously required `> 1`).
  - **B2:** Busy progress text renders in `#aa-helper-status` instead of overwriting the `Expand all` button label.
  - **B3:** Clearing the License chip now resets `filterState.license.combinator` instead of an unused `link` property.
  - **B4:** Input focus and caret position are preserved across panel re-renders (`withPreservedFocus`), and `#aa-an-compare-search` filters in-place without detaching.
  - **B5:** `Specific agent` dropdown in Analysis is disabled unless `Agent aggregation` is `specific` and updates immediately on change.
  - **B6:** Standardized all UI copy, tooltips, and toast/error messages to English.
  - **B7:** Removed legacy bottom-offset panel positioning in favor of the full-height drawer, and added scoped `[hidden]` CSS rules so hidden badges/status pills never render.
  - **B8:** Initialized inactive-by-default filter section open states to `null` so active sections auto-open on initial render while respecting user toggles, and removed stale `#aa-panel-close` handlers.

## 2.3.1 — License and manual selection

- Filters → License: All, Open (open weights), Proprietary (non-open), or Unknown. License Link AND restricts the positive filter result; OR adds matching licenses to the Creator/Variant/Manual Include result. Manual Exclude and numeric ranges remain constraints; Special Cases retain always-show behavior (subject to numeric rules).
- Manual Model Name now lists the complete discovered model catalog with checkboxes, searchable by name, a selected-only view, Select All Results, Unselect All Results, and Clear All. Checkboxes use exact model names. Saved legacy names/keywords remain available; optional custom keywords can still be entered by pressing Enter. Selections and License settings persist in presets, config exports and HTML snapshots.
- License classification uses `isOpenWeights` and distinguishes unknown values from proprietary models. Open weights does not necessarily mean an OSI-approved open-source license.

## Important changes

- Shared priority comparator fixes the unpinned-row `Infinity - Infinity` bug. Missing numeric values sort last. Shift-click a Zakki header to add/cycle a secondary sort key; ordinary click resets the extra keys.
- Agent benchmark fetches are progressive, bounded by a timeout, validated against synthetic RSC fixtures, and expose ready/partial/error/stale states. Click the Agent status button to refresh. Exact variant matching is preferred; missing/ambiguous benchmark values should not be substituted with an unrelated variant.
- Native field scaling uses known percentage fields and observed DOM evidence rather than assuming every numeric field is a fraction. Duration parsers are column-aware, and exports preserve raw precision when available. Unknown collapsed representatives do not inherit unrelated scores.
- Numeric filters are AND constraints with explicit missing-value handling. Manual Include OR now follows the documented union of active facets and manual matches. Special cases do not bypass numeric constraints.
- Sync requests have completion promises and are serialized against busy export operations. Dataset cache invalidation, target table scoping, listener cleanup and no-op sorting reduce redundant work. These are incremental improvements, not a replacement of React-managed DOM.
- XLSX: Export View preserves the current expanded/collapsed presentation; Export All expands matching variants and attempts to restore the original expansion state. Native and custom numeric values use typed cells when available.
- HTML: sharing options control all model groups versus matching groups, and whether personal configuration is included. Exported/copied markup is sanitized. Offline mode embeds the pinned SheetJS library and accessible styles and blocks automatic external requests. Creating an offline snapshot needs internet access to SheetJS; external logos and fonts may be omitted. This is functional offline mode, not a pixel-perfect replica.
- Analysis: configurable FrontierCode / Terminal-Bench weighting (default 50/50), agent aggregation (best, mean/median of per-agent best, specific agent), Coding Agent Count, a safe binary formula builder, column widths, relative numeric heatmap, Pareto scatterplot, compare up to eight visible variants, and an explicitly saved local historical baseline. Enable optional fields in Zakki Fields. The token output metric is labeled an estimate and cost/min is a spending rate, not a general efficiency metric.
- Keyboard shortcuts: Alt+Shift+A (Analysis), Alt+Shift+F (Filters), Alt+Shift+E (Expand/Collapse). Shift-click Zakki headers for multi-key sorting.

## Regression tests

Node.js 22+ (core regression tests have no npm dependencies):

```sh
node --check "Artificial Analysis/aa-leaderboard-helper.user.js"
node "Artificial Analysis/tests/check-release.cjs"
node "Artificial Analysis/tests/browser-check.cjs"   # needs Chrome or Edge, no packages
node --test "Artificial Analysis/tests/aa-leaderboard-helper.test.cjs"
npx --yes --package eslint@9.39.1 eslint --config "Artificial Analysis/eslint.config.mjs" "Artificial Analysis/aa-leaderboard-helper.user.js"
```

The Node harness instruments private functions in memory without modifying the production source. Fixtures and mocked GitHub responses are synthetic, not live API captures.

The Chromium smoke test exercises the userscript on a synthetic leaderboard with mocked GM APIs, sanitization, SPA remounting, keyboard actions, and page lifecycle cleanup. It does not contact GitHub or Artificial Analysis.

```sh
python -m pip install playwright==1.62.0
python -m playwright install chromium
python "Artificial Analysis/tests/browser-smoke.py"
```

Set `CHROMIUM_PATH` to use an existing Chromium executable. These automated checks complement, rather than replace, real Tampermonkey acceptance testing.

## Browser acceptance checklist (required before merging)

- [ ] Install the branch userscript in a separate Tampermonkey profile; confirm it mounts only on the intended leaderboard and no console errors appear.
- [ ] Verify native and custom sorting ascending/descending, no priorities, multiple priorities, Shift-click, missing values, expand/collapse, and filtered-out variants.
- [ ] Compare sampled CAI, FrontierCode, Terminal-Bench and SWE-Atlas values against the real upstream rows, including named variants, missing variants, dynamic native columns and currency/time units.
- [ ] Exercise network throttling, failed/empty/partial agent responses, refresh, rapid clicks, SPA navigation, table replacement and export during pending sync.
- [ ] Verify numeric range filters, OR/AND, High vs Xhigh, Reasoning vs Non-reasoning, presets, duplicate-field config and import/export of legacy preferences.
- [ ] Exercise analysis controls, formula, heatmap, comparison and baseline; verify default weighting is unchanged.
- [ ] Export View and Export All XLSX, inspect raw numeric values and URLs in Excel, and compare row counts against the intended mode.
- [ ] Export HTML in full, filtered, privacy and offline modes. Open offline HTML with network disabled; verify XLSX export and interactive sorting/filtering/expand/collapse.
- [ ] Collapse native columns, change model expansion, then reopen columns in HTML snapshots. Verify detached cells and rowspans remain aligned.
- [ ] Verify narrow viewport, light theme renders correctly even when the site is in dark mode, keyboard access, and performance on a large table.

## Remaining architectural work / known limitations

The current branch intentionally retains the one-file runtime and the existing native table integration to avoid breaking self-serialization of interactive HTML snapshots. Stable upstream model/variant ID migration, a completely userscript-owned table renderer, full dependency-based dirty flags, a modular source/build pipeline, and browser automation with captured real fixtures are not complete. DOM row/column spans, upstream React internals, and model display-name collisions still need browser verification. The constrained formula supports two operands and four arithmetic operators, not arbitrary expressions. Historical comparison stores a single manually captured baseline, not a continuous history. Offline mode prioritizes functionality and privacy over exact appearance. No live website integration or performance profiling is claimed.

The branch should be reviewed and browser-tested before replacing the production `main` script.
