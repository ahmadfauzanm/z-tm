// ==UserScript==
// @name         Artificial Analysis Leaderboard Helper
// @namespace    https://artificialanalysis.ai/
// @version      2.25.1
// @description  Compact floating dock + tabbed side drawer for Artificial Analysis Models Leaderboard: Configurable "Zakki" column group (Coding Agent Index, Reward Hacking & Safety Refusals, Frontier + Terminal Index, SWE-Atlas-QnA-AA, Total & Active Parameters, Release Date, Creator Country, II v5.1 preset), Compact 1-word-per-line headers, Hide Native toggle, Views (Presets saving filters + columns + sort), Quick Command Palette (Alt+Shift+K), Interactive Pareto & Compare Radar with tabbed Analysis drawer, Multi-Snapshot History Timeline & Gist Backup, Active (model + reasoning) & Priority Models with 1-click table shortcuts and direct in-table reordering, 1-Click Device Pairing & Smart Secret Gist Auto-Sync, and XLSX/HTML/Markdown/CSV/JSON Export.
// @author       Antigravity
// @match        https://artificialanalysis.ai/*
// @updateURL    https://raw.githubusercontent.com/ahmadfauzanm/z-tm/main/Artificial%20Analysis/aa-leaderboard-helper.user.js
// @downloadURL  https://raw.githubusercontent.com/ahmadfauzanm/z-tm/main/Artificial%20Analysis/aa-leaderboard-helper.user.js
// @require      https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      api.github.com
// @connect      raw.githubusercontent.com
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    function runLeaderboardHelper(RUNTIME_CONFIG) {
        const SCRIPT_VERSION = '2.25.1';
        const cfg = RUNTIME_CONFIG || {};
        const IS_EXPORTED_SNAPSHOT = Boolean(cfg.isExportedSnapshot);
        const SNAP_PREFIX = IS_EXPORTED_SNAPSHOT ? `aa_snap_${cfg.snapshotId || 'default'}_` : 'aa_helper_v2_';

        const KEYS = {
            showZakki: `${SNAP_PREFIX}show_zakki`,
            hideNative: `${SNAP_PREFIX}hide_native`,
            compactHeaders: `${SNAP_PREFIX}compact_headers`,
            zakkiFields: `${SNAP_PREFIX}zakki_fields`,
            filterState: `${SNAP_PREFIX}filter_state`,
            filterPresets: `${SNAP_PREFIX}filter_presets`,
            activePreset: `${SNAP_PREFIX}active_preset`,
            priorityModels: `${SNAP_PREFIX}priority_models`,
            activeModels: `${SNAP_PREFIX}active_models`,
            filterEnabled: `${SNAP_PREFIX}filter_enabled`,
            priorityEnabled: `${SNAP_PREFIX}priority_enabled`,
            activeEnabled: `${SNAP_PREFIX}active_enabled`,
            analysisPrefs: `${SNAP_PREFIX}analysis_prefs`,
            analysisBaseline: `${SNAP_PREFIX}analysis_baseline`,
            historySnapshots: `${SNAP_PREFIX}history_snapshots`,
            dockCollapsed: `${SNAP_PREFIX}dock_collapsed`,
            githubSync: `${SNAP_PREFIX}github_sync`,
            viewExtras: `${SNAP_PREFIX}view_extras`,
        };

        const ATTRS = {
            zakkiSuper: 'data-aa-zakki-super',
            zakkiCol: 'data-aa-zakki-col',
            sortVal: 'data-aa-sort-val',
            origIdx: 'data-aa-orig-idx',
            subRow: 'data-aa-sub-row',
            subVariant: 'data-aa-sub-variant',
            snapCollapsed: 'data-aa-snap-collapsed',
            origColIdx: 'data-aa-orig-col-idx',
            priorityRow: 'data-aa-priority',
            activeRow: 'data-aa-active-row',
            activeModel: 'data-aa-active-model',
            activeVariant: 'data-aa-active-variant',
            rowActions: 'data-aa-row-actions',
        };

        // ---------------------------------------------------------------------
        // Storage Helpers (Tampermonkey GM Storage for Cloud Sync + localStorage fallback)
        // ---------------------------------------------------------------------

        const HAS_GM_STORAGE =
            !IS_EXPORTED_SNAPSHOT &&
            typeof GM_getValue === 'function' &&
            typeof GM_setValue === 'function';

        let gmMigratedCount = 0;

        function migrateLocalStorageToGm() {
            if (!HAS_GM_STORAGE) return 0;
            let migrated = 0;
            for (const key of Object.values(KEYS)) {
                try {
                    const existing = GM_getValue(key, null);
                    if (existing !== null && existing !== undefined) continue;
                    const localVal = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
                    if (localVal !== null) {
                        GM_setValue(key, String(localVal));
                        migrated += 1;
                    }
                } catch {
                    // ignore storage access errors
                }
            }
            return migrated;
        }

        if (HAS_GM_STORAGE) {
            gmMigratedCount = migrateLocalStorageToGm();
        }

        function readStorageValue(key) {
            const value = HAS_GM_STORAGE ? GM_getValue(key, null) : localStorage.getItem(key);
            return value === null || value === undefined ? null : String(value);
        }

        function writeStorageValue(key, value) {
            if (HAS_GM_STORAGE) {
                if (value !== null) GM_setValue(key, String(value));
                else if (typeof GM_deleteValue === 'function') GM_deleteValue(key);
                else GM_setValue(key, null);
            } else if (value === null) {
                localStorage.removeItem(key);
            } else {
                localStorage.setItem(key, String(value));
            }
        }

        let lastStorageWarningAt = 0;

        function reportStorageFailure() {
            // Do not include exception details or values: they can contain credentials.
            if (Date.now() - lastStorageWarningAt < 5000) return;
            lastStorageWarningAt = Date.now();
            console.warn('[AA Helper] Storage operation failed.');
            showToast('Could not save settings. Check browser storage and retry.', 'warning', 7000);
        }

        function safeGetStorage(key) {
            try {
                return readStorageValue(key);
            } catch {
                return null;
            }
        }

        const SYNCED_CONFIG_STORAGE_KEYS = new Set([
            KEYS.showZakki,
            KEYS.hideNative,
            KEYS.compactHeaders,
            KEYS.zakkiFields,
            KEYS.filterState,
            KEYS.filterPresets,
            KEYS.activePreset,
            KEYS.priorityModels,
            KEYS.activeModels,
            KEYS.filterEnabled,
            KEYS.priorityEnabled,
            KEYS.activeEnabled,
            KEYS.analysisPrefs,
            KEYS.viewExtras,
        ]);

        let isApplyingRemoteConfig = false;
        let onLocalConfigChangedCallback = null;

        function notifyConfigWritten(key) {
            if (!isApplyingRemoteConfig && SYNCED_CONFIG_STORAGE_KEYS.has(key) && typeof onLocalConfigChangedCallback === 'function') {
                onLocalConfigChangedCallback(key);
            }
        }

        function safeSetStorage(key, val) {
            try {
                writeStorageValue(key, String(val));
            } catch {
                reportStorageFailure();
                return false;
            }
            notifyConfigWritten(key);
            return true;
        }

        function safeRemoveStorage(key) {
            try {
                writeStorageValue(key, null);
                // Remove the legacy copy too, so it cannot be migrated back.
                if (HAS_GM_STORAGE && typeof localStorage !== 'undefined') localStorage.removeItem(key);
            } catch {
                reportStorageFailure();
                return false;
            }
            notifyConfigWritten(key);
            return true;
        }

        function commitConfigStorage(writes) {
            // Validate/serialize before calling this function. Capture the exact persisted
            // values first; restore them on failure, including keys that did not exist.
            const previous = new Map();
            const attempted = [];
            try {
                for (const key of writes.keys()) previous.set(key, readStorageValue(key));
                for (const [key, value] of writes) {
                    if (previous.get(key) === value) continue;
                    attempted.push(key);
                    writeStorageValue(key, value);
                }
            } catch {
                let rollbackFailed = false;
                for (const key of attempted.reverse()) {
                    try { writeStorageValue(key, previous.get(key)); }
                    catch { rollbackFailed = true; }
                }
                reportStorageFailure();
                throw new Error(rollbackFailed
                    ? 'Config import failed and storage rollback was incomplete. Restore a known-good backup before syncing.'
                    : 'Config import failed: storage could not be saved. Previous stored settings were preserved.');
            }
            return attempted.length > 0;
        }

        function getStorageSyncInfo() {
            const keyList = Object.values(KEYS);
            let storedCount = 0;
            for (const key of keyList) {
                if (safeGetStorage(key) !== null) storedCount += 1;
            }
            return {
                backend: HAS_GM_STORAGE ? 'gm' : 'localStorage',
                cloudSyncReady: HAS_GM_STORAGE,
                migratedCount: gmMigratedCount,
                storedCount,
                totalKeys: keyList.length,
            };
        }

        function unwrapDomNode(el) {
            return (el && el.wrappedJSObject) || el;
        }

        function cleanText(str) {
            return (str || '').replace(/\s+/g, ' ').trim();
        }

        function escapeHtml(str) {
            return String(str ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        // ---------------------------------------------------------------------
        // Field Catalog (Custom Fields + Native Website Fields)
        // ---------------------------------------------------------------------

        const CUSTOM_FIELDS = [
            {
                id: 'custom:aa-cai',
                kind: 'custom',
                label: 'Coding Agent Index',
                subLabel: '',
                tooltip: 'Coding Agent Index from /agents/coding-agents (highest score across tested agents; equal weight: FrontierCode-AA 2.0, Terminal-Bench 4.1, SWE-Atlas-QnA-AA)',
                minWidth: '145px',
                bold: true,
            },
            {
                id: 'custom:cai',
                kind: 'custom',
                label: 'Frontier + Terminal Index',
                subLabel: '',
                tooltip: 'Frontier + Terminal Index: 50% FrontierCode-AA 2.0 + 50% Terminal-Bench 4.1 (mengikuti Coding Agent Index tanpa SWE-Atlas-QnA-AA)',
                minWidth: '155px',
                bold: true,
            },
            {
                id: 'custom:swe-atlas',
                kind: 'custom',
                label: 'SWE-Atlas-QnA-AA',
                subLabel: '',
                tooltip: 'SWE-Atlas-QnA-AA from Coding Agents leaderboard (highest score across tested agents)',
                minWidth: '145px',
                bold: false,
            },
            {
                id: 'custom:cai-per-cost',
                kind: 'custom',
                label: 'Frontier + Terminal Index / Cost per Task',
                subLabel: '',
                tooltip: 'Cost-efficiency proxy: Frontier + Terminal Index divided by AA Intelligence Index Cost per Task (USD), not agent benchmark execution cost',
                minWidth: '175px',
                bold: false,
            },
            {
                id: 'custom:cost-per-time',
                kind: 'custom',
                label: 'Cost per Task / Time per Task',
                subLabel: '',
                tooltip: 'Spending rate: Cost per Task (USD) divided by Time per Task (Minutes); not overall efficiency',
                minWidth: '145px',
                bold: false,
            },
            {
                id: 'custom:avg-tok-min',
                kind: 'custom',
                label: 'Average',
                subLabel: 'tok/min',
                tooltip: 'Average output speed (tokens/minute = tok/s × 60)',
                minWidth: '115px',
                bold: false,
            },
            {
                id: 'custom:total-tok-out',
                kind: 'custom',
                label: 'Estimated Total Token Output',
                subLabel: 'tokens',
                tooltip: 'Estimated output tokens (Time per Task × Average tok/s × 60); assumes continuous generation and may combine different workloads',
                minWidth: '135px',
                bold: false,
            },
        ];

        const PARAMETER_FIELDS = new Set(['custom:total-parameters', 'custom:active-parameters']);
        CUSTOM_FIELDS.push(
            { id: 'custom:total-parameters', kind: 'custom', label: 'Total Parameters', subLabel: 'B', tooltip: 'Total model parameters in billions (B); sourced from AA /models/open-source, leaderboard metadata, and model pages. Unknown is not zero.', minWidth: '135px', bold: false },
            { id: 'custom:active-parameters', kind: 'custom', label: 'Active Parameters', subLabel: 'B', tooltip: 'Parameters active per token in billions (B); sourced from AA /models/open-source and model specifications. For open-weights dense models without a separate active count, active equals total.', minWidth: '135px', bold: false },
            { id: 'custom:agent-count', kind: 'custom', label: 'Coding Agent Count', subLabel: '', tooltip: 'Number of distinct agents with a Coding Agent Index score', minWidth: '125px', bold: false },
            { id: 'custom:reward-hacking', kind: 'custom', label: 'Reward Hacking', subLabel: '%', tooltip: 'Reward hacking rate on FrontierCode-AA 2.0 from /agents/coding-agents (lower is better)', minWidth: '130px', bold: false },
            { id: 'custom:safety-refusal', kind: 'custom', label: 'Safety Refusal', subLabel: '%', tooltip: 'Safety refusal / fallback rate from /agents/coding-agents (lower is better)', minWidth: '130px', bold: false },
            { id: 'custom:release-date', kind: 'custom', label: 'Release Date', subLabel: '', tooltip: 'Model release date from Artificial Analysis /models catalog (DD MMM YYYY; sortable chronologically)', minWidth: '115px', bold: false },
            { id: 'custom:creator-country', kind: 'custom', label: 'Creator Country', subLabel: '', tooltip: 'Country of the model creator/organization from Artificial Analysis /models catalog (ISO country name; sortable alphabetically)', minWidth: '125px', bold: false },
            { id: 'custom:formula', kind: 'custom', label: 'Custom Formula', subLabel: '', tooltip: 'User-configured binary numeric formula (Analysis panel)', minWidth: '135px', bold: false }
        );

        const COMPACT_FIELD_MIN_WIDTHS = {
            'custom:aa-cai': '62px',
            'custom:cai': '64px',
            'custom:swe-atlas': '64px',
            'custom:cai-per-cost': '64px',
            'custom:cost-per-time': '62px',
            'custom:avg-tok-min': '66px',
            'custom:total-tok-out': '70px',
            'custom:total-parameters': '68px',
            'custom:active-parameters': '68px',
            'custom:agent-count': '60px',
            'custom:reward-hacking': '64px',
            'custom:safety-refusal': '66px',
            'custom:release-date': '88px',
            'custom:creator-country': '96px',
            'custom:formula': '68px',
            'native:intelligenceIndex': '60px',
            'native:frontiercode-2-0': '60px',
            'native:terminalbench-4-0': '60px',
            'native:terminalbench-4-1': '60px',
            'native:intelligenceIndexCostPerTask': '64px',
            'native:price1mInputTokens': '64px',
            'native:price1mOutputTokens': '66px',
            'native:cacheHitPrice': '62px',
            'native:cacheWritePrice': '62px',
            'native:timePerTask': '62px',
            'native:outputSpeed': '64px',
            'native:timeToFirstAnswerToken': '64px',
            'native:timeToFirstToken': '62px',
            'native:contextWindowTokens': '68px',
            'native:isOpenWeights': '62px',
            'native:actions': '68px',
        };

        function getCompactHeaderLabel(fieldMeta) {
            if (!fieldMeta) return '';
            return fieldMeta.label || '';
        }

        function splitHeaderWords(text) {
            const raw = cleanText(text);
            if (!raw) return [];
            const out = [];
            for (const token of raw.split(/\s+/)) {
                if (!token) continue;
                if (token.length > 12 && token.includes('-')) {
                    const parts = token.split('-').filter(Boolean);
                    parts.forEach((p, idx) => {
                        out.push(idx < parts.length - 1 ? `${p}-` : p);
                    });
                } else {
                    out.push(token);
                }
            }
            return out;
        }

        function isFieldOneWordHeader(fieldId) {
            if (fieldId && typeof analysisPrefs !== 'undefined' && analysisPrefs && analysisPrefs.oneWordHeaders && Object.prototype.hasOwnProperty.call(analysisPrefs.oneWordHeaders, fieldId)) {
                return Boolean(analysisPrefs.oneWordHeaders[fieldId]);
            }
            return Boolean(compactHeaders);
        }

        function getEffectiveFieldMinWidth(fieldMeta, isCompact = isFieldOneWordHeader(fieldMeta?.id)) {
            if (!fieldMeta) return '120px';
            const override = analysisPrefs.widths[fieldMeta.id];
            if (override) return override + 'px';
            if (isCompact) return COMPACT_FIELD_MIN_WIDTHS[fieldMeta.id] || '72px';
            return fieldMeta.minWidth || '120px';
        }

        function renderZakkiHeaderLabelHtml(fieldMeta, isCompact = isFieldOneWordHeader(fieldMeta?.id)) {
            const rawSub = fieldMeta.subLabel ? cleanText(fieldMeta.subLabel) : '';
            const formattedSub = rawSub
                ? /^\(.*\)$/.test(rawSub)
                    ? rawSub
                    : `(${rawSub})`
                : '';
            const showSub =
                formattedSub &&
                !fieldMeta.label.toLowerCase().includes(rawSub.toLowerCase());
            if (isCompact) {
                const fullLabel = getCompactHeaderLabel(fieldMeta);
                const words = splitHeaderWords(fullLabel);
                if (showSub) words.push(formattedSub);
                const labelHtml = words
                    .map((w) => `<span class="zk-th-word">${escapeHtml(w)}</span>`)
                    .join('');
                return `<span class="zk-th-label zk-th-label--compact">${labelHtml}</span>`;
            }
            const displayLabel = showSub ? `${fieldMeta.label} ${formattedSub}` : fieldMeta.label;
            return `<span class="zk-th-label flex flex-col gap-0.5 min-w-0 text-[11px] leading-tight">
                    <span style="text-wrap:balance">${escapeHtml(displayLabel)}</span>
                </span>`;
        }

        const NATIVE_GROUP_FALLBACK_ORDER = ['Intelligence', 'Price', 'Speed', 'Latency', 'Features', 'Other'];
        const discoveredNativeGroupOrder = [...NATIVE_GROUP_FALLBACK_ORDER];

        const BASE_NATIVE_FIELDS = [
            { colId: 'intelligenceIndex', group: 'Intelligence', label: 'AA Intelligence Index', minWidth: '150px' },
            { colId: 'frontiercode-2-0', group: 'Intelligence', label: 'FrontierCode-AA 2.0', minWidth: '135px' },
            { colId: 'terminalbench-4-0', group: 'Intelligence', label: 'Terminal-Bench 4.0', minWidth: '135px' },
            { colId: 'terminalbench-4-1', group: 'Intelligence', label: 'Terminal-Bench 4.1', minWidth: '135px' },
            { colId: 'intelligenceIndexCostPerTask', group: 'Price', label: 'Cost per Task (USD)', minWidth: '125px' },
            { colId: 'price1mInputTokens', group: 'Price', label: 'Input Price ($/1M)', minWidth: '120px' },
            { colId: 'price1mOutputTokens', group: 'Price', label: 'Output Price ($/1M)', minWidth: '120px' },
            { colId: 'cacheHitPrice', group: 'Price', label: 'Cache Hit Price', minWidth: '115px' },
            { colId: 'cacheWritePrice', group: 'Price', label: 'Cache Write Price', minWidth: '115px' },
            { colId: 'timePerTask', aliasId: 'intelligenceIndexTimePerTask', group: 'Speed', label: 'Time per Task (Min)', minWidth: '125px' },
            { colId: 'outputSpeed', group: 'Speed', label: 'Average (tok/s)', minWidth: '115px' },
            { colId: 'timeToFirstAnswerToken', group: 'Latency', label: 'First Answer Token (s)', minWidth: '125px' },
            { colId: 'timeToFirstToken', group: 'Latency', label: 'First Token (s)', minWidth: '115px' },
            { colId: 'contextWindowTokens', group: 'Features', label: 'Context Window', minWidth: '115px' },
            { colId: 'isOpenWeights', group: 'Features', label: 'License', minWidth: '105px' },
            { colId: 'actions', group: 'Other', label: 'Further Analysis', minWidth: '150px' },
        ];

        function normalizeNativeGroupName(rawGroup, colId = '') {
            const cleaned = cleanText(rawGroup);
            if (!cleaned) {
                if (colId === 'actions') return 'Other';
                return '';
            }
            const lower = cleaned.toLowerCase();
            if (lower === 'intelligence') return 'Intelligence';
            if (lower === 'price' || lower === 'pricing') return 'Price';
            if (lower === 'speed') return 'Speed';
            if (lower === 'latency') return 'Latency';
            if (lower === 'features' || lower === 'feature') return 'Features';
            if (lower === 'other' || lower === 'actions' || lower === 'further analysis') return 'Other';
            return cleaned;
        }

        function recordNativeGroupOrder(groupName) {
            if (!groupName || groupName === 'Other') return;
            if (!discoveredNativeGroupOrder.includes(groupName)) {
                const otherIdx = discoveredNativeGroupOrder.indexOf('Other');
                if (otherIdx >= 0) discoveredNativeGroupOrder.splice(otherIdx, 0, groupName);
                else discoveredNativeGroupOrder.push(groupName);
            }
        }

        const DEFAULT_ENABLED_ZAKKI_IDS = [
            'custom:aa-cai',
            'custom:cai',
            'native:frontiercode-2-0',
            'native:terminalbench-4-1',
            'custom:swe-atlas',
            'custom:cai-per-cost',
            'custom:cost-per-time',
        ];

        const nativeFieldCatalog = new Map();
        BASE_NATIVE_FIELDS.forEach((nf, idx) => {
            nativeFieldCatalog.set(`native:${nf.colId}`, {
                id: `native:${nf.colId}`,
                kind: 'native',
                colId: nf.colId,
                aliasId: nf.aliasId || null,
                group: nf.group || 'Other',
                nativeOrder: 1000 + idx,
                label: nf.label,
                subLabel: '',
                tooltip: nf.label,
                minWidth: nf.minWidth || '120px',
                bold: false,
            });
        });

        function getFieldMeta(fieldId) {
            const customHit = CUSTOM_FIELDS.find((f) => f.id === fieldId);
            if (customHit) return customHit;
            if (nativeFieldCatalog.has(fieldId)) return nativeFieldCatalog.get(fieldId);
            if (fieldId.startsWith('native:')) {
                const colId = fieldId.slice(7);
                return {
                    id: fieldId,
                    kind: 'native',
                    colId,
                    aliasId: null,
                    label: colId,
                    subLabel: '',
                    tooltip: colId,
                    minWidth: '120px',
                    bold: false,
                };
            }
            return null;
        }

        function getAllAvailableNativeFields() {
            return Array.from(nativeFieldCatalog.values()).sort((a, b) => {
                const ga = discoveredNativeGroupOrder.indexOf(a.group || 'Other');
                const gb = discoveredNativeGroupOrder.indexOf(b.group || 'Other');
                const ra = ga === -1 ? 999 : ga;
                const rb = gb === -1 ? 999 : gb;
                if (ra !== rb) return ra - rb;
                const oa = typeof a.nativeOrder === 'number' ? a.nativeOrder : 9999;
                const ob = typeof b.nativeOrder === 'number' ? b.nativeOrder : 9999;
                return oa - ob;
            });
        }

        function createDefaultZakkiFieldsConfig() {
            const allIds = [...CUSTOM_FIELDS.map((f) => f.id), ...getAllAvailableNativeFields().map((f) => f.id)];
            const enabledSet = new Set(DEFAULT_ENABLED_ZAKKI_IDS);
            const ordered = [
                ...DEFAULT_ENABLED_ZAKKI_IDS,
                ...allIds.filter((id) => !enabledSet.has(id)),
            ];
            return {
                order: ordered,
                enabled: [...DEFAULT_ENABLED_ZAKKI_IDS],
            };
        }

        function normalizeZakkiFieldsConfig(raw) {
            const def = createDefaultZakkiFieldsConfig();
            if (!raw || typeof raw !== 'object') return def;
            const rawOrder = Array.isArray(raw.order) ? raw.order.filter((x) => typeof x === 'string' && x) : def.order;
            const rawEnabled = Array.isArray(raw.enabled) ? raw.enabled.filter((x) => typeof x === 'string' && x) : def.enabled;
            const orderSet = new Set(rawOrder);
            // Auto-insert Coding Agent Index (live fetch) when upgrading saved v2.0.0 configs
            if (!IS_EXPORTED_SNAPSHOT && !orderSet.has('custom:aa-cai')) {
                const caiIdx = rawOrder.indexOf('custom:cai');
                if (caiIdx >= 0) rawOrder.splice(caiIdx, 0, 'custom:aa-cai');
                else rawOrder.unshift('custom:aa-cai');
                orderSet.add('custom:aa-cai');
                if (!rawEnabled.includes('custom:aa-cai')) rawEnabled.unshift('custom:aa-cai');
            }
            for (const id of def.order) {
                if (!orderSet.has(id)) {
                    rawOrder.push(id);
                    orderSet.add(id);
                }
            }
            for (const id of rawEnabled) {
                if (!orderSet.has(id)) {
                    rawOrder.push(id);
                    orderSet.add(id);
                }
            }
            return {
                order: Array.from(new Set(rawOrder)),
                enabled: Array.from(new Set(rawEnabled)),
            };
        }

        function registerDiscoveredNativeField(colId, label, groupName = '', orderIdx = null) {
            if (!colId || colId === 'release') return;
            // Collapse timePerTask / intelligenceIndexTimePerTask alias cleanly
            if (colId === 'intelligenceIndexTimePerTask' && nativeFieldCatalog.has('native:timePerTask')) {
                const timeMeta = nativeFieldCatalog.get('native:timePerTask');
                if (timeMeta && typeof orderIdx === 'number') timeMeta.nativeOrder = orderIdx;
                return;
            }
            const fieldId = `native:${colId}`;
            const cleanLbl = cleanText(label);
            const normGroup = normalizeNativeGroupName(groupName, colId);
            if (normGroup) recordNativeGroupOrder(normGroup);

            const existing = nativeFieldCatalog.get(fieldId);
            if (existing) {
                if (cleanLbl && existing.label === existing.colId) {
                    existing.label = cleanLbl;
                    existing.tooltip = cleanLbl;
                }
                if (normGroup) {
                    existing.group = normGroup;
                }
                if (typeof orderIdx === 'number') {
                    existing.nativeOrder = orderIdx;
                }
                return;
            }
            nativeFieldCatalog.set(fieldId, {
                id: fieldId,
                kind: 'native',
                colId,
                aliasId: null,
                group: normGroup || 'Other',
                nativeOrder: typeof orderIdx === 'number' ? orderIdx : 5000 + nativeFieldCatalog.size,
                label: cleanLbl || colId,
                subLabel: '',
                tooltip: cleanLbl || colId,
                minWidth: '120px',
                bold: false,
            });
            if (!zakkiFieldsConfig.order.includes(fieldId)) {
                zakkiFieldsConfig.order.push(fieldId);
            }
        }

        function getActiveZakkiFields() {
            const enabledSet = new Set(zakkiFieldsConfig.enabled);
            const out = [];
            for (const id of zakkiFieldsConfig.order) {
                if (!enabledSet.has(id)) continue;
                const meta = getFieldMeta(id);
                if (meta) out.push(meta);
            }
            return out;
        }

        // ---------------------------------------------------------------------
        // Runtime State
        // ---------------------------------------------------------------------

        const BASE_VARIANT_ORDER = [
            'Minimal',
            'Low',
            'Medium',
            'High',
            'Xhigh',
            'Max',
            'Persistent',
            'Reasoning',
            'Non-reasoning',
            'No Variant (Standalone)',
        ];

        const CANONICAL_VARIANT_MAP = new Map([
            ['minimal', 'Minimal'],
            ['low', 'Low'],
            ['medium', 'Medium'],
            ['high', 'High'],
            ['xhigh', 'Xhigh'],
            ['max', 'Max'],
            ['persistent', 'Persistent'],
            ['reasoning', 'Reasoning'],
            ['non-reasoning', 'Non-reasoning'],
        ]);

        let showZakki = (() => {
            const stored = safeGetStorage(KEYS.showZakki);
            if (stored !== null) return stored !== 'false';
            if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialShowZakki === 'boolean') return cfg.initialShowZakki;
            return true;
        })();

        let hideNative = (() => {
            const stored = safeGetStorage(KEYS.hideNative);
            if (stored !== null) return stored === 'true';
            if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialHideNative === 'boolean') return cfg.initialHideNative;
            return false;
        })();

        let compactHeaders = (() => {
            const stored = safeGetStorage(KEYS.compactHeaders);
            if (stored !== null) return stored === 'true';
            if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialCompactHeaders === 'boolean') return cfg.initialCompactHeaders;
            return false;
        })();

        let zakkiFieldsConfig = (() => {
            if (IS_EXPORTED_SNAPSHOT && Array.isArray(cfg.initialNativeCatalog)) {
                for (const nf of cfg.initialNativeCatalog) {
                    if (nf && nf.colId) {
                        nativeFieldCatalog.set(`native:${nf.colId}`, {
                            id: `native:${nf.colId}`,
                            kind: 'native',
                            colId: nf.colId,
                            aliasId: nf.aliasId || null,
                            group: nf.group || 'Other',
                            nativeOrder: typeof nf.nativeOrder === 'number' ? nf.nativeOrder : 1000,
                            label: nf.label || nf.colId,
                            subLabel: '',
                            tooltip: nf.label || nf.colId,
                            minWidth: nf.minWidth || '120px',
                            bold: false,
                        });
                    }
                }
            }
            const stored = safeGetStorage(KEYS.zakkiFields);
            if (stored) {
                try {
                    return normalizeZakkiFieldsConfig(JSON.parse(stored));
                } catch {
                    // ignore
                }
            }
            if (IS_EXPORTED_SNAPSHOT && cfg.initialZakkiFields) {
                return normalizeZakkiFieldsConfig(cfg.initialZakkiFields);
            }
            return createDefaultZakkiFieldsConfig();
        })();

        // ---------------------------------------------------------------------
        // Views (optional columns + sort extras paired with filter presets)
        // ---------------------------------------------------------------------
        function normalizeViewExtra(raw) {
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
            const out = {
                showZakki: raw.showZakki !== false,
                hideNative: Boolean(raw.hideNative),
                compactHeaders: Boolean(raw.compactHeaders),
                zakkiFields: null,
                sort: [],
            };
            if (raw.zakkiFields && typeof raw.zakkiFields === 'object') {
                const clean = normalizeZakkiFieldsConfig(raw.zakkiFields);
                out.zakkiFields = { order: [...clean.order], enabled: [...clean.enabled] };
            }
            if (Array.isArray(raw.sort)) {
                out.sort = raw.sort
                    .filter((s) => s && typeof s.id === 'string' && (s.dir === 'asc' || s.dir === 'desc'))
                    .slice(0, 5)
                    .map((s) => ({ id: s.id, dir: s.dir }));
            }
            return out;
        }

        function normalizeViewExtras(raw) {
            const out = Object.create(null);
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
            for (const name of Object.keys(raw).sort()) {
                const clean = cleanText(name);
                const extra = normalizeViewExtra(raw[name]);
                if (clean && extra) out[clean] = extra;
            }
            return out;
        }

        let viewExtras = (() => {
            try {
                const raw = safeGetStorage(KEYS.viewExtras);
                if (raw) return normalizeViewExtras(JSON.parse(raw));
            } catch {
                // ignore malformed storage
            }
            return normalizeViewExtras(IS_EXPORTED_SNAPSHOT ? cfg.initialViewExtras : null);
        })();

        function saveViewExtras() {
            safeSetStorage(KEYS.viewExtras, JSON.stringify(viewExtras));
        }

        function saveZakkiFieldsConfig() {
            safeSetStorage(KEYS.zakkiFields, JSON.stringify(zakkiFieldsConfig));
        }

        function createDefaultFilterState() {
            return {
                creators: { mode: 'all', selected: [], combinator: 'and' },
                variants: { mode: 'all', selected: [], combinator: 'and', matchMode: 'or', onlyCreators: [] },
                license: { mode: 'all', combinator: 'and' },
                manual: {
                    includeMode: 'include', // 'include' | 'exclude'
                    combinator: 'or', // 'or' | 'and' (links manual include with Creator+Variant)
                    items: [], // Array<{ name: string, enabled: boolean }>
                },
                specialCases: [], // Array<{ model: string, variant: string, enabled: boolean }>
                numericRules: [], // Numeric & parameter rules
                parameterCombinator: 'and', // 'and' | 'or' between Total & Active parameter rules
                parameterLink: 'and', // 'and' | 'or' linking parameter filter with other filters
                numericCombinator: 'and', // 'and' | 'or' between non-parameter numeric rules
                numericLink: 'and', // 'and' | 'or' linking numeric ranges with other filters
                releaseDate: { preset: 'all', from: '', to: '', includeMissing: false },
            };
        }

        function normalizeReleaseDateFilter(raw) {
            const validPresets = ['all', '30d', '90d', '180d', '365d', '2026', 'custom'];
            const preset = validPresets.includes(raw?.preset) ? raw.preset : 'all';
            const isoRe = /^\d{4}-\d{2}-\d{2}$/;
            const from = typeof raw?.from === 'string' && isoRe.test(raw.from.trim()) ? raw.from.trim() : '';
            const to = typeof raw?.to === 'string' && isoRe.test(raw.to.trim()) ? raw.to.trim() : '';
            return { preset, from, to, includeMissing: raw?.includeMissing === true };
        }

        function isReleaseDateFilterActive(rd = filterState.releaseDate) {
            if (!rd || rd.preset === 'all') return false;
            if (rd.preset === 'custom') return Boolean(rd.from || rd.to);
            return true;
        }

        function normalizeNumericRules(raw) {
            if (!Array.isArray(raw)) return [];
            const parseBound = (v) => v === null || v === undefined || v === '' ? null : typeof v === 'number' && Number.isFinite(v) ? v : null;
            const validBound = (v) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isFinite(v));
            return raw.filter((rule) => rule && validBound(rule.min) && validBound(rule.max) && typeof rule.fieldId === 'string' && getFieldMeta(rule.fieldId) && !['native:actions', 'native:isOpenWeights'].includes(rule.fieldId)).map((rule) => ({
                fieldId: rule.fieldId,
                min: parseBound(rule.min),
                max: parseBound(rule.max),
                includeMissing: rule.includeMissing === true,
                enabled: rule.enabled !== false,
            })).filter((rule) => (rule.min !== null || rule.max !== null) && (rule.min === null || rule.max === null || rule.min <= rule.max));
        }

        function normalizeLicenseFilter(raw) {
            return {
                mode: ['open', 'proprietary', 'unknown'].includes(raw?.mode) ? raw.mode : 'all',
                combinator: raw?.combinator === 'or' ? 'or' : 'and',
            };
        }

        function normalizeFilterState(raw) {
            const def = createDefaultFilterState();
            if (!raw || typeof raw !== 'object') return def;
            return {
                creators: {
                    mode: raw.creators?.mode === 'custom' ? 'custom' : 'all',
                    selected: Array.isArray(raw.creators?.selected) ? [...new Set(raw.creators.selected.filter((v) => typeof v === 'string'))] : [],
                    combinator: raw.creators?.combinator === 'or' ? 'or' : 'and',
                },
                variants: {
                    mode: raw.variants?.mode === 'custom' ? 'custom' : 'all',
                    selected: Array.isArray(raw.variants?.selected) ? [...new Set(raw.variants.selected.filter((v) => typeof v === 'string'))] : [],
                    combinator: raw.variants?.combinator === 'or' ? 'or' : 'and',
                    matchMode: raw.variants?.matchMode === 'and' ? 'and' : 'or',
                    onlyCreators: Array.isArray(raw.variants?.onlyCreators)
                        ? [...new Set(raw.variants.onlyCreators.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()))]
                        : [],
                },
                license: normalizeLicenseFilter(raw.license),
                manual: {
                    includeMode: raw.manual?.includeMode === 'exclude' ? 'exclude' : 'include',
                    combinator: raw.manual?.combinator === 'and' ? 'and' : 'or',
                    items: Array.isArray(raw.manual?.items)
                        ? raw.manual.items
                              .filter((it) => it && typeof it.name === 'string' && it.name.trim())
                              .map((it) => ({
                                  name: it.name.trim(),
                                  enabled: it.enabled !== false,
                                  ...(it.matchMode === 'exact' ? { matchMode: 'exact' } : {}),
                                  ...(it.mode === 'include' || it.mode === 'exclude' ? { mode: it.mode } : {}),
                              }))
                        : [],
                },
                numericRules: normalizeNumericRules(raw.numericRules),
                parameterCombinator: raw.parameterCombinator === 'or' ? 'or' : 'and',
                parameterLink: raw.parameterLink === 'or' ? 'or' : 'and',
                numericCombinator: raw.numericCombinator === 'or' ? 'or' : 'and',
                numericLink: raw.numericLink === 'or' ? 'or' : 'and',
                releaseDate: normalizeReleaseDateFilter(raw.releaseDate),
                specialCases: Array.isArray(raw.specialCases)
                    ? raw.specialCases
                          .filter((it) => it && typeof it.model === 'string' && it.model.trim())
                          .map((it) => ({
                              model: it.model.trim(),
                              variant: typeof it.variant === 'string' && it.variant.trim() ? it.variant.trim() : '__any__',
                              enabled: it.enabled !== false,
                          }))
                    : [],
            };
        }

        let filterState = (() => {
            try {
                const raw = safeGetStorage(KEYS.filterState);
                if (raw) return normalizeFilterState(JSON.parse(raw));
            } catch {
                // ignore
            }
            if (IS_EXPORTED_SNAPSHOT && cfg.initialFilterState) {
                return normalizeFilterState(cfg.initialFilterState);
            }
            return createDefaultFilterState();
        })();

        function saveFilterState() {
            safeSetStorage(KEYS.filterState, JSON.stringify(filterState));
        }

        function loadPresets() {
            try {
                const raw = safeGetStorage(KEYS.filterPresets);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return Object.assign(Object.create(null), parsed);
                }
            } catch {
                // ignore
            }
            if (IS_EXPORTED_SNAPSHOT && cfg.initialPresets && typeof cfg.initialPresets === 'object') {
                return Object.assign(Object.create(null), cfg.initialPresets);
            }
            return Object.create(null);
        }

        function savePresets(presets) {
            safeSetStorage(KEYS.filterPresets, JSON.stringify(presets));
        }

        let activePresetName = (() => {
            const stored = safeGetStorage(KEYS.activePreset);
            if (stored !== null) return stored;
            if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialActivePreset === 'string') return cfg.initialActivePreset;
            return '';
        })();

        function saveActivePresetName(name) {
            activePresetName = name || '';
            if (activePresetName) safeSetStorage(KEYS.activePreset, activePresetName);
            else safeRemoveStorage(KEYS.activePreset);
        }

        // Caches
        // rowDataCache: `${modelName}|||${variantName}` -> { fc, tb, cost, time, avgTokS, hasIntel, nativeCells: Map<colId, { text, html, num, isActions? }> }
        const rowDataCache = new Map();
        const groupStaticNativeCache = new Map(); // modelName -> Map<colId, cell>
        const reactCreatorByModel = new Map();
        const variantSnapshotCache = new Map(); // modelName -> { colSig, variants: [{ variantName, cats, byColName }], fromDom }
        const discoveredCreators = new Set();
        const discoveredVariants = new Set(BASE_VARIANT_ORDER);
        const discoveredModels = new Set();
        const sanitizedHtmlCache = new Map();
        const parameterCacheKey = 'aa_helper_v2_parameter_cache_v2';
        const releaseDateCacheKey = 'aa_helper_v2_release_dates_v1';
        const releaseDateStore = new Map();
        const releaseDateByName = new Map();
        let releaseDateLoaded = false;
        let releaseDateFetchedAt = 0;
        let releaseDatePromise = null;
        let releaseDateRetryAt = 0;
        const creatorCountryCacheKey = 'aa_helper_v2_creator_countries_v1';
        const creatorCountryByName = new Map();
        const creatorCountryBySlug = new Map();
        let creatorCountryLoaded = false;
        let creatorCountryFetchedAt = 0;
        let creatorCountryPromise = null;
        let creatorCountryRetryAt = 0;
        const parameterStore = new Map();
        const parameterRetryAt = new Map();
        const modelSlugMap = new Map(); // modelName or modelName|||variant -> slug
        const openSourceSlugByName = new Map(); // lowercase model name -> slug
        let parameterPromise = null;
        let parameterPausedUntil = 0;
        let openSourceParamsLoaded = false;
        let openSourceParamsPromise = null;
        let openSourceParamsFetchedAt = 0;
        let openSourceParamsRetryAt = 0;
        if (IS_EXPORTED_SNAPSHOT && cfg.initialModelSlugs && typeof cfg.initialModelSlugs === 'object') {
            for (const [k, slug] of Object.entries(cfg.initialModelSlugs)) {
                if (typeof slug === 'string' && /^[a-z0-9][a-z0-9._-]*$/i.test(slug)) modelSlugMap.set(k, slug);
            }
        }
        try {
            const saved = IS_EXPORTED_SNAPSHOT ? cfg.initialModelParameters : JSON.parse(safeGetStorage(parameterCacheKey) || '{}');
            for (const [slug, value] of Object.entries(saved || {})) {
                if (!/^[a-z0-9][a-z0-9._-]*$/i.test(slug) || !value || !Number.isFinite(value.fetchedAt)) continue;
                const total = positiveParameter(value.total);
                const active = positiveParameter(value.active);
                parameterStore.set(slug, { total, active: total !== null && active !== null && active > total ? null : active, fetchedAt: value.fetchedAt, source: typeof value.source === 'string' ? value.source : 'AA model specifications' });
            }
        } catch { /* corrupt storage: start with an empty cache */ }
        try {
            const savedDates = IS_EXPORTED_SNAPSHOT ? cfg.initialReleaseDates : JSON.parse(safeGetStorage(releaseDateCacheKey) || '{}');
            const entries = savedDates && typeof savedDates === 'object' ? (savedDates.bySlug || savedDates) : {};
            if (savedDates && Number.isFinite(savedDates.fetchedAt)) {
                releaseDateFetchedAt = savedDates.fetchedAt;
                releaseDateLoaded = true;
            }
            for (const [slug, iso] of Object.entries(entries || {})) {
                if (/^[a-z0-9][a-z0-9._-]*$/i.test(slug) && typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
                    releaseDateStore.set(slug, iso);
                }
            }
            if (savedDates && savedDates.byName && typeof savedDates.byName === 'object') {
                for (const [nameKey, iso] of Object.entries(savedDates.byName)) {
                    if (nameKey && typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
                        releaseDateByName.set(nameKey.toLowerCase(), iso);
                    }
                }
            }
        } catch { /* corrupt storage: start with an empty release date cache */ }
        try {
            const savedCountries = IS_EXPORTED_SNAPSHOT ? cfg.initialCreatorCountries : JSON.parse(safeGetStorage(creatorCountryCacheKey) || '{}');
            if (savedCountries && typeof savedCountries === 'object') {
                if (Number.isFinite(savedCountries.fetchedAt)) {
                    creatorCountryFetchedAt = savedCountries.fetchedAt;
                    creatorCountryLoaded = true;
                }
                if (savedCountries.byName && typeof savedCountries.byName === 'object') {
                    for (const [nameKey, code] of Object.entries(savedCountries.byName)) {
                        if (!nameKey || typeof code !== 'string') continue;
                        const cleanCode = code.trim().toUpperCase();
                        if (cleanCode === '' || /^[A-Z]{2}$/.test(cleanCode)) {
                            creatorCountryByName.set(nameKey.toLowerCase(), cleanCode);
                        }
                    }
                }
                if (savedCountries.bySlug && typeof savedCountries.bySlug === 'object') {
                    for (const [slugKey, code] of Object.entries(savedCountries.bySlug)) {
                        if (!slugKey || typeof code !== 'string') continue;
                        const cleanCode = code.trim().toUpperCase();
                        if (cleanCode === '' || /^[A-Z]{2}$/.test(cleanCode)) {
                            creatorCountryBySlug.set(slugKey.toLowerCase(), cleanCode);
                        }
                    }
                }
            }
        } catch { /* corrupt storage: start with an empty creator country cache */ }

        function createAgentScoreStore() {
            return { exact: new Map(), lower: new Map() };
        }

        function hydrateAgentScoreStore(store, rawObj) {
            if (!rawObj || typeof rawObj !== 'object') return;
            for (const [k, v] of Object.entries(rawObj)) {
                if (v && typeof v.score === 'number' && Number.isFinite(v.score)) {
                    if (Array.isArray(v.entries) && v.entries.length) {
                        for (const entry of v.entries) addAgentScoreEntry(store, k, cleanText(entry?.agent || 'Unknown'), entry?.score);
                    } else {
                        for (const agent of Array.isArray(v.bestAgents) && v.bestAgents.length ? v.bestAgents : ['Unknown']) addAgentScoreEntry(store, k, cleanText(agent), v.score);
                    }
                }
            }
        }

        const codingAgentIndexStore = createAgentScoreStore();
        const sweAtlasScoreStore = createAgentScoreStore();
        const rewardHackingStore = createAgentScoreStore();
        const safetyRefusalStore = createAgentScoreStore();
        let codingAgentsLoaded = false;
        let codingAgentsPromise = null;
        let codingAgentsLastFailAt = 0;
        let codingAgentsLastSuccessAt = IS_EXPORTED_SNAPSHOT && Number.isFinite(cfg.initialAgentLastSuccessAt) ? cfg.initialAgentLastSuccessAt : 0;
        let codingAgentsStatus = IS_EXPORTED_SNAPSHOT ? 'snapshot (' + (cfg.initialAgentStatus || 'captured') + ')' : 'idle';
        let codingAgentsError = '';

        if (IS_EXPORTED_SNAPSHOT) {
            hydrateAgentScoreStore(codingAgentIndexStore, cfg.initialCodingAgentIndexScores);
            hydrateAgentScoreStore(sweAtlasScoreStore, cfg.initialSweAtlasScores);
            hydrateAgentScoreStore(rewardHackingStore, cfg.initialRewardHackingScores);
            hydrateAgentScoreStore(safetyRefusalStore, cfg.initialSafetyRefusalScores);
            if (cfg.initialCodingAgentIndexScores || cfg.initialSweAtlasScores) {
                codingAgentsLoaded = true;
            }
        }

        if (IS_EXPORTED_SNAPSHOT && cfg.initialRowData && typeof cfg.initialRowData === 'object') {
            for (const [key, entry] of Object.entries(cfg.initialRowData)) {
                if (!entry || typeof entry !== 'object') continue;
                const nativeCells = new Map();
                if (entry.nativeCells && typeof entry.nativeCells === 'object') {
                    for (const [cid, cell] of Object.entries(entry.nativeCells)) {
                        nativeCells.set(cid, cell);
                    }
                }
                rowDataCache.set(key, {
                    fc: entry.fc ?? null,
                    tb: entry.tb ?? null,
                    tb41: entry.tb41 ?? null,
                    cost: entry.cost ?? null,
                    time: entry.time ?? null,
                    avgTokS: entry.avgTokS ?? undefined,
                    hasIntel: Boolean(entry.hasIntel),
                    nativeCells,
                });
            }
        }

        function normalizePriorityModels(raw) {
            if (!Array.isArray(raw)) return [];
            const seen = new Set();
            const out = [];
            for (const item of raw) {
                const name = cleanText(typeof item === 'string' ? item : '');
                if (!name) continue;
                const lower = name.toLowerCase();
                if (seen.has(lower)) continue;
                seen.add(lower);
                out.push(name);
            }
            return out;
        }

        function normalizeActiveModels(raw) {
            if (!Array.isArray(raw)) return [];
            const seen = new Set();
            const out = [];
            for (const item of raw) {
                if (!item || typeof item !== 'object') continue;
                const model = cleanText(typeof item.model === 'string' ? item.model : '');
                if (!model) continue;
                const variant = cleanText(typeof item.variant === 'string' ? item.variant : '') || '__default__';
                const key = `${model.toLowerCase()}|||${variant.toLowerCase()}`;
                if (seen.has(key)) continue;
                seen.add(key);
                out.push({ model, variant });
            }
            return out;
        }

        let priorityModels = (() => {
            try {
                const raw = safeGetStorage(KEYS.priorityModels);
                if (raw) return normalizePriorityModels(JSON.parse(raw));
            } catch {
                // ignore
            }
            if (IS_EXPORTED_SNAPSHOT && Array.isArray(cfg.initialPriorityModels)) {
                return normalizePriorityModels(cfg.initialPriorityModels);
            }
            return [];
        })();

        let activeModels = (() => {
            try {
                const raw = safeGetStorage(KEYS.activeModels);
                if (raw) return normalizeActiveModels(JSON.parse(raw));
            } catch {
                // ignore
            }
            if (IS_EXPORTED_SNAPSHOT && Array.isArray(cfg.initialActiveModels)) {
                return normalizeActiveModels(cfg.initialActiveModels);
            }
            return [];
        })();

        let filterEnabled = (() => {
            const stored = safeGetStorage(KEYS.filterEnabled);
            if (stored !== null) return stored !== 'false';
            if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialFilterEnabled === 'boolean') return cfg.initialFilterEnabled;
            return true;
        })();

        let priorityEnabled = (() => {
            const stored = safeGetStorage(KEYS.priorityEnabled);
            if (stored !== null) return stored !== 'false';
            if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialPriorityEnabled === 'boolean') return cfg.initialPriorityEnabled;
            return true;
        })();

        let activeEnabled = (() => {
            const stored = safeGetStorage(KEYS.activeEnabled);
            if (stored !== null) return stored !== 'false';
            if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialActiveEnabled === 'boolean') return cfg.initialActiveEnabled;
            return true;
        })();

        function normalizeAnalysisPrefs(raw) {
            const validField = (id, fallback) => typeof id === 'string' && getFieldMeta(id) && !['native:actions', 'native:isOpenWeights', 'custom:release-date', 'custom:creator-country'].includes(id) ? id : fallback;
            const formulaField = (id, fallback) => id === 'custom:formula' ? fallback : validField(id, fallback);
            const widths = Object.create(null);
            for (const [id, val] of Object.entries(raw?.widths || {})) if (typeof id === 'string' && getFieldMeta(id) && Number.isFinite(val) && val >= 70 && val <= 500) widths[id] = Math.round(val);
            const oneWordHeaders = Object.create(null);
            for (const [id, val] of Object.entries(raw?.oneWordHeaders || {})) if (typeof id === 'string' && getFieldMeta(id) && typeof val === 'boolean') oneWordHeaders[id] = val;
            const importantFields = Object.create(null);
            for (const [id, val] of Object.entries(raw?.importantFields || {})) if (typeof id === 'string' && getFieldMeta(id) && val === true) importantFields[id] = true;
            const modelWidth = Number.isFinite(raw?.modelWidth) && raw.modelWidth >= 20 && raw.modelWidth <= 200 ? Math.round(raw.modelWidth) : null;
            return {
                agentMode: ['best', 'mean', 'median', 'specific'].includes(raw?.agentMode) ? raw.agentMode : 'best',
                agentName: typeof raw?.agentName === 'string' ? raw.agentName.trim() : '',
                frontierWeight: Number.isFinite(raw?.frontierWeight) ? Math.max(0, Math.min(100, raw.frontierWeight)) : 50,
                heatmap: raw?.heatmap === true,
                stickyActiveRows: raw?.stickyActiveRows === true,
                paretoLogX: raw?.paretoLogX === true,
                paretoLogY: raw?.paretoLogY === true,
                paretoColorBy: ['frontier', 'creator', 'license'].includes(raw?.paretoColorBy) ? raw.paretoColorBy : 'frontier',
                qualityField: validField(raw?.qualityField, 'custom:cai'),
                costField: validField(raw?.costField, 'native:intelligenceIndexCostPerTask'),
                formula: { left: formulaField(raw?.formula?.left, 'custom:cai'), right: formulaField(raw?.formula?.right, 'native:intelligenceIndexCostPerTask'), op: ['+', '-', '*', '/'].includes(raw?.formula?.op) ? raw.formula.op : '/' },
                widths,
                oneWordHeaders,
                importantFields,
                modelWidth,
            };
        }

        let analysisPrefs = (() => {
            try {
                const raw = safeGetStorage(KEYS.analysisPrefs);
                if (raw) return normalizeAnalysisPrefs(JSON.parse(raw));
            } catch { /* use defaults */ }
            return normalizeAnalysisPrefs(IS_EXPORTED_SNAPSHOT ? cfg.initialAnalysisPrefs : null);
        })();
        const comparisonKeys = new Set();
        function saveAnalysisPrefs() { safeSetStorage(KEYS.analysisPrefs, JSON.stringify(analysisPrefs)); }

        function isFieldImportant(fieldId) {
            return Boolean(fieldId && analysisPrefs && analysisPrefs.importantFields && analysisPrefs.importantFields[fieldId] === true);
        }

        function toggleFieldImportant(fieldId) {
            if (!fieldId || !getFieldMeta(fieldId)) return false;
            if (!analysisPrefs.importantFields) analysisPrefs.importantFields = Object.create(null);
            const next = !isFieldImportant(fieldId);
            if (next) analysisPrefs.importantFields[fieldId] = true;
            else delete analysisPrefs.importantFields[fieldId];
            saveAnalysisPrefs();
            fullSync();
            return next;
        }

        function savePriorityModels() {
            safeSetStorage(KEYS.priorityModels, JSON.stringify(priorityModels));
        }

        function saveActiveModels() {
            safeSetStorage(KEYS.activeModels, JSON.stringify(activeModels));
        }

        function getActiveModelKey(model, variant) {
            const m = cleanText(model).toLowerCase();
            const v = (cleanText(variant) || '__default__').toLowerCase();
            return `${m}|||${v}`;
        }

        function formatActiveVariantLabel(variant) {
            if (!variant || variant === '__default__' || variant === '__standalone__') return '';
            return variant;
        }

        function isActiveModel(model, variant) {
            const key = getActiveModelKey(model, variant);
            return activeModels.some((it) => getActiveModelKey(it.model, it.variant) === key);
        }

        function renderPriorityPanelNow() {
            if (activePanel !== 'priority') return;
            const content = document.getElementById('aa-helper-panel-content');
            if (!content) return;
            withPreservedFocus(content, () => renderPriorityPanel(content));
            lastRenderedPanelKey = getActivePanelRenderKey();
        }

        // Put one removed item back at its old position; later changes to the list are kept.
        function showRemovedToast(message, restore) {
            showToast(message, 'info', 6500, { label: 'Undo', onClick: restore });
        }

        function removeActiveModel(model, variant, { silentToast = false } = {}) {
            const key = getActiveModelKey(model, variant);
            const idx = activeModels.findIndex((it) => getActiveModelKey(it.model, it.variant) === key);
            if (idx < 0) return false;
            const removed = activeModels[idx];
            activeModels = activeModels.filter((_, i) => i !== idx);
            saveActiveModels();
            renderPriorityPanelNow();
            fullSync();
            if (!silentToast) {
                const vLbl = formatActiveVariantLabel(removed.variant);
                showRemovedToast(`Removed ${removed.model}${vLbl ? ` (${vLbl})` : ''} from Active.`, () => {
                    if (isActiveModel(removed.model, removed.variant)) return;
                    activeModels = [...activeModels.slice(0, idx), removed, ...activeModels.slice(idx)];
                    saveActiveModels();
                    renderPriorityPanelNow();
                    fullSync();
                });
            }
            return true;
        }

        function removePriorityModel(model) {
            const lower = cleanText(model).toLowerCase();
            const idx = priorityModels.findIndex((m) => m.toLowerCase() === lower);
            if (idx < 0) return false;
            const removed = priorityModels[idx];
            priorityModels = priorityModels.filter((_, i) => i !== idx);
            savePriorityModels();
            fullSync();
            showRemovedToast(`Unpinned ${removed} from Priority.`, () => {
                if (priorityModels.some((m) => m.toLowerCase() === lower)) return;
                priorityModels = [...priorityModels.slice(0, idx), removed, ...priorityModels.slice(idx)];
                savePriorityModels();
                fullSync();
            });
            return true;
        }

        function toggleActiveModel(model, variant, { silentToast = false } = {}) {
            const cleanModel = cleanText(model);
            if (!cleanModel) return false;
            const cleanVariant = cleanText(variant) || '__default__';
            const key = getActiveModelKey(cleanModel, cleanVariant);
            const exists = activeModels.some((it) => getActiveModelKey(it.model, it.variant) === key);
            if (exists) {
                removeActiveModel(cleanModel, cleanVariant, { silentToast });
                return false;
            }
            activeModels = [...activeModels, { model: cleanModel, variant: cleanVariant }];
            if (!activeEnabled) {
                activeEnabled = true;
                safeSetStorage(KEYS.activeEnabled, 'true');
            }
            saveActiveModels();
            renderPriorityPanelNow();
            fullSync();
            if (!silentToast) {
                const vLbl = formatActiveVariantLabel(cleanVariant);
                showToast(`Added ${cleanModel}${vLbl ? ` (${vLbl})` : ''} to Active.`, 'success', 3000);
            }
            return true;
        }

        function addActiveModelsBatch(entries) {
            if (!Array.isArray(entries) || entries.length === 0) return { addedCount: 0, totalCount: activeModels.length };
            const existingKeys = new Set(activeModels.map((it) => getActiveModelKey(it.model, it.variant)));
            const toAdd = [];
            for (const entry of entries) {
                const model = cleanText(entry?.model || '');
                if (!model) continue;
                const variant = cleanText(entry?.variant || '') || '__default__';
                const key = getActiveModelKey(model, variant);
                if (existingKeys.has(key)) continue;
                existingKeys.add(key);
                toAdd.push({ model, variant });
            }
            if (toAdd.length === 0) return { addedCount: 0, totalCount: activeModels.length };
            activeModels = [...activeModels, ...toAdd];
            if (!activeEnabled) {
                activeEnabled = true;
                safeSetStorage(KEYS.activeEnabled, 'true');
            }
            saveActiveModels();
            renderPriorityPanelNow();
            fullSync();
            return { addedCount: toAdd.length, totalCount: activeModels.length };
        }

        function matchActiveSearchQuery(modelName, creator, rawQuery) {
            const q = String(rawQuery || '').trim().toLowerCase();
            if (!q) return true;
            const haystack = `${modelName || ''} ${creator || ''}`.toLowerCase();
            const groups = q.split(',').map((g) => g.trim()).filter(Boolean);
            if (groups.length === 0) return true;
            return groups.some((grp) => {
                const words = grp.split(/\s+/).filter(Boolean);
                return words.every((w) => haystack.includes(w));
            });
        }

        function togglePriorityModel(model) {
            const cleanModel = cleanText(model);
            if (!cleanModel) return false;
            const lower = cleanModel.toLowerCase();
            const exists = priorityModels.some((m) => m.toLowerCase() === lower);
            if (exists) {
                removePriorityModel(cleanModel);
                return false;
            }
            priorityModels = [...priorityModels, cleanModel];
            if (!priorityEnabled) {
                priorityEnabled = true;
                safeSetStorage(KEYS.priorityEnabled, 'true');
            }
            savePriorityModels();
            fullSync();
            showToast(`Pinned ${cleanModel} to Priority.`, 'success', 3000);
            return true;
        }

        function moveActiveModelOrder(sourceKey, targetKey, insertBefore) {
            if (!sourceKey || !targetKey || sourceKey === targetKey) return;
            const srcItem = activeModels.find((it) => getActiveModelKey(it.model, it.variant) === sourceKey);
            if (!srcItem) return;
            const next = activeModels.filter((it) => getActiveModelKey(it.model, it.variant) !== sourceKey);
            let idx = next.findIndex((it) => getActiveModelKey(it.model, it.variant) === targetKey);
            if (idx === -1) return;
            if (!insertBefore) idx += 1;
            next.splice(idx, 0, srcItem);
            activeModels = next;
            saveActiveModels();
            renderPriorityPanelNow();
            fullSync();
        }

        function moveActiveModelByIndex(fromIdx, toIdx) {
            if (fromIdx < 0 || fromIdx >= activeModels.length || toIdx < 0 || toIdx >= activeModels.length || fromIdx === toIdx) return;
            const next = activeModels.slice();
            const [item] = next.splice(fromIdx, 1);
            next.splice(toIdx, 0, item);
            activeModels = next;
            saveActiveModels();
            renderPriorityPanelNow();
            fullSync();
        }

        function movePriorityModelByIndex(fromIdx, toIdx) {
            if (fromIdx < 0 || fromIdx >= priorityModels.length || toIdx < 0 || toIdx >= priorityModels.length || fromIdx === toIdx) return;
            const next = priorityModels.slice();
            const [item] = next.splice(fromIdx, 1);
            next.splice(toIdx, 0, item);
            priorityModels = next;
            savePriorityModels();
            fullSync();
        }

        function getPriorityIndexMap() {
            const map = new Map();
            if (!priorityEnabled) return map;
            priorityModels.forEach((name, idx) => map.set(name.toLowerCase(), idx));
            return map;
        }

        // UI & Sync Control State
        let customSortCol = null; // fieldId | null
        let customSortDir = null; // 'desc' | 'asc' | null
        let customSortExtras = []; // Shift-click secondary sort keys
        if (IS_EXPORTED_SNAPSHOT && Array.isArray(cfg.initialCustomSort)) {
            const validSorts = cfg.initialCustomSort.filter((sort) => sort && typeof sort.id === 'string' && zakkiFieldsConfig.enabled.includes(sort.id) && ['asc','desc'].includes(sort.dir));
            if (showZakki && validSorts.length) { customSortCol = validSorts[0].id; customSortDir = validSorts[0].dir; customSortExtras = validSorts.slice(1); }
        }
        let nativeSortOrigColIdx = null;
        let nativeSortDir = null;
        let isBusy = false;
        let isSyncing = false;
        let syncTimer = null;
        let tableObserver = null;
        let tableListenerController = null;
        let targetTable = null;
        let lastCoreRows = null;
        let lastCoreColumns = '';
        let activePanel = null; // null | 'filters' | 'fields' | 'priority' | 'analysis' | 'snapshot-export' | 'config'
        let creatorSearchTerm = '';
        let variantCreatorSearchTerm = '';
        let manualSearchTerm = '';
        let manualSelectedOnly = false;
        let nativeFieldSearchTerm = '';
        let nativeFieldGroupFilter = 'All';
        let prioritySearchTerm = '';
        let compareSearchTerm = '';
        let analysisSubTab = 'pareto'; // 'pareto' | 'compare' | 'history' | 'formulas'
        let chartSelectedKey = '';
        let dockCollapsed = safeGetStorage(KEYS.dockCollapsed) === 'true';
        let viewMenuOpen = false;
        let exportMenuOpen = false;
        let syncMenuOpen = false;
        let githubSyncBusy = false;
        let remoteScriptCheck = null; // { remoteVersion, hasUpdate, rawUrl, contentText, checkedAt, etag, target }
        let scriptCheckRetryAt = 0;
        let githubSyncFormDraft = null; // Preserves unsaved form edits across background fullSync re-renders
        let pendingSyncConflict = null; // { remoteConfig, remoteHash, remoteUpdatedAt, remoteEtag, summary }
        let lastSyncErrorText = '';
        let autoPushDebounceTimer = null;

        const DEFAULT_GIST_FILENAME = 'aa-leaderboard-helper-config.json';
        const GIST_DESCRIPTION = 'Artificial Analysis Leaderboard Helper Config (Auto-Synced)';
        const GITHUB_GIST_TOKEN_CREATE_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=AA%20Leaderboard%20Helper%20Sync';
        const GITHUB_FINE_GRAINED_TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

        function createDefaultGitHubSyncConfig() {
            return {
                mode: 'gist',
                gistId: '',
                gistFilename: DEFAULT_GIST_FILENAME,
                repo: 'ahmadfauzanm/z-tm',
                branch: 'main',
                configPath: 'Artificial Analysis/aa-helper-config.json',
                scriptPath: 'Artificial Analysis/aa-leaderboard-helper.user.js',
                token: '',
                updateToken: '',
                autoPull: false,
                autoSync: false,
                autoSyncDelaySec: 6,
                lastSyncAt: '',
                lastSyncAction: '',
                lastSyncedHash: '',
                lastRemoteUpdatedAt: '',
                lastRemoteEtag: '',
                lastRemoteVersion: '',
                lastScriptCheckAt: '',
            };
        }

        function normalizeGistId(rawGistId) {
            const s = String(rawGistId || '').trim();
            if (!s) return '';
            const urlMatch = s.match(/gist\.github\.com\/(?:[^/\s]+\/)?([a-f0-9]{8,64})/i);
            if (urlMatch) return urlMatch[1];
            const clean = s.replace(/^\/+|\/+$/g, '').split('/')[0];
            return /^[a-f0-9]{8,64}$/i.test(clean) ? clean : '';
        }

        function normalizeGitHubSyncConfig(raw) {
            const def = createDefaultGitHubSyncConfig();
            if (!raw || typeof raw !== 'object') return def;
            const hasExplicitMode = raw.mode === 'gist' || raw.mode === 'repo';
            const gistId = normalizeGistId(raw.gistId);
            const hasLegacyRepoFields = Boolean(raw.repo || raw.configPath);
            const mode = hasExplicitMode ? raw.mode : gistId ? 'gist' : hasLegacyRepoFields ? 'repo' : def.mode;
            const gistFilename = String(raw.gistFilename || def.gistFilename).trim().replace(/^\/+/, '') || def.gistFilename;
            let repo = cleanText(raw.repo || def.repo)
                .replace(/^https?:\/\/github\.com\//i, '')
                .replace(/\.git$/i, '')
                .replace(/^\/+|\/+$/g, '');
            const repoParts = repo.split('/').filter(Boolean);
            repo = repoParts.length >= 2 ? `${repoParts[0]}/${repoParts[1]}` : def.repo;
            const branch = cleanText(raw.branch || def.branch) || def.branch;
            const configPath = String(raw.configPath || def.configPath).trim().replace(/^\/+/, '') || def.configPath;
            const scriptPath = String(raw.scriptPath || def.scriptPath).trim().replace(/^\/+/, '') || def.scriptPath;
            const token = typeof raw.token === 'string' ? raw.token.trim() : '';
            const updateToken = typeof raw.updateToken === 'string' ? raw.updateToken.trim() : '';
            const rawDelay = Number(raw.autoSyncDelaySec);
            const autoSyncDelaySec = Number.isFinite(rawDelay) ? Math.min(300, Math.max(2, Math.round(rawDelay))) : def.autoSyncDelaySec;
            return {
                mode,
                gistId,
                gistFilename,
                repo,
                branch,
                configPath,
                scriptPath,
                token,
                updateToken,
                autoPull: Boolean(raw.autoPull),
                autoSync: Boolean(raw.autoSync),
                autoSyncDelaySec,
                lastSyncAt: typeof raw.lastSyncAt === 'string' ? raw.lastSyncAt : '',
                lastSyncAction: typeof raw.lastSyncAction === 'string' ? raw.lastSyncAction : '',
                lastSyncedHash: typeof raw.lastSyncedHash === 'string' ? raw.lastSyncedHash : '',
                lastRemoteUpdatedAt: typeof raw.lastRemoteUpdatedAt === 'string' ? raw.lastRemoteUpdatedAt : '',
                lastRemoteEtag: typeof raw.lastRemoteEtag === 'string' ? raw.lastRemoteEtag : '',
                lastRemoteVersion: typeof raw.lastRemoteVersion === 'string' ? raw.lastRemoteVersion : '',
                lastScriptCheckAt: typeof raw.lastScriptCheckAt === 'string' ? raw.lastScriptCheckAt : '',
            };
        }

        let githubSyncConfig = (() => {
            if (IS_EXPORTED_SNAPSHOT) return createDefaultGitHubSyncConfig();
            try {
                const raw = safeGetStorage(KEYS.githubSync);
                if (raw) return normalizeGitHubSyncConfig(JSON.parse(raw));
            } catch {
                // ignore
            }
            return createDefaultGitHubSyncConfig();
        })();

        function saveGitHubSyncConfig() {
            if (IS_EXPORTED_SNAPSHOT) return false;
            return safeSetStorage(KEYS.githubSync, JSON.stringify(githubSyncConfig));
        }

        const PAIRING_CODE_PREFIX = 'AA-PAIR-1:';

        function encodeDevicePairingCode(cfgGh = githubSyncConfig) {
            const c = normalizeGitHubSyncConfig(cfgGh);
            if (!c.token) {
                throw new Error('Connect and save your GitHub token before generating a Pairing Code.');
            }
            const def = createDefaultGitHubSyncConfig();
            const payload = {
                v: 1,
                mode: c.mode,
                token: c.token,
                autoSync: true,
                autoSyncDelaySec: c.autoSyncDelaySec,
            };
            if (c.mode === 'gist') {
                if (c.gistId) payload.gistId = c.gistId;
                if (c.gistFilename && c.gistFilename !== def.gistFilename) payload.gistFilename = c.gistFilename;
            } else {
                if (c.repo && c.repo !== def.repo) payload.repo = c.repo;
                if (c.branch && c.branch !== def.branch) payload.branch = c.branch;
                if (c.configPath && c.configPath !== def.configPath) payload.configPath = c.configPath;
            }
            if (c.scriptPath && c.scriptPath !== def.scriptPath) payload.scriptPath = c.scriptPath;
            if (c.updateToken) payload.updateToken = c.updateToken;
            return PAIRING_CODE_PREFIX + utf8ToBase64(JSON.stringify(payload));
        }

        function decodeDevicePairingCode(rawCode) {
            const cleaned = String(rawCode || '')
                .trim()
                .replace(/^[`"' \t\r\n]+|[`"' \t\r\n]+$/g, '');
            if (!cleaned) {
                throw new Error('Paste a Pairing Code from your other device first.');
            }
            if (!cleaned.startsWith(PAIRING_CODE_PREFIX)) {
                throw new Error(`Invalid Pairing Code format (expected "${PAIRING_CODE_PREFIX}...").`);
            }
            const b64 = cleaned.slice(PAIRING_CODE_PREFIX.length).replace(/\s+/g, '');
            let parsed;
            try {
                parsed = JSON.parse(base64ToUtf8(b64));
            } catch {
                throw new Error('Pairing Code is corrupted or incomplete. Copy the full code and try again.');
            }
            if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) {
                throw new Error('Unsupported Pairing Code version.');
            }
            const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
            if (!token) {
                throw new Error('Pairing Code is missing a GitHub token.');
            }
            const mode = parsed.mode === 'repo' ? 'repo' : 'gist';
            return normalizeGitHubSyncConfig({
                ...createDefaultGitHubSyncConfig(),
                mode,
                token,
                gistId: typeof parsed.gistId === 'string' ? parsed.gistId : '',
                gistFilename: typeof parsed.gistFilename === 'string' ? parsed.gistFilename : undefined,
                repo: typeof parsed.repo === 'string' ? parsed.repo : undefined,
                branch: typeof parsed.branch === 'string' ? parsed.branch : undefined,
                configPath: typeof parsed.configPath === 'string' ? parsed.configPath : undefined,
                scriptPath: typeof parsed.scriptPath === 'string' ? parsed.scriptPath : undefined,
                updateToken: typeof parsed.updateToken === 'string' ? parsed.updateToken : '',
                autoSync: parsed.autoSync !== false,
                autoPull: false,
                autoSyncDelaySec: parsed.autoSyncDelaySec,
            });
        }

        async function applyDevicePairingCode(rawCode) {
            if (IS_EXPORTED_SNAPSHOT || githubSyncBusy) return false;
            let paired;
            try {
                paired = decodeDevicePairingCode(rawCode);
            } catch (err) {
                const msg = err?.message || 'Invalid Pairing Code.';
                configPanelStatus = { ok: false, text: msg };
                showToast(msg, 'error', 6000);
                renderActivePanel();
                return false;
            }
            const previousConfig = githubSyncConfig;
            githubSyncConfig = {
                ...paired,
                lastSyncAt: '',
                lastSyncAction: '',
                lastSyncedHash: '',
                lastRemoteUpdatedAt: '',
                lastRemoteEtag: '',
            };
            if (!saveGitHubSyncConfig()) {
                githubSyncConfig = previousConfig;
                configPanelStatus = { ok: false, text: 'Could not save pairing settings. Check browser storage and retry.' };
                renderActivePanel();
                return false;
            }
            githubSyncFormDraft = null;
            pendingSyncConflict = null;
            lastSyncErrorText = '';
            updateFloatingUI();
            renderActivePanel();
            const pulled = await pullConfigFromGitHub({ force: true });
            if (pulled) {
                configPanelStatus = {
                    ok: true,
                    text: 'Device paired & synced! 2-way Auto-Sync is now active on this device.',
                };
                showToast('Device paired! Config synced and 2-way Auto-Sync enabled.', 'success', 6000);
                renderActivePanel();
            }
            return pulled;
        }

        function getCanonicalConfigString(cfgObj = null) {
            const src = cfgObj && typeof cfgObj === 'object' ? cfgObj : exportUserConfigObject();
            const normalized = {
                schema: 'aa-leaderboard-helper-config',
                version: 2,
                showZakki: Boolean(src.showZakki),
                hideNative: Boolean(src.hideNative),
                compactHeaders: Boolean(src.compactHeaders),
                zakkiFields: src.zakkiFields
                    ? {
                          order: Array.isArray(src.zakkiFields.order) ? [...src.zakkiFields.order] : [],
                          enabled: Array.isArray(src.zakkiFields.enabled) ? [...src.zakkiFields.enabled] : [],
                      }
                    : null,
                filterState: (() => {
                    if (!src.filterState) return null;
                    const fsNorm = normalizeFilterState(src.filterState);
                    if (fsNorm.variants && Array.isArray(fsNorm.variants.onlyCreators) && fsNorm.variants.onlyCreators.length === 0) {
                        delete fsNorm.variants.onlyCreators;
                    }
                    return fsNorm;
                })(),
                filterPresets: (() => {
                    const out = {};
                    const rawPresets = src.filterPresets && typeof src.filterPresets === 'object' ? src.filterPresets : {};
                    for (const k of Object.keys(rawPresets).sort()) {
                        const pNorm = normalizeFilterState(rawPresets[k]);
                        if (pNorm.variants && Array.isArray(pNorm.variants.onlyCreators) && pNorm.variants.onlyCreators.length === 0) {
                            delete pNorm.variants.onlyCreators;
                        }
                        out[k] = pNorm;
                    }
                    return out;
                })(),
                activePreset: typeof src.activePreset === 'string' ? src.activePreset : '',
                priorityModels: Array.isArray(src.priorityModels) ? [...src.priorityModels] : [],
                filterEnabled: Boolean(src.filterEnabled),
                priorityEnabled: Boolean(src.priorityEnabled),
                analysisPrefs: (() => {
                    if (!src.analysisPrefs) return null;
                    const ap = normalizeAnalysisPrefs(src.analysisPrefs);
                    if (!ap.importantFields || Object.keys(ap.importantFields).length === 0) {
                        delete ap.importantFields;
                    }
                    if (!ap.stickyActiveRows) {
                        delete ap.stickyActiveRows;
                    }
                    return ap;
                })(),
            };
            // Only include viewExtras/activeModels when present so older backups keep matching hashes
            const extras = normalizeViewExtras(src.viewExtras);
            if (Object.keys(extras).length) normalized.viewExtras = extras;
            const normActive = normalizeActiveModels(src.activeModels);
            if (normActive.length > 0) normalized.activeModels = normActive;
            if (src.activeEnabled === false) normalized.activeEnabled = false;
            return JSON.stringify(normalized);
        }

        function computeConfigHash(cfgObj = null) {
            const str = getCanonicalConfigString(cfgObj);
            let h1 = 0x811c9dc5;
            let h2 = 0x811c9dc5;
            for (let i = 0; i < str.length; i++) {
                const c = str.charCodeAt(i);
                h1 ^= c;
                h1 = Math.imul(h1, 0x01000193);
                h2 ^= c ^ (i & 0xff);
                h2 = Math.imul(h2, 0x01000193);
            }
            return ((h1 >>> 0).toString(16).padStart(8, '0')) + ((h2 >>> 0).toString(16).padStart(8, '0'));
        }

        function isCloudSyncConfigured(cfgGh = githubSyncConfig) {
            const c = normalizeGitHubSyncConfig(cfgGh);
            return c.mode === 'gist' ? Boolean(c.token) : Boolean(c.token || c.repo);
        }

        function hasUnsyncedLocalChanges() {
            if (IS_EXPORTED_SNAPSHOT) return false;
            const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
            if (!cfgGh.token || !cfgGh.lastSyncedHash) return false;
            try {
                return computeConfigHash() !== cfgGh.lastSyncedHash;
            } catch {
                return false;
            }
        }

        function summarizeConfigDiff(localCfg, remoteCfg) {
            const parts = [];
            try {
                const lPresets = Object.keys(localCfg?.filterPresets || {});
                const rPresets = Object.keys(remoteCfg?.filterPresets || {});
                const rOnly = rPresets.filter((p) => !lPresets.includes(p));
                const lOnly = lPresets.filter((p) => !rPresets.includes(p));
                if (rOnly.length > 0 || lOnly.length > 0) {
                    const segs = [];
                    if (rOnly.length > 0) segs.push(`+${rOnly.length} remote`);
                    if (lOnly.length > 0) segs.push(`${lOnly.length} local-only`);
                    parts.push(`Presets (${segs.join(', ')})`);
                } else if (JSON.stringify(localCfg?.filterPresets || {}) !== JSON.stringify(remoteCfg?.filterPresets || {})) {
                    parts.push('Presets modified');
                }
                if (JSON.stringify(localCfg?.zakkiFields?.enabled || []) !== JSON.stringify(remoteCfg?.zakkiFields?.enabled || [])) {
                    parts.push('Zakki fields');
                }
                if (JSON.stringify(localCfg?.filterState || {}) !== JSON.stringify(remoteCfg?.filterState || {})) {
                    parts.push('Active filters');
                }
                if (JSON.stringify(localCfg?.priorityModels || []) !== JSON.stringify(remoteCfg?.priorityModels || [])) {
                    parts.push('Priority models');
                }
                if (JSON.stringify(localCfg?.activeModels || []) !== JSON.stringify(remoteCfg?.activeModels || [])) {
                    parts.push('Active models');
                }
                if (JSON.stringify(localCfg?.analysisPrefs || {}) !== JSON.stringify(remoteCfg?.analysisPrefs || {})) {
                    parts.push('Analysis/Layout prefs');
                }
                if (
                    Boolean(localCfg?.showZakki) !== Boolean(remoteCfg?.showZakki) ||
                    Boolean(localCfg?.hideNative) !== Boolean(remoteCfg?.hideNative) ||
                    Boolean(localCfg?.compactHeaders) !== Boolean(remoteCfg?.compactHeaders)
                ) {
                    parts.push('Display toggles');
                }
            } catch {
                // ignore
            }
            return parts.length > 0 ? parts.join(' • ') : 'Settings differ';
        }

        function scheduleAutoSyncPush() {
            if (IS_EXPORTED_SNAPSHOT || isApplyingRemoteConfig) return;
            const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
            if (!cfgGh.autoSync || !cfgGh.token) return;
            if (autoPushDebounceTimer) clearTimeout(autoPushDebounceTimer);
            const delayMs = Math.min(300, Math.max(2, Number(cfgGh.autoSyncDelaySec) || 6)) * 1000;
            autoPushDebounceTimer = setTimeout(() => {
                autoPushDebounceTimer = null;
                if (githubSyncBusy || pendingSyncConflict) return;
                if (!hasUnsyncedLocalChanges() && (cfgGh.mode !== 'gist' || cfgGh.gistId)) return;
                smartSyncConfig({ silent: true, preferPushOnFirst: true });
            }, delayMs);
        }

        onLocalConfigChangedCallback = () => {
            scheduleAutoSyncPush();
            updateFloatingUI();
        };

        function encodeRepoPath(repoPath) {
            return String(repoPath || '')
                .replace(/^\/+/, '')
                .split('/')
                .map((seg) => encodeURIComponent(seg))
                .join('/');
        }

        function utf8ToBase64(str) {
            const bytes = new TextEncoder().encode(String(str || ''));
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            return btoa(bin);
        }

        function base64ToUtf8(b64) {
            const cleaned = String(b64 || '').replace(/\s+/g, '');
            const bin = atob(cleaned);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            return new TextDecoder().decode(bytes);
        }

        function compareSemver(a, b) {
            const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
            const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
            const len = Math.max(pa.length, pb.length);
            for (let i = 0; i < len; i++) {
                const da = pa[i] || 0;
                const db = pb[i] || 0;
                if (da > db) return 1;
                if (da < db) return -1;
            }
            return 0;
        }

        function parseUserscriptVersion(scriptText) {
            const m = String(scriptText || '').match(/^\s*\/\/\s*@version\s+([^\s]+)/m);
            return m ? m[1].trim() : null;
        }

        function formatGitHubError(status, message = '', mode = 'gist') {
            if (status === 401) return 'GitHub authentication failed (401). Token invalid or expired — generate a new token and paste it in Config → Sync.';
            if (status === 429 || (status === 403 && /rate limit/i.test(message))) {
                return message && /rate limit/i.test(message) ? message : 'GitHub rate limit reached. Wait before retrying.';
            }
            if (status === 403) {
                return mode === 'gist'
                    ? 'GitHub permission denied (403). Make sure your token has the "gist" scope (Classic PAT) or "Gists: Read and write" (Fine-grained PAT).'
                    : 'GitHub permission denied (403). Ensure your Fine-grained PAT has "Contents: Read and write" for this repo.';
            }
            if (status === 404) {
                return mode === 'gist'
                    ? 'Secret Gist not found (404). Clear the Gist ID and click "Connect & Auto-Setup" to auto-create or rediscover it.'
                    : 'Repository or file not found (404). For private repos, enter a GitHub PAT in Config → Sync.';
            }
            if (status === 409) return 'GitHub file conflict (409). Please run Smart Sync again.';
            return `GitHub API error (${status})${message ? ': ' + message : ''}`;
        }

        function parseRawResponseHeaders(rawHeaders) {
            const map = Object.create(null);
            if (!rawHeaders || typeof rawHeaders !== 'string') return map;
            for (const line of rawHeaders.split(/\r?\n/)) {
                const idx = line.indexOf(':');
                if (idx <= 0) continue;
                const k = line.slice(0, idx).trim().toLowerCase();
                const v = line.slice(idx + 1).trim();
                map[k] = v;
            }
            return map;
        }

        let githubRateLimitUntil = 0;

        function normalizeGitHubResponse(status, text, header) {
            let json = null;
            try { json = text ? JSON.parse(text) : null; } catch { /* raw download */ }
            const remaining = header('x-ratelimit-remaining');
            const retryAfter = header('retry-after');
            const rateLimited = status === 429 || (status === 403 && (remaining === '0' || retryAfter || /rate limit/i.test(json?.message || '')));
            if (rateLimited) {
                const now = Date.now();
                const reset = Number(header('x-ratelimit-reset')) * 1000;
                const retryMs = /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - now;
                const delay = Math.max(60000, Number.isFinite(retryMs) ? retryMs : 0, Number.isFinite(reset) ? reset - now : 0);
                // Respect the server's backoff; never blindly retry a write.
                githubRateLimitUntil = Math.max(githubRateLimitUntil, now + delay);
                json = { message: `GitHub rate limit reached. Retry after ${new Date(githubRateLimitUntil).toLocaleString()}.` };
            }
            return {
                ok: status >= 200 && status < 300,
                notModified: status === 304,
                status, text, json,
                etag: header('etag') || '',
                oauthScopes: header('x-oauth-scopes') || '',
            };
        }

        async function githubApiRequest({ url, method = 'GET', token = '', body = null, etag = '', accept = 'application/vnd.github+json', signal = null, timeoutMs = 20000 }) {
            // Only send credentials to explicitly trusted GitHub HTTPS hosts.
            const destination = new URL(url);
            if (destination.protocol !== 'https:' || !['api.github.com', 'raw.githubusercontent.com', 'gist.githubusercontent.com'].includes(destination.hostname) || destination.username || destination.password || destination.port) {
                throw new Error('Rejected unexpected GitHub request destination.');
            }
            if (signal?.aborted) throw new Error('GitHub API request cancelled.');
            if (destination.hostname === 'api.github.com' && Date.now() < githubRateLimitUntil) {
                return { ok: false, notModified: false, status: 429, text: '', json: { message: `GitHub rate limit reached. Retry after ${new Date(githubRateLimitUntil).toLocaleString()}.` }, etag: '', oauthScopes: '' };
            }
            const headers = {
                Accept: accept,
                'X-GitHub-Api-Version': '2022-11-28',
            };
            if (token) headers.Authorization = `Bearer ${token}`;
            if (etag && method === 'GET') headers['If-None-Match'] = etag;
            if (body !== null) headers['Content-Type'] = 'application/json';
            const payload = body !== null ? JSON.stringify(body) : undefined;
            const controller = new globalThis.AbortController();
            let requestHandle = null;
            let timedOut = false;

            return new Promise((resolve, reject) => {
                let settled = false;
                const finish = (error, result) => {
                    if (settled) return;
                    settled = true;
                    globalThis.clearTimeout(timer);
                    signal?.removeEventListener('abort', cancel);
                    if (error) reject(error);
                    else resolve(result);
                };
                const cancel = () => {
                    finish(new Error(timedOut ? 'GitHub API request timed out.' : 'GitHub API request cancelled.'));
                    controller.abort();
                    try { requestHandle?.abort?.(); } catch { /* already ended */ }
                };
                const timer = globalThis.setTimeout(() => { timedOut = true; cancel(); }, timeoutMs);
                signal?.addEventListener('abort', cancel, { once: true });
                try {
                    if (typeof GM_xmlhttpRequest === 'function') {
                        requestHandle = GM_xmlhttpRequest({
                            method, url, headers, data: payload, timeout: timeoutMs,
                            onload: (res) => {
                                if (settled) return;
                                try {
                                    const responseHeaders = parseRawResponseHeaders(res.responseHeaders);
                                    finish(null, normalizeGitHubResponse(res.status, res.responseText || '', (name) => responseHeaders[name] || ''));
                                } catch { finish(new Error('Invalid GitHub API response.')); }
                            },
                            onerror: () => finish(new Error('Network error contacting GitHub API.')),
                            ontimeout: () => finish(new Error('GitHub API request timed out.')),
                            onabort: () => finish(new Error('GitHub API request cancelled.')),
                        });
                    } else {
                        fetch(url, { method, headers, body: payload, signal: controller.signal, credentials: 'omit' }).then(async (res) => {
                            const text = res.status === 304 ? '' : await res.text();
                            if (settled) return;
                            finish(null, normalizeGitHubResponse(res.status, text, (name) => res.headers?.get?.(name) || ''));
                        }).catch(() => finish(new Error('Network error contacting GitHub API.')));
                    }
                } catch {
                    finish(new Error('Network error contacting GitHub API.'));
                }
            });
        }

        async function findExistingHelperGist(token, filename = DEFAULT_GIST_FILENAME) {
            if (!token) return null;
            const res = await githubApiRequest({ url: 'https://api.github.com/gists?per_page=100', method: 'GET', token });
            if (!res.ok || !Array.isArray(res.json)) {
                throw new Error(formatGitHubError(res.status, res.json?.message, 'gist'));
            }
            const found = res.json.find((g) => {
                if (!g || !g.files) return false;
                if (Object.prototype.hasOwnProperty.call(g.files, filename)) return true;
                if (typeof g.description === 'string' && g.description.includes('Artificial Analysis Leaderboard Helper Config')) return true;
                return false;
            });
            return found ? { id: found.id, htmlUrl: found.html_url || `https://gist.github.com/${found.id}`, updatedAt: found.updated_at || '' } : null;
        }

        async function createHelperSecretGist(token, filename, contentStr) {
            const res = await githubApiRequest({
                url: 'https://api.github.com/gists',
                method: 'POST',
                token,
                body: {
                    description: GIST_DESCRIPTION,
                    public: false,
                    files: {
                        [filename]: { content: contentStr },
                    },
                },
            });
            if (!res.ok || !res.json || !res.json.id) {
                throw new Error(formatGitHubError(res.status, res.json?.message, 'gist'));
            }
            return {
                id: res.json.id,
                htmlUrl: res.json.html_url || `https://gist.github.com/${res.json.id}`,
                updatedAt: res.json.updated_at || new Date().toISOString(),
                etag: res.etag || '',
            };
        }

        async function fetchRemoteConfigFromProvider(cfgGh, { useEtag = false } = {}) {
            if (cfgGh.mode === 'gist') {
                let gistId = cfgGh.gistId;
                if (!gistId && cfgGh.token) {
                    const discovered = await findExistingHelperGist(cfgGh.token, cfgGh.gistFilename);
                    if (discovered) {
                        gistId = discovered.id;
                        githubSyncConfig.gistId = gistId;
                        saveGitHubSyncConfig();
                    }
                }
                if (!gistId) {
                    return { missing: true, mode: 'gist' };
                }
                const res = await githubApiRequest({
                    url: `https://api.github.com/gists/${encodeURIComponent(gistId)}`,
                    method: 'GET',
                    token: cfgGh.token,
                    etag: useEtag ? cfgGh.lastRemoteEtag : '',
                });
                if (res.notModified) {
                    return { notModified: true, mode: 'gist', gistId };
                }
                if (!res.ok || !res.json || !res.json.files) {
                    throw new Error(formatGitHubError(res.status, res.json?.message, 'gist'));
                }
                const files = res.json.files;
                const fileObj =
                    files[cfgGh.gistFilename] ||
                    Object.values(files).find((f) => f && typeof f.filename === 'string' && f.filename.endsWith('.json')) ||
                    Object.values(files)[0];
                if (!fileObj) {
                    throw new Error('Secret Gist does not contain a config JSON file.');
                }
                let rawText = typeof fileObj.content === 'string' ? fileObj.content : '';
                if (fileObj.truncated && fileObj.raw_url) {
                    const rawRes = await githubApiRequest({ url: fileObj.raw_url, method: 'GET', token: cfgGh.token, accept: '*/*' });
                    if (rawRes.ok) rawText = rawRes.text;
                }
                const parsed = JSON.parse(rawText);
                validateConfigForImport(parsed);
                return {
                    missing: false,
                    notModified: false,
                    mode: 'gist',
                    gistId,
                    parsed,
                    remoteHash: computeConfigHash(parsed),
                    remoteUpdatedAt: res.json.updated_at || '',
                    etag: res.etag || '',
                    sourceLabel: `Secret Gist (${gistId.slice(0, 8)}…)`,
                };
            }

            // Repo mode (GitHub Contents API)
            const url = `https://api.github.com/repos/${cfgGh.repo}/contents/${encodeRepoPath(cfgGh.configPath)}?ref=${encodeURIComponent(cfgGh.branch)}`;
            const res = await githubApiRequest({
                url,
                method: 'GET',
                token: cfgGh.token,
                etag: useEtag ? cfgGh.lastRemoteEtag : '',
            });
            if (res.notModified) {
                return { notModified: true, mode: 'repo' };
            }
            if (res.status === 404) {
                return { missing: true, mode: 'repo' };
            }
            if (!res.ok || !res.json || typeof res.json.content !== 'string') {
                throw new Error(formatGitHubError(res.status, res.json?.message, 'repo'));
            }
            const decoded = base64ToUtf8(res.json.content);
            const parsed = JSON.parse(decoded);
            validateConfigForImport(parsed);
            return {
                missing: false,
                notModified: false,
                mode: 'repo',
                sha: res.json.sha || '',
                parsed,
                remoteHash: computeConfigHash(parsed),
                remoteUpdatedAt: res.json.sha || '',
                etag: res.etag || '',
                sourceLabel: `${cfgGh.repo}/${cfgGh.configPath}`,
            };
        }

        async function pushConfigToProvider(cfgGh, configObj) {
            const configPayload = JSON.stringify(configObj, null, 2) + '\n';
            if (cfgGh.mode === 'gist') {
                let gistId = cfgGh.gistId;
                if (!gistId) {
                    const discovered = await findExistingHelperGist(cfgGh.token, cfgGh.gistFilename);
                    if (discovered) {
                        gistId = discovered.id;
                        githubSyncConfig.gistId = gistId;
                    }
                }
                if (!gistId) {
                    const created = await createHelperSecretGist(cfgGh.token, cfgGh.gistFilename, configPayload);
                    githubSyncConfig.gistId = created.id;
                    return {
                        created: true,
                        gistId: created.id,
                        remoteUpdatedAt: created.updatedAt,
                        etag: created.etag,
                        targetLabel: `Secret Gist (${created.id.slice(0, 8)}…)`,
                    };
                }
                const patchRes = await githubApiRequest({
                    url: `https://api.github.com/gists/${encodeURIComponent(gistId)}`,
                    method: 'PATCH',
                    token: cfgGh.token,
                    body: {
                        description: GIST_DESCRIPTION,
                        files: {
                            [cfgGh.gistFilename]: { content: configPayload },
                        },
                    },
                });
                if (!patchRes.ok || !patchRes.json) {
                    throw new Error(formatGitHubError(patchRes.status, patchRes.json?.message, 'gist'));
                }
                return {
                    created: false,
                    gistId,
                    remoteUpdatedAt: patchRes.json.updated_at || new Date().toISOString(),
                    etag: patchRes.etag || '',
                    targetLabel: `Secret Gist (${gistId.slice(0, 8)}…)`,
                };
            }

            // Repo mode (GitHub Contents API)
            const baseUrl = `https://api.github.com/repos/${cfgGh.repo}/contents/${encodeRepoPath(cfgGh.configPath)}`;
            let existingSha = null;
            const headRes = await githubApiRequest({ url: `${baseUrl}?ref=${encodeURIComponent(cfgGh.branch)}`, method: 'GET', token: cfgGh.token });
            if (headRes.ok && headRes.json && headRes.json.sha) {
                existingSha = headRes.json.sha;
            } else if (headRes.status !== 404) {
                throw new Error(formatGitHubError(headRes.status, headRes.json?.message, 'repo'));
            }
            const putBody = {
                message: `chore(aa-helper): sync config (${formatExportTimestamp().displayStamp})`,
                content: utf8ToBase64(configPayload),
                branch: cfgGh.branch,
                ...(existingSha ? { sha: existingSha } : {}),
            };
            const putRes = await githubApiRequest({ url: baseUrl, method: 'PUT', token: cfgGh.token, body: putBody });
            if (!putRes.ok) {
                throw new Error(formatGitHubError(putRes.status, putRes.json?.message, 'repo'));
            }
            return {
                created: !existingSha,
                remoteUpdatedAt: putRes.json?.content?.sha || '',
                etag: putRes.etag || '',
                targetLabel: `${cfgGh.repo}/${cfgGh.configPath}`,
            };
        }

        async function pullConfigFromGitHub({ silent = false, force = false, mergePresets = false } = {}) {
            if (IS_EXPORTED_SNAPSHOT || githubSyncBusy) return false;
            const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
            if (cfgGh.mode === 'gist' && !cfgGh.token && !cfgGh.gistId) {
                configPanelStatus = { ok: false, text: 'Enter your GitHub Token (scope: gist) in Config → Sync before pulling.' };
                if (!silent) {
                    showToast('GitHub Token required for Secret Gist Sync. Opening Config tab…', 'warning', 6000);
                    openPanel('config', null, { toggle: false });
                }
                return false;
            }
            githubSyncBusy = true;
            lastSyncErrorText = '';
            updateFloatingUI();
            try {
                const remote = await fetchRemoteConfigFromProvider(cfgGh, { useEtag: !force });
                if (remote.notModified) {
                    githubSyncConfig.lastSyncAt = new Date().toISOString();
                    githubSyncConfig.lastSyncAction = 'noop';
                    saveGitHubSyncConfig();
                    configPanelStatus = { ok: true, text: 'Already up to date with remote config (304 Not Modified).' };
                    if (!silent) showToast('Config is already up to date.', 'info', 3000);
                    renderActivePanel();
                    return true;
                }
                if (remote.missing) {
                    throw new Error(
                        cfgGh.mode === 'gist'
                            ? 'No Secret Gist found yet. Click "Push config" or "Connect & Auto-Setup" to create one automatically.'
                            : formatGitHubError(404, '', 'repo')
                    );
                }
                const prevConfig = exportUserConfigObject();
                const localHash = computeConfigHash(prevConfig);
                if (!force && !mergePresets && remote.remoteHash === localHash) {
                    githubSyncConfig.lastSyncAt = new Date().toISOString();
                    githubSyncConfig.lastSyncAction = 'noop';
                    githubSyncConfig.lastSyncedHash = localHash;
                    githubSyncConfig.lastRemoteUpdatedAt = remote.remoteUpdatedAt || githubSyncConfig.lastRemoteUpdatedAt;
                    githubSyncConfig.lastRemoteEtag = remote.etag || githubSyncConfig.lastRemoteEtag;
                    saveGitHubSyncConfig();
                    pendingSyncConflict = null;
                    configPanelStatus = { ok: true, text: `Already in sync with ${remote.sourceLabel}.` };
                    if (!silent) showToast(`Config already matches ${remote.sourceLabel}.`, 'info', 3000);
                    renderActivePanel();
                    return true;
                }

                const diffSummary = summarizeConfigDiff(prevConfig, remote.parsed);
                isApplyingRemoteConfig = true;
                try {
                    importUserConfigObject(remote.parsed, { mergePresets });
                } finally {
                    isApplyingRemoteConfig = false;
                }
                const appliedHash = computeConfigHash();
                githubSyncConfig.lastSyncAt = new Date().toISOString();
                githubSyncConfig.lastSyncAction = 'pull';
                githubSyncConfig.lastSyncedHash = appliedHash;
                githubSyncConfig.lastRemoteUpdatedAt = remote.remoteUpdatedAt || '';
                githubSyncConfig.lastRemoteEtag = remote.etag || '';
                saveGitHubSyncConfig();
                pendingSyncConflict = null;
                configPanelStatus = { ok: true, text: `Pulled config from ${remote.sourceLabel} (${diffSummary}).` };
                await fullSync();
                renderActivePanel();
                showToast(
                    silent ? `Auto-synced config from ${remote.sourceLabel}.` : `Pulled config from ${remote.sourceLabel} (${diffSummary}).`,
                    'success',
                    10000,
                    {
                        label: 'Undo',
                        onClick: () => {
                            try {
                                isApplyingRemoteConfig = true;
                                importUserConfigObject(prevConfig);
                                isApplyingRemoteConfig = false;
                                configPanelStatus = { ok: true, text: 'Restored previous local config.' };
                                fullSync();
                                renderActivePanel();
                            } catch {
                                isApplyingRemoteConfig = false;
                            }
                        },
                    }
                );
                return true;
            } catch (err) {
                const msg = err?.message || String(err);
                lastSyncErrorText = msg;
                configPanelStatus = { ok: false, text: `Pull failed: ${msg}` };
                if (!silent) showToast(`Sync Pull failed: ${msg}`, 'error', 7000);
                renderActivePanel();
                return false;
            } finally {
                githubSyncBusy = false;
                updateFloatingUI();
            }
        }

        async function pushConfigToGitHub({ force = false, silent = false } = {}) {
            if (IS_EXPORTED_SNAPSHOT || githubSyncBusy) return false;
            const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
            if (!cfgGh.token) {
                configPanelStatus = {
                    ok: false,
                    text: cfgGh.mode === 'gist'
                        ? 'Enter a GitHub Token (scope: gist) in Config → Sync before pushing.'
                        : 'Enter a GitHub Fine-grained PAT (Contents: Read & Write) in Config → Sync before pushing.',
                };
                if (!silent) {
                    showToast('GitHub Token required to push config. Opening Config tab…', 'warning', 6000);
                    openPanel('config', null, { toggle: false });
                }
                return false;
            }
            const currentObj = exportUserConfigObject();
            const currentHash = computeConfigHash(currentObj);
            if (!force && cfgGh.lastSyncedHash && currentHash === cfgGh.lastSyncedHash && (cfgGh.mode !== 'gist' || cfgGh.gistId)) {
                configPanelStatus = { ok: true, text: 'No local changes to push — already in sync.' };
                if (!silent) showToast('No local changes to push.', 'info', 3000);
                renderActivePanel();
                return true;
            }
            githubSyncBusy = true;
            lastSyncErrorText = '';
            updateFloatingUI();
            try {
                const pushed = await pushConfigToProvider(cfgGh, currentObj);
                githubSyncConfig.lastSyncAt = new Date().toISOString();
                githubSyncConfig.lastSyncAction = 'push';
                githubSyncConfig.lastSyncedHash = currentHash;
                githubSyncConfig.lastRemoteUpdatedAt = pushed.remoteUpdatedAt || '';
                githubSyncConfig.lastRemoteEtag = pushed.etag || '';
                saveGitHubSyncConfig();
                pendingSyncConflict = null;
                const msg = pushed.created
                    ? `Created ${pushed.targetLabel} and pushed config.`
                    : `Pushed config to ${pushed.targetLabel}.`;
                configPanelStatus = { ok: true, text: msg };
                renderActivePanel();
                if (!silent) showToast(msg, 'success');
                return true;
            } catch (err) {
                const msg = err?.message || String(err);
                lastSyncErrorText = msg;
                configPanelStatus = { ok: false, text: `Push failed: ${msg}` };
                if (!silent) showToast(`Sync Push failed: ${msg}`, 'error', 7000);
                renderActivePanel();
                return false;
            } finally {
                githubSyncBusy = false;
                updateFloatingUI();
            }
        }

        async function smartSyncConfig({ silent = false, preferPushOnFirst = false } = {}) {
            if (IS_EXPORTED_SNAPSHOT || githubSyncBusy) return { status: 'busy' };
            const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
            if (!cfgGh.token && cfgGh.mode === 'gist' && !cfgGh.gistId) {
                configPanelStatus = { ok: false, text: 'Paste your GitHub Token (scope: gist) in Config → Sync to start syncing.' };
                if (!silent) {
                    showToast('Setup GitHub Token first. Opening Config tab…', 'warning', 5500);
                    openPanel('config', null, { toggle: false });
                }
                return { status: 'needs-setup' };
            }
            githubSyncBusy = true;
            lastSyncErrorText = '';
            updateFloatingUI();
            try {
                const localObj = exportUserConfigObject();
                const localHash = computeConfigHash(localObj);
                const remote = await fetchRemoteConfigFromProvider(cfgGh, { useEtag: Boolean(cfgGh.lastSyncedHash && localHash === cfgGh.lastSyncedHash) });

                if (remote.notModified) {
                    githubSyncConfig.lastSyncAt = new Date().toISOString();
                    githubSyncConfig.lastSyncAction = 'noop';
                    saveGitHubSyncConfig();
                    pendingSyncConflict = null;
                    configPanelStatus = { ok: true, text: 'Already in sync (remote unchanged).' };
                    if (!silent) showToast('Config is already in sync.', 'info', 2800);
                    renderActivePanel();
                    return { status: 'noop' };
                }

                // Remote doesn't exist yet -> auto-create & push!
                if (remote.missing) {
                    if (!cfgGh.token) {
                        throw new Error('Remote config not found and no GitHub Token configured to create it.');
                    }
                    const pushed = await pushConfigToProvider(cfgGh, localObj);
                    githubSyncConfig.lastSyncAt = new Date().toISOString();
                    githubSyncConfig.lastSyncAction = 'push';
                    githubSyncConfig.lastSyncedHash = localHash;
                    githubSyncConfig.lastRemoteUpdatedAt = pushed.remoteUpdatedAt || '';
                    githubSyncConfig.lastRemoteEtag = pushed.etag || '';
                    saveGitHubSyncConfig();
                    pendingSyncConflict = null;
                    const msg = `Auto-created ${pushed.targetLabel} and synced your current config.`;
                    configPanelStatus = { ok: true, text: msg };
                    renderActivePanel();
                    if (!silent) showToast(msg, 'success', 6000);
                    return { status: 'created-and-pushed', gistId: pushed.gistId || '' };
                }

                // Already identical!
                if (remote.remoteHash === localHash) {
                    githubSyncConfig.lastSyncAt = new Date().toISOString();
                    githubSyncConfig.lastSyncAction = 'noop';
                    githubSyncConfig.lastSyncedHash = localHash;
                    githubSyncConfig.lastRemoteUpdatedAt = remote.remoteUpdatedAt || '';
                    githubSyncConfig.lastRemoteEtag = remote.etag || '';
                    saveGitHubSyncConfig();
                    pendingSyncConflict = null;
                    configPanelStatus = { ok: true, text: `Already in sync with ${remote.sourceLabel}.` };
                    if (!silent) showToast('Config is already in sync.', 'info', 2800);
                    renderActivePanel();
                    return { status: 'noop' };
                }

                const lastHash = cfgGh.lastSyncedHash || '';
                const localChanged = Boolean(lastHash) && localHash !== lastHash;
                const remoteChanged = !lastHash || remote.remoteHash !== lastHash;

                // Case 1: Only local changed -> Push!
                if (localChanged && !remoteChanged && cfgGh.token) {
                    const pushed = await pushConfigToProvider(cfgGh, localObj);
                    githubSyncConfig.lastSyncAt = new Date().toISOString();
                    githubSyncConfig.lastSyncAction = 'push';
                    githubSyncConfig.lastSyncedHash = localHash;
                    githubSyncConfig.lastRemoteUpdatedAt = pushed.remoteUpdatedAt || '';
                    githubSyncConfig.lastRemoteEtag = pushed.etag || '';
                    saveGitHubSyncConfig();
                    pendingSyncConflict = null;
                    configPanelStatus = { ok: true, text: `Auto-pushed local changes to ${pushed.targetLabel}.` };
                    renderActivePanel();
                    if (!silent) showToast(`Synced (pushed) to ${pushed.targetLabel}.`, 'success', 4000);
                    return { status: 'pushed' };
                }

                // Case 2: Only remote changed (or first sync when not preferring push) -> Pull!
                if ((!localChanged && remoteChanged) || (!lastHash && !preferPushOnFirst)) {
                    const diffSummary = summarizeConfigDiff(localObj, remote.parsed);
                    isApplyingRemoteConfig = true;
                    try {
                        importUserConfigObject(remote.parsed);
                    } finally {
                        isApplyingRemoteConfig = false;
                    }
                    const appliedHash = computeConfigHash();
                    githubSyncConfig.lastSyncAt = new Date().toISOString();
                    githubSyncConfig.lastSyncAction = 'pull';
                    githubSyncConfig.lastSyncedHash = appliedHash;
                    githubSyncConfig.lastRemoteUpdatedAt = remote.remoteUpdatedAt || '';
                    githubSyncConfig.lastRemoteEtag = remote.etag || '';
                    saveGitHubSyncConfig();
                    pendingSyncConflict = null;
                    configPanelStatus = { ok: true, text: `Synced (pulled) from ${remote.sourceLabel}: ${diffSummary}.` };
                    await fullSync();
                    renderActivePanel();
                    showToast(
                        silent ? `Auto-synced config from ${remote.sourceLabel}.` : `Synced (pulled) from ${remote.sourceLabel}.`,
                        'success',
                        10000,
                        {
                            label: 'Undo',
                            onClick: () => {
                                try {
                                    isApplyingRemoteConfig = true;
                                    importUserConfigObject(localObj);
                                    isApplyingRemoteConfig = false;
                                    configPanelStatus = { ok: true, text: 'Restored previous local config.' };
                                    fullSync();
                                    renderActivePanel();
                                } catch {
                                    isApplyingRemoteConfig = false;
                                }
                            },
                        }
                    );
                    return { status: 'pulled' };
                }

                // Case 3: Both local AND remote changed -> Conflict! Ask user safely.
                const diffSummary = summarizeConfigDiff(localObj, remote.parsed);
                pendingSyncConflict = {
                    remoteConfig: remote.parsed,
                    remoteHash: remote.remoteHash,
                    remoteUpdatedAt: remote.remoteUpdatedAt || '',
                    remoteEtag: remote.etag || '',
                    sourceLabel: remote.sourceLabel,
                    summary: diffSummary,
                };
                configPanelStatus = {
                    ok: false,
                    text: `Sync conflict detected (${diffSummary}). Choose how to resolve below.`,
                };
                renderActivePanel();
                showToast('Sync conflict detected — choose Keep Local, Use Remote, or Merge in Config tab.', 'warning', 9000, {
                    label: 'Resolve',
                    onClick: () => openPanel('config', null, { toggle: false }),
                });
                return { status: 'conflict', summary: diffSummary };
            } catch (err) {
                const msg = err?.message || String(err);
                lastSyncErrorText = msg;
                configPanelStatus = { ok: false, text: `Smart Sync failed: ${msg}` };
                if (!silent) showToast(`Smart Sync failed: ${msg}`, 'error', 7000);
                renderActivePanel();
                return { status: 'error', error: msg };
            } finally {
                githubSyncBusy = false;
                updateFloatingUI();
            }
        }

        async function resolveSyncConflict(strategy) {
            if (!pendingSyncConflict) return false;
            const conflict = pendingSyncConflict;
            if (strategy === 'push') {
                pendingSyncConflict = null;
                return pushConfigToGitHub({ force: true });
            }
            if (strategy === 'pull') {
                pendingSyncConflict = null;
                return pullConfigFromGitHub({ force: true });
            }
            if (strategy === 'merge') {
                const prevConfig = exportUserConfigObject();
                isApplyingRemoteConfig = true;
                try {
                    importUserConfigObject(conflict.remoteConfig, { mergePresets: true });
                } finally {
                    isApplyingRemoteConfig = false;
                }
                pendingSyncConflict = null;
                await fullSync();
                const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
                if (cfgGh.token) {
                    return pushConfigToGitHub({ force: true });
                }
                githubSyncConfig.lastSyncedHash = computeConfigHash();
                saveGitHubSyncConfig();
                configPanelStatus = { ok: true, text: 'Merged remote config with local presets.' };
                renderActivePanel();
                showToast('Merged remote config with local presets.', 'success', 8000, {
                    label: 'Undo',
                    onClick: () => {
                        isApplyingRemoteConfig = true;
                        importUserConfigObject(prevConfig);
                        isApplyingRemoteConfig = false;
                        fullSync();
                        renderActivePanel();
                    },
                });
                return true;
            }
            return false;
        }

        async function testGitHubSyncConnection({ autoSetup = false } = {}) {
            if (IS_EXPORTED_SNAPSHOT || githubSyncBusy) return false;
            const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
            if (!cfgGh.token) {
                configPanelStatus = { ok: false, text: 'Please paste your GitHub Token first.' };
                showToast('Paste your GitHub Token first.', 'warning', 5000);
                renderActivePanel();
                return false;
            }
            githubSyncBusy = true;
            lastSyncErrorText = '';
            updateFloatingUI();
            try {
                const userRes = await githubApiRequest({ url: 'https://api.github.com/user', method: 'GET', token: cfgGh.token });
                if (!userRes.ok || !userRes.json) {
                    throw new Error(formatGitHubError(userRes.status, userRes.json?.message, cfgGh.mode));
                }
                const login = userRes.json.login || 'GitHub user';
                const scopes = userRes.oauthScopes || '';
                if (cfgGh.mode === 'gist' && scopes && !scopes.split(',').map((s) => s.trim()).includes('gist')) {
                    throw new Error(`Authenticated as @${login}, but this token is missing the "gist" scope (scopes: ${scopes}).`);
                }

                if (cfgGh.mode === 'gist') {
                    let gistId = cfgGh.gistId;
                    let foundMsg = '';
                    if (!gistId) {
                        const existing = await findExistingHelperGist(cfgGh.token, cfgGh.gistFilename);
                        if (existing) {
                            gistId = existing.id;
                            githubSyncConfig.gistId = gistId;
                            saveGitHubSyncConfig();
                            foundMsg = ` Found existing Secret Gist (${gistId.slice(0, 8)}…).`;
                        }
                    } else {
                        const gRes = await githubApiRequest({ url: `https://api.github.com/gists/${encodeURIComponent(gistId)}`, method: 'GET', token: cfgGh.token });
                        if (!gRes.ok) throw new Error(formatGitHubError(gRes.status, gRes.json?.message, 'gist'));
                        foundMsg = ` Connected to Secret Gist (${gistId.slice(0, 8)}…).`;
                    }

                    if (autoSetup) {
                        githubSyncBusy = false;
                        updateFloatingUI();
                        const syncRes = await smartSyncConfig({ silent: false });
                        if (syncRes.status === 'created-and-pushed' || syncRes.status === 'pulled' || syncRes.status === 'pushed' || syncRes.status === 'noop') {
                            configPanelStatus = {
                                ok: true,
                                text: `Connected as @${login}!${foundMsg || (syncRes.gistId ? ` Created Secret Gist (${syncRes.gistId.slice(0, 8)}…).` : '')} Ready for 1-click & Auto-Sync.`,
                            };
                            renderActivePanel();
                            return true;
                        }
                        return syncRes.status !== 'error';
                    }

                    configPanelStatus = {
                        ok: true,
                        text: `Connected as @${login}!${foundMsg || ' No Secret Gist yet — click "Connect & Auto-Setup" or "Smart Sync" to create one automatically.'}`,
                    };
                    showToast(`Connected as @${login}.`, 'success');
                    renderActivePanel();
                    return true;
                }

                // Repo mode connection test
                const repoRes = await githubApiRequest({ url: `https://api.github.com/repos/${cfgGh.repo}`, method: 'GET', token: cfgGh.token });
                if (!repoRes.ok) throw new Error(formatGitHubError(repoRes.status, repoRes.json?.message, 'repo'));
                configPanelStatus = { ok: true, text: `Connected as @${login} to repo ${cfgGh.repo} (${repoRes.json?.private ? 'Private' : 'Public'}).` };
                showToast(`Connected as @${login} to ${cfgGh.repo}.`, 'success');
                renderActivePanel();
                return true;
            } catch (err) {
                const msg = err?.message || String(err);
                lastSyncErrorText = msg;
                configPanelStatus = { ok: false, text: `Connection test failed: ${msg}` };
                showToast(`Connection failed: ${msg}`, 'error', 7000);
                renderActivePanel();
                return false;
            } finally {
                githubSyncBusy = false;
                updateFloatingUI();
            }
        }

        const SCRIPT_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

        function isTypingIn(container) {
            if (typeof document === 'undefined' || !container) return false;
            const el = document.activeElement;
            return Boolean(el && container.contains(el) && el.matches && el.matches('input, textarea, select, [contenteditable="true"]'));
        }

        function isScriptCheckDue(nowMs = Date.now()) {
            if (nowMs < scriptCheckRetryAt || nowMs < githubRateLimitUntil) return false;
            const last = Date.parse(githubSyncConfig.lastScriptCheckAt || '');
            return !Number.isFinite(last) || nowMs - last > SCRIPT_CHECK_INTERVAL_MS || last > nowMs;
        }

        function getScriptContentsApiUrl(cfgGh) {
            return `https://api.github.com/repos/${cfgGh.repo}/contents/${encodeRepoPath(cfgGh.scriptPath)}?ref=${encodeURIComponent(cfgGh.branch)}`;
        }

        function formatScriptUpdateError(status, message, cfgGh) {
            if (status === 404) {
                return cfgGh.updateToken
                    ? 'GitHub could not find the script. Check that the update token has read access to this repository and that the path is correct.'
                    : 'GitHub could not find the script. If the repository is private, add a read-only update token in Config → Script updates.';
            }
            if (status === 401) return 'GitHub rejected the token. It may have expired. Create a new one and save it in Config.';
            return formatGitHubError(status, message, 'repo');
        }

        function getAvailableUpdateVersion() {
            if (remoteScriptCheck?.hasUpdate && remoteScriptCheck.target === getScriptContentsApiUrl(githubSyncConfig)) return remoteScriptCheck.remoteVersion;
            const last = githubSyncConfig.lastRemoteVersion;
            return last && compareSemver(last, SCRIPT_VERSION) > 0 ? last : '';
        }

        async function checkScriptUpdateFromGitHub({ silent = false } = {}) {
            if (IS_EXPORTED_SNAPSHOT || githubSyncBusy) return null;
            const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
            const token = cfgGh.updateToken || cfgGh.token;
            githubSyncBusy = true;
            updateFloatingUI();
            try {
                const rawUrl = `https://raw.githubusercontent.com/${cfgGh.repo}/${encodeURIComponent(cfgGh.branch)}/${encodeRepoPath(cfgGh.scriptPath)}`;
                const target = getScriptContentsApiUrl(cfgGh);
                const cached = remoteScriptCheck?.target === target ? remoteScriptCheck : null;
                const res = await githubApiRequest({ url: target, method: 'GET', token, etag: cached?.etag || '' });
                const sameTarget = () => target === getScriptContentsApiUrl(githubSyncConfig) && token === (githubSyncConfig.updateToken || githubSyncConfig.token);
                if (!sameTarget()) return null;
                if (res.notModified && cached) {
                    githubSyncConfig.lastScriptCheckAt = new Date().toISOString();
                    scriptCheckRetryAt = 0;
                    if (!silent) configPanelStatus = { ok: true, text: 'Script update status unchanged.' };
                    return cached;
                }
                if (!res.ok || !res.json) {
                    throw new Error(formatScriptUpdateError(res.status, res.json?.message, cfgGh));
                }
                let scriptText = '';
                if (typeof res.json.content === 'string' && res.json.content.trim()) {
                    scriptText = base64ToUtf8(res.json.content);
                } else if (res.json.download_url) {
                    const rawRes = await githubApiRequest({ url: res.json.download_url, method: 'GET', token, accept: '*/*' });
                    if (!rawRes.ok) throw new Error(formatScriptUpdateError(rawRes.status, '', cfgGh));
                    scriptText = rawRes.text;
                } else {
                    throw new Error('Could not read remote userscript content.');
                }
                if (!sameTarget()) return null;
                const remoteVersion = parseUserscriptVersion(scriptText);
                if (!remoteVersion) throw new Error('Could not find @version in remote userscript.');
                const hasUpdate = compareSemver(remoteVersion, SCRIPT_VERSION) > 0;
                remoteScriptCheck = {
                    remoteVersion,
                    hasUpdate,
                    rawUrl,
                    contentText: scriptText,
                    checkedAt: new Date().toISOString(),
                    etag: res.etag,
                    target,
                };
                githubSyncConfig.lastRemoteVersion = remoteVersion;
                githubSyncConfig.lastScriptCheckAt = remoteScriptCheck.checkedAt;
                scriptCheckRetryAt = 0;
                const statusMsg = hasUpdate
                    ? `Version ${remoteVersion} is available (installed: v${SCRIPT_VERSION}).`
                    : `Script is up to date (v${SCRIPT_VERSION}).`;
                if (!silent) configPanelStatus = { ok: true, text: statusMsg };
                if (!silent || hasUpdate) {
                    showToast(
                        statusMsg,
                        hasUpdate ? 'info' : 'success',
                        hasUpdate ? 10000 : 4500,
                        hasUpdate ? { label: 'Install', onClick: () => installScriptUpdateFromGitHub() } : null
                    );
                }
                return remoteScriptCheck;
            } catch (err) {
                const msg = err?.message || String(err);
                scriptCheckRetryAt = Date.now() + 60000;
                if (!silent) {
                    configPanelStatus = { ok: false, text: `Script update check failed: ${msg}` };
                    showToast(`Script update check failed: ${msg}`, 'error', 9000);
                }
                return null;
            } finally {
                saveGitHubSyncConfig();
                githubSyncBusy = false;
                if (activePanel === 'config' && !isTypingIn(document.getElementById('aa-helper-panel'))) renderActivePanel();
                updateFloatingUI();
            }
        }

        function downloadScriptFile(scriptText, version) {
            const blob = new Blob([scriptText], { type: 'text/javascript;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `aa-leaderboard-helper-v${version || 'latest'}.user.js`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            showToast('Downloaded updated .user.js — drag it onto the Tampermonkey dashboard to install.', 'info', 9000);
        }

        // Private repositories need a short-lived authenticated download_url issued by the GitHub Contents API.
        async function installScriptUpdateFromGitHub({ downloadFile = false } = {}) {
            if (IS_EXPORTED_SNAPSHOT) return;
            if (downloadFile) {
                const check = remoteScriptCheck?.contentText && remoteScriptCheck.target === getScriptContentsApiUrl(githubSyncConfig) ? remoteScriptCheck : await checkScriptUpdateFromGitHub();
                if (check?.contentText) downloadScriptFile(check.contentText, check.remoteVersion);
                return;
            }
            const cfgGh = normalizeGitHubSyncConfig(githubSyncConfig);
            const tab = window.open('about:blank', '_blank');
            if (tab) {
                try { tab.opener = null; } catch { /* sandboxed window */ }
            }
            let res;
            try {
                res = await githubApiRequest({ url: getScriptContentsApiUrl(cfgGh), method: 'GET', token: cfgGh.updateToken || cfgGh.token });
            } catch (err) {
                tab?.close();
                showToast('Could not open update. ' + (err?.message || 'Network error.'), 'error', 9000);
                return;
            }
            if (getScriptContentsApiUrl(cfgGh) !== getScriptContentsApiUrl(githubSyncConfig) ||
                (cfgGh.updateToken || cfgGh.token) !== (githubSyncConfig.updateToken || githubSyncConfig.token)) {
                tab?.close();
                showToast('Update settings changed. Please try again.', 'warning');
                return;
            }
            const url = res.ok ? res.json?.download_url : '';
            if (!url || !/^https:\/\/raw\.githubusercontent\.com\//.test(url)) {
                tab?.close();
                if (remoteScriptCheck?.contentText && remoteScriptCheck.target === getScriptContentsApiUrl(githubSyncConfig)) downloadScriptFile(remoteScriptCheck.contentText, remoteScriptCheck.remoteVersion);
                else showToast(`Could not open update. ${formatScriptUpdateError(res.status, res.json?.message, cfgGh)}`, 'error', 9000);
                return;
            }
            const finish = () => showToast('Confirm the update in the Tampermonkey tab, then reload this page.', 'info', 20000, { label: 'Reload page', onClick: () => location.reload() });
            if (tab) {
                tab.location.href = url;
                finish();
            } else {
                showToast('The browser blocked the install tab.', 'warning', 12000, { label: 'Open it', onClick: () => { window.open(url, '_blank'); finish(); } });
            }
        }
        let lastPanelOpener = null;
        let analysisDirty = false;
        let analysisDraft = null;
        let selectedWidthFieldId = '';
        const filterSectionOpen = {
            creators: true,
            variants: true,
            license: null,
            releaseDate: null,
            manual: true,
            params: null,
            numeric: null,
            special: null,
        };
        let filterCounts = { visible: 0, total: 0 };

        // Snapshot-only runtime structures
        let snapshotInitialized = false;
        const snapshotRowChildrenMap = new Map();
        const snapshotColGroups = [];
        const snapshotDetachedThs = new Map();
        const snapshotDetachedTds = new WeakMap();

        // ---------------------------------------------------------------------
        // Styles
        // ---------------------------------------------------------------------

        let toastCounter = 0;

        function showToast(message, type = 'info', durationMs = 4200, action = null) {
            try {
                if (!document.body || typeof document.createElement !== 'function') return;
                let container = document.getElementById('aa-helper-toast-container');
                if (!container) {
                    container = document.createElement('div');
                    container.id = 'aa-helper-toast-container';
                    container.setAttribute('role', 'status');
                    container.setAttribute('aria-live', 'polite');
                    document.body.appendChild(container);
                }
                const toast = document.createElement('div');
                const safeType = ['info', 'success', 'warning', 'error'].includes(type) ? type : 'info';
                toast.className = `aa-toast aa-toast-${safeType}`;
                toast.dataset.toastId = String(++toastCounter);
                const msgSpan = document.createElement('span');
                msgSpan.className = 'aa-toast-msg';
                msgSpan.textContent = String(message || '');
                toast.appendChild(msgSpan);
                const dismiss = () => {
                    if (dismissTimer) {
                        clearTimeout(dismissTimer);
                        dismissTimer = null;
                    }
                    if (toast.parentNode) toast.remove();
                };
                if (action && action.label && typeof action.onClick === 'function') {
                    const actionBtn = document.createElement('button');
                    actionBtn.type = 'button';
                    actionBtn.className = 'zk-toast__action';
                    actionBtn.textContent = String(action.label);
                    actionBtn.addEventListener('click', () => {
                        try {
                            action.onClick();
                        } finally {
                            dismiss();
                        }
                    });
                    toast.appendChild(actionBtn);
                }
                const closeBtn = document.createElement('button');
                closeBtn.type = 'button';
                closeBtn.className = 'aa-toast-close';
                closeBtn.setAttribute('aria-label', 'Dismiss notification');
                closeBtn.textContent = '×';
                closeBtn.addEventListener('click', dismiss);
                toast.appendChild(closeBtn);
                while (container.children.length >= 4 && container.firstElementChild) {
                    container.firstElementChild.remove();
                }
                container.appendChild(toast);
                let dismissTimer = null;
                let remainingMs = durationMs > 0 ? durationMs : 0;
                let timerStartedAt = 0;
                const startTimer = () => {
                    if (remainingMs <= 0) return;
                    timerStartedAt = Date.now();
                    dismissTimer = setTimeout(dismiss, remainingMs);
                };
                const pauseTimer = () => {
                    if (!dismissTimer) return;
                    clearTimeout(dismissTimer);
                    dismissTimer = null;
                    remainingMs = Math.max(800, remainingMs - (Date.now() - timerStartedAt));
                };
                if (remainingMs > 0) {
                    toast.addEventListener('mouseenter', pauseTimer);
                    toast.addEventListener('mouseleave', startTimer);
                    toast.addEventListener('focusin', pauseTimer);
                    toast.addEventListener('focusout', startTimer);
                    startTimer();
                }
            } catch {
                // ignore in headless/minimal mock environments
            }
        }

        function ensureHelperStyles() {
            if (document.getElementById('aa-helper-v2-styles')) return;
            const style = document.createElement('style');
            style.id = 'aa-helper-v2-styles';
            style.textContent = `
                #aa-helper-bar,
                #aa-helper-panel,
                #aa-helper-toast-container,
                #aa-helper-chips-bar,
                #aa-helper-cmdk,
                #aa-helper-view-menu,
                #aa-helper-export-menu,
                #aa-helper-sync-menu {
                    --zk-bg: #ffffff;
                    --zk-surface: #f8fafc;
                    --zk-surface-2: #f1f5f9;
                    --zk-border: #e2e8f0;
                    --zk-border-strong: #cbd5e1;
                    --zk-text: #0f172a;
                    --zk-text-2: #334155;
                    --zk-muted: #64748b;
                    --zk-accent: #4f46e5;
                    --zk-accent-hover: #4338ca;
                    --zk-accent-soft: #eef2ff;
                    --zk-accent-text: #3730a3;
                    --zk-success: #047857;
                    --zk-success-soft: #ecfdf5;
                    --zk-warning: #b45309;
                    --zk-warning-soft: #fffbeb;
                    --zk-danger: #b91c1c;
                    --zk-danger-soft: #fef2f2;
                    --zk-radius: 10px;
                    --zk-radius-sm: 6px;
                    --zk-shadow: 0 1px 2px rgba(15, 23, 42, 0.06), 0 8px 24px rgba(15, 23, 42, 0.10);
                    --zk-ring: 0 0 0 3px rgba(79, 70, 229, 0.35);
                    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
                    font-size: 13px;
                    line-height: 1.45;
                    color: var(--zk-text);
                    color-scheme: light;
                    box-sizing: border-box;
                }
                #aa-helper-bar *,
                #aa-helper-panel *,
                #aa-helper-toast-container *,
                #aa-helper-chips-bar *,
                #aa-helper-cmdk *,
                #aa-helper-view-menu *,
                #aa-helper-export-menu *,
                #aa-helper-sync-menu * {
                    box-sizing: border-box;
                }
                #aa-helper-bar [hidden],
                #aa-helper-panel [hidden],
                #aa-helper-cmdk [hidden],
                #aa-helper-view-menu [hidden],
                #aa-helper-export-menu [hidden],
                #aa-helper-sync-menu [hidden] {
                    display: none !important;
                }
                #aa-helper-panel input[type="checkbox"],
                #aa-helper-panel input[type="radio"] {
                    accent-color: var(--zk-accent);
                }
                .zk-num {
                    font-variant-numeric: tabular-nums;
                    text-align: right;
                }

                /* Table integration (light-only) */
                table[data-aa-helper-target] thead tr:nth-child(1) th:first-child,
                table[data-aa-helper-target] thead tr:nth-child(2) th:first-child,
                table[data-aa-helper-target] tbody tr td:first-child {
                    position: sticky !important;
                    left: 0;
                }
                body.aa-helper-zakki-on table[data-aa-helper-target] thead tr:nth-child(1) th:first-child,
                body.aa-helper-zakki-on table[data-aa-helper-target] thead tr:nth-child(2) th:first-child,
                body.aa-helper-zakki-on table[data-aa-helper-target] tbody tr td:first-child {
                    min-width: var(--zk-model-width, 235px) !important;
                    width: var(--zk-model-width, auto);
                    max-width: var(--zk-model-width, none);
                }
                table[data-aa-helper-target] tbody tr td:first-child {
                    z-index: 10 !important;
                    background-color: hsl(var(--background, 0 0% 100%));
                }
                body.aa-helper-zakki-on table[data-aa-helper-target] tbody tr td:first-child div.border-l-4:not(.border-transparent) {
                    text-wrap: normal !important;
                    white-space: nowrap;
                }
                body.aa-helper-zakki-on table[data-aa-helper-target] tbody tr td:first-child button[aria-expanded] {
                    white-space: nowrap;
                }
                body.aa-helper-zakki-on table[data-aa-helper-target] tbody tr td:first-child span.text-neutral-500::before {
                    content: "\\A";
                    white-space: pre;
                }
                body.aa-helper-zakki-on table[data-aa-helper-target] tbody tr td:first-child span.text-neutral-500 {
                    font-size: 11px;
                    line-height: 1.25;
                }
                body.aa-helper-hide-native table[data-aa-helper-target] thead tr:nth-child(1) th:not(:first-child):not([${ATTRS.zakkiSuper}]),
                body.aa-helper-hide-native table[data-aa-helper-target] thead tr:nth-child(2) th:not(:first-child):not([${ATTRS.zakkiCol}]),
                body.aa-helper-hide-native table[data-aa-helper-target] tbody tr td:not(:first-child):not([${ATTRS.zakkiCol}]) {
                    display: none !important;
                }
                /*
                 * Table color roles. Each meaning owns one channel, so they can be combined:
                 *   Zakki group   = indigo header (never the body cells)
                 *   Important ★   = amber column edges + bold values; faint amber fill only without heatmap
                 *   Heatmap       = the cell fill (inline style, set by applyConditionalFormatting)
                 *   Active ⚡      = green row bar + Model cell; faint green fill only without heatmap
                 *   Priority 📌    = amber row bar on the Model cell
                 * Body fills must NOT use !important: it would hide the inline heatmap and the jump flash.
                 */
                table[data-aa-helper-target] {
                    --zkt-group-bg: #eef2ff;
                    --zkt-group-head: #f5f7ff;
                    --zkt-group-line: #c7d2fe;
                    --zkt-group-text: #312e81;
                    --zkt-imp-fill: #fffbeb;
                    --zkt-imp-fill-hover: #fef3c7;
                    --zkt-imp-line: #fcd34d;
                    --zkt-imp-strong: #d97706;
                    --zkt-imp-text: #92400e;
                    --zkt-active-fill: #f6fef9;
                    --zkt-active-model: #ecfdf5;
                    --zkt-active-line: #6ee7b7;
                    --zkt-active-strong: #059669;
                    --zkt-drop: #4f46e5;
                }
                th[${ATTRS.zakkiSuper}] {
                    background: var(--zkt-group-bg) !important;
                    color: var(--zkt-group-text) !important;
                    font-weight: 700 !important;
                    border-right: 1px solid var(--zkt-group-line) !important;
                }
                th[${ATTRS.zakkiCol}] {
                    background-color: var(--zkt-group-head) !important;
                    color: #1e293b !important;
                    border-right: 1px solid #e0e7ff !important;
                    position: relative;
                }
                th[${ATTRS.zakkiCol}].zk-col-important {
                    background: var(--zkt-imp-fill-hover) !important;
                    color: var(--zkt-imp-text) !important;
                    border-right: 1px solid var(--zkt-imp-line) !important;
                    border-bottom: 2px solid var(--zkt-imp-strong) !important;
                }
                table[data-aa-helper-target] tbody tr td[${ATTRS.zakkiCol}].zk-col-important {
                    background-color: var(--zkt-imp-fill);
                    box-shadow: inset 1px 0 0 var(--zkt-imp-line), inset -1px 0 0 var(--zkt-imp-line);
                    font-weight: 600;
                }
                table[data-aa-helper-target] tbody tr:hover td[${ATTRS.zakkiCol}].zk-col-important {
                    background-color: var(--zkt-imp-fill-hover);
                }
                .zk-th-imp-btn {
                    position: absolute;
                    top: 0;
                    right: 0;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 24px;
                    height: 24px;
                    padding: 0;
                    border: none;
                    border-radius: 4px;
                    background: transparent;
                    color: #64748b;
                    cursor: pointer;
                    opacity: 0;
                    transition: opacity 0.12s ease, color 0.12s ease, background 0.12s ease;
                    z-index: 2;
                }
                th[${ATTRS.zakkiCol}]:hover .zk-th-imp-btn,
                th[${ATTRS.zakkiCol}]:focus-within .zk-th-imp-btn,
                .zk-th-imp-btn.is-important {
                    opacity: 1;
                }
                .zk-th-imp-btn:hover {
                    background: #fef3c7;
                    color: #d97706;
                }
                .zk-th-imp-btn.is-important {
                    color: #b45309;
                }
                /* Keep the sort arrows clear of the 24px ★ button. */
                th[${ATTRS.zakkiCol}]:not(.zk-th-one-word) .zk-th-btn {
                    padding-right: 24px;
                }
                .zk-th-imp-btn:focus-visible,
                .aa-row-act-btn:focus-visible,
                .aa-active-jump:focus-visible {
                    outline: 2px solid #4f46e5;
                    outline-offset: 1px;
                }
                .aa-zf-important.is-active {
                    background: #fef3c7 !important;
                    border-color: #f59e0b !important;
                    color: #b45309 !important;
                }
                .zk-th-btn {
                    cursor: pointer;
                }
                body.aa-helper-compact-headers table[data-aa-helper-target] thead tr:nth-child(1) th:first-child,
                body.aa-helper-compact-headers table[data-aa-helper-target] thead tr:nth-child(2) th:first-child,
                body.aa-helper-compact-headers table[data-aa-helper-target] tbody tr td:first-child {
                    min-width: var(--zk-model-width, 165px) !important;
                    width: var(--zk-model-width, auto);
                    max-width: var(--zk-model-width, 190px);
                }
                body.aa-helper-compact-headers table[data-aa-helper-target] thead tr:nth-child(1) th[${ATTRS.zakkiSuper}] {
                    padding: 2px 4px !important;
                }
                table[data-aa-helper-target] thead tr:nth-child(2) th[${ATTRS.zakkiCol}].zk-th-one-word {
                    height: auto !important;
                    min-height: 36px;
                    vertical-align: bottom !important;
                }
                table[data-aa-helper-target] thead tr:nth-child(2) th[${ATTRS.zakkiCol}].zk-th-one-word .zk-th-btn {
                    flex-direction: column !important;
                    justify-content: flex-end !important;
                    align-items: center !important;
                    white-space: normal !important;
                    padding: 4px 2px 3px !important;
                    gap: 2px !important;
                    width: 100%;
                }
                th[${ATTRS.zakkiCol}].zk-th-one-word .zk-th-label--compact {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 0;
                    font-size: 11px;
                    line-height: 1.2;
                    text-align: center;
                }
                th[${ATTRS.zakkiCol}].zk-th-one-word .zk-th-word {
                    display: block;
                    white-space: nowrap;
                }
                table[data-aa-helper-target] thead tr:nth-child(2) th[${ATTRS.zakkiCol}].zk-th-one-word .zk-th-btn svg {
                    flex-shrink: 0;
                }
                body.aa-helper-compact-headers table[data-aa-helper-target] tbody tr td[${ATTRS.zakkiCol}] {
                    padding: 4px 4px !important;
                    font-variant-numeric: tabular-nums;
                }
                .aa-zf-oneword {
                    padding: 0 5px !important;
                    min-width: 28px !important;
                    font-size: 10px !important;
                    font-weight: 700 !important;
                }
                .aa-zf-oneword.is-active {
                    background: var(--zk-accent-soft) !important;
                    border-color: var(--zk-accent) !important;
                    color: var(--zk-accent-text) !important;
                }
                .zk-dnd-item.aa-dnd-over-top {
                    box-shadow: inset 0 2px 0 0 #4f46e5;
                }
                .zk-dnd-item.aa-dnd-over-bottom {
                    box-shadow: inset 0 -2px 0 0 #4f46e5;
                }
                table[data-aa-helper-target] tbody tr[${ATTRS.priorityRow}="1"] td:first-child {
                    box-shadow: inset 3px 0 0 var(--zkt-imp-strong);
                }
                table[data-aa-helper-target] tbody tr[${ATTRS.activeRow}="1"] td {
                    background-color: var(--zkt-active-fill);
                }
                table[data-aa-helper-target] tbody tr[${ATTRS.activeRow}="1"] td:first-child {
                    box-shadow: inset 3px 0 0 var(--zkt-active-strong);
                    background-color: var(--zkt-active-model);
                }
                /* The site sets position and z-index inline on every cell, so these need !important. */
                table[data-aa-helper-target] tbody tr.aa-active-sticky td {
                    position: sticky !important;
                    top: var(--zkt-sticky-top);
                    z-index: 12 !important;
                }
                table[data-aa-helper-target] tbody tr.aa-active-sticky td:first-child {
                    z-index: 13 !important;
                }
                table[data-aa-helper-target] tbody td[data-aa-active-label]::before {
                    content: attr(data-aa-active-label);
                    display: block;
                    font-size: 10px;
                    font-weight: 700;
                    line-height: 1.3;
                    letter-spacing: 0.04em;
                    text-transform: uppercase;
                    color: #047857;
                }
                /* Stays next to the Model column, clear of the site's floating buttons on the right. */
                th[${ATTRS.zakkiSuper}] {
                    text-align: left !important;
                }
                .zk-super-label {
                    position: sticky;
                    left: calc(var(--zkt-model-w, 235px) + 8px);
                }
                table[data-aa-helper-target] tbody tr.aa-active-last td,
                table[data-aa-helper-target] tbody tr.aa-active-sticky-last td {
                    border-bottom: 2px solid var(--zkt-active-line);
                }
                table[data-aa-helper-target] tbody tr.aa-table-dnd-over-top td {
                    box-shadow: inset 0 2px 0 0 var(--zkt-drop) !important;
                }
                table[data-aa-helper-target] tbody tr.aa-table-dnd-over-bottom td {
                    box-shadow: inset 0 -2px 0 0 var(--zkt-drop) !important;
                }
                table[data-aa-helper-target] thead th[${ATTRS.zakkiCol}].aa-col-dnd-over-left {
                    box-shadow: inset 3px 0 0 0 var(--zkt-drop) !important;
                }
                table[data-aa-helper-target] thead th[${ATTRS.zakkiCol}].aa-col-dnd-over-right {
                    box-shadow: inset -3px 0 0 0 var(--zkt-drop) !important;
                }
                table[data-aa-helper-target] thead th[${ATTRS.zakkiCol}][draggable="true"] {
                    cursor: grab;
                }
                .aa-active-cell {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    min-width: 0;
                    max-width: 100%;
                    overflow: hidden;
                    padding-right: 2px;
                }
                .aa-active-jump {
                    display: inline-flex;
                    flex-direction: column;
                    align-items: flex-start;
                    gap: 1px;
                    background: none;
                    border: none;
                    padding: 0;
                    margin: 0;
                    text-align: left;
                    cursor: pointer;
                    color: #064e3b;
                    font-weight: 600;
                    font-size: 12.5px;
                    line-height: 1.25;
                    min-width: 0;
                    max-width: 100%;
                    overflow: hidden;
                }
                .aa-active-jump > span:first-child {
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                    max-width: 100%;
                }
                .aa-active-jump:hover {
                    text-decoration: underline;
                }
                .aa-active-variant-tag {
                    display: inline-block;
                    font-size: 10.5px;
                    font-weight: 600;
                    color: #047857;
                    background: #d1fae5;
                    border: 1px solid #a7f3d0;
                    border-radius: 4px;
                    padding: 0 5px;
                    line-height: 1.35;
                    max-width: 100%;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .aa-row-actions {
                    user-select: none;
                    position: absolute;
                    right: 4px;
                    top: 50%;
                    transform: translateY(-50%);
                    display: inline-flex;
                    align-items: center;
                    gap: 0;
                    padding: 1px;
                    border-radius: 6px;
                    background: rgba(255, 255, 255, 0.94);
                    border: 1px solid #e2e8f0;
                    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.10);
                    opacity: 0;
                    pointer-events: none;
                    transition: opacity 0.12s ease;
                    z-index: 5;
                }
                table[data-aa-helper-target] tbody tr:hover .aa-row-actions,
                table[data-aa-helper-target] tbody tr:focus-within .aa-row-actions,
                table[data-aa-helper-target] tbody tr.aa-has-pinned-action .aa-row-actions {
                    opacity: 1;
                    pointer-events: auto;
                }
                .aa-row-act-btn {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 24px;
                    height: 24px;
                    padding: 0;
                    border: 1px solid transparent;
                    border-radius: 4px;
                    background: transparent;
                    color: #64748b;
                    font-size: 12px;
                    line-height: 1;
                    cursor: pointer;
                    transition: background 0.1s ease, color 0.1s ease, border-color 0.1s ease;
                }
                .aa-row-act-btn:hover:not(:disabled) {
                    background: #f1f5f9;
                    color: #0f172a;
                    border-color: #cbd5e1;
                }
                .aa-row-act-btn:disabled {
                    opacity: 0.35;
                    cursor: not-allowed;
                }
                .aa-row-act-btn:not(.is-active-on):not(.is-prio-on):not(:hover) {
                    filter: grayscale(1);
                }
                .aa-row-act-btn.is-active-on {
                    background: #d1fae5;
                    color: #047857;
                    border-color: #6ee7b7;
                }
                .aa-row-act-btn.is-prio-on {
                    background: #fef3c7;
                    color: #b45309;
                    border-color: #fcd34d;
                }
                .aa-row-drag-handle {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 16px;
                    height: 24px;
                    color: #64748b;
                    font-size: 11px;
                    cursor: grab;
                    user-select: none;
                }
                .aa-row-act-hover-only {
                    display: none;
                }
                table[data-aa-helper-target] tbody tr:hover .aa-row-act-hover-only,
                table[data-aa-helper-target] tbody tr:focus-within .aa-row-act-hover-only {
                    display: inline-flex;
                }
                .aa-chip-count--active {
                    background: var(--zk-success-soft);
                    color: var(--zk-success);
                    border-color: #a7f3d0;
                    cursor: pointer;
                }
                .aa-active-picker-list {
                    display: flex;
                    flex-direction: column;
                    gap: 5px;
                    max-height: 250px;
                    overflow-y: auto;
                    overscroll-behavior: contain;
                    padding: 2px;
                }
                .aa-active-model-row {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                    padding: 6px 8px;
                    border-radius: var(--zk-radius-sm);
                    background: #ffffff;
                    border: 1px solid #d1fae5;
                }
                .aa-active-model-row.has-active {
                    border-color: #34d399;
                    background: #f7fee7;
                }
                .aa-active-model-row__head {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 6px;
                    min-width: 0;
                }
                .aa-active-model-row__name {
                    font-size: 12.5px;
                    font-weight: 600;
                    color: var(--zk-text);
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .aa-active-model-row__creator {
                    font-size: 11px;
                    color: var(--zk-muted);
                    white-space: nowrap;
                    flex-shrink: 0;
                }
                .aa-active-variant-chips {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 4px;
                }
                .aa-active-var-chip {
                    display: inline-flex;
                    align-items: center;
                    gap: 3px;
                    height: 22px;
                    padding: 0 7px;
                    border-radius: 999px;
                    border: 1px solid var(--zk-border-strong);
                    background: var(--zk-surface);
                    color: var(--zk-text-2);
                    font-size: 11px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: background 0.1s ease, border-color 0.1s ease, color 0.1s ease;
                }
                .aa-active-var-chip:hover {
                    background: #ecfdf5;
                    border-color: #34d399;
                    color: #047857;
                }
                .aa-active-var-chip.is-selected {
                    background: #059669;
                    border-color: #047857;
                    color: #ffffff;
                }
                .aa-active-var-chip.is-selected:hover {
                    background: #047857;
                    color: #ffffff;
                }

                /* Shared Controls */
                .zk-btn {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 5px;
                    height: 30px;
                    padding: 0 12px;
                    border-radius: var(--zk-radius-sm);
                    border: 1px solid var(--zk-border-strong);
                    background: var(--zk-bg);
                    color: var(--zk-text-2);
                    font-size: 12.5px;
                    font-weight: 600;
                    line-height: 1;
                    white-space: nowrap;
                    cursor: pointer;
                    transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, opacity 0.15s ease;
                }
                .zk-btn:hover:not(:disabled) {
                    background: var(--zk-surface-2);
                    border-color: #94a3b8;
                }
                .zk-btn--primary {
                    background: var(--zk-accent);
                    border-color: var(--zk-accent);
                    color: #ffffff;
                }
                .zk-btn--primary:hover:not(:disabled) {
                    background: var(--zk-accent-hover);
                    border-color: var(--zk-accent-hover);
                }
                .zk-btn--ghost {
                    background: transparent;
                    border-color: transparent;
                    color: var(--zk-text-2);
                }
                .zk-btn--ghost:hover:not(:disabled) {
                    background: var(--zk-surface-2);
                    border-color: transparent;
                }
                .zk-btn--danger {
                    background: var(--zk-bg);
                    border-color: #fecaca;
                    color: var(--zk-danger);
                }
                .zk-btn--danger:hover:not(:disabled) {
                    background: var(--zk-danger-soft);
                    border-color: #fca5a5;
                }
                .zk-btn--danger.zk-btn--ghost {
                    background: transparent;
                    border-color: transparent;
                }
                .zk-btn--sm {
                    height: 26px;
                    padding: 0 9px;
                    font-size: 12px;
                }
                .zk-btn--icon {
                    width: 28px;
                    padding: 0;
                }
                .zk-btn--sm.zk-btn--icon {
                    width: 26px;
                }
                .zk-btn.is-active,
                .zk-btn[aria-pressed="true"] {
                    background: var(--zk-accent-soft);
                    border-color: #a5b4fc;
                    color: var(--zk-accent-text);
                }
                .zk-btn:disabled,
                .zk-switch:disabled,
                .zk-seg:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }
                #aa-helper-bar button:focus-visible,
                #aa-helper-panel button:focus-visible,
                #aa-helper-panel input:focus-visible,
                #aa-helper-panel select:focus-visible,
                #aa-helper-panel textarea:focus-visible,
                #aa-helper-panel summary:focus-visible,
                #aa-helper-chips-bar button:focus-visible,
                #aa-helper-cmdk button:focus-visible,
                #aa-helper-cmdk input:focus-visible,
                #aa-helper-view-menu button:focus-visible,
                #aa-helper-export-menu button:focus-visible,
                #aa-helper-sync-menu button:focus-visible {
                    outline: none;
                    box-shadow: var(--zk-ring);
                }

                /* Switch */
                .zk-switch {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    height: 30px;
                    padding: 0 9px;
                    border-radius: var(--zk-radius-sm);
                    border: 1px solid var(--zk-border);
                    background: var(--zk-surface);
                    color: var(--zk-text-2);
                    font-size: 12px;
                    font-weight: 600;
                    white-space: nowrap;
                    cursor: pointer;
                    transition: background 0.15s ease, border-color 0.15s ease;
                }
                .zk-switch:hover:not(:disabled) {
                    background: var(--zk-surface-2);
                    border-color: var(--zk-border-strong);
                }
                .zk-switch[aria-checked="true"] {
                    background: var(--zk-accent-soft);
                    border-color: #c7d2fe;
                    color: var(--zk-accent-text);
                }
                .zk-switch__track {
                    position: relative;
                    display: inline-block;
                    width: 28px;
                    height: 16px;
                    border-radius: 999px;
                    background: #cbd5e1;
                    transition: background 0.15s ease;
                    flex-shrink: 0;
                }
                .zk-switch[aria-checked="true"] .zk-switch__track {
                    background: var(--zk-accent);
                }
                .zk-switch__thumb {
                    position: absolute;
                    top: 2px;
                    left: 2px;
                    width: 12px;
                    height: 12px;
                    border-radius: 999px;
                    background: #ffffff;
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.25);
                    transition: transform 0.15s ease;
                }
                .zk-switch[aria-checked="true"] .zk-switch__thumb {
                    transform: translateX(12px);
                }

                /* Badges */
                .zk-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    padding: 2px 8px;
                    border-radius: 999px;
                    font-size: 11px;
                    font-weight: 600;
                    line-height: 1.3;
                    font-variant-numeric: tabular-nums;
                    white-space: nowrap;
                }
                .zk-badge--neutral {
                    background: var(--zk-surface-2);
                    color: var(--zk-text-2);
                    border: 1px solid var(--zk-border);
                }
                .zk-badge--accent {
                    background: var(--zk-accent-soft);
                    color: var(--zk-accent-text);
                    border: 1px solid #c7d2fe;
                }
                .zk-badge--warning {
                    background: var(--zk-warning-soft);
                    color: var(--zk-warning);
                    border: 1px solid #fde68a;
                }
                .zk-badge--success {
                    background: var(--zk-success-soft);
                    color: var(--zk-success);
                    border: 1px solid #a7f3d0;
                }

                /* Inputs & Fields */
                .zk-input,
                .zk-select,
                .zk-textarea {
                    height: 30px;
                    padding: 0 9px;
                    border-radius: var(--zk-radius-sm);
                    border: 1px solid var(--zk-border-strong);
                    background: var(--zk-bg);
                    color: var(--zk-text);
                    font-family: inherit;
                    font-size: 12.5px;
                }
                .zk-textarea {
                    height: auto;
                    padding: 7px 9px;
                    width: 100%;
                    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                    font-size: 11.5px;
                    resize: vertical;
                }
                .zk-input:disabled,
                .zk-select:disabled {
                    background: var(--zk-surface-2);
                    color: var(--zk-muted);
                    cursor: not-allowed;
                }
                .zk-field {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                    min-width: 0;
                }
                .zk-field__label {
                    font-size: 12px;
                    font-weight: 600;
                    color: var(--zk-muted);
                }
                .zk-field .zk-input,
                .zk-field .zk-select {
                    width: 100%;
                }

                /* Segmented AND/OR / Mode toggle */
                .zk-seg {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 2px 3px 2px 8px;
                    height: 26px;
                    border-radius: var(--zk-radius-sm);
                    border: 1px solid var(--zk-border-strong);
                    background: var(--zk-surface);
                    color: var(--zk-text-2);
                    font-size: 11.5px;
                    font-weight: 600;
                    cursor: pointer;
                }
                .zk-seg:hover:not(:disabled) {
                    border-color: #94a3b8;
                }
                .zk-seg__label {
                    color: var(--zk-muted);
                    white-space: nowrap;
                }
                .zk-seg__opts {
                    display: inline-flex;
                    background: var(--zk-surface-2);
                    border-radius: 4px;
                    padding: 1px;
                    gap: 1px;
                }
                .zk-seg__opt {
                    padding: 2px 6px;
                    border-radius: 3px;
                    font-size: 10.5px;
                    font-weight: 700;
                    color: var(--zk-muted);
                    line-height: 1.2;
                }
                .zk-seg__opt.is-selected {
                    background: var(--zk-accent);
                    color: #ffffff;
                }

                /* Cards & Lists */
                .zk-card {
                    background: var(--zk-bg);
                    border: 1px solid var(--zk-border);
                    border-radius: var(--zk-radius);
                    padding: 12px;
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                }
                .zk-card--accent {
                    background: var(--zk-surface);
                    border-color: #c7d2fe;
                }
                .zk-card--warning {
                    background: #fffdf5;
                    border-color: #fde68a;
                }
                .zk-card__head {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 6px;
                }
                .zk-card__title {
                    font-size: 13px;
                    font-weight: 700;
                    color: var(--zk-text);
                }
                .zk-card__actions {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 5px;
                }
                .zk-hint {
                    font-size: 12px;
                    color: var(--zk-muted);
                }
                details.zk-card {
                    padding: 0;
                    gap: 0;
                }
                details.zk-card > summary {
                    list-style: none;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    padding: 10px 12px;
                    cursor: pointer;
                    user-select: none;
                    font-weight: 700;
                    font-size: 13px;
                    color: var(--zk-text);
                    border-radius: var(--zk-radius);
                }
                details.zk-card > summary::-webkit-details-marker {
                    display: none;
                }
                details.zk-card > summary:hover {
                    background: var(--zk-surface);
                }
                details.zk-card[open] > summary {
                    border-bottom: 1px solid var(--zk-border);
                    border-bottom-left-radius: 0;
                    border-bottom-right-radius: 0;
                }
                .zk-summary-left {
                    display: flex;
                    align-items: center;
                    gap: 7px;
                    min-width: 0;
                }
                .zk-summary-chevron {
                    display: inline-block;
                    width: 14px;
                    color: var(--zk-muted);
                    font-size: 11px;
                    transition: transform 0.15s ease;
                    flex-shrink: 0;
                }
                details.zk-card[open] > summary .zk-summary-chevron {
                    transform: rotate(90deg);
                }
                .zk-card__body {
                    padding: 10px 12px;
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                }
                .zk-check-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
                    gap: 3px 8px;
                    max-height: 205px;
                    overflow-y: auto;
                }
                .zk-check {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    padding: 4px 6px;
                    border-radius: var(--zk-radius-sm);
                    cursor: pointer;
                    min-width: 0;
                    font-size: 12.5px;
                    color: var(--zk-text-2);
                }
                .zk-check:hover {
                    background: var(--zk-surface-2);
                }
                .zk-check__text {
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                    min-width: 0;
                }
                .zk-check--block {
                    align-items: flex-start;
                    padding: 8px 10px;
                    border: 1px solid var(--zk-border);
                    background: var(--zk-surface);
                }
                .zk-row {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 6px;
                }
                .zk-grid-2 {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 8px;
                }
                .zk-empty {
                    padding: 14px 12px;
                    border-radius: var(--zk-radius-sm);
                    background: var(--zk-surface);
                    border: 1px dashed var(--zk-border-strong);
                    color: var(--zk-muted);
                    font-size: 12px;
                    text-align: center;
                }

                /* Alerts */
                .zk-alert {
                    padding: 8px 11px;
                    border-radius: var(--zk-radius-sm);
                    border: 1px solid var(--zk-border);
                    border-left-width: 4px;
                    font-size: 12px;
                    font-weight: 500;
                }
                .zk-alert--info {
                    background: var(--zk-accent-soft);
                    border-color: #c7d2fe;
                    border-left-color: var(--zk-accent);
                    color: var(--zk-accent-text);
                }
                .zk-alert--success {
                    background: var(--zk-success-soft);
                    border-color: #a7f3d0;
                    border-left-color: var(--zk-success);
                    color: var(--zk-success);
                }
                .zk-alert--warning {
                    background: var(--zk-warning-soft);
                    border-color: #fde68a;
                    border-left-color: var(--zk-warning);
                    color: var(--zk-warning);
                }
                .zk-alert--danger {
                    background: var(--zk-danger-soft);
                    border-color: #fecaca;
                    border-left-color: var(--zk-danger);
                    color: var(--zk-danger);
                }

                /* Tables */
                .zk-table-wrap {
                    max-height: 220px;
                    overflow: auto;
                    border: 1px solid var(--zk-border);
                    border-radius: var(--zk-radius-sm);
                    background: var(--zk-bg);
                }
                .zk-table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 12px;
                    font-variant-numeric: tabular-nums;
                }
                .zk-table thead th {
                    position: sticky;
                    top: 0;
                    z-index: 2;
                    background: var(--zk-surface);
                    color: var(--zk-text-2);
                    font-weight: 700;
                    text-align: left;
                    padding: 6px 8px;
                    border-bottom: 1px solid var(--zk-border-strong);
                    white-space: nowrap;
                }
                .zk-table thead th.zk-num {
                    text-align: right;
                }
                .zk-table tbody td {
                    padding: 5px 8px;
                    border-bottom: 1px solid var(--zk-border);
                    color: var(--zk-text);
                }
                .zk-table tbody tr:nth-child(even) {
                    background: var(--zk-surface);
                }
                .zk-table--sticky-first th:first-child,
                .zk-table--sticky-first td:first-child {
                    position: sticky;
                    left: 0;
                    z-index: 1;
                    background: var(--zk-bg);
                    border-right: 1px solid var(--zk-border);
                }
                .zk-table--sticky-first thead th:first-child {
                    z-index: 3;
                    background: var(--zk-surface);
                }
                .zk-table--sticky-first tbody tr:nth-child(even) td:first-child {
                    background: var(--zk-surface);
                }
                .zk-delta-pos { color: var(--zk-success); font-weight: 600; }
                .zk-delta-neg { color: var(--zk-danger); font-weight: 600; }

                /* Drag and drop items */
                .zk-dnd-list {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                    max-height: 240px;
                    overflow-y: auto;
                    overscroll-behavior: contain;
                    padding: 2px;
                }
                #aa-zf-order-list.zk-dnd-list {
                    max-height: 320px;
                }
                .zk-dnd-item {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 6px;
                    padding: 5px 7px;
                    border-radius: var(--zk-radius-sm);
                    background: var(--zk-bg);
                    border: 1px solid var(--zk-border);
                    cursor: grab;
                    transition: background 0.14s ease, border-color 0.14s ease, box-shadow 0.12s ease;
                }
                .zk-dnd-item:hover {
                    border-color: var(--zk-border-strong);
                    background: var(--zk-surface);
                }
                .zk-dnd-item.is-dragging {
                    opacity: 0.4;
                    border-style: dashed;
                    border-color: var(--zk-accent);
                    background: var(--zk-accent-soft);
                    cursor: grabbing;
                }
                .zk-dnd-item.is-just-moved {
                    background: #eef2ff;
                    border-color: #818cf8;
                }
                .zk-dnd-item.aa-dnd-over-top {
                    box-shadow: inset 0 3px 0 0 #4f46e5, 0 -1px 0 0 rgba(79, 70, 229, 0.25);
                }
                .zk-dnd-item.aa-dnd-over-bottom {
                    box-shadow: inset 0 -3px 0 0 #4f46e5, 0 1px 0 0 rgba(79, 70, 229, 0.25);
                }
                .zk-dnd-item__main {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    min-width: 0;
                    flex: 1;
                }
                .zk-dnd-item__handle {
                    color: var(--zk-muted);
                    font-size: 13px;
                    user-select: none;
                    flex-shrink: 0;
                    cursor: grab;
                    padding: 0 2px;
                }
                .zk-dnd-item__name {
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                    font-weight: 500;
                    font-size: 12.5px;
                    color: var(--zk-text);
                }
                .zk-dnd-item__actions {
                    display: flex;
                    align-items: center;
                    gap: 2px;
                    flex-shrink: 0;
                }

                /* Floating Dock */
                #aa-helper-bar {
                    position: fixed;
                    right: 16px;
                    bottom: 16px;
                    max-width: calc(100vw - 32px);
                    z-index: 9999;
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 6px;
                    padding: 6px 9px;
                    border-radius: 12px;
                    background: rgba(255, 255, 255, 0.96);
                    color: var(--zk-text);
                    box-shadow: var(--zk-shadow);
                    border: 1px solid var(--zk-border-strong);
                    backdrop-filter: blur(8px);
                    transition: right 0.2s ease;
                }
                body.aa-helper-drawer-open #aa-helper-bar {
                    right: calc(min(460px, 100vw) + 16px);
                    max-width: calc(100vw - min(460px, 100vw) - 32px);
                }
                #aa-helper-bar.aa-bar-collapsed .aa-tb-group,
                #aa-helper-bar.aa-bar-collapsed .aa-tb-sep,
                #aa-helper-bar.aa-bar-collapsed #aa-helper-agent-status-btn {
                    display: none;
                }
                .zk-brand {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-weight: 800;
                    font-size: 12.5px;
                    letter-spacing: -0.01em;
                    color: var(--zk-accent-text);
                    padding: 2px 7px;
                    border-radius: var(--zk-radius-sm);
                    background: var(--zk-accent-soft);
                    white-space: nowrap;
                }
                .zk-brand__sep {
                    opacity: 0.45;
                    font-weight: 600;
                }
                .zk-brand__count {
                    font-weight: 700;
                    font-size: 11.5px;
                    font-variant-numeric: tabular-nums;
                    color: var(--zk-text-2);
                }
                .aa-split-btn {
                    display: inline-flex;
                    align-items: center;
                    border: 1px solid var(--zk-border-strong);
                    border-radius: var(--zk-radius-sm);
                    background: var(--zk-bg);
                    overflow: hidden;
                }
                .aa-split-btn__toggle {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    height: 28px;
                    padding: 0 7px;
                    border: none;
                    border-right: 1px solid var(--zk-border);
                    background: transparent;
                    cursor: pointer;
                    color: var(--zk-muted);
                }
                .aa-split-btn__toggle:hover:not(:disabled) {
                    background: var(--zk-surface-2);
                }
                .aa-split-btn__toggle[aria-checked="true"] {
                    background: var(--zk-accent-soft);
                    color: var(--zk-accent-text);
                }
                .aa-split-btn__main {
                    border: none !important;
                    border-radius: 0 !important;
                    height: 28px;
                }
                .aa-split-btn .zk-switch__track {
                    width: 22px;
                    height: 13px;
                }
                .aa-split-btn .zk-switch__thumb {
                    width: 9px;
                    height: 9px;
                }
                .aa-split-btn__toggle[aria-checked="true"] .zk-switch__thumb {
                    transform: translateX(9px);
                }
                .zk-menu__switch {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    width: 100%;
                    padding: 6px 10px;
                    border: none;
                    border-radius: var(--zk-radius-sm);
                    background: transparent;
                    color: var(--zk-text);
                    font-size: 12.5px;
                    font-weight: 500;
                    cursor: pointer;
                    text-align: left;
                }
                .zk-menu__switch:hover:not(:disabled) {
                    background: var(--zk-accent-soft);
                    color: var(--zk-accent-text);
                }
                .zk-menu__switch:disabled {
                    opacity: 0.45;
                    cursor: not-allowed;
                }
                .zk-menu__switch[aria-checked="true"] .zk-switch__track {
                    background: var(--zk-accent);
                }
                .zk-menu__switch[aria-checked="true"] .zk-switch__thumb {
                    transform: translateX(12px);
                }
                .zk-menu__label {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .zk-menu__section-title {
                    padding: 4px 10px 2px;
                    font-size: 10.5px;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    color: var(--zk-muted);
                }
                .zk-legend {
                    padding-bottom: 4px;
                }
                .zk-legend__row {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 2px 10px;
                    font-size: 11.5px;
                    color: var(--zk-muted);
                }
                .zk-legend__swatch {
                    flex: none;
                    width: 22px;
                    height: 12px;
                    border-radius: 2px;
                }
                .zk-legend__swatch.is-heat {
                    background: linear-gradient(90deg, rgba(79, 70, 229, 0.05), rgba(79, 70, 229, 0.4));
                }
                .zk-legend__swatch.is-important {
                    background: #fffbeb;
                    box-shadow: inset 2px 0 0 #fcd34d, inset -2px 0 0 #fcd34d;
                }
                .zk-legend__swatch.is-active {
                    background: #ecfdf5;
                    box-shadow: inset 3px 0 0 #059669;
                }
                .zk-legend__swatch.is-priority {
                    background: #ffffff;
                    box-shadow: inset 3px 0 0 #d97706, inset 0 0 0 1px #e2e8f0;
                }
                .zk-subtabs {
                    display: flex;
                    align-items: center;
                    gap: 4px;
                    padding: 3px;
                    border-radius: 8px;
                    background: var(--zk-surface-2);
                    border: 1px solid var(--zk-border);
                }
                .zk-subtab {
                    flex: 1;
                    padding: 5px 8px;
                    border: none;
                    border-radius: 6px;
                    background: transparent;
                    color: var(--zk-muted);
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                    white-space: nowrap;
                }
                .zk-subtab:hover {
                    color: var(--zk-text);
                }
                .zk-subtab[aria-selected="true"] {
                    background: var(--zk-bg);
                    color: var(--zk-accent-text);
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
                }
                .aa-chart-box {
                    position: relative;
                }
                #aa-chart-tip {
                    position: absolute;
                    z-index: 5;
                    max-width: 230px;
                    padding: 6px 9px;
                    border-radius: 8px;
                    background: rgba(15, 23, 42, 0.94);
                    color: #ffffff;
                    font-size: 11.5px;
                    line-height: 1.4;
                    pointer-events: none;
                    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.25);
                }
                #aa-chart-tip strong {
                    display: block;
                    font-weight: 700;
                    margin-bottom: 2px;
                }
                .aa-dot-card {
                    padding: 8px 10px;
                    border-radius: 8px;
                    background: var(--zk-accent-soft);
                    border: 1px solid #c7d2fe;
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .aa-suggest {
                    position: relative;
                }
                .aa-suggest-list {
                    position: absolute;
                    left: 0;
                    right: 0;
                    top: calc(100% + 4px);
                    z-index: 20;
                    max-height: 200px;
                    overflow-y: auto;
                    background: var(--zk-bg);
                    border: 1px solid var(--zk-border-strong);
                    border-radius: 8px;
                    box-shadow: var(--zk-shadow);
                    padding: 4px;
                }
                .aa-suggest-list button {
                    display: block;
                    width: 100%;
                    text-align: left;
                    padding: 6px 8px;
                    border: none;
                    border-radius: 6px;
                    background: transparent;
                    color: var(--zk-text);
                    font-size: 12px;
                    cursor: pointer;
                }
                .aa-suggest-list button:hover,
                .aa-suggest-list button:focus {
                    background: var(--zk-accent-soft);
                    color: var(--zk-accent-text);
                    outline: none;
                }
                /* Command Palette (Alt+Shift+K) */
                #aa-helper-cmdk {
                    position: fixed;
                    inset: 0;
                    z-index: 10020;
                    display: flex;
                    align-items: flex-start;
                    justify-content: center;
                    padding: 12vh 16px 16px;
                    background: rgba(15, 23, 42, 0.35);
                    backdrop-filter: blur(2px);
                }
                .aa-cmdk-box {
                    width: min(560px, 100%);
                    max-height: 74vh;
                    display: flex;
                    flex-direction: column;
                    border-radius: 12px;
                    background: var(--zk-bg);
                    border: 1px solid var(--zk-border-strong);
                    box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
                    overflow: hidden;
                }
                .aa-cmdk-box input {
                    width: 100%;
                    padding: 12px 14px;
                    border: none;
                    border-bottom: 1px solid var(--zk-border);
                    background: var(--zk-bg);
                    color: var(--zk-text);
                    font-size: 14px;
                    outline: none;
                }
                .aa-cmdk-list {
                    flex: 1;
                    min-height: 120px;
                    overflow-y: auto;
                    padding: 6px;
                }
                .aa-cmdk-group {
                    padding: 6px 8px 3px;
                    font-size: 11px;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    color: var(--zk-muted);
                }
                .aa-cmdk-item {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    padding: 7px 10px;
                    border-radius: 7px;
                    cursor: pointer;
                    font-size: 13px;
                    color: var(--zk-text);
                }
                .aa-cmdk-item > span:last-child {
                    font-size: 11.5px;
                    color: var(--zk-muted);
                    white-space: nowrap;
                }
                .aa-cmdk-item[aria-selected="true"] {
                    background: var(--zk-accent-soft);
                    color: var(--zk-accent-text);
                }
                .aa-cmdk-item[aria-selected="true"] > span:last-child {
                    color: var(--zk-accent-text);
                }
                .aa-cmdk-foot {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 12px;
                    padding: 7px 12px;
                    border-top: 1px solid var(--zk-border);
                    background: var(--zk-surface);
                    font-size: 11.5px;
                    color: var(--zk-muted);
                }
                .aa-kbd {
                    display: inline-block;
                    padding: 1px 5px;
                    border: 1px solid var(--zk-border-strong);
                    border-radius: 4px;
                    background: var(--zk-bg);
                    color: var(--zk-text-2);
                    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                    font-size: 10.5px;
                    font-weight: 600;
                }
                .aa-tb-group {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 5px;
                }
                .aa-tb-sep {
                    width: 1px;
                    height: 20px;
                    background: var(--zk-border);
                    margin: 0 2px;
                }
                .aa-status-dot {
                    display: inline-block;
                    width: 7px;
                    height: 7px;
                    border-radius: 999px;
                    flex-shrink: 0;
                }
                .zk-status-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 3px 9px;
                    border-radius: 999px;
                    background: var(--zk-accent-soft);
                    color: var(--zk-accent-text);
                    font-size: 11.5px;
                    font-weight: 600;
                }
                .zk-spinner {
                    width: 12px;
                    height: 12px;
                    border: 2px solid #c7d2fe;
                    border-top-color: var(--zk-accent);
                    border-radius: 999px;
                    animation: zkSpin 0.7s linear infinite;
                    flex-shrink: 0;
                }
                @keyframes zkSpin {
                    to { transform: rotate(360deg); }
                }

                /* View, Export & Sync Popover Menus */
                #aa-helper-view-menu.zk-menu,
                #aa-helper-export-menu.zk-menu,
                #aa-helper-sync-menu.zk-menu {
                    position: fixed;
                    z-index: 10002;
                    min-width: 230px;
                    max-height: calc(100vh - 90px);
                    overflow-y: auto;
                    padding: 5px;
                    border-radius: var(--zk-radius);
                    background: var(--zk-bg);
                    border: 1px solid var(--zk-border-strong);
                    box-shadow: var(--zk-shadow);
                    display: none;
                    flex-direction: column;
                    gap: 2px;
                }
                #aa-helper-view-menu.zk-menu {
                    min-width: 256px;
                }
                #aa-helper-sync-menu.zk-menu {
                    min-width: 240px;
                }
                #aa-helper-view-menu.zk-menu.is-open,
                #aa-helper-export-menu.zk-menu.is-open,
                #aa-helper-sync-menu.zk-menu.is-open {
                    display: flex;
                }
                .zk-menu__item {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    width: 100%;
                    text-align: left;
                    padding: 7px 10px;
                    border: none;
                    border-radius: var(--zk-radius-sm);
                    background: transparent;
                    color: var(--zk-text);
                    font-size: 12.5px;
                    font-weight: 500;
                    cursor: pointer;
                }
                .zk-menu__item:hover:not(:disabled) {
                    background: var(--zk-accent-soft);
                    color: var(--zk-accent-text);
                }
                .zk-menu__item:disabled {
                    opacity: 0.45;
                    cursor: not-allowed;
                }
                .zk-menu__sep {
                    height: 1px;
                    background: var(--zk-border);
                    margin: 3px 4px;
                }

                /* Tabbed Side Drawer */
                #aa-helper-panel.zk-drawer {
                    position: fixed;
                    top: 0;
                    right: 0;
                    height: 100vh;
                    width: min(460px, 100vw);
                    z-index: 10000;
                    display: flex;
                    flex-direction: column;
                    background: var(--zk-surface);
                    color: var(--zk-text);
                    border-left: 1px solid var(--zk-border-strong);
                    box-shadow: -8px 0 30px rgba(15, 23, 42, 0.12);
                    transform: translateX(100%);
                    visibility: hidden;
                    pointer-events: none;
                    transition: transform 0.2s ease, visibility 0.2s ease;
                    overflow: hidden;
                }
                #aa-helper-panel.zk-drawer:not(.is-open) {
                    box-shadow: none;
                    border-left-color: transparent;
                }
                #aa-helper-panel.zk-drawer.is-open {
                    transform: translateX(0);
                    visibility: visible;
                    pointer-events: auto;
                }
                .zk-drawer__top {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    padding: 10px 14px;
                    background: var(--zk-bg);
                    border-bottom: 1px solid var(--zk-border);
                    flex-shrink: 0;
                }
                .zk-drawer__title-wrap {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    min-width: 0;
                }
                .zk-drawer__title {
                    margin: 0;
                    font-size: 14px;
                    font-weight: 700;
                    color: var(--zk-text);
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .zk-tabs {
                    display: flex;
                    align-items: center;
                    gap: 2px;
                    padding: 0 10px;
                    background: var(--zk-bg);
                    border-bottom: 1px solid var(--zk-border);
                    overflow-x: auto;
                    flex-shrink: 0;
                }
                .zk-tab {
                    position: relative;
                    padding: 8px 10px;
                    border: none;
                    background: transparent;
                    color: var(--zk-muted);
                    font-size: 12px;
                    font-weight: 600;
                    white-space: nowrap;
                    cursor: pointer;
                    border-bottom: 2px solid transparent;
                }
                .zk-tab:hover {
                    color: var(--zk-text);
                }
                .zk-tab[aria-selected="true"] {
                    color: var(--zk-accent);
                    border-bottom-color: var(--zk-accent);
                }
                .zk-drawer__content {
                    flex: 1;
                    min-height: 0;
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                }
                .zk-panel-head {
                    position: sticky;
                    top: 0;
                    z-index: 2;
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    padding: 10px 14px;
                    background: var(--zk-bg);
                    border-bottom: 1px solid var(--zk-border);
                    flex-shrink: 0;
                }
                .zk-panel-head__meta {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 6px;
                }
                .aa-panel-scroll {
                    flex: 1;
                    min-height: 0;
                    overflow-y: auto;
                    padding: 12px 14px;
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }

                /* Filter Chips Bar */
                #aa-helper-chips-bar {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 6px;
                    margin: 6px 0 8px;
                    padding: 7px 10px;
                    border-radius: var(--zk-radius);
                    background: var(--zk-surface);
                    border: 1px solid var(--zk-border);
                    color: var(--zk-text);
                    font-size: 12px;
                }
                .aa-chip-count {
                    font-weight: 700;
                    font-size: 11.5px;
                    color: var(--zk-accent-text);
                    background: var(--zk-accent-soft);
                    border: 1px solid #c7d2fe;
                    padding: 2px 8px;
                    border-radius: 999px;
                    font-variant-numeric: tabular-nums;
                }
                .aa-chip-count--pinned {
                    color: var(--zk-warning);
                    background: var(--zk-warning-soft);
                    border-color: #fde68a;
                }
                .aa-filter-chip {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 2px 8px;
                    border-radius: 999px;
                    background: var(--zk-bg);
                    border: 1px solid var(--zk-border-strong);
                    color: var(--zk-text-2);
                    font-size: 11.5px;
                    font-weight: 500;
                }
                .aa-filter-chip--off {
                    background: var(--zk-warning-soft);
                    border-color: #fde68a;
                    color: var(--zk-warning);
                    font-weight: 600;
                }
                .aa-filter-chip--sort {
                    background: var(--zk-accent-soft);
                    border-color: #c7d2fe;
                    color: var(--zk-accent-text);
                    font-weight: 600;
                }
                .aa-filter-chip--preset {
                    background: #ecfdf5;
                    border-color: #a7f3d0;
                    color: #047857;
                    font-weight: 600;
                }
                .aa-filter-chip__label {
                    background: none;
                    border: none;
                    color: inherit;
                    font: inherit;
                    padding: 0;
                    cursor: pointer;
                    text-align: left;
                }
                .aa-filter-chip__label:hover {
                    text-decoration: underline;
                }
                .aa-filter-chip [data-aa-chip-clear],
                .aa-filter-chip [data-aa-sort-clear] {
                    background: none;
                    border: none;
                    color: var(--zk-muted);
                    cursor: pointer;
                    font-weight: 700;
                    font-size: 13px;
                    padding: 0 2px;
                    line-height: 1;
                    border-radius: 999px;
                }
                .aa-filter-chip [data-aa-chip-clear]:hover,
                .aa-filter-chip [data-aa-sort-clear]:hover {
                    color: var(--zk-danger);
                }
                .zk-compare-best {
                    background: #ecfdf5;
                    color: #047857;
                    font-weight: 700;
                }

                /* Toasts */
                #aa-helper-toast-container {
                    position: fixed;
                    right: 16px;
                    bottom: 72px;
                    z-index: 10003;
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                    max-width: min(420px, calc(100vw - 32px));
                    pointer-events: none;
                }
                .aa-toast {
                    pointer-events: auto;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    padding: 9px 12px;
                    border-radius: var(--zk-radius-sm);
                    background: var(--zk-bg);
                    color: var(--zk-text);
                    font-size: 12.5px;
                    font-weight: 500;
                    box-shadow: var(--zk-shadow);
                    border: 1px solid var(--zk-border-strong);
                    border-left-width: 4px;
                    animation: aaToastIn 0.16s ease-out;
                }
                .aa-toast-msg {
                    flex: 1;
                    min-width: 0;
                }
                .aa-toast-success { border-left-color: #10b981; }
                .aa-toast-warning { border-left-color: #f59e0b; }
                .aa-toast-error { border-left-color: #ef4444; }
                .aa-toast-info { border-left-color: var(--zk-accent); }
                .zk-toast__action {
                    background: var(--zk-accent-soft);
                    border: 1px solid #c7d2fe;
                    border-radius: var(--zk-radius-sm);
                    color: var(--zk-accent-text);
                    font-size: 11.5px;
                    font-weight: 700;
                    padding: 3px 8px;
                    cursor: pointer;
                    flex-shrink: 0;
                }
                .zk-toast__action:hover {
                    background: #e0e7ff;
                }
                .aa-toast-close {
                    background: none;
                    border: none;
                    color: var(--zk-muted);
                    cursor: pointer;
                    font-size: 16px;
                    line-height: 1;
                    padding: 0 2px;
                    flex-shrink: 0;
                }
                .aa-toast-close:hover { color: var(--zk-text); }
                @keyframes aaToastIn {
                    from { opacity: 0; transform: translateY(6px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                .zk-visually-hidden {
                    position: absolute;
                    width: 1px;
                    height: 1px;
                    padding: 0;
                    margin: -1px;
                    overflow: hidden;
                    clip: rect(0, 0, 0, 0);
                    white-space: nowrap;
                    border: 0;
                }

                @media (max-width: 960px) {
                    body.aa-helper-drawer-open #aa-helper-bar {
                        display: none !important;
                    }
                }
                @media (max-width: 900px) {
                    #aa-helper-bar {
                        right: 8px;
                        bottom: 8px;
                        max-width: calc(100vw - 16px);
                        padding: 6px;
                        gap: 4px;
                    }
                    .aa-tb-sep { display: none; }
                }
                @media (max-width: 720px) {
                    #aa-helper-panel.zk-drawer {
                        width: 100vw;
                    }
                }
                @media (prefers-reduced-motion: reduce) {
                    .aa-toast,
                    .zk-spinner,
                    .zk-btn,
                    .zk-switch,
                    .zk-switch__track,
                    .zk-switch__thumb,
                    .zk-summary-chevron,
                    #aa-helper-bar,
                    #aa-helper-panel.zk-drawer {
                        animation: none !important;
                        transition: none !important;
                    }
                }
                @keyframes aaFlashRow {
                    0%, 100% { background-color: transparent; }
                    25%, 70% { background-color: rgba(79, 70, 229, 0.22); }
                }
                table[data-aa-helper-target] tbody tr.aa-flash-row td {
                    animation: aaFlashRow 1.6s ease;
                }
            `;
            document.head.appendChild(style);
        }

        function applyModelColumnWidth() {
            if (typeof document === 'undefined' || !document.body) return;
            if (analysisPrefs.modelWidth) {
                document.body.style.setProperty('--zk-model-width', `${analysisPrefs.modelWidth}px`);
            } else {
                document.body.style.removeProperty('--zk-model-width');
            }
        }

        function applyBodyStateClasses() {
            if (typeof document === 'undefined' || !document.body) return;
            const activeCount = getActiveZakkiFields().length;
            document.body.classList.toggle('aa-helper-zakki-on', showZakki && activeCount > 0);
            document.body.classList.toggle('aa-helper-hide-native', hideNative);
            document.body.classList.toggle('aa-helper-compact-headers', compactHeaders);
            applyModelColumnWidth();
        }

        // ---------------------------------------------------------------------
        // DOM Query & Row Parsing Helpers
        // ---------------------------------------------------------------------

        function runWithoutObserving(fn) {
            const previousSyncing = isSyncing;
            isSyncing = true;
            try {
                return fn();
            } finally {
                if (tableObserver) tableObserver.takeRecords();
                isSyncing = previousSyncing;
            }
        }

        function isLeaderboardModelsRoute() {
            return IS_EXPORTED_SNAPSHOT || (typeof location !== 'undefined' && location.pathname.startsWith('/leaderboards/models'));
        }

        function getTable() {
            if (typeof document === 'undefined') return null;
            if (IS_EXPORTED_SNAPSHOT) {
                const snapshot = document.querySelector('.aa-export-table-wrap table') || document.querySelector('table:not(.aa-cmp):not(.zk-table)');
                if (snapshot) snapshot.dataset.aaHelperTarget = '1';
                return snapshot;
            }
            if (!isLeaderboardModelsRoute()) {
                detachTargetTable();
                return null;
            }
            if (targetTable?.isConnected && targetTable.querySelector('tbody tr')) return targetTable;
            detachTargetTable();
            const candidate = Array.from(document.querySelectorAll('table')).find((table) => {
                const rows = table.querySelectorAll('thead tr');
                if (rows.length < 2 || !table.querySelector('tbody tr')) return false;
                const headers = Array.from(rows[1].querySelectorAll('th')).map((th) => cleanText(th.textContent));
                return /^Model\b/i.test(headers[0] || '') && headers.slice(1).some((name) => inferColIdFromHeaderName(name));
            });
            if (candidate) {
                targetTable = candidate;
                candidate.dataset.aaHelperTarget = '1';
            }
            return targetTable;
        }

        function clearDatasetCache() {
            rowDataCache.clear();
            groupStaticNativeCache.clear();
            reactCreatorByModel.clear();
            modelSlugMap.clear();
            variantSnapshotCache.clear();
            discoveredCreators.clear();
            discoveredModels.clear();
            sanitizedHtmlCache.clear();
            discoveredVariants.clear();
            BASE_VARIANT_ORDER.forEach((v) => discoveredVariants.add(v));
        }

        function detachTargetTable() {
            clearTimeout(syncTimer);
            syncTimer = null;
            if (!targetTable) return;
            if (tableObserver) tableObserver.disconnect();
            if (tableListenerController) tableListenerController.abort();
            tableObserver = null;
            tableListenerController = null;
            if (targetTable.isConnected) {
                removeAllActiveRows(targetTable);
                removeAllSubstituteRows(targetTable);
                restoreOriginalDomOrder(targetTable, true);
                removeZakkiGroup(targetTable);
                targetTable.querySelectorAll(`[${ATTRS.rowActions}]`).forEach((el) => el.remove());
                targetTable.querySelectorAll('tbody tr').forEach((row) => {
                    row.style.display = '';
                    row.removeAttribute(ATTRS.priorityRow);
                    row.removeAttribute(ATTRS.origIdx);
                    row.classList.remove('aa-has-pinned-action', 'aa-active-sticky', 'aa-active-sticky-last');
                });
            }
            delete targetTable.dataset.aaHelperAttached;
            delete targetTable.dataset.aaHelperTarget;
            targetTable = null;
            lastCoreRows = null;
            lastCoreColumns = '';
            clearDatasetCache();
        }
        function isReactHydrated(table) {
            if (!table) return false;
            if (IS_EXPORTED_SNAPSHOT) return true;
            const raw = unwrapDomNode(table);
            return Object.keys(raw).some((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactProps$'));
        }

        function getHeaderRows(table) {
            const thead = table && table.querySelector('thead');
            if (!thead) return { superRow: null, metricRow: null };
            const trs = thead.querySelectorAll('tr');
            return { superRow: trs[0] || null, metricRow: trs[1] || null };
        }

        function getNativeMetricHeaders(table) {
            const { metricRow } = getHeaderRows(table);
            if (!metricRow) return [];
            return Array.from(metricRow.querySelectorAll(`th:not([${ATTRS.zakkiCol}])`));
        }

        function getNativeColNames(table) {
            return getNativeMetricHeaders(table).map((th) => cleanText(th.textContent));
        }

        function getColumnSignature(table) {
            return JSON.stringify(getNativeMetricHeaders(table).map((th) => {
                const label = cleanText(th.textContent);
                return [findColIdFromThFiber(th) || inferColIdFromHeaderName(label) || '', label];
            }));
        }

        function getRealBodyRows(tbody) {
            if (!tbody) return [];
            return Array.from(tbody.querySelectorAll(`tr:not([${ATTRS.subRow}]):not([${ATTRS.activeRow}]):not([${ATTRS.snapCollapsed}="1"])`));
        }

        function isChildRow(tr) {
            const firstTd = tr.querySelector('td:first-child');
            return Boolean(firstTd && firstTd.querySelector('div.border-transparent'));
        }

        function getExpandButton(tr) {
            return tr.querySelector('td:first-child button[aria-expanded]');
        }

        function isExpandedParentRow(tr) {
            const btn = getExpandButton(tr);
            return btn ? btn.getAttribute('aria-expanded') === 'true' : false;
        }

        function getRowCreator(tr, modelNameHint = '') {
            const img = tr.querySelector('td:first-child img[alt]');
            const alt = img ? cleanText(img.getAttribute('alt')) : '';
            if (alt) return alt;
            if (modelNameHint && reactCreatorByModel.has(modelNameHint)) {
                return reactCreatorByModel.get(modelNameHint);
            }
            return 'Unknown';
        }

        function getVariantCategories(variantLabel, isStandalone = false) {
            if (isStandalone || !variantLabel || variantLabel === '__standalone__') {
                return ['No Variant (Standalone)'];
            }
            if (variantLabel === '__default__') {
                return ['Other'];
            }
            const tokens = variantLabel.split(',').map((t) => cleanText(t)).filter(Boolean);
            const isMetaQualifier = (t) => /^(?:default\s+)?fallback\b/i.test(t) || /\bfallback$/i.test(t) || /^based\s+on\b/i.test(t);
            const matched = [];
            const pushUnique = (cat) => {
                if (cat && !matched.includes(cat)) matched.push(cat);
            };
            for (const token of tokens) {
                const lower = token.toLowerCase();
                if (CANONICAL_VARIANT_MAP.has(lower)) {
                    pushUnique(CANONICAL_VARIANT_MAP.get(lower));
                    continue;
                }
                if (isMetaQualifier(token)) continue;
                // Recognize effort/mode tags inside compound suffixes (e.g. "Full Max", "Quasar 1.2 358B Max")
                // Space-bounded so "Xhigh" never matches "High" and "Non-reasoning" never matches "Reasoning".
                const cleanedToken = lower.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
                const words = cleanedToken ? cleanedToken.split(' ') : [];
                for (const word of words) {
                    if (CANONICAL_VARIANT_MAP.has(word)) {
                        pushUnique(CANONICAL_VARIANT_MAP.get(word));
                    }
                }
            }
            if (matched.length > 0) return matched;
            const meaningful = tokens.find((t) => !isMetaQualifier(t));
            return [meaningful || tokens[0] || 'Other'];
        }

        function getRowModelAndVariant(tr, currentParentName = '') {
            if (tr && tr.hasAttribute(ATTRS.activeRow)) {
                return {
                    modelName: tr.getAttribute(ATTRS.activeModel) || '',
                    variantName: tr.getAttribute(ATTRS.activeVariant) || '__default__',
                    isChild: false,
                };
            }
            const firstTd = tr.querySelector('td:first-child');
            if (!firstTd) return { modelName: '', variantName: '', isChild: false };

            if (isChildRow(tr)) {
                const div = firstTd.querySelector('div') || firstTd;
                const clone = div.cloneNode(true);
                clone.querySelectorAll(`[${ATTRS.rowActions}]`).forEach((el) => el.remove());
                return {
                    modelName: currentParentName,
                    variantName: cleanText(clone.textContent),
                    isChild: true,
                };
            }

            const btn = getExpandButton(tr);
            if (btn) {
                const variantSpan = btn.querySelector('span.text-neutral-500');
                const variantName = variantSpan ? cleanText(variantSpan.textContent) : '__default__';
                const clone = btn.cloneNode(true);
                clone.querySelectorAll(`svg, img, span.text-neutral-500, [${ATTRS.rowActions}]`).forEach((el) => el.remove());
                return { modelName: cleanText(clone.textContent), variantName, isChild: false };
            }

            const div = firstTd.querySelector('div.border-l-4') || firstTd;
            const variantSpan = div.querySelector('span.text-neutral-500');
            const variantName = variantSpan ? cleanText(variantSpan.textContent) : '__standalone__';
            const clone = div.cloneNode(true);
            clone.querySelectorAll(`svg, img, span.text-neutral-500, [${ATTRS.rowActions}]`).forEach((el) => el.remove());
            return { modelName: cleanText(clone.textContent), variantName, isChild: false };
        }

        function waitFrames(count = 1) {
            return new Promise((resolve) => {
                const step = (n) => {
                    if (n <= 0) return resolve();
                    let completed = false;
                    const next = () => { if (!completed) { completed = true; clearTimeout(timer); step(n - 1); } };
                    const timer = setTimeout(next, 100);
                    requestAnimationFrame(next);
                };
                step(count);
            });
        }

        function waitForCondition(predicate, timeoutMs = 3000, intervalMs = 25) {
            return new Promise((resolve) => {
                const start = performance.now();
                const check = () => {
                    if (predicate()) return resolve(true);
                    if (performance.now() - start >= timeoutMs) return resolve(false);
                    setTimeout(check, intervalMs);
                };
                check();
            });
        }

        // ---------------------------------------------------------------------
        // Value Parsers & Formatters
        // ---------------------------------------------------------------------

        function parsePercentValue(text) {
            const cleaned = cleanText(text).replace(/\u2212/g, '-');
            if (!cleaned || cleaned === '--' || cleaned === '-' || cleaned === 'N/A') return null;
            const num = parseFloat(cleaned.replace(/,/g, '').replace(/%/g, ''));
            return Number.isFinite(num) ? num : null;
        }

        function parseCurrencyValue(text) {
            const cleaned = cleanText(text).replace(/\u2212/g, '-');
            if (!cleaned || cleaned === '--' || cleaned === '-' || cleaned === 'N/A') return null;
            const num = parseFloat(cleaned.replace(/[\$,]/g, ''));
            return Number.isFinite(num) ? num : null;
        }

        function parseMinutesValue(text) {
            return parseDurationValue(text, 'minute');
        }

        function parseDurationValue(text, unit) {
            const cleaned = cleanText(text).replace(/\u2212/g, '-');
            const match = cleaned.match(/^(-?[\d,]+(?:\.\d+)?)\s*(ms|s|sec(?:onds?)?|m|min(?:utes?)?|h|hours?)?$/i);
            if (!match) return null;
            const value = Number(match[1].replace(/,/g, ''));
            if (!Number.isFinite(value) || value < 0) return null;
            const suffix = (match[2] || '').toLowerCase();
            if (!suffix) return value;
            const seconds = suffix === 'ms' ? value / 1000 : suffix.startsWith('h') ? value * 3600 : suffix.startsWith('m') ? value * 60 : value;
            return unit === 'minute' ? seconds / 60 : seconds;
        }
        function parseNumberValue(text) {
            const cleaned = cleanText(text).replace(/\u2212/g, '-');
            if (!cleaned || cleaned === '--' || cleaned === '-' || cleaned === 'N/A') return null;
            const num = parseFloat(cleaned.replace(/,/g, ''));
            return Number.isFinite(num) ? num : null;
        }

        function parseGenericSortNum(text, colId = '') {
            if (colId === 'timePerTask' || colId === 'intelligenceIndexTimePerTask') return parseDurationValue(text, 'minute');
            if (colId === 'timeToFirstToken' || colId === 'timeToFirstAnswerToken') return parseDurationValue(text, 'second');
            const cleaned = cleanText(text).replace(/\u2212/g, '-');
            if (!cleaned || cleaned === '--' || cleaned === '-' || cleaned === 'N/A') return null;
            const m = cleaned.match(/^\$?\s*(-?[\d,]+(?:\.\d+)?)\s*([kKmMbB])?(?:%|s|m|x|\/s)?$/);
            if (!m) return null;
            const base = parseFloat(m[1].replace(/,/g, ''));
            if (!Number.isFinite(base)) return null;
            const suf = (m[2] || '').toLowerCase();
            if (suf === 'k') return base * 1e3;
            if (suf === 'm') return base * 1e6;
            if (suf === 'b') return base * 1e9;
            return base;
        }

        function normalizeTimePerTaskMinutes(val, orig = null, colId = 'timePerTask') {
            if (typeof val !== 'number' || !Number.isFinite(val)) return null;
            if (orig && typeof orig.intelligenceIndexTimePerTask === 'number' && Number.isFinite(orig.intelligenceIndexTimePerTask)) {
                const rawSec = orig.intelligenceIndexTimePerTask;
                if (Math.abs(val - rawSec) <= Math.max(1e-6, Math.abs(val) * 1e-6)) {
                    return val / 60;
                }
                if (Math.abs(val - rawSec / 60) <= Math.max(1e-4, Math.abs(val) * 1e-4)) {
                    return val;
                }
            }
            if (colId === 'intelligenceIndexTimePerTask') {
                return val / 60;
            }
            return val;
        }

        function resolveDomNumeric(text, colId, cached, preferReact) {
            const parsed = parseGenericSortNum(text, colId);
            if (parsed === null || !preferReact || !Number.isFinite(cached?.num)) return parsed;
            const raw = cached.num;
            const percent = /%$/.test(cleanText(text));
            const oldPercent = /%$/.test(cleanText(cached.text));
            const tolerance = Math.max(0.05, Math.abs(parsed) * 0.005);
            if ((colId === 'timePerTask' || colId === 'intelligenceIndexTimePerTask') && Math.abs(raw / 60 - parsed) <= tolerance) {
                return raw / 60;
            }
            if (percent && !oldPercent) {
                if (Math.abs(raw * 100 - parsed) <= tolerance) {
                    if (!observedPercentFields.has(colId)) {
                        observedPercentFields.add(colId);
                        for (const entry of rowDataCache.values()) {
                            const cell = entry.nativeCells?.get(colId);
                            if (cell && Number.isFinite(cell.num) && cell.num >= 0 && cell.num <= 1 && !/%$/.test(cell.text || '')) entry.nativeCells.set(colId, formatReactValue(colId, cell.num, {}));
                        }
                    }
                    return raw * 100;
                }
                return parsed;
            }
            return Math.abs(raw - parsed) <= tolerance ? raw : parsed;
        }

        function formatUsdValue(val) {
            if (val === null || val === undefined || !Number.isFinite(val)) return '--';
            if (Math.abs(val) >= 0.1) {
                return '$' + val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            }
            return '$' + val.toFixed(4).replace(/\.?0+$/, '');
        }

        function formatContextTokens(val) {
            if (val === null || val === undefined || !Number.isFinite(val)) return '--';
            if (val >= 1e6) {
                const m = val / 1e6;
                return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
            }
            if (val >= 1e3) {
                return `${Math.round(val / 1e3)}k`;
            }
            return String(Math.round(val));
        }

        function computeFronTerIndex(fc, tb41, frontierWeight = 0.5) {
            if (!Number.isFinite(frontierWeight) || frontierWeight < 0 || frontierWeight > 1) return null;
            if ((frontierWeight > 0 && !Number.isFinite(fc)) || (frontierWeight < 1 && !Number.isFinite(tb41))) return null;
            return frontierWeight * (Number.isFinite(fc) ? fc : 0) + (1 - frontierWeight) * (Number.isFinite(tb41) ? tb41 : 0);
        }

        function computeFronTerPerCost(fc, tb41, cost, frontierWeight = 0.5) {
            const ft = computeFronTerIndex(fc, tb41, frontierWeight);
            if (ft === null || cost === null || !Number.isFinite(cost) || cost <= 0) return null;
            return ft / cost;
        }

        function computeCostPerTime(cost, time) {
            if (cost === null || time === null || !Number.isFinite(cost) || !Number.isFinite(time) || time <= 0) return null;
            return cost / time;
        }

        function computeAvgTokMin(avgTokS) {
            if (avgTokS === null || avgTokS === undefined || !Number.isFinite(avgTokS)) return null;
            return avgTokS * 60;
        }

        function computeTotalTokOut(timeMin, avgTokS) {
            if (timeMin === null || avgTokS === null || avgTokS === undefined) return null;
            if (!Number.isFinite(timeMin) || !Number.isFinite(avgTokS)) return null;
            return timeMin * avgTokS * 60;
        }

        function formatPercentScore(val) {
            return val === null || !Number.isFinite(val) ? '--' : `${val.toFixed(1)}%`;
        }

        function formatIndexScore(val) {
            return val === null || !Number.isFinite(val) ? '--' : val.toFixed(1);
        }

        function formatRatioScore(val) {
            return val === null || !Number.isFinite(val) ? '--' : `${val.toFixed(1)} / $`;
        }

        function formatCostPerTimeScore(val) {
            return val === null || !Number.isFinite(val) ? '--' : `$${val.toFixed(Math.abs(val) < 0.1 ? 4 : 2)} / min`;
        }

        function formatWholeNumber(val) {
            return val === null || !Number.isFinite(val) ? '--' : Math.round(val).toLocaleString('en-US');
        }

        const INT_INDEX_COLS = new Set([
            'intelligenceIndex',
            'omniscience',
            'aa-omniscience',
            'aa-omniscience-v1-1',
            'aa-briefcase',
            'aa-briefcase-v1-1',
            'aa-briefcase-1-1',
            'gdpval-aa-normalized',
            'gdpval-aa-v2-1',
            'gdpval-aa-2-1',
            'gdpval-aa',
            'aa-3d',
            'aa-3d-v2',
            'aa-3d-2',
            'code2video-aa',
        ]);

        const USD_COLS = new Set([
            'intelligenceIndexCostPerTask',
            'price1mInputTokens',
            'price1mOutputTokens',
            'cacheHitPrice',
            'cacheWritePrice',
        ]);

        const PERCENT_METRIC_COLS = new Set([
            'frontiercode-2-0', 'frontiercode-1-1', 'frontiercode',
            'terminalbench-4-0', 'terminalbench-4-1', 'terminalbench-hard', 'terminalbench-2-1',
            'terminalbench-science', 'terminalbench-science-0-1', 'terminal-bench-science-0-1',
            'swe-atlas-qna', 'automationbench-aa', 'automationbench',
            'frontierphysics', 'frontier-physics',
            'hle-diamond', 'hle',
            'gdp-pdf', 'gdp-pdf-1-1', 'gdp-pdf-v1-1',
            'aa-analystagent', 'analystagent',
            'harvey-lab-aa', 'harvey-lab-aa-v1-1', 'harvey-lab',
            'vials-aa', 'vials',
            'atlas-finance-aa', 'atlas-finance',
            'critpt-v2', 'critpt-2', 'critpt',
            'mlcr-aa', 'mlcr',
            'mmmu-pro',
            'healthbench', 'healthbench-professional',
            'aa-calendarbench', 'calendarbench',
            'enterpriseops-gym-aa', 'enterpriseops-gym',
            'aa-lcr-v1-1', 'aa-lcr', 'lcr',
            'scicode', 'itbench-aa', 'itbench',
            'tau2-bench-telecom', 'tau2', 'tau3-banking', 'tau3',
            'apex-agents-aa', 'apex-agents',
            'gpqa', 'mmlu-pro', 'livecodebench', 'aime', 'aime-2025', 'math-500', 'ifbench',
        ]);
        const observedPercentFields = new Set();

        function isOmnisciencePercentCol(colId) {
            return (
                colId === 'omniscience-accuracy' ||
                colId === 'omniscience-non-hallucination' ||
                /^aa-omniscience(?:-v?\d+(?:-\d+)?)?-(?:accuracy|non-hallucination)$/i.test(String(colId || ''))
            );
        }

        function normalizeLicenseStatus(value) {
            if (value === true || value === 1) return 'open';
            if (value === false || value === 0) return 'proprietary';
            if (typeof value !== 'string') return 'unknown';
            const label = value.trim().toLowerCase().replace(/[_‐‑–—-]+/g, ' ').replace(/\s+/g, ' ');
            if (['open', 'open weight', 'open weights', 'open source', 'open model', 'true', '1'].includes(label)) return 'open';
            if (['proprietary', 'closed', 'closed source', 'closed weight', 'closed weights', 'non open', 'non open weight', 'non open weights', 'not open', 'not open weights', 'false', '0'].includes(label)) return 'proprietary';
            return 'unknown';
        }

        function licenseCellStatus(cell) {
            if (!cell) return 'unknown';
            const textStatus = normalizeLicenseStatus(cell.text);
            return textStatus !== 'unknown' ? textStatus : normalizeLicenseStatus(cell.num);
        }

        function readLicenseDomCell(td) {
            if (!td) return null;
            const candidates = [td.textContent, td.getAttribute('title'), td.getAttribute('aria-label')];
            for (const node of td.querySelectorAll('[title], [aria-label], img[alt]')) {
                candidates.push(node.getAttribute('title'), node.getAttribute('aria-label'), node.getAttribute('alt'));
            }
            const statuses = new Set(candidates.map(normalizeLicenseStatus).filter((status) => status !== 'unknown'));
            if (statuses.size !== 1) return null;
            return formatReactValue('isOpenWeights', statuses.has('open'), {});
        }

        function getModelLicenseStatus(modelName, variantName) {
            const exact = rowDataCache.get(modelName + '|||' + variantName)?.nativeCells?.get('isOpenWeights');
            const status = licenseCellStatus(exact);
            if (status !== 'unknown') return status;
            // License is a shared model column; use a verified parent value if a variant has no license cell.
            const parent = groupStaticNativeCache.get(modelName)?.get('isOpenWeights');
            const fallback = rowDataCache.get(modelName + '|||__default__')?.nativeCells?.get('isOpenWeights');
            const sharedStatus = licenseCellStatus(parent);
            return sharedStatus !== 'unknown' ? sharedStatus : licenseCellStatus(fallback);
        }

        function formatReactValue(colId, val, orig) {
            if (colId === 'actions') {
                const slug = orig && ((orig.release && orig.release.slug) || orig.slug);
                if (!slug) return { text: '--', html: '<div class="text-center">--</div>', num: null, isActions: true };
                const modelHref = `/models/${slug}`;
                const provHref = `/models/${slug}/providers`;
                const linkSvg =
                    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="inline-block ml-0.5"><path d="M7 7h10v10"></path><path d="M7 17 17 7"></path></svg>';
                const html = `<div class="flex items-center justify-center gap-1"><a target="_blank" class="px-1.5 py-0.5 hover:bg-neutral-200 rounded inline-flex items-center" href="${escapeHtml(modelHref)}">Model${linkSvg}</a><span class="text-neutral-300">|</span><a target="_blank" class="px-1.5 py-0.5 hover:bg-neutral-200 rounded inline-flex items-center" href="${escapeHtml(provHref)}">Providers${linkSvg}</a></div>`;
                return { text: 'Model Providers', html, num: null, isActions: true };
            }

            if (val === null || val === undefined || (typeof val === 'number' && !Number.isFinite(val))) {
                return { text: '--', html: '<div class="text-center">--</div>', num: null };
            }

            let text = '--';
            let num = typeof val === 'number' ? val : null;

            if (INT_INDEX_COLS.has(colId)) {
                text = typeof val === 'number' ? String(Math.round(val)) : String(val);
            } else if (USD_COLS.has(colId)) {
                text = typeof val === 'number' ? formatUsdValue(val) : String(val);
            } else if (colId === 'timePerTask' || colId === 'intelligenceIndexTimePerTask') {
                if (typeof val === 'number') {
                    num = normalizeTimePerTaskMinutes(val, orig, colId);
                    text = num !== null ? num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '--';
                } else {
                    text = String(val);
                    num = parseMinutesValue(text);
                }
            } else if (colId === 'timeToFirstAnswerToken' || colId === 'timeToFirstToken') {
                text = typeof val === 'number' ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(val);
            } else if (colId === 'outputSpeed') {
                text = typeof val === 'number' ? Math.round(val).toLocaleString('en-US') : String(val);
            } else if (colId === 'contextWindowTokens') {
                text = typeof val === 'number' ? formatContextTokens(val) : String(val);
            } else if (colId === 'isOpenWeights') {
                const status = normalizeLicenseStatus(val);
                text = status === 'open' ? 'Open' : status === 'proprietary' ? 'Proprietary' : '--';
                num = status === 'open' ? 1 : status === 'proprietary' ? 0 : null;
            } else if (isOmnisciencePercentCol(colId)) {
                if (typeof val === 'number') {
                    num = val * 100;
                    text = `${num.toFixed(2)}%`;
                } else {
                    text = String(val);
                }
            } else if (typeof val === 'number' && (PERCENT_METRIC_COLS.has(colId) || observedPercentFields.has(colId))) {
                num = val * 100;
                text = `${num.toFixed(1)}%`;
            } else if (typeof val === 'number') {
                text = String(val);
            } else {
                text = String(val);
                num = parseGenericSortNum(text, colId);
            }

            return {
                text,
                html: `<div class="text-center">${escapeHtml(text)}</div>`,
                num,
            };
        }

        // ---------------------------------------------------------------------
        // Coding Agents Leaderboard Fetcher (/agents/coding-agents Next.js RSC)
        // Extracts Coding Agent Index (v2.1 composite) & SWE-Atlas-QnA-AA
        // ---------------------------------------------------------------------

        function findBalancedJsonEnd(text, startIdx, openCh = '[', closeCh = ']') {
            let inStr = false;
            let escaped = false;
            let depth = 0;
            for (let i = startIdx; i < text.length; i++) {
                const ch = text[i];
                if (inStr) {
                    if (escaped) escaped = false;
                    else if (ch === '\\') escaped = true;
                    else if (ch === '"') inStr = false;
                } else if (ch === '"') {
                    inStr = true;
                } else if (ch === openCh) {
                    depth++;
                } else if (ch === closeCh) {
                    depth--;
                    if (depth === 0) return i + 1;
                }
            }
            return -1;
        }

        function extractNextRscText(htmlText) {
            const marker = 'self.__next_f.push(';
            const chunks = [];
            let pos = 0;
            while (pos < htmlText.length) {
                const start = htmlText.indexOf(marker, pos);
                if (start === -1) break;
                const arrStart = start + marker.length;
                const end = findBalancedJsonEnd(htmlText, arrStart, '[', ']');
                if (end === -1) break;
                try {
                    const parsed = JSON.parse(htmlText.slice(arrStart, end));
                    if (Array.isArray(parsed) && typeof parsed[1] === 'string') {
                        chunks.push(parsed[1]);
                    }
                } catch {
                    // skip non-JSON push chunk
                }
                pos = end;
            }
            return chunks.join('');
        }

        function extractJsonValuesByKey(text, keyName, openCh = '[', closeCh = ']') {
            const needle = `"${keyName}":${openCh}`;
            const values = [];
            let pos = 0;
            while (pos < text.length) {
                const idx = text.indexOf(needle, pos);
                if (idx === -1) break;
                const valStart = idx + needle.length - 1;
                const end = findBalancedJsonEnd(text, valStart, openCh, closeCh);
                if (end === -1) break;
                try {
                    values.push(JSON.parse(text.slice(valStart, end)));
                } catch {
                    // ignore unparseable JSON value
                }
                pos = end;
            }
            return values;
        }

        function extractJsonArraysByKey(text, keyName) {
            return extractJsonValuesByKey(text, keyName, '[', ']').filter(Array.isArray);
        }

        function extractJsonObjectsByKey(text, keyName) {
            return extractJsonValuesByKey(text, keyName, '{', '}').filter((v) => v && typeof v === 'object' && !Array.isArray(v));
        }

        // Model parameter metadata: canonical unit is billions (B).
        // Use only explicit units or explicitly unit-labelled properties; never guess from model names.
        function positiveParameter(value) {
            return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
        }

        function parseParameterBillions(value) {
            if (typeof value !== 'string') return null;
            const match = cleanText(value).match(/^(\d+(?:,\d{3})*(?:\.\d+)?)\s*(trillion|billion|million|[TBM])\b/i);
            if (!match) return null;
            const unit = match[2].toLowerCase()[0];
            return positiveParameter(Number(match[1].replace(/,/g, '')) * (unit === 't' ? 1000 : unit === 'm' ? 0.001 : 1));
        }

        function detectIntelligenceIndexVersion(docOverride = null) {
            if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialIndexVersion === 'string' && cfg.initialIndexVersion.trim()) {
                return cfg.initialIndexVersion.trim();
            }
            const doc = docOverride || (typeof document !== 'undefined' ? document : null);
            const extractFromText = (txt) => {
                if (!txt) return null;
                const m = String(txt).match(/Intelligence\s+Index\s*(v\d+(?:\.\d+)*)/i);
                return m ? `v${m[1].replace(/^v/i, '')}` : null;
            };
            if (doc && doc.body) {
                // Check summary cards, headings, and page text near the leaderboard first
                const candidates = doc.querySelectorAll ? doc.querySelectorAll('h1, h2, h3, h4, [data-slot="card"], th, p, span') : [];
                let scanned = 0;
                for (const el of candidates) {
                    if (scanned > 400) break;
                    scanned++;
                    const hit = extractFromText(el.textContent);
                    if (hit) return hit;
                }
                const bodyHit = extractFromText(doc.body.textContent);
                if (bodyHit) return bodyHit;
            }
            // Fallback inference from discovered II v5.1 exclusive columns
            const v51Hits = getIntelligenceIndexV51FieldIds();
            if (v51Hits.length >= 6) return 'v5.1';
            return 'Unknown';
        }

        function getActiveFilterSummaryLines() {
            const lines = [];
            const allCreators = getSortedCreators();
            if (filterState.creators.mode === 'custom') {
                const count = filterState.creators.selected.length;
                lines.push(`Creators (${filterState.creators.combinator.toUpperCase()}): ${count}/${allCreators.length} selected`);
            }
            const allVariants = getSortedVariants();
            if (filterState.variants.mode === 'custom') {
                const scopeCreators = Array.isArray(filterState.variants.onlyCreators) ? filterState.variants.onlyCreators : [];
                const scopeText = scopeCreators.length > 0 ? `, only for: ${scopeCreators.join(', ')}` : '';
                lines.push(`Variants (${filterState.variants.combinator.toUpperCase()}, match ${filterState.variants.matchMode.toUpperCase()}${scopeText}): ${filterState.variants.selected.join(', ') || 'None'}`);
            }
            if (filterState.license.mode !== 'all') {
                lines.push(`License (${filterState.license.combinator.toUpperCase()}): ${filterState.license.mode}`);
            }
            const { includeItems, excludeItems } = getSplitManualItems(filterState.manual);
            if (includeItems.length > 0 || excludeItems.length > 0) {
                const parts = [];
                if (includeItems.length > 0) parts.push(`${includeItems.length} INCLUDE (${(filterState.manual.combinator || 'or').toUpperCase()})`);
                if (excludeItems.length > 0) parts.push(`${excludeItems.length} EXCLUDE`);
                lines.push(`Model names: ${parts.join(' + ')}`);
            }
            const paramRules = (filterState.numericRules || []).filter((r) => r && r.enabled && PARAMETER_FIELDS.has(r.fieldId));
            if (paramRules.length > 0) {
                lines.push(`Parameters (${filterState.parameterLink.toUpperCase()}, rules ${filterState.parameterCombinator.toUpperCase()}): ${paramRules.length} rule(s)`);
            }
            const numRules = (filterState.numericRules || []).filter((r) => r && r.enabled && !PARAMETER_FIELDS.has(r.fieldId));
            if (numRules.length > 0) {
                lines.push(`Numeric ranges (${filterState.numericLink.toUpperCase()}, rules ${filterState.numericCombinator.toUpperCase()}): ${numRules.length} rule(s)`);
            }
            const specialRules = (filterState.specialCases || []).filter((s) => s && s.enabled);
            if (specialRules.length > 0) {
                lines.push(`Special cases (ALWAYS SHOW): ${specialRules.length} rule(s)`);
            }
            if (isReleaseDateFilterActive(filterState.releaseDate)) {
                const rd = filterState.releaseDate;
                const rdLabel = rd.preset === 'custom' ? `${rd.from || '…'} to ${rd.to || '…'}` : rd.preset === '2026' ? '2026+' : `Last ${rd.preset}`;
                lines.push(`Release date: ${rdLabel}${rd.includeMissing ? ' (incl. N/A)' : ''}`);
            }
            return lines;
        }

        function formatParameterBillions(value) {
            const v = positiveParameter(value);
            if (v === null) return '--';
            if (v >= 1000) {
                return (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 }) + ' T';
            }
            return v.toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' B';
        }

        function isShowingAllModelStatuses(searchOverride = null) {
            try {
                const search = typeof searchOverride === 'string'
                    ? searchOverride
                    : typeof location !== 'undefined' && typeof location.search === 'string'
                    ? location.search
                    : '';
                return new URLSearchParams(search).get('status')?.toLowerCase() === 'all';
            } catch {
                return false;
            }
        }

        function buildShowAllStatusesUrl(hrefOverride = null) {
            try {
                const href = typeof hrefOverride === 'string'
                    ? hrefOverride
                    : typeof location !== 'undefined' && typeof location.href === 'string'
                    ? location.href
                    : '';
                if (!href) return '?status=all';
                const u = new URL(href);
                u.searchParams.set('status', 'all');
                return u.toString();
            } catch {
                return '?status=all';
            }
        }

        function getMissingSavedModelsInCurrentStatus(discoveredSet = discoveredModels) {
            const available = new Set(Array.from(discoveredSet || []).map((m) => cleanText(m).toLowerCase()).filter(Boolean));
            if (available.size === 0) return [];
            const missing = [];
            const seen = new Set();
            const checkName = (raw) => {
                const name = cleanText(raw);
                const lower = name.toLowerCase();
                if (!name || seen.has(lower) || available.has(lower)) return;
                seen.add(lower);
                missing.push(name);
            };
            for (const item of filterState.manual.items || []) {
                if (item && item.enabled && item.exact !== false) checkName(item.name);
            }
            for (const sc of filterState.specialCases || []) {
                if (sc && sc.enabled) checkName(sc.model);
            }
            for (const pm of priorityModels || []) {
                checkName(pm);
            }
            return missing;
        }

        function parameterSlugFromHtml(html) {
            if (typeof html !== 'string') return null;
            const match = html.match(/href\s*=\s*["'](?:https:\/\/artificialanalysis\.ai)?\/models\/([a-z0-9][a-z0-9._-]*)(?:\/)?(?:[?#][^"']*)?["']/i);
            return match ? match[1] : null;
        }

        function isValidModelSlug(slug) {
            return typeof slug === 'string' && /^[a-z0-9][a-z0-9._-]*$/i.test(slug);
        }

        function recordModelSlug(modelName, variantName, slug) {
            if (!isValidModelSlug(slug)) return;
            const cleanModel = cleanText(modelName);
            if (!cleanModel) return;
            if (!modelSlugMap.has(cleanModel)) modelSlugMap.set(cleanModel, slug);
            if (variantName) {
                const cleanVar = cleanText(variantName);
                if (cleanVar) modelSlugMap.set(cleanModel + '|||' + cleanVar, slug);
            }
        }

        function getParameterSlug(modelName, variantName) {
            const own = rowDataCache.get(modelName + '|||' + variantName)?.nativeCells?.get('actions');
            const shared = groupStaticNativeCache.get(modelName)?.get('actions');
            const fallback = rowDataCache.get(modelName + '|||__default__')?.nativeCells?.get('actions');
            return (
                parameterSlugFromHtml(own?.html) ||
                parameterSlugFromHtml(shared?.html) ||
                parameterSlugFromHtml(fallback?.html) ||
                modelSlugMap.get(modelName + '|||' + variantName) ||
                modelSlugMap.get(modelName) ||
                openSourceSlugByName.get(cleanText(modelName).toLowerCase()) ||
                null
            );
        }

        const PARAMETER_SOURCE_PRIORITY = {
            'AA leaderboard metadata': 1,
            'AA model specifications': 2,
            'AA open-source specifications': 3,
        };

        function storeParameterRecord(slug, total, active, source = 'AA model specifications', { fetchedAt = Date.now(), forceOverwrite = false } = {}) {
            if (!isValidModelSlug(slug)) return false;
            const nextTotalIn = positiveParameter(total);
            const nextActiveIn = positiveParameter(active);
            const previous = parameterStore.get(slug);
            const nextTotal = nextTotalIn ?? previous?.total ?? null;
            let nextActive = nextActiveIn ?? (forceOverwrite ? null : (previous?.active ?? null));
            if (nextTotal !== null && nextActive !== null && nextActive > nextTotal) nextActive = null;
            if (nextTotal === null && nextActive === null && source === 'AA leaderboard metadata') return false;
            const prevPrio = PARAMETER_SOURCE_PRIORITY[previous?.source] || 0;
            const nextPrio = PARAMETER_SOURCE_PRIORITY[source] || 0;
            const nextSource = nextPrio >= prevPrio ? source : previous.source;
            if (previous && previous.total === nextTotal && previous.active === nextActive && previous.source === nextSource && !forceOverwrite) {
                return false;
            }
            parameterStore.set(slug, { total: nextTotal, active: nextActive, fetchedAt, source: nextSource });
            return true;
        }

        function pickExplicitParameter(record, kind) {
            if (!record || typeof record !== 'object') return null;
            if (kind === 'total') {
                return (
                    positiveParameter(record.parameters) ??
                    positiveParameter(record.totalParametersInBillions) ??
                    positiveParameter(record.totalParametersBillions) ??
                    parseParameterBillions(record.totalParameters) ??
                    parseParameterBillions(record.parameters?.total)
                );
            }
            return (
                positiveParameter(record.inferenceParametersActiveBillions) ??
                positiveParameter(record.activeParametersInBillions) ??
                positiveParameter(record.activeParametersBillions) ??
                parseParameterBillions(record.activeParameters) ??
                parseParameterBillions(record.parameters?.active)
            );
        }

        function rememberReactParameters(orig) {
            const slug = orig?.release?.slug || orig?.slug;
            const modelName = cleanText((orig?.release && orig.release.name) || orig?.shortName || orig?.name || '');
            const suffix = orig?.suffix ? cleanText(orig.suffix) : '';
            if (modelName && isValidModelSlug(slug)) {
                recordModelSlug(modelName, suffix || '__standalone__', slug);
            }
            if (!isValidModelSlug(slug)) return;
            const total = pickExplicitParameter(orig?.release, 'total') ?? pickExplicitParameter(orig, 'total');
            const active = pickExplicitParameter(orig?.release, 'active') ?? pickExplicitParameter(orig, 'active');
            if (total === null && active === null) return;
            storeParameterRecord(slug, total, active, 'AA leaderboard metadata');
        }

        function ingestOpenSourceModels(models, sourceLabel = 'AA open-source specifications') {
            if (!Array.isArray(models)) return 0;
            const now = Date.now();
            let count = 0;
            for (const m of models) {
                if (!m || typeof m !== 'object') continue;
                const total = pickExplicitParameter(m, 'total') ?? pickExplicitParameter(m.release, 'total');
                let active = pickExplicitParameter(m, 'active') ?? pickExplicitParameter(m.release, 'active');
                // /models/open-source lists open-weights models; AA's own charts treat null active parameters as dense (active = total).
                if (total !== null && active === null) active = total;
                if (total === null && active === null) continue;
                const slugs = new Set([m.release?.slug, m.slug].filter(isValidModelSlug));
                if (!slugs.size) continue;
                const primarySlug = isValidModelSlug(m.release?.slug) ? m.release.slug : m.slug;
                for (const name of [m.release?.name, m.shortName, m.name]) {
                    const clean = cleanText(name);
                    if (clean) openSourceSlugByName.set(clean.toLowerCase(), primarySlug);
                }
                for (const slug of slugs) {
                    storeParameterRecord(slug, total, active, sourceLabel, { fetchedAt: now, forceOverwrite: true });
                }
                count++;
            }
            return count;
        }

        function extractModelParamsFromRsc(rscText, targetSlug = null) {
            if (typeof rscText !== 'string' || !rscText.includes('"parameters":')) return null;
            const stack = [];
            let inStr = false;
            let escaped = false;
            for (let i = 0; i < rscText.length; i++) {
                const ch = rscText[i];
                if (inStr) {
                    if (escaped) escaped = false;
                    else if (ch === '\\') escaped = true;
                    else if (ch === '"') inStr = false;
                    continue;
                }
                if (ch === '"') {
                    inStr = true;
                } else if (ch === '{') {
                    stack.push(i);
                } else if (ch === '}' && stack.length > 0) {
                    const objStart = stack.pop();
                    const slice = rscText.slice(objStart, i + 1);
                    if (!slice.includes('"parameters":')) continue;
                    if (targetSlug && !slice.includes(`"${targetSlug}"`)) continue;
                    try {
                        const obj = JSON.parse(slice);
                        if (!obj || typeof obj !== 'object') continue;
                        const matchesSlug = !targetSlug || obj.slug === targetSlug || obj.release?.slug === targetSlug;
                        if (!matchesSlug) continue;
                        const total = pickExplicitParameter(obj, 'total');
                        const active = pickExplicitParameter(obj, 'active');
                        const isOpen = typeof obj.isOpenWeights === 'boolean' ? obj.isOpenWeights : null;
                        if (total !== null || active !== null || Object.prototype.hasOwnProperty.call(obj, 'parameters')) {
                            return { total, active, isOpen, sawRsc: true };
                        }
                    } catch {
                        // ignore partial/nested object parse failure
                    }
                }
            }
            return null;
        }

        function parseParameterDetails(html, targetSlug = null, isOpenWeightsHint = false) {
            const found = { total: new Set(), active: new Set() };
            let dense = false;
            let sawSpecification = false;
            const rscResult = extractModelParamsFromRsc(extractNextRscText(html), targetSlug);
            if (rscResult?.sawRsc) sawSpecification = true;

            if (typeof DOMParser !== 'undefined') {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                function collect(label, value) {
                    const key = cleanText(label).toLowerCase().replace(/:$/, '');
                    if (key === 'total parameters' || key === 'active parameters') {
                        sawSpecification = true;
                        const number = parseParameterBillions(value);
                        if (number !== null) found[key.split(' ')[0]].add(number);
                    } else if (key === 'architecture' || key === 'model architecture') {
                        if (/^dense(?:\s+(?:model|transformer|architecture))?$/i.test(cleanText(value))) dense = true;
                    }
                }
                for (const row of doc.querySelectorAll('tr')) {
                    const cells = row.querySelectorAll(':scope > th, :scope > td');
                    if (cells.length === 2) collect(cells[0].textContent, cells[1].textContent);
                }
                for (const label of doc.querySelectorAll('dt')) {
                    if (label.nextElementSibling?.tagName === 'DD') collect(label.textContent, label.nextElementSibling.textContent);
                }
                // Support CSS-grid specifications as well as traditional tables.
                for (const label of doc.querySelectorAll('div, span, p, label, strong')) {
                    if (label.children.length || !/^(?:total parameters|active parameters|model architecture|architecture):?$/i.test(cleanText(label.textContent))) continue;
                    let node = label;
                    for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
                        if (cleanText(node.textContent) !== cleanText(label.textContent)) break;
                        if (node.nextElementSibling) {
                            collect(label.textContent, node.nextElementSibling.textContent);
                            break;
                        }
                    }
                }
            }

            const htmlTotal = found.total.size === 1 ? [...found.total][0] : null;
            const htmlActive = found.active.size === 1 ? [...found.active][0] : null;
            const total = rscResult?.total ?? htmlTotal;
            let active = rscResult?.active ?? htmlActive;
            const isOpen = rscResult?.isOpen === true || (rscResult?.isOpen !== false && isOpenWeightsHint);
            if (active === null && found.active.size === 0 && total !== null && (dense || isOpen)) {
                active = total;
            }
            if (total !== null && active !== null && active > total) active = null;
            return { total, active, sawSpecification };
        }

        function serializeModelParameters(allowedModels = null) {
            const allowedSlugs = new Set();
            if (allowedModels) {
                for (const key of rowDataCache.keys()) {
                    const sep = key.lastIndexOf('|||');
                    const model = key.slice(0, sep);
                    if (!allowedModels.has(model)) continue;
                    const slug = getParameterSlug(model, key.slice(sep + 3));
                    if (slug) allowedSlugs.add(slug);
                }
                for (const model of allowedModels) {
                    const slug = getParameterSlug(model, '__default__');
                    if (slug) allowedSlugs.add(slug);
                }
            }
            const out = Object.create(null);
            for (const [slug, value] of parameterStore) {
                if (!allowedModels || allowedSlugs.has(slug)) out[slug] = value;
            }
            return out;
        }

        function serializeModelSlugs(allowedModels = null) {
            const out = Object.create(null);
            for (const [k, slug] of modelSlugMap) {
                const sep = k.lastIndexOf('|||');
                const model = sep >= 0 ? k.slice(0, sep) : k;
                if (!allowedModels || allowedModels.has(model)) out[k] = slug;
            }
            for (const model of allowedModels || discoveredModels) {
                if (!out[model]) {
                    const slug = openSourceSlugByName.get(cleanText(model).toLowerCase());
                    if (slug) out[model] = slug;
                }
            }
            return out;
        }

        function parameterNeedsRefresh(slug, isOpen = false) {
            if ((parameterRetryAt.get(slug) || 0) > Date.now()) return false;
            const value = parameterStore.get(slug);
            if (!value) return isOpen;
            const ttl = value.total !== null && value.active !== null ? 7 * 86400000 : 86400000;
            if (Date.now() - value.fetchedAt >= ttl) return true;
            if (value.source === 'AA leaderboard metadata') {
                return isOpen ? (value.total === null || value.active === null) : (value.total !== null && value.active === null);
            }
            return false;
        }

        function handleParameterRateLimit(response) {
            if (response.status !== 429 && response.status !== 503 && response.status !== 403) return false;
            const retry = response.headers?.get?.('Retry-After');
            const seconds = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : retry ? Date.parse(retry) - Date.now() : 0;
            parameterPausedUntil = Date.now() + Math.max(60000, Number.isFinite(seconds) ? seconds : 0);
            return true;
        }

        function resolveSameOriginPath(rawPath) {
            if (typeof rawPath !== 'string') return null;
            const trimmed = rawPath.trim();
            if (!trimmed || trimmed.startsWith('//')) return null;
            const base = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : 'https://artificialanalysis.ai';
            const abs = absolutizeUrl(trimmed, base, 'href');
            if (!abs) return null;
            try {
                const u = new URL(abs);
                const b = new URL(base);
                if (u.origin !== b.origin) return null;
                return u.pathname + u.search;
            } catch {
                return trimmed.startsWith('/') ? trimmed : null;
            }
        }

        async function decodeOpenSourceManifest(manifest, signal) {
            if (!manifest || typeof manifest.path !== 'string') return null;
            const pathUrl = resolveSameOriginPath(manifest.path);
            if (!pathUrl) return null;
            const res = await fetch(pathUrl, { credentials: 'same-origin', signal });
            if (handleParameterRateLimit(res) || !res.ok) return null;
            if (typeof manifest.key === 'string' && /^[0-9a-f]+$/i.test(manifest.key) && manifest.key.length % 2 === 0) {
                const subtle = typeof crypto !== 'undefined' ? crypto.subtle : null;
                if (!subtle || typeof DecompressionStream === 'undefined') return null;
                const buf = await res.arrayBuffer();
                const keyBytes = new Uint8Array(manifest.key.length / 2);
                for (let i = 0; i < manifest.key.length; i += 2) keyBytes[i / 2] = parseInt(manifest.key.slice(i, i + 2), 16);
                const iv = new Uint8Array(await subtle.digest('SHA-256', keyBytes.buffer)).slice(0, 12);
                const key = await subtle.importKey('raw', keyBytes.buffer, { name: 'AES-GCM' }, false, ['decrypt']);
                const decrypted = await subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, buf);
                const ds = new DecompressionStream('gzip');
                const writer = ds.writable.getWriter();
                writer.write(new Uint8Array(decrypted));
                writer.close();
                return JSON.parse(await new Response(ds.readable).text());
            }
            return res.json();
        }

        function ensureOpenSourceParameterData(forceRefresh = false) {
            if (IS_EXPORTED_SNAPSHOT || Date.now() < parameterPausedUntil) return Promise.resolve(0);
            const fresh = openSourceParamsLoaded && (Date.now() - openSourceParamsFetchedAt < 6 * 3600000);
            if (!forceRefresh && (fresh || Date.now() < openSourceParamsRetryAt)) return Promise.resolve(0);
            if (openSourceParamsPromise) return openSourceParamsPromise;
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15000);
            openSourceParamsPromise = (async () => {
                try {
                    const response = await fetch('/models/open-source', { credentials: 'same-origin', signal: controller.signal });
                    if (handleParameterRateLimit(response)) return 0;
                    if (!response.ok) throw new Error('HTTP ' + response.status);
                    const rscText = extractNextRscText(await response.text());
                    let ingested = 0;
                    for (const arr of extractJsonArraysByKey(rscText, 'initialModels')) {
                        ingested += ingestOpenSourceModels(arr, 'AA open-source specifications');
                    }
                    const manifests = extractJsonObjectsByKey(rscText, 'manifest').filter((m) => typeof m.path === 'string');
                    for (const manifest of manifests) {
                        try {
                            const data = await decodeOpenSourceManifest(manifest, controller.signal);
                            if (data && Array.isArray(data.models)) {
                                ingested += ingestOpenSourceModels(data.models, 'AA open-source specifications');
                            }
                        } catch (err) {
                            console.warn('[AA Helper] Open-source manifest decode failed:', err);
                        }
                    }
                    if (ingested > 0) {
                        openSourceParamsLoaded = true;
                        openSourceParamsFetchedAt = Date.now();
                        safeSetStorage(parameterCacheKey, JSON.stringify(serializeModelParameters()));
                    } else {
                        openSourceParamsRetryAt = Date.now() + 15 * 60000;
                    }
                    return ingested;
                } catch (err) {
                    openSourceParamsRetryAt = Date.now() + 15 * 60000;
                    console.warn('[AA Helper] Open-source parameter fetch failed:', err);
                    return 0;
                } finally {
                    clearTimeout(timeout);
                    openSourceParamsPromise = null;
                }
            })();
            return openSourceParamsPromise;
        }

        function ensureParameterData(forceRefresh = false) {
            if (IS_EXPORTED_SNAPSHOT || Date.now() < parameterPausedUntil) return null;
            if (parameterPromise) return parameterPromise;
            const needsOpenSource = forceRefresh || !openSourceParamsLoaded || (Date.now() - openSourceParamsFetchedAt >= 6 * 3600000);
            const collectPendingSlugs = () => {
                const pending = new Map();
                for (const key of rowDataCache.keys()) {
                    const sep = key.lastIndexOf('|||');
                    const model = key.slice(0, sep);
                    const variant = key.slice(sep + 3);
                    const isOpen = getModelLicenseStatus(model, variant) === 'open';
                    const slug = getParameterSlug(model, variant);
                    if (slug && parameterNeedsRefresh(slug, isOpen)) {
                        pending.set(slug, Boolean(pending.get(slug) || isOpen));
                    }
                }
                return pending;
            };
            const initialPending = collectPendingSlugs();
            if (!needsOpenSource && !initialPending.size) return null;

            parameterPromise = Promise.resolve().then(async () => {
                if (needsOpenSource) {
                    const count = await ensureOpenSourceParameterData(forceRefresh);
                    if (count > 0 && !isBusy) fullSync();
                }
                const queue = Array.from(collectPendingSlugs().entries());
                if (!queue.length) return;
                let cursor = 0, completed = 0;
                let lastStarted = 0;
                // A single worker and at least 500ms between requests; stop on rate limiting.
                while (cursor < queue.length && Date.now() >= parameterPausedUntil) {
                    const [slug, isOpen] = queue[cursor++];
                    const delay = Math.max(0, 500 - (Date.now() - lastStarted));
                    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
                    lastStarted = Date.now();
                    const controller = new AbortController();
                    const timeout = setTimeout(() => controller.abort(), 12000);
                    try {
                        const response = await fetch('/models/' + encodeURIComponent(slug), { credentials: 'same-origin', signal: controller.signal });
                        if (handleParameterRateLimit(response)) break;
                        if (!response.ok) throw new Error('HTTP ' + response.status);
                        const result = parseParameterDetails(await response.text(), slug, isOpen);
                        if (!result.sawSpecification) throw new Error('AA model specifications not found');
                        storeParameterRecord(slug, result.total, result.active, 'AA model specifications');
                        completed++;
                        if (completed % 10 === 0) {
                            safeSetStorage(parameterCacheKey, JSON.stringify(serializeModelParameters()));
                            if (!isBusy) fullSync();
                        }
                    } catch (err) {
                        parameterRetryAt.set(slug, Date.now() + 15 * 60000);
                        console.warn('[AA Helper] Parameter fetch failed for ' + slug + ':', err);
                    } finally {
                        clearTimeout(timeout);
                    }
                }
            }).finally(() => {
                safeSetStorage(parameterCacheKey, JSON.stringify(serializeModelParameters()));
                parameterPromise = null;
            });
            return parameterPromise;
        }

        function requiresParameterData(fieldId) {
            return PARAMETER_FIELDS.has(fieldId) || (fieldId === 'custom:formula' && [analysisPrefs.formula.left, analysisPrefs.formula.right].some((id) => PARAMETER_FIELDS.has(id)));
        }

        function parameterDataNeeded() {
            return (showZakki && getActiveZakkiFields().some((f) => requiresParameterData(f.id))) ||
                (filterEnabled && filterState.numericRules.some((r) => r.enabled && requiresParameterData(r.fieldId))) ||
                [analysisPrefs.qualityField, analysisPrefs.costField].some(requiresParameterData);
        }

        function requestParameterData(openSourceOnly = false) {
            if (parameterPromise) return;
            const pending = openSourceOnly
                ? (!openSourceParamsLoaded && Date.now() >= openSourceParamsRetryAt && Date.now() >= parameterPausedUntil ? ensureOpenSourceParameterData(false) : null)
                : ensureParameterData();
            if (pending) pending.then((res) => { if (!openSourceOnly || res > 0) fullSync(); }).catch((err) => console.warn('[AA Helper] Parameter data:', err));
        }

        const RELEASE_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        function parseReleaseDateToMs(isoStr) {
            if (typeof isoStr !== 'string') return null;
            const m = isoStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (!m) return null;
            const y = Number(m[1]);
            const mo = Number(m[2]);
            const d = Number(m[3]);
            if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
            const ms = Date.UTC(y, mo - 1, d);
            const dt = new Date(ms);
            if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
            return ms;
        }

        function formatReleaseDateDisplay(isoStr) {
            const ms = parseReleaseDateToMs(isoStr);
            if (ms === null) return '--';
            const dt = new Date(ms);
            const day = String(dt.getUTCDate()).padStart(2, '0');
            const mon = RELEASE_MONTHS_SHORT[dt.getUTCMonth()];
            return `${day} ${mon} ${dt.getUTCFullYear()}`;
        }

        function parseReleaseDatesFromHtml(htmlText) {
            if (typeof htmlText !== 'string' || !htmlText) return 0;
            const unesc = htmlText.replace(/\\"/g, '"');
            let added = 0;
            const record = (slug, name, iso) => {
                if (!iso || parseReleaseDateToMs(iso) === null) return;
                const cleanIso = iso.slice(0, 10);
                if (slug && /^[a-z0-9][a-z0-9._-]*$/i.test(slug)) {
                    if (!releaseDateStore.has(slug)) added++;
                    releaseDateStore.set(slug, cleanIso);
                }
                const cleanName = cleanText(name || '');
                if (cleanName) {
                    const lower = cleanName.toLowerCase();
                    if (!releaseDateByName.has(lower)) releaseDateByName.set(lower, cleanIso);
                }
            };
            // Pattern 1: {"slug":"...","name":"...","releaseDate":"YYYY-MM-DD"} (model catalog embedded on /models/<slug>)
            const reCatalog = /\{"slug":"([^"]+)","name":"([^"]+)","releaseDate":"(\d{4}-\d{2}-\d{2})"/g;
            let m;
            while ((m = reCatalog.exec(unesc)) !== null) {
                record(m[1], m[2], m[3]);
            }
            // Pattern 2: "slug":"...",...,"name":"...",...,"releaseDate":"YYYY-MM-DD" (initialModels on /models)
            const reInitial = /"slug":"([a-z0-9][a-z0-9._-]*)"[^}]{0,260}?"releaseDate":"(\d{4}-\d{2}-\d{2})"/gi;
            while ((m = reInitial.exec(unesc)) !== null) {
                const chunk = m[0];
                const nameMatch = chunk.match(/"name":"([^"]+)"/);
                record(m[1], nameMatch ? nameMatch[1] : '', m[2]);
            }
            parseCreatorCountriesFromHtml(htmlText);
            return added;
        }

        function serializeReleaseDates(allowedModels = null) {
            const bySlug = {};
            const byName = {};
            const allowedSlugs = allowedModels ? new Set() : null;
            if (allowedModels) {
                for (const model of allowedModels) {
                    const slug = getParameterSlug(model, '');
                    if (slug) allowedSlugs.add(slug);
                    const lower = cleanText(model).toLowerCase();
                    if (lower && releaseDateByName.has(lower)) byName[lower] = releaseDateByName.get(lower);
                }
            }
            for (const [slug, iso] of releaseDateStore.entries()) {
                if (!allowedSlugs || allowedSlugs.has(slug)) bySlug[slug] = iso;
            }
            if (!allowedModels) {
                for (const [nameKey, iso] of releaseDateByName.entries()) byName[nameKey] = iso;
            }
            return { fetchedAt: releaseDateFetchedAt || Date.now(), bySlug, byName };
        }

        function lookupReleaseDate(modelName, variantName = '') {
            const slug = getParameterSlug(modelName, variantName);
            let iso = slug ? releaseDateStore.get(slug) : null;
            if (!iso && modelName) {
                iso = releaseDateByName.get(cleanText(modelName).toLowerCase()) || null;
            }
            if (!iso) return null;
            const ms = parseReleaseDateToMs(iso);
            if (ms === null) return null;
            return { iso, display: formatReleaseDateDisplay(iso), ms };
        }

        function releaseDateDataNeeded() {
            return Boolean(
                (showZakki && getActiveZakkiFields().some((f) => f.id === 'custom:release-date')) ||
                (filterEnabled && isReleaseDateFilterActive(filterState.releaseDate))
            );
        }

        function ensureReleaseDateData(forceRefresh = false) {
            if (IS_EXPORTED_SNAPSHOT) return null;
            if (releaseDatePromise) return releaseDatePromise;
            const isFresh = releaseDateLoaded && releaseDateStore.size > 0 && Date.now() - releaseDateFetchedAt < 6 * 3600000;
            if (!forceRefresh && (isFresh || Date.now() < releaseDateRetryAt)) return null;

            const sampleSlug = Array.from(modelSlugMap.values())[0] || 'claude-fable-5-2';
            const urls = [`/models/${encodeURIComponent(sampleSlug)}`, '/models'];
            releaseDatePromise = Promise.allSettled(
                urls.map(async (url) => {
                    const controller = new AbortController();
                    const timeout = setTimeout(() => controller.abort(), 15000);
                    try {
                        const res = await fetch(url, { credentials: 'same-origin', signal: controller.signal });
                        if (!res.ok) throw new Error('HTTP ' + res.status);
                        return parseReleaseDatesFromHtml(await res.text());
                    } finally {
                        clearTimeout(timeout);
                    }
                })
            )
                .then((results) => {
                    const okCount = results.filter((r) => r.status === 'fulfilled').length;
                    if (okCount > 0 && releaseDateStore.size > 0) {
                        releaseDateLoaded = true;
                        releaseDateFetchedAt = Date.now();
                        safeSetStorage(releaseDateCacheKey, JSON.stringify(serializeReleaseDates()));
                    } else {
                        releaseDateRetryAt = Date.now() + 5 * 60000;
                    }
                    return releaseDateStore.size;
                })
                .catch((err) => {
                    releaseDateRetryAt = Date.now() + 5 * 60000;
                    console.warn('[AA Helper] Release date fetch failed:', err);
                    return 0;
                })
                .finally(() => {
                    releaseDatePromise = null;
                });
            return releaseDatePromise;
        }

        function requestReleaseDateData() {
            if (releaseDatePromise) return;
            const pending = ensureReleaseDateData(false);
            if (pending) pending.then((count) => { if (count > 0 && !isBusy) fullSync(); }).catch(() => {});
        }

        const COUNTRY_FALLBACK_NAMES = {
            AE: 'United Arab Emirates', AU: 'Australia', BR: 'Brazil', CA: 'Canada',
            CH: 'Switzerland', CN: 'China', DE: 'Germany', ES: 'Spain', FI: 'Finland',
            FR: 'France', GB: 'United Kingdom', HK: 'Hong Kong', IL: 'Israel', IN: 'India',
            IT: 'Italy', JP: 'Japan', KR: 'South Korea', NL: 'Netherlands', NO: 'Norway',
            PL: 'Poland', SE: 'Sweden', SG: 'Singapore', TW: 'Taiwan', US: 'United States',
        };
        let countryDisplayNames = null;
        try {
            if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
                countryDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
            }
        } catch {
            countryDisplayNames = null;
        }

        function formatCountryName(isoCode) {
            if (typeof isoCode !== 'string') return '--';
            const code = isoCode.trim().toUpperCase();
            if (!/^[A-Z]{2}$/.test(code)) return '--';
            if (countryDisplayNames) {
                try {
                    const resolved = countryDisplayNames.of(code);
                    if (resolved && resolved !== code) return resolved;
                } catch {
                    // fall back to static map
                }
            }
            return COUNTRY_FALLBACK_NAMES[code] || code;
        }

        function parseCreatorCountriesFromHtml(htmlText) {
            if (typeof htmlText !== 'string' || !htmlText) return 0;
            const unesc = htmlText.replace(/\\"/g, '"');
            const objRe = /\{[^{}]*"country":(?:"[^"]*"|null)[^{}]*\}/g;
            let added = 0;
            let m;
            while ((m = objRe.exec(unesc)) !== null) {
                const chunk = m[0];
                const countryMatch = chunk.match(/"country":(?:"([^"]*)"|null)/);
                if (!countryMatch) continue;
                const rawCode = typeof countryMatch[1] === 'string' ? countryMatch[1].trim().toUpperCase() : '';
                if (rawCode !== '' && !/^[A-Z]{2}$/.test(rawCode)) continue;
                const nameMatch = chunk.match(/"name":"([^"]+)"/);
                const slugMatch = chunk.match(/"slug":"([^"]+)"/);
                const cleanName = nameMatch ? cleanText(nameMatch[1]) : '';
                const cleanSlug = slugMatch ? cleanText(slugMatch[1]).toLowerCase() : '';
                if (!cleanName && !cleanSlug) continue;
                if (cleanName) {
                    const lowerName = cleanName.toLowerCase();
                    const prev = creatorCountryByName.get(lowerName);
                    if (prev === undefined || (prev === '' && rawCode !== '')) {
                        if (prev === undefined) added++;
                        creatorCountryByName.set(lowerName, rawCode);
                    }
                }
                if (cleanSlug) {
                    const prevSlug = creatorCountryBySlug.get(cleanSlug);
                    if (prevSlug === undefined || (prevSlug === '' && rawCode !== '')) {
                        if (!cleanName && prevSlug === undefined) added++;
                        creatorCountryBySlug.set(cleanSlug, rawCode);
                    }
                }
            }
            return added;
        }

        function lookupCreatorCountry(modelName, variantName = '') {
            let creator = modelName ? reactCreatorByModel.get(modelName) : '';
            if (!creator && modelName) {
                const lowerTarget = cleanText(modelName).toLowerCase();
                for (const [mName, cName] of reactCreatorByModel.entries()) {
                    if (cleanText(mName).toLowerCase() === lowerTarget) {
                        creator = cName;
                        break;
                    }
                }
            }
            const cleanCreator = cleanText(creator || '');
            if (!cleanCreator || cleanCreator === 'Unknown') return null;
            const lowerCreator = cleanCreator.toLowerCase();
            let code = creatorCountryByName.get(lowerCreator);
            if (!code) {
                const slugGuess = lowerCreator.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                code = creatorCountryBySlug.get(lowerCreator) || creatorCountryBySlug.get(slugGuess) || '';
            }
            if (!code || !/^[A-Z]{2}$/.test(code)) return null;
            return { code, name: formatCountryName(code), creator: cleanCreator };
        }

        function serializeCreatorCountries(allowedModels = null) {
            const byName = {};
            const bySlug = {};
            let allowedCreators = null;
            if (allowedModels) {
                allowedCreators = new Set();
                for (const model of allowedModels) {
                    const c = reactCreatorByModel.get(model);
                    if (c) allowedCreators.add(cleanText(c).toLowerCase());
                }
            }
            for (const [nameKey, code] of creatorCountryByName.entries()) {
                if (!allowedCreators || allowedCreators.has(nameKey)) byName[nameKey] = code;
            }
            if (!allowedCreators) {
                for (const [slugKey, code] of creatorCountryBySlug.entries()) bySlug[slugKey] = code;
            } else {
                for (const [slugKey, code] of creatorCountryBySlug.entries()) {
                    if (allowedCreators.has(slugKey)) bySlug[slugKey] = code;
                }
            }
            return { fetchedAt: creatorCountryFetchedAt || Date.now(), byName, bySlug };
        }

        function creatorCountryDataNeeded() {
            return Boolean(showZakki && getActiveZakkiFields().some((f) => f.id === 'custom:creator-country'));
        }

        function collectMissingCreatorRepresentativeSlugs() {
            const creatorToSlug = new Map();
            for (const [modelName, creatorName] of reactCreatorByModel.entries()) {
                const cleanCreator = cleanText(creatorName || '');
                if (!cleanCreator || cleanCreator === 'Unknown') continue;
                const lowerCreator = cleanCreator.toLowerCase();
                if (creatorCountryByName.has(lowerCreator)) continue;
                if (creatorToSlug.has(lowerCreator)) continue;
                const slug = getParameterSlug(modelName, '');
                if (slug && /^[a-z0-9][a-z0-9._-]*$/i.test(slug)) {
                    creatorToSlug.set(lowerCreator, slug);
                }
            }
            return Array.from(creatorToSlug.values());
        }

        function ensureCreatorCountryData(forceRefresh = false) {
            if (IS_EXPORTED_SNAPSHOT) return null;
            if (creatorCountryPromise) return creatorCountryPromise;
            const missingSlugs = collectMissingCreatorRepresentativeSlugs();
            const isFresh = creatorCountryLoaded && creatorCountryByName.size > 0 && missingSlugs.length === 0 && Date.now() - creatorCountryFetchedAt < 24 * 3600000;
            if (!forceRefresh && (isFresh || Date.now() < creatorCountryRetryAt)) return null;

            const fetchHtmlWithTimeout = async (url) => {
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 15000);
                try {
                    const res = await fetch(url, { credentials: 'same-origin', signal: controller.signal });
                    if (!res.ok) throw new Error('HTTP ' + res.status);
                    return await res.text();
                } finally {
                    clearTimeout(timeout);
                }
            };

            creatorCountryPromise = (async () => {
                let totalAdded = 0;
                // Step 1: Fetch /models catalog first (covers top 18 major creators in one request)
                if (forceRefresh || !creatorCountryLoaded || creatorCountryByName.size === 0) {
                    try {
                        const html = await fetchHtmlWithTimeout('/models');
                        const added = parseCreatorCountriesFromHtml(html);
                        totalAdded += added;
                        if (creatorCountryByName.size > 0) {
                            creatorCountryLoaded = true;
                            creatorCountryFetchedAt = Date.now();
                            safeSetStorage(creatorCountryCacheKey, JSON.stringify(serializeCreatorCountries()));
                            if (added > 0 && !isBusy) {
                                scheduleSync();
                            }
                        }
                    } catch (err) {
                        console.warn('[AA Helper] Creator country /models fetch failed:', err);
                    }
                }

                // Step 2: Fetch 1 representative /models/<slug> per remaining uncached creator (gentle concurrency)
                const remainingSlugs = collectMissingCreatorRepresentativeSlugs();
                const concurrency = 3;
                for (let i = 0; i < remainingSlugs.length; i += concurrency) {
                    const batch = remainingSlugs.slice(i, i + concurrency);
                    const results = await Promise.allSettled(
                        batch.map(async (slug) => {
                            const html = await fetchHtmlWithTimeout(`/models/${encodeURIComponent(slug)}`);
                            return parseCreatorCountriesFromHtml(html);
                        })
                    );
                    for (const r of results) {
                        if (r.status === 'fulfilled' && r.value > 0) totalAdded += r.value;
                    }
                }

                if (creatorCountryByName.size > 0) {
                    creatorCountryLoaded = true;
                    creatorCountryFetchedAt = Date.now();
                    safeSetStorage(creatorCountryCacheKey, JSON.stringify(serializeCreatorCountries()));
                } else {
                    creatorCountryRetryAt = Date.now() + 5 * 60000;
                }
                return totalAdded;
            })()
                .catch((err) => {
                    creatorCountryRetryAt = Date.now() + 5 * 60000;
                    console.warn('[AA Helper] Creator country fetch failed:', err);
                    return 0;
                })
                .finally(() => {
                    creatorCountryPromise = null;
                });
            return creatorCountryPromise;
        }

        function requestCreatorCountryData() {
            if (creatorCountryPromise) return;
            const pending = ensureCreatorCountryData(false);
            if (pending) pending.then((added) => { if (added > 0 && !isBusy) fullSync(); }).catch(() => {});
        }

        function addAgentScoreEntry(store, key, agent, score) {
            if (!key || typeof score !== 'number' || !Number.isFinite(score)) return;
            const lower = key.toLowerCase();
            let rec = store.lower.get(lower);
            if (!rec) {
                rec = { score, bestAgents: [agent], entries: [{ agent, score }] };
                store.exact.set(key, rec);
                store.lower.set(lower, rec);
            } else {
                store.exact.set(key, rec);
                const alreadyRecorded = rec.entries.some((e) => e.agent === agent && Math.abs(e.score - score) <= 1e-9);
                if (!alreadyRecorded) rec.entries.push({ agent, score });
                if (score > rec.score + 1e-9) {
                    rec.score = score;
                    rec.bestAgents = [agent];
                } else if (Math.abs(score - rec.score) <= 1e-9 && !rec.bestAgents.includes(agent)) {
                    rec.bestAgents.push(agent);
                }
            }
        }

        function collectCodingAgentCandidateKeys(row) {
            const candidates = new Set();
            const addRaw = (rawName) => {
                const clean = cleanText(rawName);
                if (!clean) return;
                candidates.add(clean);
                const stripped = clean.match(/^(.+?)\s*\(([^()]+),\s*Default Fallback\)$/i);
                if (stripped) {
                    candidates.add(`${cleanText(stripped[1])} (${cleanText(stripped[2])})`);
                }
            };
            const display = cleanText(row.display && row.display.model);
            const name = cleanText(row.model && row.model.name);
            // Do not create a base-model alias from a variant-specific record.
            addRaw(display || name);
            if (name && (!display || name.toLowerCase() === display.toLowerCase())) addRaw(name);
            return candidates;
        }

        function normalizeRatePercent(raw) {
            if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null;
            if (raw <= 1) return raw * 100;
            if (raw <= 100) return raw;
            return null;
        }

        function extractRewardHackingRate(row) {
            if (!row || typeof row !== 'object') return null;
            const unwrap = (cand) => normalizeRatePercent(typeof cand === 'object' && cand ? cand.rate ?? cand.value ?? cand.pct : cand);
            const direct = [row.rewardHackingRate, row.rewardHacking, row.frontierCodeRewardHacking, row.reward_hacking_rate];
            for (const cand of direct) {
                const pct = unwrap(cand);
                if (pct !== null) return pct;
            }
            if (Array.isArray(row.evals)) {
                const fcEval = row.evals.find((e) => e && /frontiercode/i.test(String(e.datasetIndexName || '')));
                if (fcEval) {
                    const evalCands = [fcEval.rewardHackingRate, fcEval.rewardHacking, fcEval.mean?.rewardHacking, fcEval.mean?.rewardHackingRate];
                    for (const cand of evalCands) {
                        const pct = unwrap(cand);
                        if (pct !== null) return pct;
                    }
                }
            }
            return null;
        }

        function extractSafetyRefusalRate(row) {
            if (!row || typeof row !== 'object') return null;
            const unwrapSafetyObj = (cand) => {
                if (cand && typeof cand === 'object') {
                    const directPct = normalizeRatePercent(cand.rate ?? cand.refusalRate ?? cand.blockedRate ?? cand.value);
                    if (directPct !== null) return directPct;
                    if (typeof cand.refusedAttemptCount === 'number' && typeof cand.attemptCount === 'number' && cand.attemptCount > 0) {
                        return normalizeRatePercent(cand.refusedAttemptCount / cand.attemptCount);
                    }
                    return null;
                }
                return normalizeRatePercent(cand);
            };
            const direct = [row.safety, row.safetyRefusalRate, row.refusalRate, row.safetyRefusals, row.refusals, row.safety_refusal_rate];
            for (const cand of direct) {
                const pct = unwrapSafetyObj(cand);
                if (pct !== null) return pct;
            }
            if (Array.isArray(row.evals) && row.evals.length > 0) {
                const rates = row.evals
                    .map((e) => (e && e.safety ? unwrapSafetyObj(e.safety) : null))
                    .filter((v) => v !== null);
                if (rates.length > 0) {
                    return rates.reduce((sum, v) => sum + v, 0) / rates.length;
                }
            }
            return null;
        }

        async function ensureCodingAgentsData(forceRetry = false) {
            if (IS_EXPORTED_SNAPSHOT || (codingAgentsLoaded && !forceRetry)) return;
            if (codingAgentsPromise) return codingAgentsPromise;
            if (!forceRetry && codingAgentsLastFailAt > 0 && Date.now() - codingAgentsLastFailAt < 15000) return;

            codingAgentsStatus = 'loading';
            codingAgentsError = '';
            codingAgentsPromise = (async () => {
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 15000);
                const nextIndex = createAgentScoreStore();
                const nextSwe = createAgentScoreStore();
                const nextHack = createAgentScoreStore();
                const nextRefusal = createAgentScoreStore();
                try {
                    const resp = await fetch('/agents/coding-agents', { credentials: 'same-origin', signal: controller.signal });
                    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                    const htmlText = await resp.text();
                    const rscText = extractNextRscText(htmlText);

                    const rowArrays = extractJsonArraysByKey(rscText, 'rows');
                    const rows = rowArrays.find((arr) => arr.some((x) => x && typeof x === 'object' && Array.isArray(x.evals))) || [];
                    const benchArrays = extractJsonArraysByKey(rscText, 'benchmarkRows');
                    const benchmarkRows =
                        benchArrays.find((arr) =>
                            arr.some((x) => (typeof x === 'string' && x.includes(':rows:')) || (x && typeof x === 'object' && Array.isArray(x.evals)))
                        ) || [];

                    const resolved = (benchmarkRows.length > 0 ? benchmarkRows : rows)
                        .map((item) => {
                            if (typeof item === 'string') {
                                const m = item.match(/:rows:(\d+)$/);
                                return m ? rows[parseInt(m[1], 10)] || null : null;
                            }
                            return item && typeof item === 'object' ? item : null;
                        })
                        .filter(Boolean);

                    for (const r of resolved) {
                        const agent = cleanText(r.agentName || (r.display && r.display.agent) || 'Unknown');
                        const candidates = collectCodingAgentCandidateKeys(r);
                        if (candidates.size === 0) continue;

                        if (typeof r.indexScore === 'number' && Number.isFinite(r.indexScore) && r.indexScore >= 0 && r.indexScore <= 1) {
                            const caiScore = r.indexScore * 100;
                            for (const c of candidates) addAgentScoreEntry(nextIndex, c, agent, caiScore);
                        }

                        const evalItem = Array.isArray(r.evals) ? r.evals.find((e) => e && e.datasetIndexName === 'swe-atlas-qna') : null;
                        const reward = evalItem && evalItem.mean ? evalItem.mean.reward : null;
                        if (typeof reward === 'number' && Number.isFinite(reward) && reward >= 0 && reward <= 1) {
                            const sweScore = reward * 100;
                            for (const c of candidates) addAgentScoreEntry(nextSwe, c, agent, sweScore);
                        }

                        const hackRate = extractRewardHackingRate(r);
                        if (hackRate !== null) {
                            for (const c of candidates) addAgentScoreEntry(nextHack, c, agent, hackRate);
                        }

                        const refusalRate = extractSafetyRefusalRate(r);
                        if (refusalRate !== null) {
                            for (const c of candidates) addAgentScoreEntry(nextRefusal, c, agent, refusalRate);
                        }
                    }

                    // Optional dedicated RSC tables for Reward Hacking and Safety Refusals
                    for (const key of ['rewardHackingRows', 'rewardHacking']) {
                        for (const arr of extractJsonArraysByKey(rscText, key)) {
                            for (const item of arr) {
                                if (!item || typeof item !== 'object') continue;
                                const agent = cleanText(item.agentName || (item.display && item.display.agent) || 'Unknown');
                                const candidates = collectCodingAgentCandidateKeys(item);
                                const pct = extractRewardHackingRate(item) ?? normalizeRatePercent(item.rate ?? item.value);
                                if (candidates.size && pct !== null) {
                                    for (const c of candidates) addAgentScoreEntry(nextHack, c, agent, pct);
                                }
                            }
                        }
                    }
                    for (const key of ['safetyRefusalRows', 'safetyRefusals', 'refusalRows']) {
                        for (const arr of extractJsonArraysByKey(rscText, key)) {
                            for (const item of arr) {
                                if (!item || typeof item !== 'object') continue;
                                const agent = cleanText(item.agentName || (item.display && item.display.agent) || 'Unknown');
                                const candidates = collectCodingAgentCandidateKeys(item);
                                const pct = extractSafetyRefusalRate(item) ?? normalizeRatePercent(item.rate ?? item.value);
                                if (candidates.size && pct !== null) {
                                    for (const c of candidates) addAgentScoreEntry(nextRefusal, c, agent, pct);
                                }
                            }
                        }
                    }

                    if (!nextIndex.exact.size && !nextSwe.exact.size) throw new Error('No valid Coding Agents benchmark records');
                    for (const [target, next] of [
                        [codingAgentIndexStore, nextIndex],
                        [sweAtlasScoreStore, nextSwe],
                        [rewardHackingStore, nextHack],
                        [safetyRefusalStore, nextRefusal],
                    ]) {
                        target.exact = next.exact;
                        target.lower = next.lower;
                    }
                    for (const store of [codingAgentIndexStore, sweAtlasScoreStore, rewardHackingStore, safetyRefusalStore]) {
                        for (const rec of store.exact.values()) {
                            rec.entries.sort((a, b) => b.score - a.score);
                        }
                    }
                    codingAgentsLoaded = !!(nextIndex.exact.size && nextSwe.exact.size);
                    codingAgentsLastFailAt = codingAgentsLoaded ? 0 : Date.now();
                    codingAgentsLastSuccessAt = Date.now();
                    codingAgentsStatus = codingAgentsLoaded ? 'ready' : 'partial';
                } catch (err) {
                    codingAgentsLoaded = false;
                    codingAgentsStatus = codingAgentsLastSuccessAt ? 'stale' : 'error';
                    codingAgentsError = String(err?.message || err);
                    codingAgentsLastFailAt = Date.now();
                    console.warn('[AA Helper v2] Failed to fetch /agents/coding-agents data:', err);
                } finally {
                    clearTimeout(timeout);
                    codingAgentsPromise = null;
                }
            })();

            return codingAgentsPromise;
        }

        function lookupAgentScoreEntry(store, modelName, variantName) {
            if (!modelName || !store) return null;
            const cleanModel = cleanText(modelName);
            const cleanVar = cleanText(variantName);
            const candidates = [];
            if (cleanVar && cleanVar !== '__standalone__' && cleanVar !== '__default__') {
                candidates.push(`${cleanModel} (${cleanVar})`);
                const stripped = cleanText(cleanVar.replace(/,\s*Default Fallback$/i, ''));
                if (stripped && stripped !== cleanVar) candidates.push(`${cleanModel} (${stripped})`);
            }
            if (!cleanVar || cleanVar === '__standalone__') candidates.push(cleanModel);
            for (const c of candidates) if (store.exact.has(c)) return store.exact.get(c);
            for (const c of candidates) {
                const hit = store.lower.get(c.toLowerCase());
                if (hit) return hit;
            }
            return null;
        }

        function aggregateAgentScore(entry, mode = 'best', specific = '', lowerIsBetter = false) {
            if (!entry) return null;
            const byAgent = new Map();
            for (const item of entry.entries || []) {
                if (!Number.isFinite(item?.score)) continue;
                const key = cleanText(item.agent || 'Unknown').toLowerCase();
                if (!byAgent.has(key) || (lowerIsBetter ? item.score < byAgent.get(key) : item.score > byAgent.get(key))) {
                    byAgent.set(key, item.score);
                }
            }
            if (mode === 'specific') return byAgent.get(cleanText(specific).toLowerCase()) ?? null;
            if (mode === 'best') {
                if (lowerIsBetter) {
                    const vals = Array.from(byAgent.values());
                    return vals.length ? Math.min(...vals) : (Number.isFinite(entry.score) ? entry.score : null);
                }
                return Number.isFinite(entry.score) ? entry.score : null;
            }
            const values = Array.from(byAgent.values()).sort((a,b) => a-b);
            if (!values.length) return null;
            if (mode === 'mean') return values.reduce((a,b) => a+b, 0) / values.length;
            if (mode === 'median') return values.length % 2 ? values[(values.length-1)/2] : (values[values.length/2-1]+values[values.length/2])/2;
            return null;
        }

        function getAgentCount(entry) {
            if (!entry || !Array.isArray(entry.entries)) return null;
            return new Set(entry.entries.filter((item) => Number.isFinite(item?.score)).map((item) => cleanText(item.agent || 'Unknown').toLowerCase())).size;
        }

        function describeAgentAggregation(entry, formatFn) {
            const value = aggregateAgentScore(entry, analysisPrefs.agentMode, analysisPrefs.agentName);
            const label = analysisPrefs.agentMode === 'specific' ? 'Specific agent: ' + analysisPrefs.agentName : analysisPrefs.agentMode + ' of per-agent best scores';
            return 'Aggregation: ' + label + '\nSelected: ' + formatFn(value) + '\n' + formatAgentScoreTooltip(entry, formatFn);
        }

        function formatAgentScoreTooltip(entry, formatFn) {
            if (!entry || !Number.isFinite(entry.score)) return '';
            const entries = Array.isArray(entry.entries) ? entry.entries : [];
            const bestStr = (entry.bestAgents || []).join(', ');
            if (entries.length <= 1) return `Agent: ${bestStr} (${formatFn(entry.score)})`;
            const topStr = entries.slice(0, 5).map((e) => `${e.agent}: ${formatFn(e.score)}`).join('\n');
            const more = entries.length > 5 ? `\n+${entries.length - 5} other agents` : '';
            return `Best: ${bestStr} (${formatFn(entry.score)})\n\nAll agents:\n${topStr}${more}`;
        }

        function serializeAgentScoreStore(store, allowedModels = null) {
            const out = Object.create(null);
            for (const [k, v] of store.exact.entries()) {
                if (allowedModels && !Array.from(allowedModels).some((name) => k.toLowerCase() === name.toLowerCase() || k.toLowerCase().startsWith(name.toLowerCase() + ' ('))) continue;
                out[k] = { score: v.score, bestAgents: [...v.bestAgents], entries: v.entries.map((e) => ({ ...e })) };
            }
            return out;
        }

        // ---------------------------------------------------------------------
        // Direct React Fiber & DOM Data Harvesting
        // ---------------------------------------------------------------------

        function getReactTableInstance(table) {
            if (!table) return null;
            const raw = unwrapDomNode(table);
            const fiberKey = Object.keys(raw).find((k) => k.startsWith('__reactFiber$'));
            if (!fiberKey) return null;
            let fiber = raw[fiberKey];
            for (let depth = 0; depth < 30 && fiber; depth++) {
                const tbl = fiber.memoizedProps && fiber.memoizedProps.table;
                if (tbl && typeof tbl.getGroupedRowModel === 'function' && typeof tbl.getCoreRowModel === 'function') {
                    return tbl;
                }
                fiber = fiber.return;
            }
            return null;
        }

        function findColIdFromThFiber(th) {
            if (!th) return null;
            const raw = unwrapDomNode(th);
            const fiberKey = Object.keys(raw).find((k) => k.startsWith('__reactFiber$'));
            if (!fiberKey) return null;
            const startFiber = raw[fiberKey];
            const queue = [startFiber];
            let visited = 0;
            while (queue.length > 0 && visited < 16) {
                const node = queue.shift();
                visited++;
                if (!node) continue;
                const colId = node.memoizedProps && node.memoizedProps.header && node.memoizedProps.header.column && node.memoizedProps.header.column.id;
                if (colId) return colId;
                if (node.child) queue.push(node.child);
            }
            let parent = startFiber && startFiber.return;
            for (let up = 0; up < 4 && parent; up++) {
                const colId = parent.memoizedProps && parent.memoizedProps.header && parent.memoizedProps.header.column && parent.memoizedProps.header.column.id;
                if (colId) return colId;
                parent = parent.return;
            }
            return null;
        }

        const HEADER_PREFIX_TO_COL_ID = [
            ['Model', 'release'],
            ['Artificial Analysis Intelligence Index', 'intelligenceIndex'],
            ['AA-Omniscience Net Score', 'omniscience'],
            ['AA-Omniscience v1.1 Accuracy', 'omniscience-accuracy'],
            ['AA-Omniscience v1.1 Non-Hallucination', 'omniscience-non-hallucination'],
            ['AA-Briefcase', 'aa-briefcase'],
            ['AutomationBench-AA', 'automationbench-aa'],
            ['Terminal-Bench-Science', 'terminalbench-science-0-1'],
            ['FrontierCode-AA 2.0', 'frontiercode-2-0'],
            ['FrontierPhysics', 'frontierphysics'],
            ['HLE-Diamond', 'hle-diamond'],
            ['GDP.pdf', 'gdp-pdf-v1-1'],
            ['Terminal-Bench 4.1', 'terminalbench-4-1'],
            ['Terminal-Bench 4.0', 'terminalbench-4-0'],
            ['Cost per Task', 'intelligenceIndexCostPerTask'],
            ['Time per Task', 'timePerTask'],
            ['First Answer', 'timeToFirstAnswerToken'],
            ['First Token', 'timeToFirstToken'],
            ['First', 'timeToFirstToken'],
            ['Average', 'outputSpeed'],
            ['Input Price', 'price1mInputTokens'],
            ['Output Price', 'price1mOutputTokens'],
            ['Cache Hit', 'cacheHitPrice'],
            ['Cache Write', 'cacheWritePrice'],
            ['Context Window', 'contextWindowTokens'],
            ['License', 'isOpenWeights'],
            ['Further Analysis', 'actions'],
        ];

        const II_V5_1_MATCHERS = [
            (f) => f.colId === 'intelligenceIndex' || /^artificial analysis intelligence index/i.test(f.label),
            (f) => /briefcase/i.test(f.colId) || /^aa-briefcase/i.test(f.label),
            (f) => /automationbench/i.test(f.colId) || /^automationbench/i.test(f.label),
            (f) => f.colId === 'terminalbench-4-1' || /^terminal-bench 4\.1/i.test(f.label),
            (f) => f.colId === 'frontiercode-2-0' || /^frontiercode-aa 2\.0/i.test(f.label),
            (f) => f.colId === 'omniscience' || /^aa-omniscience net score/i.test(f.label),
            (f) => /gdp[.-]?pdf/i.test(f.colId) || /^gdp\.pdf/i.test(f.label),
            (f) => /hle[-_]?diamond/i.test(f.colId) || /^hle-diamond/i.test(f.label),
            (f) => /frontierphysics/i.test(f.colId) || /^frontierphysics/i.test(f.label),
            (f) => /terminal[-_]?bench[-_]?science/i.test(f.colId) || /^terminal-bench-science/i.test(f.label),
        ];

        function getIntelligenceIndexV51FieldIds() {
            const allNative = getAllAvailableNativeFields();
            const ids = [];
            const seen = new Set();
            for (const matcher of II_V5_1_MATCHERS) {
                const hit = allNative.find((f) => matcher(f) && !seen.has(f.id));
                if (hit) {
                    ids.push(hit.id);
                    seen.add(hit.id);
                }
            }
            return ids;
        }

        function inferColIdFromHeaderName(headerName, fallbackCol = null) {
            if (headerName) {
                for (const [prefix, colId] of HEADER_PREFIX_TO_COL_ID) {
                    if (headerName.startsWith(prefix)) return colId;
                }
            }
            return fallbackCol && fallbackCol.id ? fallbackCol.id : null;
        }

        function getLeafColumnsFromReact(reactTable) {
            const leaves = [];
            if (typeof reactTable.getAllLeafColumns === 'function') {
                leaves.push(...reactTable.getAllLeafColumns());
            } else if (typeof reactTable.getVisibleLeafColumns === 'function') {
                leaves.push(...reactTable.getVisibleLeafColumns());
            }
            return leaves;
        }

        function readColumnValueFromReactRow(row, orig, colId) {
            let val;
            try { if (typeof row.getValue === 'function') val = row.getValue(colId); } catch { /* use original record */ }
            if (val === undefined && colId === 'timePerTask' && typeof row.getValue === 'function') {
                try { val = row.getValue('intelligenceIndexTimePerTask'); } catch { /* use original record */ }
            }
            if (val === undefined && orig) {
                if (orig.scores && orig.scores[colId] !== undefined) val = orig.scores[colId];
                else if (orig[colId] !== undefined) val = orig[colId];
                else if (colId === 'timePerTask' && orig.intelligenceIndexTimePerTask !== undefined) val = orig.intelligenceIndexTimePerTask;
            }
            return val;
        }

        function buildRowCacheEntryFromReact(row, leafCols, prev) {
            const orig = row.original || {};
            const scores = orig.scores || {};
            const fcRaw = scores['frontiercode-2-0'] ?? readColumnValueFromReactRow(row, orig, 'frontiercode-2-0');
            const tbRaw = scores['terminalbench-4-0'] ?? readColumnValueFromReactRow(row, orig, 'terminalbench-4-0');
            const tb41Raw = scores['terminalbench-4-1'] ?? readColumnValueFromReactRow(row, orig, 'terminalbench-4-1');
            const fc = typeof fcRaw === 'number' && Number.isFinite(fcRaw) ? fcRaw * 100 : null;
            const tb = typeof tbRaw === 'number' && Number.isFinite(tbRaw) ? tbRaw * 100 : null;
            const tb41 = typeof tb41Raw === 'number' && Number.isFinite(tb41Raw) ? tb41Raw * 100 : null;
            const costRaw = readColumnValueFromReactRow(row, orig, 'intelligenceIndexCostPerTask');
            const cost = typeof costRaw === 'number' && Number.isFinite(costRaw) ? costRaw : null;
            const timeRaw = readColumnValueFromReactRow(row, orig, 'timePerTask');
            const time = typeof timeRaw === 'number' && Number.isFinite(timeRaw) ? normalizeTimePerTaskMinutes(timeRaw, orig, 'timePerTask') : null;
            const speedRaw = readColumnValueFromReactRow(row, orig, 'outputSpeed');
            const avgTokS = typeof speedRaw === 'number' && Number.isFinite(speedRaw) ? speedRaw : speedRaw === undefined && prev ? prev.avgTokS : null;

            const nativeCells = new Map();
            for (const nf of getAllAvailableNativeFields()) {
                const rawVal = readColumnValueFromReactRow(row, orig, nf.colId);
                if (rawVal !== undefined || nf.colId === 'actions') {
                    nativeCells.set(nf.colId, formatReactValue(nf.colId, rawVal, orig));
                }
            }
            for (const col of leafCols) {
                const cid = col && col.id;
                if (!cid || cid === 'release' || nativeCells.has(cid)) continue;
                const rawVal = readColumnValueFromReactRow(row, orig, cid);
                if (rawVal !== undefined) {
                    nativeCells.set(cid, formatReactValue(cid, rawVal, orig));
                }
            }

            return { fc, tb, tb41, cost, time, avgTokS, hasIntel: true, nativeCells };
        }

        function harvestFromReactTable(table, { populateSnapshots = true } = {}) {
            const reactTable = getReactTableInstance(table);
            if (!reactTable) return false;

            try {
                const coreModel = reactTable.getCoreRowModel();
                const flatRows = coreModel && Array.isArray(coreModel.flatRows) ? coreModel.flatRows : [];
                if (flatRows.length === 0) return false;

                const groupedModel = reactTable.getGroupedRowModel();
                const groupedRows = groupedModel && Array.isArray(groupedModel.rows) ? groupedModel.rows : [];

                const nativeHeaders = getNativeMetricHeaders(table);
                const nativeColNames = nativeHeaders.map((th) => cleanText(th.textContent));
                const colSig = getColumnSignature(table);
                const visibleCols = typeof reactTable.getVisibleLeafColumns === 'function' ? reactTable.getVisibleLeafColumns() : [];
                const leafCols = getLeafColumnsFromReact(reactTable);
                const coreColumns = JSON.stringify(leafCols.map((col) => col?.id));
                const datasetChanged = lastCoreRows !== flatRows || lastCoreColumns !== coreColumns;
                if (datasetChanged) {
                    clearDatasetCache();
                    lastCoreRows = flatRows;
                    lastCoreColumns = coreColumns;
                }

                const colGroupMap = new Map();
                const { superRow } = getHeaderRows(table);
                if (superRow) {
                    const superThs = Array.from(superRow.querySelectorAll(`th:not([${ATTRS.zakkiSuper}])`));
                    let colCursor = 0;
                    for (const sth of superThs) {
                        const span = Math.max(1, parseInt(sth.getAttribute('colspan') || '1', 10));
                        const gLabel = normalizeNativeGroupName(cleanText(sth.textContent));
                        if (gLabel) recordNativeGroupOrder(gLabel);
                        for (let k = 0; k < span; k++) {
                            colGroupMap.set(colCursor + k, gLabel);
                        }
                        colCursor += span;
                    }
                }

                const colMetaForHeaders = nativeHeaders.map((th, idx) => {
                    const colId = findColIdFromThFiber(th) || inferColIdFromHeaderName(nativeColNames[idx], visibleCols[idx]);
                    if (colId && colId !== 'release') {
                        registerDiscoveredNativeField(colId, nativeColNames[idx], colGroupMap.get(idx) || '');
                    }
                    return { colName: nativeColNames[idx], colId };
                });

                leafCols.forEach((col, leafIdx) => {
                    if (!col || !col.id || col.id === 'release') return;
                    const hdr = col.columnDef && typeof col.columnDef.header === 'string' ? col.columnDef.header : '';
                    let topParent = col.parent;
                    while (topParent && topParent.parent) topParent = topParent.parent;
                    const parentHdr =
                        (topParent && topParent.columnDef && typeof topParent.columnDef.header === 'string'
                            ? topParent.columnDef.header
                            : '') || (topParent && topParent.id) || '';
                    registerDiscoveredNativeField(col.id, hdr || col.id, parentHdr, leafIdx);
                });

                // Reuse cache while the upstream row model and column catalog are unchanged.
                if (datasetChanged || rowDataCache.size === 0) for (const row of flatRows) {
                    const orig = row.original;
                    if (!orig) continue;
                    const modelName = cleanText((orig.release && orig.release.name) || orig.shortName || orig.name || '');
                    if (!modelName) continue;

                    rememberReactParameters(orig);
                    const suffix = orig.suffix ? cleanText(orig.suffix) : '';
                    if (suffix) {
                        const key = `${modelName}|||${suffix}`;
                        rowDataCache.set(key, buildRowCacheEntryFromReact(row, leafCols, rowDataCache.get(key)));
                    } else {
                        const sKey = `${modelName}|||__standalone__`;
                        const entry = buildRowCacheEntryFromReact(row, leafCols, rowDataCache.get(sKey));
                        rowDataCache.set(sKey, entry);
                        rowDataCache.set(`${modelName}|||${modelName}`, entry);
                    }
                    if (orig.modelCreatorName) reactCreatorByModel.set(modelName, cleanText(orig.modelCreatorName));
                    discoveredModels.add(modelName);
                }

                // 2. Cache variant snapshots & default representative scores for grouped rows
                const sameForGroupCols = new Set(['release', 'contextWindowTokens', 'isOpenWeights', 'actions']);
                for (const gRow of groupedRows) {
                    const subRows = Array.isArray(gRow.subRows) ? gRow.subRows : [];
                    const repOrig = gRow.original || (subRows[0] && subRows[0].original);
                    if (!repOrig) continue;
                    const modelName = cleanText((repOrig.release && repOrig.release.name) || repOrig.shortName || repOrig.name || '');
                    if (!modelName) continue;

                    if (subRows.length <= 1) {
                        const orig = (subRows[0] && subRows[0].original) || repOrig;
                        const suffix = orig.suffix ? cleanText(orig.suffix) : '';
                        if (suffix) getVariantCategories(suffix, false).forEach((c) => discoveredVariants.add(c));
                        else discoveredVariants.add('No Variant (Standalone)');
                        continue;
                    }

                    const leafScores = subRows.map((sr) => {
                        const o = sr.original || {};
                        const vName = cleanText(o.suffix || modelName);
                        return { vName, idx: typeof o.intelligenceIndex === 'number' ? o.intelligenceIndex : -Infinity };
                    });
                    leafScores.sort((a, b) => b.idx - a.idx);
                    if (leafScores[0]) {
                        const defEntry = rowDataCache.get(`${modelName}|||${leafScores[0].vName}`);
                        if (defEntry) {
                            const staticCells = new Map(Array.from(defEntry.nativeCells || []).filter(([id]) => sameForGroupCols.has(id)));
                            rowDataCache.set(`${modelName}|||__default__`, {fc:null,tb:null,tb41:null,cost:null,time:null,avgTokS:null,hasIntel:false,nativeCells:staticCells});
                        }
                    }

                    if (!populateSnapshots) continue;

                    const variants = [];
                    for (const sr of subRows) {
                        const orig = sr.original || {};
                        const variantName = cleanText(orig.suffix || (orig.release && orig.release.name) || modelName);
                        const cats = getVariantCategories(variantName, false);
                        cats.forEach((c) => discoveredVariants.add(c));

                        const byColName = new Map();
                        for (let i = 1; i < colMetaForHeaders.length; i++) {
                            const meta = colMetaForHeaders[i];
                            if (!meta || !meta.colId || sameForGroupCols.has(meta.colId)) continue;
                            const val = readColumnValueFromReactRow(sr, orig, meta.colId);
                            byColName.set(meta.colName, formatReactValue(meta.colId, val, orig).html);
                        }
                        const rawIntel =
                            typeof orig.intelligenceIndex === 'number'
                                ? orig.intelligenceIndex
                                : readColumnValueFromReactRow(sr, orig, 'intelligenceIndex');
                        variants.push({
                            variantName,
                            cats,
                            intelScore: typeof rawIntel === 'number' && Number.isFinite(rawIntel) ? rawIntel : null,
                            byColName,
                        });
                    }
                    sortVariantSnapshots(modelName, variants);
                    variantSnapshotCache.set(modelName, { colSig, variants, fromDom: false });
                }
                return true;
            } catch (err) {
                console.warn('[AA Helper v2] harvestFromReactTable failed, falling back to DOM:', err);
                return false;
            }
        }

        function harvestFromVisibleDom(table, { preferReact = false } = {}) {
            const tbody = table && table.querySelector('tbody');
            if (!tbody) return false;

            const nativeHeaders = getNativeMetricHeaders(table);
            const domGroupByIdx = new Map();
            const { superRow } = getHeaderRows(table);
            if (superRow) {
                const superThs = Array.from(superRow.querySelectorAll(`th:not([${ATTRS.zakkiSuper}])`));
                let cursor = 0;
                for (const sth of superThs) {
                    const span = Math.max(1, parseInt(sth.getAttribute('colspan') || '1', 10));
                    const gLabel = normalizeNativeGroupName(cleanText(sth.textContent));
                    for (let k = 0; k < span; k++) domGroupByIdx.set(cursor + k, gLabel);
                    cursor += span;
                }
            }
            const colIdAtIdx = nativeHeaders.map((th, idx) => {
                const name = cleanText(th.textContent);
                const cid = findColIdFromThFiber(th) || inferColIdFromHeaderName(name);
                if (cid && cid !== 'release') registerDiscoveredNativeField(cid, name, domGroupByIdx.get(idx) || '');
                return { idx, colId: cid, name };
            });

            const fcEntry = colIdAtIdx.find((c) => c.colId === 'frontiercode-2-0');
            const tbEntry = colIdAtIdx.find((c) => c.colId === 'terminalbench-4-0');
            const tb41Entry = colIdAtIdx.find((c) => c.colId === 'terminalbench-4-1');
            const costEntry = colIdAtIdx.find((c) => c.colId === 'intelligenceIndexCostPerTask');
            const timeEntry = colIdAtIdx.find((c) => c.colId === 'timePerTask' || c.colId === 'intelligenceIndexTimePerTask');
            const speedEntry = colIdAtIdx.find((c) => c.colId === 'outputSpeed');
            const licenseEntry = colIdAtIdx.find((c) => c.colId === 'isOpenWeights');

            let currentParentName = '';
            let currentParentTds = null;
            for (const tr of getRealBodyRows(tbody)) {
                const info = getRowModelAndVariant(tr, currentParentName);
                const nativeTds = Array.from(tr.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`));
                if (!info.isChild) {
                    currentParentName = info.modelName;
                    currentParentTds = nativeTds;
                    if (licenseEntry) {
                        // Expanded parent rows may omit metrics but retain trailing shared cells.
                        const licenseIdx = nativeTds.length === nativeHeaders.length ? licenseEntry.idx : nativeTds.length - (nativeHeaders.length - licenseEntry.idx);
                        const licenseCell = readLicenseDomCell(licenseIdx > 0 ? nativeTds[licenseIdx] : null);
                        if (licenseCell) {
                            if (!groupStaticNativeCache.has(info.modelName)) groupStaticNativeCache.set(info.modelName, new Map());
                            groupStaticNativeCache.get(info.modelName).set('isOpenWeights', licenseCell);
                        }
                    }
                    if (isExpandedParentRow(tr)) continue;
                }

                const key = `${info.modelName}|||${info.variantName}`;
                const prev = rowDataCache.get(key);
                const nativeCells = new Map(prev && prev.nativeCells ? prev.nativeCells : []);

                for (const colMeta of colIdAtIdx) {
                    if (!colMeta.colId || colMeta.colId === 'release') continue;
                    if (colMeta.colId === 'isOpenWeights') {
                        const prior = nativeCells.get('isOpenWeights');
                        if (preferReact && licenseCellStatus(prior) !== 'unknown') continue;
                        const shared = groupStaticNativeCache.get(info.modelName)?.get('isOpenWeights');
                        const own = nativeTds.length === nativeHeaders.length ? readLicenseDomCell(nativeTds[colMeta.idx]) : null;
                        const license = own || shared;
                        if (license) nativeCells.set('isOpenWeights', license);
                        else if (!prior) nativeCells.set('isOpenWeights', formatReactValue('isOpenWeights', null, {}));
                        continue;
                    }
                    const td = nativeTds[colMeta.idx] || (info.isChild && currentParentTds ? currentParentTds[colMeta.idx] : null);
                    if (!td) continue;
                    const txt = cleanText(td.textContent);
                    const html = sanitizeCopiedHtml(td.innerHTML);
                    if (colMeta.colId === 'actions') {
                        const cell = { text: txt, html, num: null, isActions: true };
                        nativeCells.set('actions', cell);
                        if (!groupStaticNativeCache.has(info.modelName)) groupStaticNativeCache.set(info.modelName, new Map());
                        groupStaticNativeCache.get(info.modelName).set('actions', cell);
                    } else if (!nativeCells.has(colMeta.colId) || txt !== '') {
                        const cell = {
                            text: txt || '--',
                            html: html || `<div class="text-center">${escapeHtml(txt || '--')}</div>`,
                            num: resolveDomNumeric(txt, colMeta.colId, nativeCells.get(colMeta.colId), preferReact),
                        };
                        nativeCells.set(colMeta.colId, cell);
                        if (colMeta.colId === 'contextWindowTokens') {
                            if (!groupStaticNativeCache.has(info.modelName)) groupStaticNativeCache.set(info.modelName, new Map());
                            groupStaticNativeCache.get(info.modelName).set(colMeta.colId, cell);
                        }
                    }
                }

                const fcVal = preferReact && prev && Number.isFinite(prev.fc) ? prev.fc : fcEntry && nativeTds[fcEntry.idx] ? parsePercentValue(nativeTds[fcEntry.idx].textContent) : prev ? prev.fc : null;
                const tbVal = preferReact && prev && Number.isFinite(prev.tb) ? prev.tb : tbEntry && nativeTds[tbEntry.idx] ? parsePercentValue(nativeTds[tbEntry.idx].textContent) : prev ? prev.tb : null;
                const tb41Val = preferReact && prev && Number.isFinite(prev.tb41) ? prev.tb41 : tb41Entry && nativeTds[tb41Entry.idx] ? parsePercentValue(nativeTds[tb41Entry.idx].textContent) : prev ? prev.tb41 : null;
                const costVal = preferReact && prev && Number.isFinite(prev.cost) ? prev.cost : costEntry && nativeTds[costEntry.idx] ? parseCurrencyValue(nativeTds[costEntry.idx].textContent) : prev ? prev.cost : null;
                const timeVal = preferReact && prev && Number.isFinite(prev.time) ? prev.time : timeEntry && nativeTds[timeEntry.idx] ? parseMinutesValue(nativeTds[timeEntry.idx].textContent) : prev ? prev.time : null;
                const avgVal = preferReact && prev && Number.isFinite(prev.avgTokS) ? prev.avgTokS : speedEntry && nativeTds[speedEntry.idx] ? parseNumberValue(nativeTds[speedEntry.idx].textContent) : prev ? prev.avgTokS : undefined;
                const hasIntel = Boolean((fcEntry && (tb41Entry || tbEntry)) || (prev && prev.hasIntel));

                rowDataCache.set(key, {
                    fc: fcVal,
                    tb: tbVal,
                    tb41: tb41Val,
                    cost: costVal,
                    time: timeVal,
                    avgTokS: avgVal,
                    hasIntel,
                    nativeCells,
                });
            }
            return Boolean(fcEntry && (tb41Entry || tbEntry));
        }

        function needsIntelligenceDomFallback(table) {
            const activeIds = new Set(getActiveZakkiFields().map((f) => f.id));
            const needsIntel =
                activeIds.has('custom:cai') ||
                activeIds.has('custom:cai-per-cost') ||
                activeIds.has('native:frontiercode-2-0') ||
                activeIds.has('native:terminalbench-4-0') ||
                activeIds.has('native:terminalbench-4-1');
            if (!needsIntel) return false;

            const tbody = table && table.querySelector('tbody');
            if (!tbody) return false;
            let currentParentName = '';
            for (const tr of getRealBodyRows(tbody)) {
                const info = getRowModelAndVariant(tr, currentParentName);
                if (!info.isChild) {
                    currentParentName = info.modelName;
                    if (isExpandedParentRow(tr)) continue;
                }
                const entry = rowDataCache.get(`${info.modelName}|||${info.variantName}`);
                if (!entry || !entry.hasIntel) return true;
            }
            return false;
        }

        async function ensureDataHarvested(table) {
            if (IS_EXPORTED_SNAPSHOT && snapshotInitialized) return;
            const reactOk = harvestFromReactTable(table, { populateSnapshots: false });
            harvestFromVisibleDom(table, { preferReact: reactOk });
            if (reactOk || !needsIntelligenceDomFallback(table)) return;

            // Fallback: toggle Intelligence group once if React Fiber wasn't found
            const { superRow } = getHeaderRows(table);
            if (!superRow) return;
            const superThs = Array.from(superRow.querySelectorAll(`th:not([${ATTRS.zakkiSuper}])`));
            const intelTh = superThs.find((th) => cleanText(th.textContent).startsWith('Intelligence'));
            const intelBtn = intelTh && intelTh.querySelector('button');
            if (!intelBtn) return;

            const previousSyncing = isSyncing;
            isSyncing = true;
            try {
                const beforeLen = getNativeMetricHeaders(table).length;
                intelBtn.click();
                const expandedOk = await waitForCondition(() => getNativeMetricHeaders(table).length > beforeLen, 10000, 50);
                if (expandedOk) {
                    await waitFrames(1);
                    harvestFromVisibleDom(table);
                    intelBtn.click();
                    await waitForCondition(() => getNativeMetricHeaders(table).length === beforeLen, 10000, 50);
                    await waitFrames(1);
                } else if (getNativeMetricHeaders(table).length !== beforeLen) {
                    intelBtn.click();
                    await waitForCondition(() => getNativeMetricHeaders(table).length === beforeLen, 10000, 50);
                }
            } finally {
                if (tableObserver) tableObserver.takeRecords();
                isSyncing = previousSyncing;
            }
        }

        // ---------------------------------------------------------------------
        // Resolve Custom / Native Cell Values for (modelName, variantName)
        // ---------------------------------------------------------------------

        function computeBinaryFormula(a, b, op) {
            if (!Number.isFinite(a) || !Number.isFinite(b) || (op === '/' && b === 0)) return null;
            const value = op === '+' ? a+b : op === '-' ? a-b : op === '*' ? a*b : op === '/' ? a/b : NaN;
            return Number.isFinite(value) ? value : null;
        }

        function requiresAgentData(fieldId) {
            if (['custom:aa-cai', 'custom:swe-atlas', 'custom:agent-count', 'custom:reward-hacking', 'custom:safety-refusal'].includes(fieldId)) return true;
            return fieldId === 'custom:formula' && [analysisPrefs.formula.left, analysisPrefs.formula.right].some((id) => id !== 'custom:formula' && requiresAgentData(id));
        }

        function resolveFieldCell(fieldMeta, modelName, variantName) {
            const cached = rowDataCache.get(`${modelName}|||${variantName}`);

            if (fieldMeta.kind === 'custom') {
                switch (fieldMeta.id) {
                    case 'custom:aa-cai': {
                        const cai = lookupAgentScoreEntry(codingAgentIndexStore, modelName, variantName);
                        const score = aggregateAgentScore(cai, analysisPrefs.agentMode, analysisPrefs.agentName);
                        const text = formatIndexScore(score);
                        const extraNotes = [];
                        const hackVal = aggregateAgentScore(lookupAgentScoreEntry(rewardHackingStore, modelName, variantName), analysisPrefs.agentMode, analysisPrefs.agentName, true);
                        if (hackVal !== null) extraNotes.push(`Reward Hacking: ${formatPercentScore(hackVal)}`);
                        const refVal = aggregateAgentScore(lookupAgentScoreEntry(safetyRefusalStore, modelName, variantName), analysisPrefs.agentMode, analysisPrefs.agentName, true);
                        if (refVal !== null) extraNotes.push(`Safety Refusal: ${formatPercentScore(refVal)}`);
                        const baseTitle = cai ? describeAgentAggregation(cai, formatIndexScore) : 'No exact variant match';
                        return {
                            text,
                            html: `<div class="text-center font-medium">${text}</div>`,
                            num: score,
                            title: extraNotes.length ? `${baseTitle}\n${extraNotes.join('\n')}` : baseTitle,
                        };
                    }
                    case 'custom:cai': {
                        const score = cached ? computeFronTerIndex(cached.fc, cached.tb41, analysisPrefs.frontierWeight / 100) : null;
                        const text = formatIndexScore(score);
                        return { text, html: `<div class="text-center font-medium">${text}</div>`, num: score, title: `FrontierCode ${analysisPrefs.frontierWeight}% + Terminal-Bench ${100-analysisPrefs.frontierWeight}%` };
                    }
                    case 'custom:swe-atlas': {
                        const swe = lookupAgentScoreEntry(sweAtlasScoreStore, modelName, variantName);
                        const val = aggregateAgentScore(swe, analysisPrefs.agentMode, analysisPrefs.agentName);
                        const text = formatPercentScore(val);
                        return {
                            text,
                            html: `<div class="text-center">${text}</div>`,
                            num: val,
                            title: swe ? describeAgentAggregation(swe, formatPercentScore) : 'No exact variant match',
                        };
                    }
                    case 'custom:cai-per-cost': {
                        const val = cached ? computeFronTerPerCost(cached.fc, cached.tb41, cached.cost, analysisPrefs.frontierWeight / 100) : null;
                        const text = formatRatioScore(val);
                        return { text, html: `<div class="text-center">${text}</div>`, num: val, title: '' };
                    }
                    case 'custom:cost-per-time': {
                        const val = cached ? computeCostPerTime(cached.cost, cached.time) : null;
                        const text = formatCostPerTimeScore(val);
                        return { text, html: `<div class="text-center">${text}</div>`, num: val, title: '' };
                    }
                    case 'custom:avg-tok-min': {
                        const val = cached ? computeAvgTokMin(cached.avgTokS) : null;
                        const text = formatWholeNumber(val);
                        return { text, html: `<div class="text-center">${text}</div>`, num: val, title: '' };
                    }
                    case 'custom:total-tok-out': {
                        const val = cached ? computeTotalTokOut(cached.time, cached.avgTokS) : null;
                        const text = formatWholeNumber(val);
                        return { text, html: `<div class="text-center">${text}</div>`, num: val, title: '' };
                    }
                    case 'custom:total-parameters':
                    case 'custom:active-parameters': {
                        const slug = getParameterSlug(modelName, variantName);
                        const record = slug ? parameterStore.get(slug) : null;
                        const val = positiveParameter(fieldMeta.id === 'custom:total-parameters' ? record?.total : record?.active);
                        const text = formatParameterBillions(val);
                        const exactB = val !== null && val >= 1000 ? `${val.toLocaleString('en-US', { maximumFractionDigits: 6 })} B — ` : '';
                        const title = record ? exactB + record.source + ' /models/' + slug + ' (billions)' : slug && parameterPromise ? 'Loading AA model specifications' : 'No verified parameter data';
                        return { text, html: '<div class="text-center">' + escapeHtml(text) + '</div>', num: val, title };
                    }
                    case 'custom:agent-count': {
                        const count = getAgentCount(lookupAgentScoreEntry(codingAgentIndexStore, modelName, variantName));
                        const text = formatWholeNumber(count);
                        return { text, html: '<div class="text-center">' + text + '</div>', num: count, title: 'Distinct tested agents for exact variant' };
                    }
                    case 'custom:reward-hacking': {
                        const hack = lookupAgentScoreEntry(rewardHackingStore, modelName, variantName);
                        const val = aggregateAgentScore(hack, analysisPrefs.agentMode, analysisPrefs.agentName, true);
                        const text = formatPercentScore(val);
                        return {
                            text,
                            html: `<div class="text-center">${text}</div>`,
                            num: val,
                            title: hack ? `Reward Hacking (lower is better)\n${formatAgentScoreTooltip(hack, formatPercentScore)}` : 'No reward hacking data for exact variant',
                        };
                    }
                    case 'custom:safety-refusal': {
                        const ref = lookupAgentScoreEntry(safetyRefusalStore, modelName, variantName);
                        const val = aggregateAgentScore(ref, analysisPrefs.agentMode, analysisPrefs.agentName, true);
                        const text = formatPercentScore(val);
                        return {
                            text,
                            html: `<div class="text-center">${text}</div>`,
                            num: val,
                            title: ref ? `Safety Refusal (lower is better)\n${formatAgentScoreTooltip(ref, formatPercentScore)}` : 'No safety refusal data for exact variant',
                        };
                    }
                    case 'custom:release-date': {
                        const rec = lookupReleaseDate(modelName, variantName);
                        const text = rec ? rec.display : '--';
                        const title = rec
                            ? `Release Date: ${rec.iso} (${rec.display})`
                            : releaseDatePromise
                              ? 'Loading release dates from AA /models...'
                              : 'No release date available';
                        return {
                            text,
                            html: `<div class="text-center whitespace-nowrap">${escapeHtml(text)}</div>`,
                            num: rec ? rec.ms : null,
                            title,
                        };
                    }
                    case 'custom:creator-country': {
                        const rec = lookupCreatorCountry(modelName, variantName);
                        const text = rec ? rec.name : '--';
                        const title = rec
                            ? `Creator: ${rec.creator}\nCountry: ${rec.name} (${rec.code})`
                            : creatorCountryPromise
                              ? 'Loading creator countries from AA /models...'
                              : 'No creator country available';
                        return {
                            text,
                            html: `<div class="text-center whitespace-nowrap">${escapeHtml(text)}</div>`,
                            num: null,
                            title,
                        };
                    }
                    case 'custom:formula': {
                        const formula = analysisPrefs.formula;
                        const left = getFieldMeta(formula.left);
                        const right = getFieldMeta(formula.right);
                        const a = left && left.id !== fieldMeta.id ? resolveFieldCell(left, modelName, variantName).num : null;
                        const b = right && right.id !== fieldMeta.id ? resolveFieldCell(right, modelName, variantName).num : null;
                        const val = computeBinaryFormula(a, b, formula.op);
                        const text = val === null ? '--' : val.toLocaleString('en-US', { maximumFractionDigits: 6 });
                        return { text, html: '<div class="text-center">' + escapeHtml(text) + '</div>', num: val, title: (left?.label || formula.left) + ' ' + formula.op + ' ' + (right?.label || formula.right) + ' (canonical units)' };
                    }
                    default:
                        return { text: '--', html: '<div class="text-center">--</div>', num: null, title: '' };
                }
            }

            // Native website field
            let cell = cached && cached.nativeCells ? cached.nativeCells.get(fieldMeta.colId) : null;
            if (!cell && fieldMeta.aliasId && cached && cached.nativeCells) {
                cell = cached.nativeCells.get(fieldMeta.aliasId);
            }
            if (!cell && (fieldMeta.colId === 'actions' || fieldMeta.colId === 'contextWindowTokens' || fieldMeta.colId === 'isOpenWeights')) {
                const staticMap = groupStaticNativeCache.get(modelName);
                if (staticMap && staticMap.has(fieldMeta.colId)) {
                    cell = staticMap.get(fieldMeta.colId);
                } else {
                    const parentFallback = rowDataCache.get(`${modelName}|||__default__`);
                    if (parentFallback && parentFallback.nativeCells) {
                        cell = parentFallback.nativeCells.get(fieldMeta.colId);
                    }
                }
            }
            if (!cell) {
                return { text: '--', html: '<div class="text-center">--</div>', num: null, title: '' };
            }
            return {
                text: cell.text || '--',
                html: cell.html || `<div class="text-center">${escapeHtml(cell.text || '--')}</div>`,
                num: cell.num ?? null,
                title: '',
                isActions: Boolean(cell.isActions),
            };
        }

        // ---------------------------------------------------------------------
        // "zakki" Super-Header Group Injection & Custom Sorting
        // ---------------------------------------------------------------------

        function createSortIconSvg(dir) {
            if (dir === 'desc') {
                return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-down flex-none h-4 w-4 text-black opacity-100" aria-hidden="true"><path d="M12 5v14"></path><path d="m19 12-7 7-7-7"></path></svg>';
            }
            if (dir === 'asc') {
                return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-up flex-none h-4 w-4 text-black opacity-100" aria-hidden="true"><path d="m5 12 7-7 7 7"></path><path d="M12 19V5"></path></svg>';
            }
            return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-up-down flex-none h-4 w-4 text-muted-foreground opacity-50" aria-hidden="true"><path d="m21 16-4 4-4-4"></path><path d="M17 20V4"></path><path d="m3 8 4-4 4 4"></path><path d="M7 4v16"></path></svg>';
        }

        function updateHeaderSortButton(th) {
            const colId = th.getAttribute(ATTRS.zakkiCol);
            const sorts = getCustomSortFields();
            const index = sorts.findIndex((sort) => sort.id === colId);
            const dir = index >= 0 ? sorts[index].dir : null;
            const field = getFieldMeta(colId);
            if (field) applyFieldWidth(th, field);
            th.title = (field?.tooltip || field?.label || colId) + (index >= 0 ? '\nSort priority: ' + (index + 1) + ' (' + dir + ')' : '') + '\nShift-click to add or cycle a secondary sort';
            if (dir) th.setAttribute('aria-sort', index === 0 ? (dir === 'desc' ? 'descending' : 'ascending') : 'other');
            else th.removeAttribute('aria-sort');
            const isImp = isFieldImportant(colId);
            th.classList.toggle('zk-col-important', isImp);
            const impBtn = th.querySelector('.zk-th-imp-btn');
            if (impBtn) {
                impBtn.classList.toggle('is-important', isImp);
                impBtn.setAttribute('aria-pressed', isImp ? 'true' : 'false');
                impBtn.title = isImp ? 'Remove important highlight' : 'Highlight column data as important';
                const impSvg = impBtn.querySelector('svg');
                if (impSvg) impSvg.setAttribute('fill', isImp ? 'currentColor' : 'none');
            }
            const btn = th.querySelector('.zk-th-btn') || th.querySelector('button');
            if (!btn) return;
            const useOneWord = isFieldOneWordHeader(colId);
            const modeKey = useOneWord ? 'one-word' : 'normal';
            th.classList.toggle('zk-th-one-word', useOneWord);
            if (field && th.dataset.zkHeaderMode !== modeKey) {
                const labelEl = btn.querySelector('.zk-th-label');
                if (labelEl) {
                    const tpl = document.createElement('template');
                    tpl.innerHTML = renderZakkiHeaderLabelHtml(field, useOneWord);
                    labelEl.replaceWith(tpl.content.firstElementChild);
                }
                th.dataset.zkHeaderMode = modeKey;
            }
            const svg = btn.querySelector('svg');
            if (svg) {
                const tpl = document.createElement('template');
                tpl.innerHTML = createSortIconSvg(dir);
                svg.replaceWith(tpl.content.firstElementChild);
            }
        }

        function updateAllZakkiSortButtons(table) {
            const { metricRow } = getHeaderRows(table);
            if (!metricRow) return;
            metricRow.querySelectorAll(`th[${ATTRS.zakkiCol}]`).forEach(updateHeaderSortButton);
        }

        function createZakkiMetricTh(table, fieldMeta) {
            const useOneWord = isFieldOneWordHeader(fieldMeta.id);
            const th = document.createElement('th');
            th.className =
                `text-left align-middle font-medium [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] text-black h-9 p-0 bg-brand-blue-light${useOneWord ? ' zk-th-one-word' : ''}`;
            th.setAttribute('colspan', '1');
            th.setAttribute(ATTRS.zakkiCol, fieldMeta.id);
            th.dataset.zkHeaderMode = useOneWord ? 'one-word' : 'normal';
            th.style.cssText = `position: sticky; top: 36px; z-index: 20; border-right: 1px solid hsl(var(--neutral-200)); min-width: ${getEffectiveFieldMinWidth(fieldMeta, useOneWord)}; max-width: 9007199254740991px;`;
            th.title = fieldMeta.tooltip || fieldMeta.label;
            applyFieldWidth(th, fieldMeta);

            th.classList.toggle('zk-col-important', isFieldImportant(fieldMeta.id));
            const dir = customSortCol === fieldMeta.id ? customSortDir : null;
            const isImp = isFieldImportant(fieldMeta.id);
            th.innerHTML = `<button type="button" class="zk-th-btn inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring leading-none hover:underline px-1.5 md:px-2 py-1 rounded-none h-full w-full" style="cursor:pointer;">
                ${renderZakkiHeaderLabelHtml(fieldMeta, useOneWord)}
                ${createSortIconSvg(dir)}
            </button><button type="button" class="zk-th-imp-btn ${isImp ? 'is-important' : ''}" aria-pressed="${isImp ? 'true' : 'false'}" aria-label="Highlight ${escapeHtml(fieldMeta.label)} column as important" title="${isImp ? 'Remove important highlight' : 'Highlight column data as important'}"><svg width="11" height="11" viewBox="0 0 24 24" fill="${isImp ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></button>`;

            const btn = th.querySelector('.zk-th-btn');
            if (btn) {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (tableDragJustEnded) return;
                    cycleCustomSort(table, fieldMeta.id, e.shiftKey);
                });
            }
            const impBtn = th.querySelector('.zk-th-imp-btn');
            if (impBtn) {
                impBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleFieldImportant(fieldMeta.id);
                });
            }
            th.setAttribute('draggable', 'true');
            th.addEventListener('dragstart', (e) => {
                draggedTableColId = fieldMeta.id;
                e.dataTransfer.effectAllowed = 'move';
                try { e.dataTransfer.setData('text/plain', fieldMeta.id); } catch { /* ignore */ }
            });
            th.addEventListener('dragover', (e) => {
                if (!draggedTableColId || draggedTableColId === fieldMeta.id) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = th.getBoundingClientRect();
                const before = e.clientX < rect.left + rect.width / 2;
                th.classList.toggle('aa-col-dnd-over-left', before);
                th.classList.toggle('aa-col-dnd-over-right', !before);
            });
            th.addEventListener('dragleave', () => {
                th.classList.remove('aa-col-dnd-over-left', 'aa-col-dnd-over-right');
            });
            th.addEventListener('drop', (e) => {
                if (!draggedTableColId || draggedTableColId === fieldMeta.id) return;
                e.preventDefault();
                e.stopPropagation();
                const rect = th.getBoundingClientRect();
                const before = e.clientX < rect.left + rect.width / 2;
                const src = draggedTableColId;
                draggedTableColId = null;
                th.classList.remove('aa-col-dnd-over-left', 'aa-col-dnd-over-right');
                tableDragJustEnded = true;
                setTimeout(() => { tableDragJustEnded = false; }, 120);
                moveZakkiFieldOrder(src, fieldMeta.id, before);
            });
            th.addEventListener('dragend', () => {
                draggedTableColId = null;
                table.querySelectorAll(`thead th[${ATTRS.zakkiCol}]`).forEach((el) => {
                    el.classList.remove('aa-col-dnd-over-left', 'aa-col-dnd-over-right');
                });
            });
            updateHeaderSortButton(th);
            return th;
        }

        function removeZakkiGroup(table) {
            if (!table) return;
            runWithoutObserving(() => {
                table.querySelectorAll(`[${ATTRS.zakkiSuper}], [${ATTRS.zakkiCol}]`).forEach((el) => el.remove());
            });
        }

        function applyFieldWidth(el, field) {
            const override = analysisPrefs.widths[field.id];
            const width = getEffectiveFieldMinWidth(field);
            el.style.minWidth = width;
            el.style.width = override ? width : '';
            el.style.maxWidth = override ? width : '9007199254740991px';
        }

        function updateZakkiCellsInRow(tr, modelName, variantName, isChild, expParent, activeFields) {
            const firstTd = tr.querySelector('td:first-child');
            if (!firstTd) return;

            const activeIds = new Set(activeFields.map((f) => f.id));
            const existingZakkiTds = new Map();
            tr.querySelectorAll(`td[${ATTRS.zakkiCol}]`).forEach((td) => {
                const colId = td.getAttribute(ATTRS.zakkiCol);
                if (!activeIds.has(colId) || existingZakkiTds.has(colId)) td.remove();
                else existingZakkiTds.set(colId, td);
            });

            const baseClass = 'align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] p-1.5 md:p-2';
            const desiredClass = isChild ? baseClass : `${baseClass} border-t`;

            let anchorAfter = firstTd;
            for (const f of activeFields) {
                let td = existingZakkiTds.get(f.id);
                if (!td) {
                    td = document.createElement('td');
                    td.setAttribute(ATTRS.zakkiCol, f.id);
                    td.style.cssText = `position: relative; z-index: 0; min-width: ${f.minWidth}; max-width: 9.0072e+15px;`;
                    tr.insertBefore(td, anchorAfter.nextElementSibling);
                } else if (anchorAfter.nextElementSibling !== td) {
                    tr.insertBefore(td, anchorAfter.nextElementSibling);
                }
                const cellClass = isFieldImportant(f.id) ? `${desiredClass} zk-col-important` : desiredClass;
                if (td.className !== cellClass) td.className = cellClass;
                applyFieldWidth(td, f);

                if (expParent) {
                    if (td.innerHTML !== '') td.innerHTML = '';
                    td.removeAttribute(ATTRS.sortVal);
                    td.removeAttribute('title');
                } else {
                    const resolved = resolveFieldCell(f, modelName, variantName);
                    if (td.innerHTML !== resolved.html) td.innerHTML = resolved.html;
                    if (resolved.num !== null && Number.isFinite(resolved.num)) {
                        td.setAttribute(ATTRS.sortVal, String(resolved.num));
                    } else {
                        td.removeAttribute(ATTRS.sortVal);
                    }
                    const source = f.id === 'custom:release-date' || f.id === 'custom:creator-country' ? 'AA /models catalog' : PARAMETER_FIELDS.has(f.id) ? 'AA model parameter metadata (B)' : f.kind === 'custom' ? (['custom:aa-cai', 'custom:swe-atlas', 'custom:agent-count', 'custom:reward-hacking', 'custom:safety-refusal'].includes(f.id) ? 'Coding Agents / ' + codingAgentsStatus : 'Calculated from AA model metrics') : 'AA model leaderboard';
                    td.title = [resolved.title, 'Source: ' + source, 'Model: ' + modelName + ' | Variant: ' + variantName, 'Status: ' + (Number.isFinite(resolved.num) ? 'Available' : resolved.text === '--' ? 'Unavailable' : 'Text'), Number.isFinite(resolved.num) && f.id !== 'custom:release-date' ? 'Raw value: ' + resolved.num : ''].filter(Boolean).join('\n');
                }
                anchorAfter = td;
            }
        }

        function syncZakkiGroup(table) {
            if (!table) return;
            ensureHelperStyles();
            applyBodyStateClasses();

            const activeFields = getActiveZakkiFields();
            if (!showZakki || activeFields.length === 0) {
                removeZakkiGroup(table);
                return;
            }

            runWithoutObserving(() => {
                const { superRow, metricRow } = getHeaderRows(table);
                const tbody = table.querySelector('tbody');
                if (!superRow || !metricRow || !tbody) return;

                // 1. Super-header "zakki" between Model (first-child) and Intelligence
                const modelSuperTh = superRow.querySelector(`th:not([${ATTRS.zakkiSuper}])`);
                if (modelSuperTh) {
                    let zakkiSuperTh = superRow.querySelector(`th[${ATTRS.zakkiSuper}]`);
                    if (!zakkiSuperTh) {
                        zakkiSuperTh = document.createElement('th');
                        zakkiSuperTh.setAttribute(ATTRS.zakkiSuper, '1');
                        zakkiSuperTh.className = 'text-center align-middle h-9 px-2 text-xs font-bold tracking-wide';
                        zakkiSuperTh.style.cssText = 'position: sticky; top: 0; z-index: 20;';
                        zakkiSuperTh.innerHTML = '<span class="zk-super-label">Zakki</span>';
                        superRow.insertBefore(zakkiSuperTh, modelSuperTh.nextElementSibling);
                    } else if (modelSuperTh.nextElementSibling !== zakkiSuperTh) {
                        superRow.insertBefore(zakkiSuperTh, modelSuperTh.nextElementSibling);
                    }
                    zakkiSuperTh.setAttribute('colspan', String(activeFields.length));
                }

                // 2. Metric headers inside "zakki" right after Model th
                const modelMetricTh = metricRow.querySelector(`th:not([${ATTRS.zakkiCol}])`);
                if (modelMetricTh) {
                    const activeIds = new Set(activeFields.map((f) => f.id));
                    const existingZakkiThs = new Map();
                    metricRow.querySelectorAll(`th[${ATTRS.zakkiCol}]`).forEach((th) => {
                        const colId = th.getAttribute(ATTRS.zakkiCol);
                        if (!activeIds.has(colId) || existingZakkiThs.has(colId)) th.remove();
                        else existingZakkiThs.set(colId, th);
                    });

                    let anchorAfter = modelMetricTh;
                    for (const f of activeFields) {
                        let th = existingZakkiThs.get(f.id);
                        if (!th) {
                            th = createZakkiMetricTh(table, f);
                            metricRow.insertBefore(th, anchorAfter.nextElementSibling);
                        } else {
                            if (anchorAfter.nextElementSibling !== th) {
                                metricRow.insertBefore(th, anchorAfter.nextElementSibling);
                            }
                            updateHeaderSortButton(th);
                        }
                        anchorAfter = th;
                    }
                }

                // 3. Body cells inside "zakki" right after Model td
                let currentParentName = '';
                for (const tr of getRealBodyRows(tbody)) {
                    const info = getRowModelAndVariant(tr, currentParentName);
                    if (!info.isChild) currentParentName = info.modelName;
                    const expParent = !info.isChild && isExpandedParentRow(tr);
                    updateZakkiCellsInRow(tr, info.modelName, info.variantName, info.isChild, expParent, activeFields);
                }
            });
        }

        // ---------------------------------------------------------------------
        // Row Grouping & Sorting Engine
        // ---------------------------------------------------------------------

        function buildRowGroups(tbody) {
            const groups = [];
            let currentGroup = null;
            for (const tr of getRealBodyRows(tbody)) {
                if (!isChildRow(tr)) {
                    const prev = tr.previousElementSibling;
                    const subTr = prev && prev.hasAttribute(ATTRS.subRow) ? prev : null;
                    currentGroup = {
                        parentTr: tr,
                        subTr,
                        childTrs: [],
                        origIdx: parseInt(tr.getAttribute(ATTRS.origIdx) || '0', 10),
                    };
                    groups.push(currentGroup);
                } else if (currentGroup) {
                    currentGroup.childTrs.push(tr);
                }
            }
            return groups;
        }

        function stampOriginalOrder(table) {
            const tbody = table && table.querySelector('tbody');
            if (!tbody) return;
            let idx = 0;
            for (const tr of getRealBodyRows(tbody)) {
                if (!tr.hasAttribute(ATTRS.origIdx)) {
                    tr.setAttribute(ATTRS.origIdx, String(idx));
                }
                idx++;
            }
        }

        function getGroupPriorityRank(g, prioMap) {
            if (!prioMap || prioMap.size === 0) return Infinity;
            const info = getRowModelAndVariant(g.parentTr);
            const key = info.modelName ? info.modelName.toLowerCase() : '';
            return key && prioMap.has(key) ? prioMap.get(key) : Infinity;
        }

        function comparePriorityRanks(a, b) {
            return a === b ? 0 : a < b ? -1 : 1;
        }

        function applyPriorityMarkersToGroups(groups, prioMap) {
            for (const g of groups) {
                const isPrio = getGroupPriorityRank(g, prioMap) !== Infinity;
                const rows = [g.subTr, g.parentTr, ...(g.childTrs || [])].filter(Boolean);
                for (const r of rows) {
                    if (isPrio) {
                        if (r.getAttribute(ATTRS.priorityRow) !== '1') r.setAttribute(ATTRS.priorityRow, '1');
                    } else if (r.hasAttribute(ATTRS.priorityRow)) {
                        r.removeAttribute(ATTRS.priorityRow);
                    }
                }
            }
        }

        function getChildIntelAndEffort(tr, modelName) {
            const cInfo = getRowModelAndVariant(tr, modelName);
            const cached = rowDataCache.get(`${modelName}|||${cInfo.variantName}`);
            let intel = -Infinity;
            if (cached && cached.nativeCells && cached.nativeCells.has('intelligenceIndex')) {
                const n = cached.nativeCells.get('intelligenceIndex').num;
                if (typeof n === 'number' && Number.isFinite(n)) intel = n;
            }
            const effort = getVariantEffortRank(getVariantCategories(cInfo.variantName, false));
            const origIdx = parseInt(tr.getAttribute(ATTRS.origIdx) || '0', 10);
            return { variantName: cInfo.variantName, intel, effort, origIdx };
        }

        function compareChildDefaultOrder(aTr, bTr, modelName) {
            const a = getChildIntelAndEffort(aTr, modelName);
            const b = getChildIntelAndEffort(bTr, modelName);
            if (b.intel !== a.intel) return b.intel - a.intel;
            if (b.effort !== a.effort) return b.effort - a.effort;
            return a.origIdx - b.origIdx;
        }

        function getActiveLiveNativeSort(table) {
            const { metricRow } = getHeaderRows(table);
            if (!metricRow) return null;
            const react = getReactTableInstance(table);
            let active = null;
            try { active = react && typeof react.getState === 'function' ? react.getState()?.sorting?.[0] : null; } catch { /* use DOM fallback */ }
            if (active && typeof active.id === 'string') {
                const headers = getNativeMetricHeaders(table);
                const domIdx = headers.findIndex((th) => (findColIdFromThFiber(th) || inferColIdFromHeaderName(cleanText(th.textContent))) === active.id);
                if (domIdx >= 0) return { domIdx, colId: active.id, dir: active.desc ? 'desc' : 'asc' };
            }
            const nativeThs = Array.from(metricRow.querySelectorAll(`th:not([${ATTRS.zakkiCol}])`));
            for (let idx = 0; idx < nativeThs.length; idx++) {
                const th = nativeThs[idx];
                const btn = th.querySelector('button');
                if (!btn) continue;
                const svgs = Array.from(btn.querySelectorAll('svg'));
                const activeSvg = svgs.find((s) => {
                    const cls = s.getAttribute('class') || '';
                    return /lucide-arrow-(up|down)\b/.test(cls) && !cls.includes('opacity-50');
                });
                if (!activeSvg) continue;
                const cls = activeSvg.getAttribute('class') || '';
                const dir = cls.includes('lucide-arrow-up') ? 'asc' : 'desc';
                const colName = cleanText(th.textContent);
                const colId = findColIdFromThFiber(th) || inferColIdFromHeaderName(colName);
                return { domIdx: idx, colId, dir };
            }
            return null;
        }

        function readChildNativeSortVal(tr, modelName, nativeSort) {
            if (!nativeSort) return null;
            if (nativeSort.colId === 'release' || nativeSort.domIdx === 0) {
                const cInfo = getRowModelAndVariant(tr, modelName);
                return cInfo.variantName ? cInfo.variantName.toLowerCase() : null;
            }
            if (nativeSort.colId) {
                const cInfo = getRowModelAndVariant(tr, modelName);
                const cached = rowDataCache.get(`${modelName}|||${cInfo.variantName}`);
                const cell = cached && cached.nativeCells ? cached.nativeCells.get(nativeSort.colId) : null;
                if (cell) {
                    if (typeof cell.num === 'number' && Number.isFinite(cell.num)) return cell.num;
                    if (cell.text && cell.text !== '--') return cell.text.toLowerCase();
                }
            }
            const nativeTds = Array.from(tr.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`));
            const td = nativeTds[nativeSort.domIdx];
            if (!td) return null;
            const txt = cleanText(td.textContent);
            const num = parseGenericSortNum(txt, nativeSort.colId);
            return num !== null ? num : txt && txt !== '--' ? txt.toLowerCase() : null;
        }

        function sortChildRowsForGroup(g, table, rawOrigOrder = false) {
            if (!g.childTrs || g.childTrs.length <= 1) return g.childTrs.slice();
            if (rawOrigOrder) {
                return g.childTrs
                    .slice()
                    .sort((a, b) => parseInt(a.getAttribute(ATTRS.origIdx) || '0', 10) - parseInt(b.getAttribute(ATTRS.origIdx) || '0', 10));
            }
            const modelName = getRowModelAndVariant(g.parentTr).modelName;
            const liveNativeSort = !IS_EXPORTED_SNAPSHOT ? getActiveLiveNativeSort(table) : null;
            return g.childTrs.slice().sort((a, b) => {
                if (liveNativeSort) {
                    const diff = compareSortVals(
                        readChildNativeSortVal(a, modelName, liveNativeSort),
                        readChildNativeSortVal(b, modelName, liveNativeSort),
                        liveNativeSort.dir
                    );
                    if (diff !== 0) return diff;
                }
                return compareChildDefaultOrder(a, b, modelName);
            });
        }

        function getReactOrderMap(table) {
            const reactTable = getReactTableInstance(table);
            if (!reactTable || typeof reactTable.getRowModel !== 'function') return null;
            try {
                const rm = reactTable.getRowModel();
                const rows = rm && Array.isArray(rm.rows) ? rm.rows : [];
                if (rows.length === 0) return null;
                const map = new Map();
                let idx = 0;
                for (const r of rows) {
                    if (r.depth && r.depth > 0) continue;
                    const orig = r.original || (r.subRows && r.subRows[0] && r.subRows[0].original) || {};
                    const mName = cleanText((orig.release && orig.release.name) || orig.shortName || orig.name || '');
                    if (!mName) continue;
                    const key = mName.toLowerCase();
                    const exactKey = `${key}|${typeof r.getCanExpand === 'function' && r.getCanExpand() ? 'group' : 'single'}`;
                    if (!map.has(key)) map.set(key, idx);
                    if (!map.has(exactKey)) map.set(exactKey, idx);
                    idx++;
                }
                return map.size > 0 ? map : null;
            } catch {
                return null;
            }
        }

        function restoreOriginalDomOrder(table, ignorePriority = false) {
            const tbody = table && table.querySelector('tbody');
            if (!tbody) return false;
            const groups = buildRowGroups(tbody);
            if (groups.length === 0) return false;

            const prioMap = ignorePriority ? null : getPriorityIndexMap();
            applyPriorityMarkersToGroups(groups, prioMap);

            const reactOrderMap = !IS_EXPORTED_SNAPSHOT ? getReactOrderMap(table) : null;
            const getTrueIdx = (g) => {
                if (reactOrderMap) {
                    const info = getRowModelAndVariant(g.parentTr);
                    const key = info.modelName ? info.modelName.toLowerCase() : '';
                    const exactKey = `${key}|${getExpandButton(g.parentTr) ? 'group' : 'single'}`;
                    if (key && reactOrderMap.has(exactKey)) return reactOrderMap.get(exactKey);
                    if (key && reactOrderMap.has(key)) return reactOrderMap.get(key);
                }
                return g.origIdx;
            };

            const beforeParentOrder = groups.map((g) => g.parentTr);
            const beforeChildrenOrder = groups.map((g) => g.childTrs.slice());

            groups.sort((a, b) => {
                if (prioMap) {
                    const pDiff = comparePriorityRanks(getGroupPriorityRank(a, prioMap), getGroupPriorityRank(b, prioMap));
                    if (pDiff !== 0) return pDiff;
                }
                const diff = getTrueIdx(a) - getTrueIdx(b);
                return diff !== 0 ? diff : a.origIdx - b.origIdx;
            });

            const sortedChildrenPerGroup = groups.map((g) => sortChildRowsForGroup(g, table, ignorePriority));

            const parentsAlreadyOrdered = groups.every((g, idx) => g.parentTr === beforeParentOrder[idx]);
            const childrenAlreadyOrdered =
                parentsAlreadyOrdered &&
                groups.every((g, idx) => {
                    const nextKids = sortedChildrenPerGroup[idx];
                    const prevKids = beforeChildrenOrder[idx];
                    return nextKids.length === prevKids.length && nextKids.every((c, cIdx) => c === prevKids[cIdx]);
                });
            if (childrenAlreadyOrdered) return false;

            runWithoutObserving(() => {
                const frag = document.createDocumentFragment();
                groups.forEach((g, idx) => {
                    if (g.subTr) frag.appendChild(g.subTr);
                    frag.appendChild(g.parentTr);
                    const kids = sortedChildrenPerGroup[idx];
                    if (kids.length > 0) {
                        kids.forEach((c) => frag.appendChild(c));
                    } else if (IS_EXPORTED_SNAPSHOT && snapshotRowChildrenMap.has(g.parentTr)) {
                        snapshotRowChildrenMap.get(g.parentTr).forEach((c) => frag.appendChild(c));
                    }
                });
                tbody.appendChild(frag);
            });
            return true;
        }

        function getRowSortScore(tr, fieldId) {
            let td = null;
            for (const child of tr.children) {
                if (child.getAttribute(ATTRS.zakkiCol) === fieldId) {
                    td = child;
                    break;
                }
            }
            if (!td) return null;
            const val = td.getAttribute(ATTRS.sortVal);
            if (val !== null && val !== '') {
                const num = parseFloat(val);
                if (Number.isFinite(num)) return num;
            }
            const txt = cleanText(td.textContent);
            return txt && txt !== '--' ? txt.toLowerCase() : null;
        }

        function compareSortVals(aVal, bVal, dir) {
            const missing = (v) => v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v));
            if (missing(aVal) && missing(bVal)) return 0;
            if (missing(aVal)) return 1;
            if (missing(bVal)) return -1;
            if (typeof aVal === 'number' && typeof bVal !== 'number') return -1;
            if (typeof bVal === 'number' && typeof aVal !== 'number') return 1;
            if (typeof aVal === 'number' && typeof bVal === 'number') {
                return dir === 'desc' ? bVal - aVal : aVal - bVal;
            }
            const sa = String(aVal);
            const sb = String(bVal);
            return dir === 'desc' ? sb.localeCompare(sa) : sa.localeCompare(sb);
        }

        function getCustomSortFields() {
            if (!customSortCol || !customSortDir) return [];
            const enabled = new Set(getActiveZakkiFields().map((field) => field.id));
            const out = [];
            if (enabled.has(customSortCol)) out.push({ id: customSortCol, dir: customSortDir });
            for (const sort of customSortExtras) {
                if (sort.id !== customSortCol && enabled.has(sort.id)) out.push(sort);
            }
            return out;
        }

        function compareSortKeys(a, b, sorts) {
            for (let i = 0; i < sorts.length; i++) {
                const diff = compareSortVals(a[i] ?? null, b[i] ?? null, sorts[i].dir);
                if (diff !== 0) return diff;
            }
            return 0;
        }

        function cycleCustomSort(table, fieldId, append = false) {
            if (IS_EXPORTED_SNAPSHOT && (nativeSortOrigColIdx !== null || nativeSortDir !== null)) {
                nativeSortOrigColIdx = null;
                nativeSortDir = null;
                updateAllNativeSortButtons(table);
            }

            if (append && customSortCol && customSortCol !== fieldId) {
                const existing = customSortExtras.find((sort) => sort.id === fieldId);
                if (!existing) customSortExtras.push({ id: fieldId, dir: 'desc' });
                else if (existing.dir === 'desc') existing.dir = 'asc';
                else customSortExtras = customSortExtras.filter((sort) => sort.id !== fieldId);
                applyCustomSort(table);
                updateAllZakkiSortButtons(table);
                return;
            }
            customSortExtras = [];
            if (customSortCol !== fieldId) {
                if (customSortCol === null) stampOriginalOrder(table);
                customSortCol = fieldId;
                customSortDir = 'desc';
            } else if (customSortDir === 'desc') {
                customSortDir = 'asc';
            } else {
                customSortCol = null;
                customSortDir = null;
            }

            applyCustomSort(table);
            updateAllZakkiSortButtons(table);
        }

        function applyCustomSort(table) {
            if (!table) return;
            const sorts = getCustomSortFields();
            if (!customSortCol || !customSortDir || sorts.length === 0) {
                if (customSortCol !== null || customSortDir !== null || customSortExtras.length > 0) {
                    customSortCol = null;
                    customSortDir = null;
                    customSortExtras = [];
                    updateAllZakkiSortButtons(table);
                }
                if (IS_EXPORTED_SNAPSHOT && nativeSortOrigColIdx !== null && nativeSortDir !== null) {
                    applyNativeSort(table);
                } else {
                    restoreOriginalDomOrder(table);
                }
                return;
            }
            const tbody = table.querySelector('tbody');
            if (!tbody) return;

            const groups = buildRowGroups(tbody);
            const sortKeys = new Map();
            const keysFor = (tr) => {
                if (!sortKeys.has(tr)) sortKeys.set(tr, sorts.map((sort) => getRowSortScore(tr, sort.id)));
                return sortKeys.get(tr);
            };
            const before = groups.flatMap((g) => [g.parentTr, ...g.childTrs]);

            for (const g of groups) {
                if (g.childTrs.length > 0) {
                    const modelName = getRowModelAndVariant(g.parentTr).modelName;
                    g.childTrs.sort((a, b) => {
                        const diff = compareSortKeys(keysFor(a), keysFor(b), sorts);
                        return diff !== 0 ? diff : compareChildDefaultOrder(a, b, modelName);
                    });
                    const visible = g.childTrs.find((c) => c.style.display !== 'none');
                    g.sortKeys = visible ? keysFor(visible) : sorts.map(() => null);
                } else {
                    g.sortKeys = keysFor(g.subTr || g.parentTr);
                }
            }

            const prioMap = getPriorityIndexMap();
            applyPriorityMarkersToGroups(groups, prioMap);
            groups.sort((a, b) => {
                const pDiff = comparePriorityRanks(getGroupPriorityRank(a, prioMap), getGroupPriorityRank(b, prioMap));
                if (pDiff !== 0) return pDiff;
                const diff = compareSortKeys(a.sortKeys, b.sortKeys, sorts);
                return diff !== 0 ? diff : a.origIdx - b.origIdx;
            });

            const after = groups.flatMap((g) => [g.parentTr, ...g.childTrs]);
            if (before.length === after.length && before.every((tr, i) => tr === after[i])) return;
            runWithoutObserving(() => {
                const frag = document.createDocumentFragment();
                for (const g of groups) {
                    if (g.subTr) frag.appendChild(g.subTr);
                    g.parentTr.classList.remove('animate-in', 'fade-in-0');
                    frag.appendChild(g.parentTr);
                    if (g.childTrs.length > 0) {
                        for (const c of g.childTrs) {
                            c.classList.remove('animate-in', 'fade-in-0');
                            frag.appendChild(c);
                        }
                    } else if (IS_EXPORTED_SNAPSHOT && snapshotRowChildrenMap.has(g.parentTr)) {
                        snapshotRowChildrenMap.get(g.parentTr).forEach((c) => frag.appendChild(c));
                    }
                }
                tbody.appendChild(frag);
            });
        }

        // ---------------------------------------------------------------------
        // Expand / Collapse All Models
        // ---------------------------------------------------------------------

        function getExpandButtons(table) {
            if (!table) return [];
            return Array.from(table.querySelectorAll(`tbody tr:not([${ATTRS.subRow}]):not([${ATTRS.activeRow}]) td:first-child button[aria-expanded]`));
        }

        function getExpandState(table) {
            const btns = getExpandButtons(table);
            const expanded = btns.filter((b) => b.getAttribute('aria-expanded') === 'true');
            const collapsed = btns.filter((b) => b.getAttribute('aria-expanded') === 'false');
            return { total: btns.length, expanded, collapsed };
        }

        async function setAllRowsExpanded(table, shouldExpand, { skipSync = false } = {}) {
            if (!table) return false;
            const state = getExpandState(table);
            if (state.total === 0) return false;
            const targets = shouldExpand ? state.collapsed : state.expanded;
            if (targets.length === 0) return false;

            if (IS_EXPORTED_SNAPSHOT) {
                targets.forEach((btn) => setSnapshotRowExpanded(table, btn.closest('tr'), shouldExpand, true));
                if (!skipSync) await fullSync();
                return true;
            }

            const previousSyncing = isSyncing;
            isSyncing = true;
            const restoreSortLater = (customSortCol !== null && customSortDir !== null) || (priorityEnabled && priorityModels.length > 0);
            if (restoreSortLater) restoreOriginalDomOrder(table, true);

            try {
                removeAllActiveRows(table);
                removeAllSubstituteRows(table);
                const CHUNK = 35;
                for (let i = 0; i < targets.length; i += CHUNK) {
                    const slice = targets.slice(i, i + CHUNK);
                    slice.forEach((btn) => { if (btn.isConnected && (btn.getAttribute('aria-expanded') === 'true') !== shouldExpand) btn.click(); });
                    updateFloatingUI(`${shouldExpand ? 'Expanding' : 'Collapsing'} ${Math.min(i + CHUNK, targets.length)}/${targets.length}...`);
                    await waitFrames(2);
                }
                if (!await waitForCondition(() => table.isConnected && getExpandButtons(table).length >= state.total && getExpandButtons(table).every((btn) => (btn.getAttribute('aria-expanded') === 'true') === shouldExpand && (!shouldExpand || isChildRow(btn.closest('tr')?.nextElementSibling || document.createElement('tr')))), 5000, 50)) throw new Error('Timed out changing model expansion state');
                await waitFrames(1);
            } finally {
                if (tableObserver) tableObserver.takeRecords();
                isSyncing = previousSyncing;
            }

            if (!skipSync) await fullSync();
            return true;
        }

        async function restoreExpandedModels(table, expandedNames) {
            removeAllActiveRows(table);
            removeAllSubstituteRows(table);
            if (!IS_EXPORTED_SNAPSHOT) restoreOriginalDomOrder(table, true);
            const previousSyncing = isSyncing;
            isSyncing = true;
            try {
                const buttons = getExpandButtons(table);
                for (let i = 0; i < buttons.length; i += 35) {
                    for (const btn of buttons.slice(i, i + 35)) {
                        if (!btn.isConnected) continue;
                        const tr = btn.closest('tr');
                        const desired = expandedNames.has(getRowModelAndVariant(tr).modelName);
                        if ((btn.getAttribute('aria-expanded') === 'true') === desired) continue;
                        if (IS_EXPORTED_SNAPSHOT) setSnapshotRowExpanded(table, tr, desired, true);
                        else btn.click();
                    }
                    await waitFrames(1);
                }
                const restored = await waitForCondition(() => getExpandButtons(table).every((btn) => (btn.getAttribute('aria-expanded') === 'true') === expandedNames.has(getRowModelAndVariant(btn.closest('tr')).modelName)), 5000, 50);
                if (!restored) throw new Error('Expansion state restore timed out');
            } finally {
                if (tableObserver) tableObserver.takeRecords();
                isSyncing = previousSyncing;
            }
        }

        async function toggleExpandAll(forceExpand = null) {
            const table = getTable();
            if (!table || isBusy) return;

            const state = getExpandState(table);
            if (state.total === 0) return;
            const shouldExpand = forceExpand !== null ? forceExpand : state.collapsed.length > 0;
            const targets = shouldExpand ? state.collapsed : state.expanded;
            if (targets.length === 0) return;

            isBusy = true;
            try {
                updateFloatingUI(shouldExpand ? 'Expanding...' : 'Collapsing...');
                if (activeSyncPromise) await activeSyncPromise;
                if (getTable() !== table) throw new Error('Leaderboard changed');
                await setAllRowsExpanded(table, shouldExpand, { skipSync: true });
            } catch (err) {
                console.error('[AA Helper] Expand/collapse failed:', err);
                showToast(err.message || String(err), 'error');
            } finally {
                isBusy = false;
                await fullSync();
                updateFloatingUI();
            }
        }

        // ---------------------------------------------------------------------
        // Custom Filter Engine (Creator, Variant, Manual List, Special Cases)
        // ---------------------------------------------------------------------

        function scanTableFilterMetadata(table) {
            const tbody = table && table.querySelector('tbody');
            if (!tbody) return;
            let currentParentName = '';
            for (const tr of getRealBodyRows(tbody)) {
                if (!isChildRow(tr)) {
                    const info = getRowModelAndVariant(tr);
                    const creator = getRowCreator(tr, info.modelName);
                    if (creator) discoveredCreators.add(creator);
                    if (creator && creator !== 'Unknown' && info.modelName && !reactCreatorByModel.has(info.modelName)) {
                        reactCreatorByModel.set(info.modelName, creator);
                    }
                    currentParentName = info.modelName;
                    if (info.modelName) discoveredModels.add(info.modelName);

                    const hasButton = Boolean(getExpandButton(tr));
                    const isStandalone = !hasButton && (!info.variantName || info.variantName === '__standalone__');
                    if (isStandalone || info.variantName !== '__default__') {
                        getVariantCategories(info.variantName, isStandalone).forEach((c) => discoveredVariants.add(c));
                    }
                } else {
                    const info = getRowModelAndVariant(tr, currentParentName);
                    getVariantCategories(info.variantName, false).forEach((c) => discoveredVariants.add(c));
                }
            }
        }

        function getSortedCreators() {
            return Array.from(discoveredCreators).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        }

        function getSortedVariants() {
            const extras = Array.from(discoveredVariants)
                .filter((v) => !BASE_VARIANT_ORDER.includes(v))
                .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
            return [...BASE_VARIANT_ORDER.filter((v) => discoveredVariants.has(v)), ...extras];
        }

        function getSortedModels() {
            return Array.from(discoveredModels).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        }

        function matchesModelNeedle(modelName, needleRaw, knownLowerSet) {
            const needle = (needleRaw || '').trim().toLowerCase();
            if (!needle) return false;
            const modelLower = (modelName || '').toLowerCase();
            return knownLowerSet.has(needle) ? modelLower === needle : modelLower.includes(needle);
        }

        function getManualItemMode(item, fallbackMode = filterState.manual.includeMode) {
            if (item && (item.mode === 'include' || item.mode === 'exclude')) return item.mode;
            return fallbackMode === 'exclude' ? 'exclude' : 'include';
        }

        function getSplitManualItems(manual = filterState.manual) {
            const includeItems = [];
            const excludeItems = [];
            const fallback = manual?.includeMode === 'exclude' ? 'exclude' : 'include';
            for (const item of manual?.items || []) {
                if (!item || !item.enabled) continue;
                if (getManualItemMode(item, fallback) === 'exclude') excludeItems.push(item);
                else includeItems.push(item);
            }
            return { includeItems, excludeItems };
        }

        function matchesManualItems(items, modelName, knownLowerSet) {
            if (!items || items.length === 0) return false;
            const lower = (modelName || '').toLowerCase();
            return items.some((item) => item.matchMode === 'exact' ? lower === item.name.toLowerCase() : matchesModelNeedle(modelName, item.name, knownLowerSet));
        }

        function matchesManualNameList(modelName, knownLowerSet) {
            const enabled = filterState.manual.items.filter((it) => it.enabled);
            if (enabled.length === 0) return null;
            return matchesManualItems(enabled, modelName, knownLowerSet);
        }
        function matchesSpecialCase(modelName, variantCats, variantName, knownLowerSet) {
            const rules = filterState.specialCases.filter((it) => it.enabled);
            if (rules.length === 0) return false;
            const varLower =
                variantName && variantName !== '__default__' && variantName !== '__standalone__'
                    ? cleanText(variantName).toLowerCase()
                    : '';
            for (const rule of rules) {
                if (!matchesModelNeedle(modelName, rule.model, knownLowerSet)) continue;
                const ruleVar = (rule.variant || '__any__').trim();
                if (!ruleVar || ruleVar === '__any__') return true;
                const ruleVarLower = ruleVar.toLowerCase();
                if (variantCats.some((c) => c.toLowerCase() === ruleVarLower)) return true;
                if (varLower && varLower.split(',').some((part) => cleanText(part) === ruleVarLower)) return true;
            }
            return false;
        }

        function matchesNumericRule(modelName, variantName, rule) {
            if (!rule || !rule.enabled) return true;
            const field = getFieldMeta(rule.fieldId);
            const value = field ? resolveFieldCell(field, modelName, variantName).num : null;
            if (!Number.isFinite(value)) return rule.includeMissing;
            return (rule.min === null || value >= rule.min) && (rule.max === null || value <= rule.max);
        }

        function matchesNumericRules(modelName, variantName, rules = filterState.numericRules, combinator = 'and') {
            const active = rules.filter((rule) => rule && rule.enabled);
            if (active.length === 0) return true;
            return combinator === 'or'
                ? active.some((rule) => matchesNumericRule(modelName, variantName, rule))
                : active.every((rule) => matchesNumericRule(modelName, variantName, rule));
        }

        function getSplitNumericRules() {
            const paramRules = [];
            const otherNumericRules = [];
            for (const rule of filterState.numericRules) {
                if (!rule || !rule.enabled) continue;
                if (PARAMETER_FIELDS.has(rule.fieldId)) paramRules.push(rule);
                else otherNumericRules.push(rule);
            }
            return { paramRules, otherNumericRules };
        }

        function matchesReleaseDateFilter(modelName, variantName, rd = filterState.releaseDate) {
            if (!isReleaseDateFilterActive(rd)) return true;
            const rec = lookupReleaseDate(modelName, variantName);
            if (!rec || !Number.isFinite(rec.ms)) return Boolean(rd.includeMissing);
            const nowMs = Date.now();
            if (rd.preset === '30d') return rec.ms >= nowMs - 30 * 86400000;
            if (rd.preset === '90d') return rec.ms >= nowMs - 90 * 86400000;
            if (rd.preset === '180d') return rec.ms >= nowMs - 180 * 86400000;
            if (rd.preset === '365d') return rec.ms >= nowMs - 365 * 86400000;
            if (rd.preset === '2026') return rec.ms >= Date.UTC(2026, 0, 1);
            if (rd.preset === 'custom') {
                const fromMs = rd.from ? parseReleaseDateToMs(rd.from) : null;
                const toMs = rd.to ? parseReleaseDateToMs(rd.to) : null;
                if (fromMs !== null && rec.ms < fromMs) return false;
                if (toMs !== null && rec.ms > toMs + 86399999) return false;
                return true;
            }
            return true;
        }

        function matchesHardNumericConstraints(modelName, variantName) {
            const { paramRules, otherNumericRules } = getSplitNumericRules();
            if (paramRules.length > 0 && filterState.parameterLink === 'and' && !matchesNumericRules(modelName, variantName, paramRules, filterState.parameterCombinator)) {
                return false;
            }
            if (otherNumericRules.length > 0 && filterState.numericLink === 'and' && !matchesNumericRules(modelName, variantName, otherNumericRules, filterState.numericCombinator)) {
                return false;
            }
            if (!matchesReleaseDateFilter(modelName, variantName, filterState.releaseDate)) {
                return false;
            }
            return true;
        }

        function evaluateRowFilter(creator, variantCats, modelName, knownLowerSet, variantName = '') {
            if (!matchesHardNumericConstraints(modelName, variantName)) return false;
            if (matchesSpecialCase(modelName, variantCats, variantName, knownLowerSet)) return true;

            const creatorActive = filterState.creators.mode === 'custom';
            const variantActive = filterState.variants.mode === 'custom';
            const { includeItems, excludeItems } = getSplitManualItems(filterState.manual);
            const manualIncludeActive = includeItems.length > 0;
            const manualExcludeActive = excludeItems.length > 0;
            const manualIncludeHit = manualIncludeActive ? matchesManualItems(includeItems, modelName, knownLowerSet) : false;
            const manualExcludeHit = manualExcludeActive ? matchesManualItems(excludeItems, modelName, knownLowerSet) : false;

            const facetActive = creatorActive || variantActive;
            const creatorPass = !creatorActive || filterState.creators.selected.includes(creator);
            const variantOnlyCreators = Array.isArray(filterState.variants.onlyCreators) ? filterState.variants.onlyCreators : [];
            const variantAppliesToCreator =
                variantOnlyCreators.length === 0 ||
                variantOnlyCreators.some((c) => c.toLowerCase() === String(creator || '').toLowerCase());
            const variantTagMatch =
                filterState.variants.matchMode === 'and'
                    ? filterState.variants.selected.length > 0 && filterState.variants.selected.every((v) => variantCats.includes(v))
                    : variantCats.some((c) => filterState.variants.selected.includes(c));
            const variantPass = !variantActive || !variantAppliesToCreator || variantTagMatch;
            const variantOrPass = variantActive && variantAppliesToCreator && variantTagMatch;
            let pass = (creatorActive && variantActive && (filterState.creators.combinator === 'or' || filterState.variants.combinator === 'or'))
                ? (creatorPass || variantOrPass)
                : (creatorPass && variantPass);
            let hasOtherPositive = facetActive;

            if (manualIncludeActive) {
                pass = !hasOtherPositive ? manualIncludeHit : filterState.manual.combinator === 'and' ? pass && manualIncludeHit : pass || manualIncludeHit;
                hasOtherPositive = true;
            }

            // License links to the positive filters as a group, not to the exclusion list.
            const license = filterState.license;
            if (license.mode !== 'all') {
                const licensePass = getModelLicenseStatus(modelName, variantName) === license.mode;
                pass = !hasOtherPositive ? licensePass : license.combinator === 'or' ? pass || licensePass : pass && licensePass;
                hasOtherPositive = true;
            }

            const { paramRules, otherNumericRules } = getSplitNumericRules();
            if (paramRules.length > 0 && filterState.parameterLink === 'or') {
                const paramPass = matchesNumericRules(modelName, variantName, paramRules, filterState.parameterCombinator);
                pass = !hasOtherPositive ? paramPass : pass || paramPass;
                hasOtherPositive = true;
            }
            if (otherNumericRules.length > 0 && filterState.numericLink === 'or') {
                const numericPass = matchesNumericRules(modelName, variantName, otherNumericRules, filterState.numericCombinator);
                pass = !hasOtherPositive ? numericPass : pass || numericPass;
                hasOtherPositive = true;
            }

            return pass && (!manualExcludeActive || !manualExcludeHit);
        }
        function countActiveFilterSections() {
            let count = 0;
            if (filterState.creators.mode === 'custom') count++;
            if (filterState.variants.mode === 'custom') count++;
            if (filterState.license.mode !== 'all') count++;
            if (filterState.manual.items.some((it) => it.enabled)) count++;
            if (filterState.specialCases.some((it) => it.enabled)) count++;
            const { paramRules, otherNumericRules } = getSplitNumericRules();
            if (paramRules.length > 0) count++;
            if (otherNumericRules.length > 0) count++;
            if (isReleaseDateFilterActive(filterState.releaseDate)) count++;
            return count;
        }

        // ---------------------------------------------------------------------
        // Variant Snapshots & Substitute Row Management
        // ---------------------------------------------------------------------

        function getVariantEffortRank(cats) {
            let best = -1;
            for (const c of cats || []) {
                const idx = BASE_VARIANT_ORDER.indexOf(c);
                if (idx > best) best = idx;
            }
            return best;
        }

        function sortVariantSnapshots(modelName, variants) {
            variants.sort((a, b) => {
                const aScore = typeof a.intelScore === 'number' && Number.isFinite(a.intelScore) ? a.intelScore : -Infinity;
                const bScore = typeof b.intelScore === 'number' && Number.isFinite(b.intelScore) ? b.intelScore : -Infinity;
                if (bScore !== aScore) return bScore - aScore;
                return getVariantEffortRank(b.cats) - getVariantEffortRank(a.cats);
            });
        }

        function harvestVariantSnapshotsFromVisibleDom(table) {
            const tbody = table && table.querySelector('tbody');
            if (!tbody) return;
            const nativeColNames = getNativeColNames(table);
            const colSig = getColumnSignature(table);
            const intelColIdx = nativeColNames.findIndex((n) => inferColIdFromHeaderName(n) === 'intelligenceIndex');
            const groups = buildRowGroups(tbody);

            for (const g of groups) {
                if (g.childTrs.length === 0) continue;
                const parentInfo = getRowModelAndVariant(g.parentTr);
                if (!parentInfo.modelName) continue;
                const existingSnap = variantSnapshotCache.get(parentInfo.modelName);
                if (existingSnap && !existingSnap.fromDom && existingSnap.colSig === colSig) continue;
                if (IS_EXPORTED_SNAPSHOT && existingSnap) continue;

                const variants = [];
                for (const c of g.childTrs) {
                    const cInfo = getRowModelAndVariant(c, parentInfo.modelName);
                    const nativeTds = Array.from(c.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`));
                    const byColName = new Map();
                    for (let i = 1; i < nativeTds.length && i < nativeColNames.length; i++) {
                        byColName.set(nativeColNames[i], sanitizeCopiedHtml(nativeTds[i].innerHTML));
                    }
                    const intelText = intelColIdx > 0 && nativeTds[intelColIdx] ? cleanText(nativeTds[intelColIdx].textContent) : '';
                    const intelParsed = intelText ? parseFloat(intelText) : NaN;
                    variants.push({
                        variantName: cInfo.variantName,
                        cats: getVariantCategories(cInfo.variantName, false),
                        intelScore: Number.isFinite(intelParsed) ? intelParsed : null,
                        byColName,
                    });
                }
                sortVariantSnapshots(parentInfo.modelName, variants);
                variantSnapshotCache.set(parentInfo.modelName, { colSig, variants, fromDom: true });
            }
        }

        async function ensureVariantSnapshots(table) {
            if (IS_EXPORTED_SNAPSHOT) return;
            harvestFromReactTable(table, { populateSnapshots: true });
            harvestVariantSnapshotsFromVisibleDom(table);
            const colSig = getColumnSignature(table);
            const tbody = table && table.querySelector('tbody');
            if (!tbody) return;

            const missingBtns = [];
            for (const tr of getRealBodyRows(tbody)) {
                if (isChildRow(tr)) continue;
                const btn = getExpandButton(tr);
                if (!btn || btn.getAttribute('aria-expanded') !== 'false') continue;
                const info = getRowModelAndVariant(tr);
                const snap = variantSnapshotCache.get(info.modelName);
                if (!snap || snap.colSig !== colSig) missingBtns.push(btn);
            }

            if (missingBtns.length === 0) return;

            if ((customSortCol !== null && customSortDir !== null) || (priorityEnabled && priorityModels.length > 0)) restoreOriginalDomOrder(table, true);

            const previousSyncing = isSyncing;
            isSyncing = true;
            const expandedNames = new Set(getExpandState(table).expanded.map((btn) => getRowModelAndVariant(btn.closest('tr')).modelName));
            try {
                removeAllActiveRows(table);
                removeAllSubstituteRows(table);
                const CHUNK = 30;
                for (let i = 0; i < missingBtns.length; i += CHUNK) {
                    const slice = missingBtns.slice(i, i + CHUNK);
                    slice.forEach((b) => { if (b.isConnected && b.getAttribute('aria-expanded') === 'false') b.click(); });
                    const expandedOk = await waitForCondition(
                        () =>
                            slice.every((b) => {
                                if (b.getAttribute('aria-expanded') !== 'true') return false;
                                const tr = b.closest('tr');
                                return Boolean(tr && tr.nextElementSibling && isChildRow(tr.nextElementSibling));
                            }),
                        4000,
                        25
                    );
                    if (!expandedOk) console.warn('[AA Helper] Some variants could not be expanded');
                    await waitFrames(1);
                }
                harvestFromVisibleDom(table);
                harvestVariantSnapshotsFromVisibleDom(table);
            } finally {
                try {
                    if (table.isConnected) await restoreExpandedModels(table, expandedNames);
                } catch (err) {
                    console.warn('[AA Helper] Variant capture restore failed:', err);
                } finally {
                    if (tableObserver) tableObserver.takeRecords();
                    isSyncing = previousSyncing;
                }
            }
        }

        function removeSubstituteRow(parentTr) {
            if (!parentTr) return;
            runWithoutObserving(() => {
                let removed = false;
                let prev = parentTr.previousElementSibling;
                while (prev && prev.hasAttribute(ATTRS.subRow)) {
                    const toRemove = prev;
                    prev = prev.previousElementSibling;
                    toRemove.remove();
                    removed = true;
                }
                if (removed && parentTr.style.display === 'none') {
                    parentTr.style.display = '';
                }
            });
        }

        let draggedTableColId = null;
        let draggedTableRowKind = null; // 'active' | 'priority' | null
        let draggedTableRowKey = null;
        let tableDragJustEnded = false;

        function removeAllActiveRows(table) {
            if (!table) return;
            runWithoutObserving(() => {
                table.querySelectorAll(`tbody tr[${ATTRS.activeRow}]`).forEach((tr) => tr.remove());
            });
        }

        function findVariantSnapshotForModel(modelName, variantName) {
            if (!modelName) return null;
            let snap = variantSnapshotCache.get(modelName);
            if (!snap) {
                const lower = modelName.toLowerCase();
                for (const [k, v] of variantSnapshotCache.entries()) {
                    if (k.toLowerCase() === lower) {
                        snap = v;
                        break;
                    }
                }
            }
            if (!snap || !Array.isArray(snap.variants) || snap.variants.length === 0) return null;
            const targetLower = (cleanText(variantName) || '__default__').toLowerCase();
            // 1. Exact case-insensitive match
            const exact = snap.variants.find((v) => (cleanText(v.variantName) || '__default__').toLowerCase() === targetLower);
            if (exact) return exact;
            // 2. Default/standalone picks the best (first) variant in snapshot
            if (targetLower === '__default__' || targetLower === '__standalone__') {
                return snap.variants[0];
            }
            // 3. Effort/category match (e.g. "High" matches "Adaptive Reasoning, High", never "Xhigh")
            const reqCats = getVariantCategories(variantName, false);
            if (reqCats.length > 0 && reqCats[0] !== 'Other') {
                const catMatch = snap.variants.find((v) => {
                    const vCats = Array.isArray(v.cats) && v.cats.length > 0 ? v.cats : getVariantCategories(v.variantName, false);
                    return reqCats.every((rc) => vCats.includes(rc));
                });
                if (catMatch) return catMatch;
            }
            return null;
        }

        function findCachedRowForActiveEntry(modelName, variantName) {
            if (!modelName) return null;
            const isSubstantive = (e) => Boolean(e && (e.hasIntel || (e.nativeCells && e.nativeCells.size > 4)));
            const exact = rowDataCache.get(`${modelName}|||${variantName}`);
            if (exact && variantName !== '__default__' && isSubstantive(exact)) return { keyVariant: variantName, entry: exact };
            const mLower = modelName.toLowerCase();
            const vLower = (cleanText(variantName) || '__default__').toLowerCase();
            const candidates = [];
            for (const [k, entry] of rowDataCache.entries()) {
                const sep = k.indexOf('|||');
                if (sep <= 0) continue;
                if (k.slice(0, sep).toLowerCase() !== mLower) continue;
                const candVar = k.slice(sep + 3);
                if (candVar === '__default__' && !isSubstantive(entry)) continue;
                if (candVar.toLowerCase() === vLower) return { keyVariant: candVar, entry };
                candidates.push({ keyVariant: candVar, entry });
            }
            if (candidates.length === 0) return exact ? { keyVariant: variantName, entry: exact } : null;
            if (vLower === '__default__' || vLower === '__standalone__') return candidates[0];
            const reqCats = getVariantCategories(variantName, false);
            if (reqCats.length > 0 && reqCats[0] !== 'Other') {
                const catHit = candidates.find((c) => {
                    const cCats = getVariantCategories(c.keyVariant, c.keyVariant === '__standalone__');
                    return reqCats.every((rc) => cCats.includes(rc));
                });
                if (catHit) return catHit;
            }
            if (candidates.length === 1 && (candidates[0].keyVariant === '__standalone__' || candidates[0].keyVariant === '__default__')) {
                return candidates[0];
            }
            return null;
        }

        function resolveBestVariantForActiveEntry(modelName, requestedVariant, hit) {
            const req = cleanText(requestedVariant) || '__default__';
            const reqLower = req.toLowerCase();
            const reqCats = getVariantCategories(req, false);

            // 1. Check expanded child rows in DOM
            if (hit && hit.group.childTrs && hit.group.childTrs.length > 0) {
                const exactChild = hit.group.childTrs.find((c) => {
                    const cInfo = getRowModelAndVariant(c, modelName);
                    return (cInfo.variantName || '__default__').toLowerCase() === reqLower;
                });
                if (exactChild) return getRowModelAndVariant(exactChild, modelName).variantName || req;
                if (reqLower === '__default__' || reqLower === '__standalone__') {
                    const firstChild = hit.group.childTrs.find((c) => c.style.display !== 'none') || hit.group.childTrs[0];
                    if (firstChild) return getRowModelAndVariant(firstChild, modelName).variantName || req;
                }
                if (reqCats.length > 0 && reqCats[0] !== 'Other') {
                    const catChild = hit.group.childTrs.find((c) => {
                        const cInfo = getRowModelAndVariant(c, modelName);
                        const cCats = getVariantCategories(cInfo.variantName, false);
                        return reqCats.every((rc) => cCats.includes(rc));
                    });
                    if (catChild) return getRowModelAndVariant(catChild, modelName).variantName || req;
                }
            }

            // 2. Check variantSnapshotCache
            const snapMatch = findVariantSnapshotForModel(modelName, req);
            if (snapMatch && snapMatch.variantName) return snapMatch.variantName;

            // 3. Check collapsed parent row
            if (hit && !isExpandedParentRow(hit.group.parentTr) && hit.info.variantName) {
                const pVar = hit.info.variantName;
                if (pVar.toLowerCase() === reqLower || reqLower === '__default__' || reqLower === '__standalone__') {
                    return pVar;
                }
                const pCats = getVariantCategories(pVar, pVar === '__standalone__');
                if (reqCats.length > 0 && reqCats[0] !== 'Other' && reqCats.every((rc) => pCats.includes(rc))) {
                    return pVar;
                }
            }

            // 4. Check rowDataCache
            const cacheMatch = findCachedRowForActiveEntry(modelName, req);
            if (cacheMatch && cacheMatch.keyVariant) return cacheMatch.keyVariant;

            return req;
        }

        function resolveActiveRowVariantForParent(group) {
            if (!group) return '__default__';
            if (group.subTr && group.subTr.style.display !== 'none') {
                return group.subTr.getAttribute(ATTRS.subVariant) || '__default__';
            }
            const info = getRowModelAndVariant(group.parentTr);
            if (isExpandedParentRow(group.parentTr) && group.childTrs && group.childTrs.length > 0) {
                const visibleChild = group.childTrs.find((c) => c.style.display !== 'none') || group.childTrs[0];
                if (visibleChild) {
                    const cInfo = getRowModelAndVariant(visibleChild, info.modelName);
                    if (cInfo.variantName) return cInfo.variantName;
                }
            }
            return info.variantName || '__default__';
        }

        function syncActiveRows(table) {
            if (!table) return;
            removeAllActiveRows(table);
            if (!activeEnabled || activeModels.length === 0) return;

            const tbody = table.querySelector('tbody');
            if (!tbody) return;
            const groups = buildRowGroups(tbody);
            if (groups.length === 0) return;

            // Ensure React data & variant snapshots are harvested if any active model lacks snapshot data
            if (!IS_EXPORTED_SNAPSHOT && activeModels.some((it) => !variantSnapshotCache.has(it.model))) {
                harvestFromReactTable(table, { populateSnapshots: true });
            }

            const groupByModelLower = new Map();
            for (const g of groups) {
                const info = getRowModelAndVariant(g.parentTr);
                if (info.modelName && !groupByModelLower.has(info.modelName.toLowerCase())) {
                    groupByModelLower.set(info.modelName.toLowerCase(), { group: g, info });
                }
            }

            const nativeColNames = getNativeColNames(table);
            const nativeHeaders = getNativeMetricHeaders(table);
            const nativeColIds = nativeHeaders.map((th, idx) =>
                idx === 0 ? 'release' : findColIdFromThFiber(th) || inferColIdFromHeaderName(cleanText(th.textContent))
            );
            const activeFields = showZakki ? getActiveZakkiFields() : [];

            // Always pick a non-expanded row with the full native cell count as template so column alignment is exact
            const expectedNativeCols = nativeHeaders.length;
            const isCleanTemplateRow = (tr) => {
                if (!tr || isExpandedParentRow(tr)) return false;
                const nativeTds = tr.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`);
                return nativeTds.length === expectedNativeCols && !Array.from(nativeTds).some((td) => (td.colSpan || 1) > 1);
            };
            const fallbackTemplate =
                groups.map((g) => g.parentTr).find(isCleanTemplateRow) ||
                groups.flatMap((g) => g.childTrs).find((tr) => tr.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`).length === expectedNativeCols) ||
                groups[0].parentTr;

            runWithoutObserving(() => {
                const frag = document.createDocumentFragment();
                for (const entry of activeModels) {
                    const hit = groupByModelLower.get(entry.model.toLowerCase()) || null;
                    const modelName = hit ? hit.info.modelName : entry.model;
                    const requestedVariant = entry.variant || '__default__';
                    const effectiveVariant = resolveBestVariantForActiveEntry(modelName, requestedVariant, hit);
                    const templateTr = hit && isCleanTemplateRow(hit.group.parentTr) ? hit.group.parentTr : fallbackTemplate;
                    if (!templateTr) continue;

                    const activeTr = templateTr.cloneNode(true);
                    activeTr.querySelectorAll(`[${ATTRS.rowActions}]`).forEach((el) => el.remove());
                    activeTr.removeAttribute(ATTRS.origIdx);
                    activeTr.removeAttribute(ATTRS.subRow);
                    activeTr.removeAttribute(ATTRS.subVariant);
                    activeTr.removeAttribute(ATTRS.priorityRow);
                    activeTr.removeAttribute(ATTRS.snapCollapsed);
                    activeTr.classList.remove('animate-in', 'fade-in-0', 'aa-has-pinned-action');
                    activeTr.style.display = '';
                    activeTr.setAttribute(ATTRS.activeRow, '1');
                    activeTr.setAttribute(ATTRS.activeModel, modelName);
                    activeTr.setAttribute(ATTRS.activeVariant, requestedVariant);

                    // Populate first cell (creator logo + model name + specific reasoning tag)
                    const firstTd = activeTr.querySelector('td:first-child');
                    if (firstTd) {
                        const srcImg = hit ? hit.group.parentTr.querySelector('td:first-child img') : null;
                        const vLbl = formatActiveVariantLabel(effectiveVariant) || formatActiveVariantLabel(requestedVariant);
                        firstTd.innerHTML = '';
                        const wrap = document.createElement('div');
                        wrap.className = 'aa-active-cell';
                        if (srcImg) {
                            const imgClone = srcImg.cloneNode(true);
                            imgClone.style.flexShrink = '0';
                            wrap.appendChild(imgClone);
                        }
                        const jumpBtn = document.createElement('button');
                        jumpBtn.type = 'button';
                        jumpBtn.className = 'aa-active-jump';
                        jumpBtn.title = `Active: ${modelName}${vLbl ? ` (${vLbl})` : ''} — click to jump to model below`;
                        const nameSpan = document.createElement('span');
                        nameSpan.textContent = modelName;
                        jumpBtn.appendChild(nameSpan);
                        if (vLbl) {
                            const vSpan = document.createElement('span');
                            vSpan.className = 'aa-active-variant-tag';
                            vSpan.textContent = vLbl;
                            jumpBtn.appendChild(vSpan);
                        }
                        jumpBtn.addEventListener('click', (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (tableDragJustEnded) return;
                            if (!scrollToRowByKey(JSON.stringify([modelName, effectiveVariant]))) scrollToRowByKey(modelName);
                        });
                        wrap.appendChild(jumpBtn);
                        firstTd.appendChild(wrap);
                    }

                    // Populate native cells from matching child row, variant snapshot, or cache
                    const nativeTds = Array.from(activeTr.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`));
                    const effVarLower = effectiveVariant.toLowerCase();
                    let matchedChildTr = null;
                    if (hit && hit.group.childTrs && hit.group.childTrs.length > 0) {
                        matchedChildTr = hit.group.childTrs.find((c) => {
                            const cInfo = getRowModelAndVariant(c, modelName);
                            return (cInfo.variantName || '__default__').toLowerCase() === effVarLower;
                        }) || null;
                    }
                    const variantSnap = findVariantSnapshotForModel(modelName, effectiveVariant);
                    const cachedHit = findCachedRowForActiveEntry(modelName, effectiveVariant);
                    const cachedRow = cachedHit ? cachedHit.entry : null;
                    const parentMatchesVariant =
                        hit &&
                        isCleanTemplateRow(hit.group.parentTr) &&
                        templateTr === hit.group.parentTr &&
                        ((hit.info.variantName || '__default__').toLowerCase() === effVarLower ||
                            effVarLower === '__default__' ||
                            effVarLower === '__standalone__');

                    if (matchedChildTr) {
                        const childNativeTds = Array.from(matchedChildTr.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`));
                        for (let i = 1; i < nativeTds.length; i++) {
                            if (childNativeTds[i]) {
                                nativeTds[i].innerHTML = childNativeTds[i].innerHTML;
                            } else {
                                const colId = nativeColIds[i];
                                const cell = cachedRow && cachedRow.nativeCells && colId ? cachedRow.nativeCells.get(colId) : null;
                                if (cell && cell.html) nativeTds[i].innerHTML = cell.html;
                                else if (cell && cell.text) nativeTds[i].textContent = cell.text;
                                else nativeTds[i].textContent = '--';
                            }
                        }
                    } else if (variantSnap && variantSnap.byColName) {
                        for (let i = 1; i < nativeTds.length && i < nativeColNames.length; i++) {
                            const colName = nativeColNames[i];
                            if (variantSnap.byColName.has(colName)) {
                                nativeTds[i].innerHTML = variantSnap.byColName.get(colName);
                            } else {
                                const colId = nativeColIds[i];
                                const cell = cachedRow && cachedRow.nativeCells && colId ? cachedRow.nativeCells.get(colId) : null;
                                if (cell && cell.html) nativeTds[i].innerHTML = cell.html;
                                else if (cell && cell.text) nativeTds[i].textContent = cell.text;
                                else if (!parentMatchesVariant) nativeTds[i].textContent = '--';
                            }
                        }
                    } else if (!parentMatchesVariant) {
                        for (let i = 1; i < nativeTds.length; i++) {
                            const colId = nativeColIds[i];
                            const cell = cachedRow && cachedRow.nativeCells && colId ? cachedRow.nativeCells.get(colId) : null;
                            if (cell && cell.html) nativeTds[i].innerHTML = cell.html;
                            else if (cell && cell.text) nativeTds[i].textContent = cell.text;
                            else nativeTds[i].textContent = '--';
                        }
                    }

                    // Populate Zakki cells using resolved effectiveVariant and canonical model casing
                    const zakkiModelName = (!hit && cachedRow && cachedRow.modelName) ? cachedRow.modelName : modelName;
                    if (showZakki && activeFields.length > 0) {
                        updateZakkiCellsInRow(activeTr, zakkiModelName, effectiveVariant, false, false, activeFields);
                    } else {
                        activeTr.querySelectorAll(`td[${ATTRS.zakkiCol}]`).forEach((td) => td.remove());
                    }

                    frag.appendChild(activeTr);
                }
                if (frag.childNodes.length > 0) {
                    frag.lastElementChild.classList.add('aa-active-last');
                    const labelTd = frag.firstElementChild.querySelector('td:first-child');
                    if (labelTd) labelTd.dataset.aaActiveLabel = `Active · ${frag.childNodes.length}`;
                    tbody.insertBefore(frag, tbody.firstChild);
                }
            });
        }

        // Sticky offset per Active row, or null once the block would cover too much of the table.
        function computeStickyTops(headerHeight, rowHeights, viewportHeight, maxShare = 0.5) {
            const limit = viewportHeight * maxShare;
            let top = headerHeight;
            let open = true;
            return rowHeights.map((height) => {
                open = open && height > 0 && top + height <= limit;
                if (!open) return null;
                // Overlap by 1px: fractional heights would leave gaps where scrolling rows show through.
                const current = Math.floor(top) - 1;
                top = current + height;
                return current;
            });
        }

        function setStickyActiveRows(enabled) {
            analysisPrefs = normalizeAnalysisPrefs({ ...analysisPrefs, stickyActiveRows: Boolean(enabled) });
            saveAnalysisPrefs();
            layoutStickyTable();
            renderPriorityPanelNow();
            updateFloatingUI();
        }

        function layoutStickyTable(table = getTable()) {
            if (!table) return;
            const { superRow, metricRow } = getHeaderRows(table);
            if (!superRow || !metricRow) return;
            const rows = Array.from(table.querySelectorAll(`tbody tr[${ATTRS.activeRow}]`));
            const modelWidth = metricRow.firstElementChild ? metricRow.firstElementChild.offsetWidth : 0;
            if (!analysisPrefs.stickyActiveRows) {
                runWithoutObserving(() => {
                    table.style.setProperty('--zkt-model-w', `${modelWidth}px`);
                    rows.forEach((tr) => {
                        tr.classList.remove('aa-active-sticky', 'aa-active-sticky-last');
                        tr.style.removeProperty('--zkt-sticky-top');
                    });
                });
                return;
            }
            const scroller = table.parentElement;
            // Read every size first, then write, to avoid repeated layouts.
            const headerHeight = superRow.getBoundingClientRect().height + metricRow.getBoundingClientRect().height;
            const heights = rows.map((tr) => tr.getBoundingClientRect().height);
            const viewport = Math.min(scroller?.clientHeight || window.innerHeight, window.innerHeight);
            const tops = computeStickyTops(headerHeight, heights, viewport);
            let lastStickyIdx = -1;
            for (let i = tops.length - 1; i >= 0; i--) {
                if (tops[i] !== null) {
                    lastStickyIdx = i;
                    break;
                }
            }
            runWithoutObserving(() => {
                table.style.setProperty('--zkt-model-w', `${modelWidth}px`);
                rows.forEach((tr, idx) => {
                    const isSticky = tops[idx] !== null;
                    tr.classList.toggle('aa-active-sticky', isSticky);
                    tr.classList.toggle('aa-active-sticky-last', isSticky && idx === lastStickyIdx);
                    if (isSticky) tr.style.setProperty('--zkt-sticky-top', `${tops[idx]}px`);
                    else tr.style.removeProperty('--zkt-sticky-top');
                });
            });
        }

        // Rows are dragged by their ⋮⋮ handle only, so the text in the row stays selectable.
        function createRowDragHandle(title) {
            const handle = document.createElement('span');
            handle.className = 'aa-row-drag-handle aa-row-act-hover-only';
            handle.textContent = '⋮⋮';
            handle.title = title;
            handle.setAttribute('draggable', 'true');
            return handle;
        }

        // Not a data attribute: Active rows are clones, and a copied marker would skip their listeners.
        const dndBoundRows = new WeakSet();

        function attachTableRowDragHandlers(tr, kind, key, table) {
            tr.dataset.aaRowDndKind = kind;
            tr.dataset.aaRowDndKey = key;
            if (dndBoundRows.has(tr)) return;
            dndBoundRows.add(tr);
            tr.addEventListener('dragstart', (e) => {
                const curKind = tr.dataset.aaRowDndKind;
                const curKey = tr.dataset.aaRowDndKey;
                if (!curKind || !curKey || !e.target?.closest?.('.aa-row-drag-handle')) return;
                draggedTableRowKind = curKind;
                draggedTableRowKey = curKey;
                e.dataTransfer.effectAllowed = 'move';
                try {
                    e.dataTransfer.setData('text/plain', curKey);
                    e.dataTransfer.setDragImage(tr, 12, tr.offsetHeight / 2);
                } catch { /* ignore */ }
            });
            tr.addEventListener('dragover', (e) => {
                const curKind = tr.dataset.aaRowDndKind;
                const curKey = tr.dataset.aaRowDndKey;
                if (!curKind || draggedTableRowKind !== curKind || !draggedTableRowKey || draggedTableRowKey === curKey) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = tr.getBoundingClientRect();
                const before = e.clientY < rect.top + rect.height / 2;
                tr.classList.toggle('aa-table-dnd-over-top', before);
                tr.classList.toggle('aa-table-dnd-over-bottom', !before);
            });
            tr.addEventListener('dragleave', () => {
                tr.classList.remove('aa-table-dnd-over-top', 'aa-table-dnd-over-bottom');
            });
            tr.addEventListener('drop', (e) => {
                const curKind = tr.dataset.aaRowDndKind;
                const curKey = tr.dataset.aaRowDndKey;
                if (!curKind || draggedTableRowKind !== curKind || !draggedTableRowKey || draggedTableRowKey === curKey) return;
                e.preventDefault();
                e.stopPropagation();
                const rect = tr.getBoundingClientRect();
                const before = e.clientY < rect.top + rect.height / 2;
                const srcKey = draggedTableRowKey;
                draggedTableRowKind = null;
                draggedTableRowKey = null;
                tr.classList.remove('aa-table-dnd-over-top', 'aa-table-dnd-over-bottom');
                tableDragJustEnded = true;
                setTimeout(() => { tableDragJustEnded = false; }, 120);
                if (curKind === 'active') moveActiveModelOrder(srcKey, curKey, before);
                else if (curKind === 'priority') movePriorityModelOrder(srcKey, curKey, before);
            });
            tr.addEventListener('dragend', () => {
                draggedTableRowKind = null;
                draggedTableRowKey = null;
                table.querySelectorAll('tbody tr.aa-table-dnd-over-top, tbody tr.aa-table-dnd-over-bottom').forEach((el) => {
                    el.classList.remove('aa-table-dnd-over-top', 'aa-table-dnd-over-bottom');
                });
            });
        }

        function createRowActionBtn(label, title, className, onClick, disabled = false) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `aa-row-act-btn ${className || ''}`.trim();
            btn.textContent = label;
            btn.title = title;
            btn.setAttribute('aria-label', title);
            btn.disabled = disabled;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isBusy) onClick(e);
            });
            return btn;
        }

        function syncRowControls(table) {
            if (!table) return;
            const tbody = table.querySelector('tbody');
            if (!tbody) return;

            const prioLowerMap = new Map();
            priorityModels.forEach((name, idx) => prioLowerMap.set(name.toLowerCase(), { name, idx }));

            runWithoutObserving(() => {
                // Remove stale action bars before re-attaching cleanly
                tbody.querySelectorAll(`[${ATTRS.rowActions}]`).forEach((el) => el.remove());

                // 1. Active rows at the top of tbody
                const activeTrs = Array.from(tbody.querySelectorAll(`tr[${ATTRS.activeRow}]`));
                activeTrs.forEach((tr, idx) => {
                    const firstTd = tr.querySelector('td:first-child');
                    if (!firstTd) return;
                    const model = tr.getAttribute(ATTRS.activeModel) || '';
                    const variant = tr.getAttribute(ATTRS.activeVariant) || '__default__';
                    const activeKey = getActiveModelKey(model, variant);
                    const vLbl = formatActiveVariantLabel(variant);

                    tr.classList.add('aa-has-pinned-action');
                    attachTableRowDragHandlers(tr, 'active', activeKey, table);

                    const bar = document.createElement('span');
                    bar.className = 'aa-row-actions';
                    bar.setAttribute(ATTRS.rowActions, '1');

                    bar.appendChild(createRowDragHandle('Drag to reorder Active'));

                    bar.appendChild(
                        createRowActionBtn('↑', 'Move Active row up', 'aa-row-act-hover-only', () => moveActiveModelByIndex(idx, idx - 1), idx === 0)
                    );
                    bar.appendChild(
                        createRowActionBtn(
                            '↓',
                            'Move Active row down',
                            'aa-row-act-hover-only',
                            () => moveActiveModelByIndex(idx, idx + 1),
                            idx >= activeModels.length - 1
                        )
                    );
                    bar.appendChild(
                        createRowActionBtn(
                            '⚡',
                            `Remove ${model}${vLbl ? ` (${vLbl})` : ''} from Active`,
                            'is-active-on',
                            () => toggleActiveModel(model, variant)
                        )
                    );
                    firstTd.appendChild(bar);
                });

                // 2. Real model groups (parent, substitute, and child rows)
                const groups = buildRowGroups(tbody);
                for (const g of groups) {
                    const info = getRowModelAndVariant(g.parentTr);
                    const modelName = info.modelName;
                    if (!modelName) continue;

                    const prioInfo = prioLowerMap.get(modelName.toLowerCase()) || null;
                    const isPrio = Boolean(prioInfo);
                    const isPrioActive = Boolean(priorityEnabled && isPrio);
                    const displayTr = g.subTr && g.subTr.style.display !== 'none' ? g.subTr : g.parentTr;
                    const displayVariant = resolveActiveRowVariantForParent(g);
                    const isRowActive = isActiveModel(modelName, displayVariant);
                    const vLbl = formatActiveVariantLabel(displayVariant);

                    // Attach controls to visible parent/sub row
                    if (displayTr && displayTr.style.display !== 'none') {
                        const firstTd = displayTr.querySelector('td:first-child');
                        if (firstTd) {
                            displayTr.classList.toggle('aa-has-pinned-action', isPrioActive || isRowActive);
                            const bar = document.createElement('span');
                            bar.className = 'aa-row-actions';
                            bar.setAttribute(ATTRS.rowActions, '1');

                            if (isPrioActive) {
                                attachTableRowDragHandlers(displayTr, 'priority', prioInfo.name, table);
                                bar.appendChild(createRowDragHandle('Drag to reorder Priority'));

                                bar.appendChild(
                                    createRowActionBtn(
                                        '↑',
                                        `Move ${modelName} up in Priority`,
                                        'aa-row-act-hover-only',
                                        () => movePriorityModelByIndex(prioInfo.idx, prioInfo.idx - 1),
                                        prioInfo.idx === 0
                                    )
                                );
                                bar.appendChild(
                                    createRowActionBtn(
                                        '↓',
                                        `Move ${modelName} down in Priority`,
                                        'aa-row-act-hover-only',
                                        () => movePriorityModelByIndex(prioInfo.idx, prioInfo.idx + 1),
                                        prioInfo.idx >= priorityModels.length - 1
                                    )
                                );
                            } else {
                                delete displayTr.dataset.aaRowDndKind;
                                delete displayTr.dataset.aaRowDndKey;
                            }

                            bar.appendChild(
                                createRowActionBtn(
                                    '⚡',
                                    isRowActive
                                        ? `Remove ${modelName}${vLbl ? ` (${vLbl})` : ''} from Active`
                                        : `Add ${modelName}${vLbl ? ` (${vLbl})` : ''} to Active`,
                                    isRowActive ? 'is-active-on' : '',
                                    () => toggleActiveModel(modelName, displayVariant)
                                )
                            );
                            bar.appendChild(
                                createRowActionBtn(
                                    '📌',
                                    isPrio ? `Unpin ${modelName} from Priority` : `Pin ${modelName} to Priority`,
                                    isPrio ? 'is-prio-on' : '',
                                    () => togglePriorityModel(modelName)
                                )
                            );
                            firstTd.appendChild(bar);
                        }
                    }

                    // Attach specific-reasoning ⚡ Active shortcut to each visible child row
                    for (const childTr of g.childTrs) {
                        if (childTr.style.display === 'none') continue;
                        const firstTd = childTr.querySelector('td:first-child');
                        if (!firstTd) continue;
                        const cInfo = getRowModelAndVariant(childTr, modelName);
                        const cVar = cInfo.variantName || '__default__';
                        const childIsActive = isActiveModel(modelName, cVar);
                        const cvLbl = formatActiveVariantLabel(cVar);
                        childTr.classList.toggle('aa-has-pinned-action', childIsActive);

                        const bar = document.createElement('span');
                        bar.className = 'aa-row-actions';
                        bar.setAttribute(ATTRS.rowActions, '1');
                        bar.appendChild(
                            createRowActionBtn(
                                '⚡',
                                childIsActive
                                    ? `Remove ${modelName}${cvLbl ? ` (${cvLbl})` : ''} from Active`
                                    : `Add ${modelName}${cvLbl ? ` (${cvLbl})` : ''} to Active`,
                                childIsActive ? 'is-active-on' : '',
                                () => toggleActiveModel(modelName, cVar)
                            )
                        );
                        firstTd.appendChild(bar);
                    }
                }
            });
        }

        function removeAllSubstituteRows(table) {
            if (!table) return;
            runWithoutObserving(() => {
                table.querySelectorAll(`tbody tr[${ATTRS.subRow}]`).forEach((subTr) => {
                    const next = subTr.nextElementSibling;
                    subTr.remove();
                    if (next && !next.hasAttribute(ATTRS.subRow) && !isChildRow(next) && next.style.display === 'none') {
                        next.style.display = '';
                    }
                });
            });
        }

        function upsertSubstituteRow(table, parentTr, modelName, variantEntry) {
            const nativeColNames = getNativeColNames(table);
            const activeFields = showZakki ? getActiveZakkiFields() : [];

            runWithoutObserving(() => {
                let prev = parentTr.previousElementSibling;
                while (prev && prev.hasAttribute(ATTRS.subRow)) {
                    const toRemove = prev;
                    prev = prev.previousElementSibling;
                    toRemove.remove();
                }

                const subTr = parentTr.cloneNode(true);
                subTr.setAttribute(ATTRS.subRow, '1');
                subTr.setAttribute(ATTRS.subVariant, variantEntry.variantName);
                subTr.style.display = '';

                const subBtnRef = subTr.querySelector('td:first-child button[aria-expanded]');
                const span = subBtnRef && subBtnRef.querySelector('span.text-neutral-500');
                if (span) {
                    span.textContent = variantEntry.variantName;
                } else if (subBtnRef && variantEntry.variantName && variantEntry.variantName !== '__default__') {
                    const newSpan = document.createElement('span');
                    newSpan.className = 'font-normal text-neutral-500';
                    newSpan.textContent = variantEntry.variantName;
                    const chevron = subBtnRef.querySelector('svg');
                    subBtnRef.insertBefore(document.createTextNode(' '), chevron || null);
                    subBtnRef.insertBefore(newSpan, chevron || null);
                }

                const nativeTds = Array.from(subTr.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`));
                for (let i = 1; i < nativeTds.length && i < nativeColNames.length; i++) {
                    const colName = nativeColNames[i];
                    if (variantEntry.byColName.has(colName)) {
                        nativeTds[i].innerHTML = variantEntry.byColName.get(colName);
                    }
                }

                if (activeFields.length > 0) {
                    updateZakkiCellsInRow(subTr, modelName, variantEntry.variantName, false, false, activeFields);
                }

                if (subBtnRef) {
                    subBtnRef.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (isBusy) return;
                        markManualExpanding(modelName);
                        removeAllActiveRows(table);
                        removeAllSubstituteRows(table);
                        if ((customSortCol !== null && customSortDir !== null) || (priorityEnabled && priorityModels.length > 0)) {
                            restoreOriginalDomOrder(table, true);
                        }
                        const realBtn = getExpandButton(parentTr);
                        if (realBtn) {
                            setTimeout(() => {
                                if (realBtn.getAttribute('aria-expanded') !== 'true') {
                                    bypassExpandCaptureOnce = true;
                                    try {
                                        realBtn.click();
                                    } finally {
                                        bypassExpandCaptureOnce = false;
                                    }
                                }
                            }, 0);
                        }
                    });
                }

                if (parentTr.style.display !== 'none') parentTr.style.display = 'none';
                if (parentTr.parentNode) parentTr.parentNode.insertBefore(subTr, parentTr);
            });
        }

        function applyCustomFilters(table) {
            const tbody = table && table.querySelector('tbody');
            if (!tbody) return;

            scanTableFilterMetadata(table);
            const knownLowerSet = new Set(Array.from(discoveredModels).map((m) => m.toLowerCase()));
            const colSig = getColumnSignature(table);
            const groups = buildRowGroups(tbody);

            let visibleDataRows = 0;
            let totalDataRows = 0;

            if (!filterEnabled) {
                for (const g of groups) {
                    removeSubstituteRow(g.parentTr);
                    if (g.parentTr.style.display !== '') g.parentTr.style.display = '';
                    if (g.childTrs.length > 0) {
                        for (const c of g.childTrs) {
                            totalDataRows++;
                            visibleDataRows++;
                            if (c.style.display !== '') c.style.display = '';
                        }
                    } else {
                        totalDataRows++;
                        visibleDataRows++;
                    }
                }
                filterCounts = { visible: visibleDataRows, total: totalDataRows };
                return;
            }

            for (const g of groups) {
                const parentInfo = getRowModelAndVariant(g.parentTr);
                const modelName = parentInfo.modelName;
                const creator = getRowCreator(g.parentTr, modelName);

                if (g.childTrs.length > 0) {
                    removeSubstituteRow(g.parentTr);
                    let anyChildVisible = false;
                    for (const c of g.childTrs) {
                        totalDataRows++;
                        const cInfo = getRowModelAndVariant(c, modelName);
                        const cats = getVariantCategories(cInfo.variantName, false);
                        const pass = evaluateRowFilter(creator, cats, modelName, knownLowerSet, cInfo.variantName);
                        const desiredDisplay = pass ? '' : 'none';
                        if (c.style.display !== desiredDisplay) c.style.display = desiredDisplay;
                        if (pass) {
                            anyChildVisible = true;
                            visibleDataRows++;
                        }
                    }
                    const parentDisplay = anyChildVisible ? '' : 'none';
                    if (g.parentTr.style.display !== parentDisplay) g.parentTr.style.display = parentDisplay;
                } else {
                    totalDataRows++;
                    const hasExpandBtn = Boolean(getExpandButton(g.parentTr));
                    if (!hasExpandBtn) {
                        removeSubstituteRow(g.parentTr);
                        const isStandalone =
                            !parentInfo.variantName || parentInfo.variantName === '__standalone__' || parentInfo.variantName === '__default__';
                        const cats = getVariantCategories(parentInfo.variantName, isStandalone);
                        const pass = evaluateRowFilter(creator, cats, modelName, knownLowerSet, parentInfo.variantName);
                        const desiredDisplay = pass ? '' : 'none';
                        if (g.parentTr.style.display !== desiredDisplay) g.parentTr.style.display = desiredDisplay;
                        if (pass) visibleDataRows++;
                    } else {
                        const origCats = getVariantCategories(parentInfo.variantName, false);
                        const origPass = evaluateRowFilter(creator, origCats, modelName, knownLowerSet, parentInfo.variantName);
                        if (origPass || manualExpandingModels.has(modelName)) {
                            removeSubstituteRow(g.parentTr);
                            if (g.parentTr.style.display !== '') g.parentTr.style.display = '';
                            visibleDataRows++;
                        } else {
                            const snap = variantSnapshotCache.get(modelName);
                            let matchVariant = null;
                            if (snap && (IS_EXPORTED_SNAPSHOT || snap.colSig === colSig)) {
                                matchVariant =
                                    snap.variants.find((v) => matchesHardNumericConstraints(modelName, v.variantName) && matchesSpecialCase(modelName, v.cats, v.variantName, knownLowerSet)) ||
                                    snap.variants.find((v) => evaluateRowFilter(creator, v.cats, modelName, knownLowerSet, v.variantName));
                            }
                            if (matchVariant) {
                                upsertSubstituteRow(table, g.parentTr, modelName, matchVariant);
                                visibleDataRows++;
                            } else {
                                removeSubstituteRow(g.parentTr);
                                if (g.parentTr.style.display !== 'none') g.parentTr.style.display = 'none';
                            }
                        }
                    }
                }
            }

            filterCounts = { visible: visibleDataRows, total: totalDataRows };
        }

        // ---------------------------------------------------------------------
        // XLSX Export (Respects Hide Native / Show Native & Hide zakki / Show zakki)
        // ---------------------------------------------------------------------

        function formatExportTimestamp(date = new Date()) {
            const pad = (n) => String(n).padStart(2, '0');
            const datePart = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
            const hh = pad(date.getHours());
            const mm = pad(date.getMinutes());
            const ss = pad(date.getSeconds());
            return { fileStamp: `${datePart}_${hh}-${mm}-${ss}`, displayStamp: `${datePart} ${hh}:${mm}:${ss}` };
        }

        function buildExcelCell(rawText) {
            const txt = cleanText(rawText);
            if (!txt || txt === '--') return { t: 's', v: txt || '--' };

            if (/^\$-?[\d,]+(\.\d+)?$/.test(txt)) {
                const numStr = txt.replace(/[$,]/g, '');
                const num = parseFloat(numStr);
                if (Number.isFinite(num)) {
                    const dec = (numStr.split('.')[1] || '').length;
                    return { t: 'n', v: num, z: dec > 0 ? `$#,##0.${'0'.repeat(dec)}` : '$#,##0' };
                }
            }
            if (/^-?[\d,]+(\.\d+)?%$/.test(txt)) {
                const numStr = txt.replace(/[,%]/g, '');
                const num = parseFloat(numStr);
                if (Number.isFinite(num)) {
                    const dec = (numStr.split('.')[1] || '').length;
                    return { t: 'n', v: num / 100, z: dec > 0 ? `0.${'0'.repeat(dec)}%` : '0%' };
                }
            }
            if (/^-?[\d,]+(\.\d+)?$/.test(txt)) {
                const numStr = txt.replace(/,/g, '');
                const num = parseFloat(numStr);
                if (Number.isFinite(num)) {
                    const dec = (numStr.split('.')[1] || '').length;
                    const intPart = txt.includes(',') ? '#,##0' : '0';
                    return { t: 'n', v: num, z: dec > 0 ? `${intPart}.${'0'.repeat(dec)}` : intPart };
                }
            }
            return { t: 's', v: txt };
        }

        function extractFurtherAnalysisUrls(td) {
            if (!td) return { modelUrl: '', providersUrl: '' };
            const baseOrigin = location.origin && location.origin !== 'null' ? location.origin : 'https://artificialanalysis.ai';
            let modelUrl = '';
            let providersUrl = '';
            for (const a of td.querySelectorAll('a[href]')) {
                const href = a.getAttribute('href') || '';
                const fullUrl = absolutizeUrl(href, baseOrigin);
                if (!/^https?:\/\//i.test(fullUrl)) continue;
                if (cleanText(a.textContent).toLowerCase().includes('provider') || fullUrl.includes('/providers')) {
                    providersUrl = fullUrl;
                } else {
                    modelUrl = fullUrl;
                }
            }
            return { modelUrl, providersUrl };
        }

        function buildUrlCell(url) {
            if (!url) return { t: 's', v: '' };
            return { t: 's', v: url, l: { Target: url, Tooltip: url } };
        }

        function buildCellForExport(td, rawCell = null, nativeColId = null) {
            if (!td) return buildExcelCell('');
            const zakkiCol = td.getAttribute(ATTRS.zakkiCol);
            const rawScore = td.getAttribute(ATTRS.sortVal);
            const num = rawScore !== null && rawScore !== '' ? Number(rawScore) : rawCell?.num;
            const display = buildExcelCell(td.textContent);
            if (zakkiCol === 'custom:release-date' || zakkiCol === 'custom:creator-country') return display;
            if (!Number.isFinite(num)) return display;
            let fmt = display.z || '0.########';
            if (PARAMETER_FIELDS.has(zakkiCol)) fmt = '#,##0.######" B"';
            else if (zakkiCol === 'custom:cai-per-cost') fmt = '0.0" / $"';
            else if (zakkiCol === 'custom:cost-per-time') fmt = Math.abs(num) < 0.1 ? '$#,##0.0000" / min"' : '$#,##0.00" / min"';
            else if (zakkiCol === 'custom:avg-tok-min' || zakkiCol === 'custom:total-tok-out' || zakkiCol === 'native:contextWindowTokens' || nativeColId === 'contextWindowTokens') fmt = '#,##0';
            else if (['timePerTask','intelligenceIndexTimePerTask','timeToFirstAnswerToken','timeToFirstToken'].includes(nativeColId || zakkiCol?.slice(7))) fmt = '0.00';
            else if (display.t === 's') return display;
            return { t: 'n', v: fmt.includes('%') ? num / 100 : num, z: fmt };
        }
        async function exportToXlsx({ allVariants = true } = {}) {
            if (typeof XLSX === 'undefined') {
                showToast('SheetJS (XLSX) is not loaded yet. Please refresh the page.', 'error');
                return;
            }
            const table = getTable();
            if (!table) return;

            let previousExpanded = null;
            isBusy = true;
            try {
                updateFloatingUI('Preparing XLSX...');
                if (activeSyncPromise) await activeSyncPromise;
                if (getTable() !== table) throw new Error('Leaderboard changed');
                previousExpanded = new Set(getExpandState(table).expanded.map((btn) => getRowModelAndVariant(btn.closest('tr')).modelName));
                const expandState = getExpandState(table);
                if (allVariants && expandState.collapsed.length > 0) {
                    updateFloatingUI('Expanding all rows...');
                    await setAllRowsExpanded(table, true, { skipSync: true });
                }

                await Promise.all([ensureDataHarvested(table), ensureCodingAgentsData()]);
                if (parameterDataNeeded()) await ensureParameterData();
                if (releaseDateDataNeeded()) await ensureReleaseDateData();
                if (creatorCountryDataNeeded()) await ensureCreatorCountryData();
                syncZakkiGroup(table);
                applyCustomFilters(table);
                renderFilterChipsBar(table);
                if (customSortCol && customSortDir) applyCustomSort(table);
                else if (IS_EXPORTED_SNAPSHOT && nativeSortOrigColIdx !== null && nativeSortDir !== null) applyNativeSort(table);
                else if (priorityModels.length > 0 || table.querySelector(`tbody tr[${ATTRS.priorityRow}]`)) restoreOriginalDomOrder(table);

                updateFloatingUI('Generating .xlsx...');

                const { metricRow } = getHeaderRows(table);
                const allThs = Array.from(metricRow.querySelectorAll('th'));

                // Determine visible column indices based on hideNative / showZakki state
                const includeColIdx = [];
                const headerNames = [];
                allThs.forEach((th, idx) => {
                    const isZakkiCol = th.hasAttribute(ATTRS.zakkiCol);
                    if (idx === 0) {
                        includeColIdx.push(idx);
                        headerNames.push(cleanText(th.textContent));
                    } else if (isZakkiCol && showZakki) {
                        includeColIdx.push(idx);
                        headerNames.push(cleanText(th.textContent));
                    } else if (!isZakkiCol && !hideNative) {
                        includeColIdx.push(idx);
                        headerNames.push(cleanText(th.textContent));
                    }
                });

                const excelHeaders = [];
                const colExportPlan = [];
                includeColIdx.forEach((domIdx, pos) => {
                    const th = allThs[domIdx];
                    const name = headerNames[pos];
                    const colAttr = th.getAttribute(ATTRS.zakkiCol);
                    const isActions = colAttr === 'native:actions' || (!colAttr && name.toLowerCase() === 'further analysis');
                    if (pos === 0) {
                        excelHeaders.push('Model', 'Variant', 'Creator');
                        colExportPlan.push({ domIdx, kind: 'model' });
                    } else if (isActions) {
                        excelHeaders.push('Model URL', 'Providers URL');
                        colExportPlan.push({ domIdx, kind: 'actions' });
                    } else {
                        excelHeaders.push(name);
                        colExportPlan.push({ domIdx, kind: 'metric', colId: colAttr ? null : (findColIdFromThFiber(th) || inferColIdFromHeaderName(name)) });
                    }
                });

                const tbody = table.querySelector('tbody');
                const trs = Array.from(tbody.querySelectorAll(`tr:not([${ATTRS.snapCollapsed}="1"]):not([${ATTRS.activeRow}])`));
                const sheetRows = [];
                let currentParent = null;

                for (const tr of trs) {
                    const isHidden = tr.style.display === 'none';
                    const tds = Array.from(tr.querySelectorAll('td'));
                    const childMode = isChildRow(tr);

                    if (!childMode) {
                        const info = getRowModelAndVariant(tr);
                        const creator = getRowCreator(tr, info.modelName);
                        if (isExpandedParentRow(tr)) {
                            currentParent = { modelName: info.modelName, creator, tds };
                            continue;
                        }
                        currentParent = null;
                        if (isHidden) continue;

                        const selectedVariant = tr.getAttribute(ATTRS.subVariant) || info.variantName;
                        const variantText =
                            selectedVariant && selectedVariant !== '__standalone__' && selectedVariant !== '__default__'
                                ? selectedVariant
                                : '';
                        const rowCells = [];
                        for (const p of colExportPlan) {
                            if (p.kind === 'model') {
                                rowCells.push({ t: 's', v: info.modelName }, { t: 's', v: variantText }, { t: 's', v: creator });
                            } else if (p.kind === 'actions') {
                                const urls = extractFurtherAnalysisUrls(tds[p.domIdx]);
                                rowCells.push(buildUrlCell(urls.modelUrl), buildUrlCell(urls.providersUrl));
                            } else {
                                rowCells.push(buildCellForExport(tds[p.domIdx], p.colId ? rowDataCache.get(`${info.modelName}|||${selectedVariant}`)?.nativeCells?.get(p.colId) : null, p.colId));
                            }
                        }
                        sheetRows.push(rowCells);
                    } else {
                        if (isHidden) continue;
                        const info = getRowModelAndVariant(tr, currentParent ? currentParent.modelName : '');
                        const parentTds = currentParent ? currentParent.tds : [];
                        const modelName = currentParent ? currentParent.modelName : '';
                        const creator = currentParent ? currentParent.creator : '';
                        const childLen = tds.length;

                        const rowCells = [];
                        for (const p of colExportPlan) {
                            const sourceTd =
                                p.domIdx < childLen && !tds[p.domIdx].hasAttribute('data-aa-child-pad')
                                    ? tds[p.domIdx]
                                    : parentTds[p.domIdx];
                            if (p.kind === 'model') {
                                rowCells.push({ t: 's', v: modelName }, { t: 's', v: info.variantName }, { t: 's', v: creator });
                            } else if (p.kind === 'actions') {
                                const urls = extractFurtherAnalysisUrls(sourceTd);
                                rowCells.push(buildUrlCell(urls.modelUrl), buildUrlCell(urls.providersUrl));
                            } else {
                                rowCells.push(buildCellForExport(sourceTd, p.colId ? rowDataCache.get(`${modelName}|||${info.variantName}`)?.nativeCells?.get(p.colId) : null, p.colId));
                            }
                        }
                        sheetRows.push(rowCells);
                    }
                }

                const aoa = [excelHeaders.map((h) => ({ t: 's', v: h })), ...sheetRows];
                const ws = XLSX.utils.aoa_to_sheet(aoa);
                ws['!autofilter'] = {
                    ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: sheetRows.length, c: excelHeaders.length - 1 } }),
                };
                ws['!cols'] = excelHeaders.map((h, colIdx) => {
                    if (colIdx === 0) return { wch: 32 };
                    if (h === 'Variant') return { wch: 24 };
                    if (h === 'Creator') return { wch: 18 };
                    if (h === 'Model URL' || h === 'Providers URL') return { wch: 48 };
                    let maxLen = h.length;
                    for (let r = 0; r < Math.min(sheetRows.length, 50); r++) {
                        const c = sheetRows[r][colIdx];
                        if (c && c.v !== undefined) maxLen = Math.max(maxLen, String(c.v).length + 2);
                    }
                    return { wch: Math.min(Math.max(maxLen, 12), 34) };
                });

                const indexVersion = detectIntelligenceIndexVersion();
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'Models Leaderboard');
                const activeFilterSummary = getActiveFilterSummaryLines();
                const metaAoa = [
                    [{ t: 's', v: 'Property' }, { t: 's', v: 'Value' }],
                    [{ t: 's', v: 'Artificial Analysis Intelligence Index Version' }, { t: 's', v: indexVersion }],
                    [{ t: 's', v: 'Coding Agent Index Version' }, { t: 's', v: 'v2.1' }],
                    [{ t: 's', v: 'Export Mode' }, { t: 's', v: allVariants ? 'All matching variants' : 'Current view' }],
                    [{ t: 's', v: 'Model Status Filter' }, { t: 's', v: isShowingAllModelStatuses() ? 'All (?status=all)' : 'Current' }],
                    [{ t: 's', v: 'Exported Rows' }, { t: 'n', v: sheetRows.length }],
                    [{ t: 's', v: 'Exported At' }, { t: 's', v: new Date().toISOString() }],
                    [{ t: 's', v: 'Source URL' }, { t: 's', v: typeof location !== 'undefined' ? location.href : '' }],
                    [{ t: 's', v: 'Active Filters' }, { t: 's', v: activeFilterSummary.length ? activeFilterSummary.join(' | ') : 'None' }],
                ];
                const metaWs = XLSX.utils.aoa_to_sheet(metaAoa);
                metaWs['!cols'] = [{ wch: 44 }, { wch: 64 }];
                XLSX.utils.book_append_sheet(wb, metaWs, 'Export Info');
                const { fileStamp } = formatExportTimestamp();
                XLSX.writeFile(wb, `artificialanalysis-models-${fileStamp}.xlsx`);
                showToast(`Exported XLSX (${sheetRows.length} rows • Intelligence Index ${indexVersion}).`, 'success');
            } catch (err) {
                console.error('[AA Helper] XLSX export failed:', err);
                showToast(`Failed to export XLSX: ${err?.message || err}`, 'error');
            } finally {
                try {
                    if (allVariants && previousExpanded && table.isConnected) await restoreExpandedModels(table, previousExpanded);
                } catch (err) {
                    console.warn('[AA Helper] Could not restore expanded rows:', err);
                } finally {
                    isBusy = false;
                    await fullSync();
                    updateFloatingUI();
                }
            }
        }

        // ---------------------------------------------------------------------
        // Export Interactive Web Snapshot (.html)
        // ---------------------------------------------------------------------

        function insertElByOrigColIdx(parentEl, el, selector, origColIdx) {
            const siblings = Array.from(parentEl.querySelectorAll(`${selector}[${ATTRS.origColIdx}]`));
            const nextSib = siblings.find((s) => parseInt(s.getAttribute(ATTRS.origColIdx) || '0', 10) > origColIdx) || null;
            parentEl.insertBefore(el, nextSib);
        }

        function setSnapshotRowExpanded(table, parentTr, expand, skipSync = false) {
            if (!table || !parentTr) return;
            const btn = getExpandButton(parentTr);
            const entry = snapshotRowChildrenMap.get(parentTr);
            if (!btn || !entry) return;

            const isCurrentlyExpanded = btn.getAttribute('aria-expanded') === 'true';
            if (isCurrentlyExpanded === expand) return;

            const info = getRowModelAndVariant(parentTr);
            const snapMeta = cfg.collapsedParentsMap && cfg.collapsedParentsMap[info.modelName];
            btn.setAttribute('aria-expanded', expand ? 'true' : 'false');

            const origTds = [...parentTr.querySelectorAll(`td[${ATTRS.origColIdx}]`), ...(snapshotDetachedTds.get(parentTr)?.values() || [])].sort((a,b) => Number(a.getAttribute(ATTRS.origColIdx)) - Number(b.getAttribute(ATTRS.origColIdx)));
            if (!expand) {
                origTds.slice(1).forEach((td) => {
                    const oIdx = parseInt(td.getAttribute(ATTRS.origColIdx) || '-1', 10);
                    if (snapMeta && snapMeta.tdHtmls && snapMeta.tdHtmls[oIdx - 1] !== undefined) {
                        td.innerHTML = snapMeta.tdHtmls[oIdx - 1];
                    }
                    td.removeAttribute('rowspan');
                });
                if (snapMeta && snapMeta.collapsedBtnHtml) btn.innerHTML = snapMeta.collapsedBtnHtml;
                entry.forEach((cTr) => {
                    cTr.setAttribute(ATTRS.snapCollapsed, '1');
                    cTr.style.display = 'none';
                });
            } else {
                const spanSize = 1 + entry.length;
                origTds.slice(1).forEach((td) => {
                    const oIdx = parseInt(td.getAttribute(ATTRS.origColIdx) || '-1', 10);
                    const gInfo = snapshotColGroups.find((g) => oIdx >= g.startCol && oIdx < g.endCol);
                    const isTrailing = gInfo && !gInfo.hasToggle;
                    if (isTrailing) td.setAttribute('rowspan', String(spanSize));
                    else {
                        td.innerHTML = '';
                        td.removeAttribute('rowspan');
                    }
                });
                if (snapMeta && snapMeta.expandedBtnHtml) btn.innerHTML = snapMeta.expandedBtnHtml;
                entry.forEach((cTr) => {
                    cTr.removeAttribute(ATTRS.snapCollapsed);
                    cTr.style.display = '';
                });
            }

            if (!skipSync) fullSync();
        }

        function toggleSnapshotColGroup(table, gIdx) {
            const grp = snapshotColGroups.find((g) => g.gIdx === gIdx);
            if (!grp || !grp.hasToggle) return;
            const { metricRow } = getHeaderRows(table);
            const tbody = table.querySelector('tbody');
            if (!metricRow || !tbody) return;

            removeAllActiveRows(table);
            removeAllSubstituteRows(table);
            removeZakkiGroup(table);

            grp.expanded = !grp.expanded;
            const allBodyRows = Array.from(tbody.querySelectorAll(`tr:not([${ATTRS.subRow}]):not([${ATTRS.activeRow}])`));

            for (let origColIdx = grp.startCol; origColIdx < grp.endCol; origColIdx++) {
                if (grp.keepIndices.has(origColIdx)) continue;
                if (grp.expanded) {
                    const th = snapshotDetachedThs.get(origColIdx);
                    if (th) {
                        insertElByOrigColIdx(metricRow, th, 'th', origColIdx);
                        snapshotDetachedThs.delete(origColIdx);
                    }
                    for (const tr of allBodyRows) {
                        const detachedMap = snapshotDetachedTds.get(tr);
                        if (detachedMap && detachedMap.has(origColIdx)) {
                            insertElByOrigColIdx(tr, detachedMap.get(origColIdx), 'td', origColIdx);
                            detachedMap.delete(origColIdx);
                        }
                    }
                } else {
                    const th = metricRow.querySelector(`th[${ATTRS.origColIdx}="${origColIdx}"]`);
                    if (th) {
                        snapshotDetachedThs.set(origColIdx, th);
                        th.remove();
                    }
                    for (const tr of allBodyRows) {
                        const td = tr.querySelector(`td[${ATTRS.origColIdx}="${origColIdx}"]`);
                        if (td) {
                            if (!snapshotDetachedTds.has(tr)) snapshotDetachedTds.set(tr, new Map());
                            snapshotDetachedTds.get(tr).set(origColIdx, td);
                            td.remove();
                        }
                    }
                }
            }

            const visibleInGroup = grp.expanded ? grp.endCol - grp.startCol : grp.keepIndices.size;
            grp.superTh.setAttribute('colspan', String(Math.max(1, visibleInGroup)));
            const btn = grp.superTh.querySelector('button');
            if (btn) {
                const html = grp.expanded ? grp.expandedButtonHtml : grp.collapsedButtonHtml;
                if (html) btn.innerHTML = html;
            }

            if (!grp.expanded && nativeSortOrigColIdx !== null) {
                if (!metricRow.querySelector(`th[${ATTRS.origColIdx}="${nativeSortOrigColIdx}"]`)) {
                    nativeSortOrigColIdx = null;
                    nativeSortDir = null;
                    restoreOriginalDomOrder(table);
                }
            }

            fullSync();
        }

        function updateAllNativeSortButtons(table) {
            const { metricRow } = getHeaderRows(table);
            if (!metricRow) return;
            metricRow.querySelectorAll(`th:not([${ATTRS.zakkiCol}])`).forEach((th) => {
                const origIdx = parseInt(th.getAttribute(ATTRS.origColIdx) || '-1', 10);
                const btn = th.querySelector('button');
                if (!btn) return;
                const dir = origIdx === nativeSortOrigColIdx ? nativeSortDir : null;
                const svgs = btn.querySelectorAll('svg');
                const arrowSvg =
                    Array.from(svgs).find((s) => /arrow-(up|down)/i.test(s.getAttribute('class') || '')) || svgs[svgs.length - 1];
                if (arrowSvg) {
                    const tpl = document.createElement('template');
                    tpl.innerHTML = createSortIconSvg(dir);
                    arrowSvg.replaceWith(tpl.content.firstElementChild);
                }
            });
        }

        function cycleNativeSort(table, origColIdx) {
            customSortCol = null;
            customSortDir = null;
            updateAllZakkiSortButtons(table);

            const defaultFirstDir = origColIdx === 0 ? 'asc' : 'desc';
            const secondDir = defaultFirstDir === 'desc' ? 'asc' : 'desc';

            if (nativeSortOrigColIdx !== origColIdx) {
                if (nativeSortOrigColIdx === null) stampOriginalOrder(table);
                nativeSortOrigColIdx = origColIdx;
                nativeSortDir = defaultFirstDir;
            } else if (nativeSortDir === defaultFirstDir) {
                nativeSortDir = secondDir;
            } else {
                nativeSortOrigColIdx = null;
                nativeSortDir = null;
            }

            applyNativeSort(table);
            updateAllNativeSortButtons(table);
        }

        function applyNativeSort(table) {
            if (!table) return;
            if (nativeSortOrigColIdx === null || !nativeSortDir) {
                restoreOriginalDomOrder(table);
                return;
            }
            const tbody = table.querySelector('tbody');
            if (!tbody) return;

            const colIdx = nativeSortOrigColIdx;
            const isTextCol = colIdx === 0;
            const dir = nativeSortDir;
            const groups = buildRowGroups(tbody);

            const readCellSortVal = (tr, fallbackParentTr) => {
                if (isTextCol) {
                    const info = getRowModelAndVariant(fallbackParentTr || tr);
                    return info.modelName ? info.modelName.toLowerCase() : null;
                }
                const td =
                    tr.querySelector(`td[${ATTRS.origColIdx}="${colIdx}"]`) ||
                    (fallbackParentTr && fallbackParentTr.querySelector(`td[${ATTRS.origColIdx}="${colIdx}"]`));
                const txt = cleanText(td ? td.textContent : '');
                const header = table.querySelector(`thead th[${ATTRS.origColIdx}="${colIdx}"]`);
                const colId = header && inferColIdFromHeaderName(cleanText(header.textContent));
                const num = parseGenericSortNum(txt, colId);
                return num !== null ? num : txt && txt !== '--' ? txt.toLowerCase() : null;
            };

            groups.forEach((g) => {
                if (g.childTrs.length > 0) {
                    g.childTrs.sort((a, b) => compareSortVals(readCellSortVal(a, g.parentTr), readCellSortVal(b, g.parentTr), dir));
                    const vals = g.childTrs.filter((c) => c.style.display !== 'none').map((c) => readCellSortVal(c, g.parentTr)).filter((v) => v !== null);
                    if (vals.length === 0) g.sortVal = null;
                    else if (vals.every((v) => typeof v === 'number')) g.sortVal = dir === 'desc' ? Math.max(...vals) : Math.min(...vals);
                    else g.sortVal = vals[0];
                } else {
                    g.sortVal = readCellSortVal(g.subTr || g.parentTr, null);
                }
            });

            const prioMap = getPriorityIndexMap();
            applyPriorityMarkersToGroups(groups, prioMap);
            groups.sort((a, b) => {
                const pDiff = comparePriorityRanks(getGroupPriorityRank(a, prioMap), getGroupPriorityRank(b, prioMap));
                if (pDiff !== 0) return pDiff;
                const diff = compareSortVals(a.sortVal, b.sortVal, dir);
                return diff !== 0 ? diff : a.origIdx - b.origIdx;
            });

            runWithoutObserving(() => {
                const frag = document.createDocumentFragment();
                for (const g of groups) {
                    if (g.subTr) frag.appendChild(g.subTr);
                    frag.appendChild(g.parentTr);
                    if (g.childTrs.length > 0) g.childTrs.forEach((c) => frag.appendChild(c));
                    else if (snapshotRowChildrenMap.has(g.parentTr)) snapshotRowChildrenMap.get(g.parentTr).forEach((c) => frag.appendChild(c));
                }
                tbody.appendChild(frag);
            });
        }

        function initSnapshotModel(table) {
            if (!IS_EXPORTED_SNAPSHOT || snapshotInitialized || !table) return;
            snapshotInitialized = true;

            const { superRow, metricRow } = getHeaderRows(table);
            const tbody = table.querySelector('tbody');
            if (!superRow || !metricRow || !tbody) return;

            harvestFromVisibleDom(table);
            harvestVariantSnapshotsFromVisibleDom(table);

            let currentParent = null;
            for (const tr of Array.from(tbody.querySelectorAll('tr'))) {
                if (!isChildRow(tr)) {
                    currentParent = tr;
                    if (getExpandButton(tr)) snapshotRowChildrenMap.set(tr, []);
                } else if (currentParent && snapshotRowChildrenMap.has(currentParent)) {
                    snapshotRowChildrenMap.get(currentParent).push(tr);
                }
            }

            Array.from(metricRow.querySelectorAll('th')).forEach((th, idx) => th.setAttribute(ATTRS.origColIdx, String(idx)));
            for (const tr of Array.from(tbody.querySelectorAll('tr'))) {
                Array.from(tr.querySelectorAll('td')).forEach((td, idx) => td.setAttribute(ATTRS.origColIdx, String(idx)));
            }

            const superThs = Array.from(superRow.querySelectorAll('th'));
            const metaList = Array.isArray(cfg.superGroupsMeta) ? cfg.superGroupsMeta : [];
            let cursor = 0;
            superThs.forEach((superTh, gIdx) => {
                const meta = metaList[gIdx];
                const span = meta ? meta.expandedCount : parseInt(superTh.getAttribute('colspan') || '1', 10);
                snapshotColGroups.push({
                    gIdx,
                    superTh,
                    hasToggle: Boolean(meta && meta.hasToggle),
                    expanded: true,
                    startCol: cursor,
                    endCol: cursor + span,
                    keepIndices: new Set(meta && Array.isArray(meta.keepIndices) ? meta.keepIndices : [cursor]),
                    collapsedButtonHtml: meta ? meta.collapsedButtonHtml : '',
                    expandedButtonHtml: meta ? meta.expandedButtonHtml : '',
                });
                cursor += span;
            });

            // Restore initial collapsed native groups cleanly
            for (let gIdx = 0; gIdx < snapshotColGroups.length; gIdx++) {
                const meta = metaList[gIdx];
                if (meta && meta.hasToggle && !meta.initiallyExpanded) {
                    const grp = snapshotColGroups[gIdx];
                    grp.expanded = false;
                    const allBodyRows = Array.from(tbody.querySelectorAll(`tr:not([${ATTRS.subRow}]):not([${ATTRS.activeRow}])`));
                    for (let cIdx = grp.startCol; cIdx < grp.endCol; cIdx++) {
                        if (grp.keepIndices.has(cIdx)) continue;
                        const th = metricRow.querySelector(`th[${ATTRS.origColIdx}="${cIdx}"]`);
                        if (th) {
                            snapshotDetachedThs.set(cIdx, th);
                            th.remove();
                        }
                        for (const tr of allBodyRows) {
                            const td = tr.querySelector(`td[${ATTRS.origColIdx}="${cIdx}"]`);
                            if (td) {
                                if (!snapshotDetachedTds.has(tr)) snapshotDetachedTds.set(tr, new Map());
                                snapshotDetachedTds.get(tr).set(cIdx, td);
                                td.remove();
                            }
                        }
                    }
                    grp.superTh.setAttribute('colspan', String(Math.max(1, grp.keepIndices.size)));
                    const btn = grp.superTh.querySelector('button');
                    if (btn && grp.collapsedButtonHtml) btn.innerHTML = grp.collapsedButtonHtml;
                }
            }

            stampOriginalOrder(table);
            const expandedSet = new Set(Array.isArray(cfg.initialExpandedModels) ? cfg.initialExpandedModels : []);
            for (const parentTr of snapshotRowChildrenMap.keys()) {
                const info = getRowModelAndVariant(parentTr);
                if (!expandedSet.has(info.modelName)) {
                    setSnapshotRowExpanded(table, parentTr, false, true);
                }
            }
        }

        function absolutizeUrl(raw, originBase = location.origin, attribute = 'href') {
            if (!raw) return '';
            const trimmed = raw.trim();
            if (!trimmed) return '';
            if (attribute === 'href' && trimmed.startsWith('#')) return trimmed;
            if (attribute === 'src' && /^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i.test(trimmed)) return trimmed;
            const safeBase = originBase && originBase !== 'null' ? originBase : 'https://artificialanalysis.ai';
            try {
                const url = new URL(trimmed, safeBase);
                return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
            } catch {
                return '';
            }
        }
        const COPIED_HTML_TAGS = new Set('table thead tbody tfoot tr th td colgroup col caption div span p br b strong i em small sub sup s del ins mark abbr time a img button ul ol li dl dt dd label input svg g path circle ellipse rect line polyline polygon title desc defs lineargradient radialgradient stop clippath mask use symbol'.split(' '));
        const COPIED_HTML_ATTRS = new Set('id class style title role tabindex colspan rowspan scope headers align valign width height type disabled checked value placeholder alt href src srcset target rel loading decoding datetime viewbox d fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset fill-rule clip-rule fill-opacity stroke-opacity opacity transform x y x1 x2 y1 y2 cx cy r rx ry points preserveaspectratio xmlns xmlns:xlink xlink:href offset stop-color stop-opacity gradientunits gradienttransform clip-path mask'.split(' '));
        const BLOCKED_COPIED_TAGS = new Set('script style iframe frame object embed base meta link template form foreignobject animate animatemotion animatetransform set audio video source track portal'.split(' '));

        function absolutizeElementTreeUrls(root) {
            if (!root) return;
            const elements = [...(root.nodeType === 1 ? [root] : []), ...root.querySelectorAll('*')];
            for (const el of elements) {
                // Descendants of a removed element must not be processed/reinserted.
                if (el !== root && !root.contains(el)) continue;
                const tag = el.localName.toLowerCase();
                if (BLOCKED_COPIED_TAGS.has(tag)) {
                    el.remove();
                    continue;
                }
                if (!COPIED_HTML_TAGS.has(tag)) {
                    // Preserve text of unknown layout elements, not their behavior.
                    el.replaceWith(document.createTextNode(el.textContent || ''));
                    continue;
                }
                for (const attr of Array.from(el.attributes)) {
                    const name = attr.name.toLowerCase();
                    if (!COPIED_HTML_ATTRS.has(name) && !name.startsWith('aria-') && !name.startsWith('data-')) {
                        el.removeAttribute(attr.name);
                    } else if (['href', 'xlink:href', 'src'].includes(name)) {
                        // SVG use references must be local; do not load external SVG.
                        const fixed = tag === 'use'
                            ? (attr.value.trim().startsWith('#') ? attr.value.trim() : '')
                            : absolutizeUrl(attr.value, location.origin, name === 'src' ? 'src' : 'href');
                        if (fixed) el.setAttribute(attr.name, fixed);
                        else el.removeAttribute(attr.name);
                    } else if (name === 'srcset') {
                        if (tag !== 'img' || /data:/i.test(attr.value)) { el.removeAttribute(attr.name); continue; }
                        const fixed = attr.value.split(',').map((part) => {
                            const [raw, ...descriptor] = part.trim().split(/\s+/);
                            const url = absolutizeUrl(raw, location.origin, 'src');
                            return url ? [url, ...descriptor].join(' ') : '';
                        }).filter(Boolean).join(', ');
                        if (fixed) el.setAttribute(attr.name, fixed);
                        else el.removeAttribute(attr.name);
                    } else if (name === 'style' && /url\s*\(|@import|expression\s*\(|\\/i.test(attr.value)) {
                        // Keep ordinary inline formatting, not resource-loading CSS.
                        el.removeAttribute(attr.name);
                    }
                }
                if (tag === 'a' && el.getAttribute('target') === '_blank') el.setAttribute('rel', 'noopener noreferrer');
                if (tag === 'input') {
                    // Captured controls must not submit forms or carry sensitive values.
                    el.removeAttribute('value');
                    el.setAttribute('type', ['checkbox', 'radio'].includes(el.getAttribute('type')) ? el.getAttribute('type') : 'text');
                    el.setAttribute('disabled', '');
                }
            }
        }
        function sanitizeCopiedHtml(raw) {
            if (!raw) return '';
            if (sanitizedHtmlCache.has(raw)) return sanitizedHtmlCache.get(raw);
            const sanitized = absolutizeHtmlFragment(raw);
            if (sanitizedHtmlCache.size >= 2048) sanitizedHtmlCache.delete(sanitizedHtmlCache.keys().next().value);
            sanitizedHtmlCache.set(raw, sanitized);
            return sanitized;
        }

        function absolutizeHtmlFragment(html) {
            if (!html) return '';
            const tpl = document.createElement('template');
            tpl.innerHTML = html;
            absolutizeElementTreeUrls(tpl.content);
            return tpl.innerHTML;
        }

        function collectPageStylesHtml({ offline = false } = {}) {
            const styleBlocks = [];
            const linkTags = [];

            for (const sheet of Array.from(document.styleSheets || [])) {
                try {
                    const rules = sheet.cssRules;
                    if (rules && rules.length > 0) {
                        styleBlocks.push(Array.from(rules).map((r) => r.cssText).join('\n'));
                        continue;
                    }
                } catch {
                    // CORS stylesheet
                }
                if (sheet.href) {
                    linkTags.push(`<link rel="stylesheet" href="${escapeHtml(absolutizeUrl(sheet.href))}">`);
                }
            }

            if (styleBlocks.length === 0) {
                document.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
                    const href = l.getAttribute('href');
                    if (href) linkTags.push(`<link rel="stylesheet" href="${escapeHtml(absolutizeUrl(href))}">`);
                });
                document.querySelectorAll('style').forEach((s) => {
                    if (s.id !== 'aa-helper-v2-styles' && s.textContent) styleBlocks.push(s.textContent);
                });
            }

            const customExportCss = `
                body { margin: 0; padding: 0 16px 76px 16px; background: #ffffff; color: #0f172a; }
                .aa-export-banner {
                    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
                    gap: 8px; padding: 10px 14px; margin: 12px 0; border-radius: 10px;
                    background: #eef2ff; color: #1e1b4b; border: 1px solid #c7d2fe;
                    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 12.5px;
                }
                .aa-export-banner a { color: #4338ca; text-decoration: underline; font-weight: 600; }
                .aa-export-table-wrap { overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 10px; background: #ffffff; }
                ${offline ? '.aa-export-table-wrap table { border-collapse: collapse; font-family: system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; font-size:12px; color:#0f172a; } .aa-export-table-wrap th,.aa-export-table-wrap td { padding:6px; border-bottom:1px solid #d1d5db; } .aa-export-table-wrap button { cursor:pointer; }' : ''}
            `;

            return [
                ...(offline ? [] : linkTags),
                `<style id="aa-exported-styles">\n${styleBlocks.join('\n').replace(/<\/style/gi, '<\\/style')}\n${customExportCss}\n</style>`,
            ].join('\n');
        }

        function serializeRowDataForSnapshot(allowedModels = null) {
            const out = Object.create(null);
            for (const [k, entry] of rowDataCache.entries()) {
                if (allowedModels && !allowedModels.has(k.slice(0, k.lastIndexOf('|||')))) continue;
                const nativeObj = Object.create(null);
                if (entry.nativeCells) {
                    for (const [cid, cell] of entry.nativeCells.entries()) {
                        nativeObj[cid] = {
                            text: cell.text,
                            html: absolutizeHtmlFragment(cell.html),
                            num: cell.num,
                            isActions: Boolean(cell.isActions),
                        };
                    }
                }
                out[k] = {
                    fc: entry.fc,
                    tb: entry.tb,
                    tb41: entry.tb41,
                    cost: entry.cost,
                    time: entry.time,
                    avgTokS: entry.avgTokS,
                    hasIntel: Boolean(entry.hasIntel),
                    nativeCells: nativeObj,
                };
            }
            return out;
        }

        async function getOfflineSheetJsScriptTag() {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15000);
            try {
                const response = await fetch('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', { signal: controller.signal, credentials: 'omit' });
                if (!response.ok) throw new Error('SheetJS download failed: HTTP ' + response.status);
                const bytes = new Uint8Array(await response.arrayBuffer());
                if (bytes.length < 10000 || bytes.length > 5000000) throw new Error('Unexpected SheetJS package size');
                let binary = '';
                for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
                return '<script src="data:application/javascript;base64,' + btoa(binary) + '">' + '<' + '/script>';
            } finally { clearTimeout(timeout); }
        }

        async function exportToWebHtml({ includeConfig = true, includeAllModels = true, offline = false } = {}) {
            const table = getTable();
            if (!table) return;

            const prevShowZakki = showZakki;
            const prevHideNative = hideNative;
            const prevCompactHeaders = compactHeaders;
            const prevCustomSortCol = customSortCol;
            const prevCustomSortDir = customSortDir;
            let origExpandedModels = getExpandState(table).expanded
                .map((b) => {
                    const tr = b.closest('tr');
                    return tr ? getRowModelAndVariant(tr).modelName : '';
                })
                .filter(Boolean);

            const superGroupsMeta = [];
            let allowedModels = null;
            let captureStarted = false;
            let originalGroupSpans = [];
            isBusy = true;
            let previousSyncing = false;

            try {
                updateFloatingUI('Preparing Web...');
                if (activeSyncPromise) await activeSyncPromise;
                if (getTable() !== table) throw new Error('Leaderboard changed');
                origExpandedModels = getExpandState(table).expanded.map((btn) => getRowModelAndVariant(btn.closest('tr')).modelName).filter(Boolean);
                previousSyncing = isSyncing;
                isSyncing = true;
                if (!includeAllModels) {
                    allowedModels = new Set(getFilteredVisibleModelNames(table));
                    if (!allowedModels.size) throw new Error('No matching models to export');
                }
                const sheetJsTag = offline ? await getOfflineSheetJsScriptTag() : '<script async src="https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js">' + '<' + '/script>';
                captureStarted = true;
                await Promise.all([ensureDataHarvested(table), ensureCodingAgentsData()]);
                if (parameterDataNeeded()) await ensureParameterData();
                if (releaseDateDataNeeded()) await ensureReleaseDateData();
                if (creatorCountryDataNeeded()) await ensureCreatorCountryData();

                removeAllActiveRows(table);
                removeAllSubstituteRows(table);
                restoreOriginalDomOrder(table, true);
                removeZakkiGroup(table);
                await waitFrames(1);

                // 1. Ensure all super-groups are expanded for complete snapshot capture
                const { superRow, metricRow } = getHeaderRows(table);
                if (superRow && metricRow) {
                    originalGroupSpans = Array.from(superRow.querySelectorAll('th')).map((th) => ({ span: th.colSpan, hasToggle: !!th.querySelector('button') }));
                    const superCount = superRow.querySelectorAll('th').length;
                    for (let gIdx = 0; gIdx < superCount; gIdx++) {
                        const currentSuperThs = Array.from(superRow.querySelectorAll('th'));
                        const sth = currentSuperThs[gIdx];
                        if (!sth) continue;
                        const label = cleanText(sth.textContent);
                        const btn = sth.querySelector('button');

                        if (!btn) {
                            const span = parseInt(sth.getAttribute('colspan') || '1', 10);
                            superGroupsMeta.push({
                                gIdx,
                                label,
                                hasToggle: false,
                                initiallyExpanded: true,
                                expandedCount: span,
                                collapsedCols: [],
                                expandedCols: [],
                                collapsedButtonHtml: '',
                                expandedButtonHtml: '',
                            });
                            continue;
                        }

                        let startCol = 0;
                        for (let k = 0; k < gIdx; k++) startCol += parseInt(currentSuperThs[k].getAttribute('colspan') || '1', 10);

                        const beforeHeaders = getNativeMetricHeaders(table).map((th) => cleanText(th.textContent));
                        const beforeSpan = parseInt(sth.getAttribute('colspan') || '1', 10);
                        const beforeSlice = beforeHeaders.slice(startCol, startCol + beforeSpan);
                        const beforeBtnHtml = absolutizeHtmlFragment(btn.innerHTML);

                        btn.click();
                        if (!await waitForCondition(() => getNativeMetricHeaders(table).length !== beforeHeaders.length, 15000, 50)) throw new Error('Timed out expanding/collapsing native column group: ' + label);
                        await waitFrames(1);

                        const afterSuperTh = superRow.querySelectorAll('th')[gIdx];
                        const afterBtn = afterSuperTh && afterSuperTh.querySelector('button');
                        const afterHeaders = getNativeMetricHeaders(table).map((th) => cleanText(th.textContent));
                        const afterSpan = afterSuperTh ? parseInt(afterSuperTh.getAttribute('colspan') || '1', 10) : beforeSpan;
                        const afterSlice = afterHeaders.slice(startCol, startCol + afterSpan);
                        const afterBtnHtml = afterBtn ? absolutizeHtmlFragment(afterBtn.innerHTML) : beforeBtnHtml;

                        if (afterHeaders.length > beforeHeaders.length) {
                            superGroupsMeta.push({
                                gIdx,
                                label,
                                hasToggle: true,
                                initiallyExpanded: false,
                                expandedCount: afterSpan,
                                collapsedCols: beforeSlice,
                                expandedCols: afterSlice,
                                collapsedButtonHtml: beforeBtnHtml,
                                expandedButtonHtml: afterBtnHtml,
                            });
                        } else if (afterHeaders.length < beforeHeaders.length) {
                            const restoreBtn = afterSuperTh && afterSuperTh.querySelector('button');
                            if (restoreBtn) {
                                restoreBtn.click();
                                if (!await waitForCondition(() => getNativeMetricHeaders(table).length === beforeHeaders.length, 15000, 50)) throw new Error('Timed out restoring native column group: ' + label);
                                await waitFrames(1);
                            }
                            superGroupsMeta.push({
                                gIdx,
                                label,
                                hasToggle: true,
                                initiallyExpanded: true,
                                expandedCount: beforeSpan,
                                collapsedCols: afterSlice,
                                expandedCols: beforeSlice,
                                collapsedButtonHtml: afterBtnHtml,
                                expandedButtonHtml: beforeBtnHtml,
                            });
                        } else {
                            superGroupsMeta.push({
                                gIdx,
                                label,
                                hasToggle: false,
                                initiallyExpanded: true,
                                expandedCount: beforeSpan,
                                collapsedCols: beforeSlice,
                                expandedCols: beforeSlice,
                                collapsedButtonHtml: beforeBtnHtml,
                                expandedButtonHtml: beforeBtnHtml,
                            });
                        }
                    }
                }

                const finalNativeHeaders = getNativeMetricHeaders(table).map((th) => cleanText(th.textContent));
                let colCursor = 0;
                for (const gMeta of superGroupsMeta) {
                    const startCol = colCursor;
                    const endCol = startCol + gMeta.expandedCount;
                    colCursor = endCol;
                    if (!gMeta.hasToggle) {
                        gMeta.keepIndices = [];
                        for (let c = startCol; c < endCol; c++) gMeta.keepIndices.push(c);
                        continue;
                    }
                    const keepSet = new Set();
                    for (const colTitle of gMeta.collapsedCols) {
                        for (let c = startCol; c < endCol; c++) {
                            if (!keepSet.has(c) && finalNativeHeaders[c] === colTitle) {
                                keepSet.add(c);
                                break;
                            }
                        }
                    }
                    if (keepSet.size === 0 && startCol < endCol) keepSet.add(startCol);
                    gMeta.keepIndices = Array.from(keepSet);
                }

                // 2. Collapse expanded rows to snapshot collapsed defaults
                updateFloatingUI('Snapshotting rows...');
                const initiallyExpandedBtns = getExpandState(table).expanded;
                if (initiallyExpandedBtns.length > 0) {
                    const CHUNK = 45;
                    for (let i = 0; i < initiallyExpandedBtns.length; i += CHUNK) {
                        initiallyExpandedBtns.slice(i, i + CHUNK).forEach((b) => b.click());
                        await waitFrames(1);
                    }
                    if (!await waitForCondition(
                        () => initiallyExpandedBtns.every((b) => b.getAttribute('aria-expanded') === 'false'),
                        4000,
                        25
                    )) throw new Error('Timed out collapsing model rows for snapshot');
                    await waitFrames(2);
                }

                const collapsedParentsMap = Object.create(null);
                const allCollapsedBtns = getExpandState(table).collapsed;
                for (const btn of allCollapsedBtns) {
                    const tr = btn.closest('tr');
                    if (!tr) continue;
                    const info = getRowModelAndVariant(tr);
                    if (!info.modelName) continue;
                    const tds = Array.from(tr.querySelectorAll('td'));
                    collapsedParentsMap[info.modelName] = {
                        variantName: info.variantName,
                        collapsedBtnHtml: absolutizeHtmlFragment(btn.innerHTML),
                        expandedBtnHtml: '',
                        tdHtmls: tds.slice(1).map((td) => absolutizeHtmlFragment(td.innerHTML)),
                    };
                }

                // 3. Expand all collapsed rows for full DOM capture
                if (allCollapsedBtns.length > 0) {
                    const CHUNK = 45;
                    for (let i = 0; i < allCollapsedBtns.length; i += CHUNK) {
                        allCollapsedBtns.slice(i, i + CHUNK).forEach((b) => b.click());
                        updateFloatingUI(`Capturing ${Math.min(i + CHUNK, allCollapsedBtns.length)}/${allCollapsedBtns.length}...`);
                        await waitFrames(1);
                    }
                    if (!await waitForCondition(
                        () =>
                            allCollapsedBtns.every((b) => {
                                if (b.getAttribute('aria-expanded') !== 'true') return false;
                                const tr = b.closest('tr');
                                return Boolean(tr && tr.nextElementSibling && isChildRow(tr.nextElementSibling));
                            }),
                        4000,
                        25
                    )) throw new Error('Timed out expanding model rows for snapshot');
                    await waitFrames(2);
                }

                for (const btn of getExpandButtons(table)) {
                    const tr = btn.closest('tr');
                    if (!tr) continue;
                    const info = getRowModelAndVariant(tr);
                    if (info.modelName && collapsedParentsMap[info.modelName]) {
                        collapsedParentsMap[info.modelName].expandedBtnHtml = absolutizeHtmlFragment(btn.innerHTML);
                    }
                }

                harvestFromVisibleDom(table);

                // 4. Clone table cleanly
                updateFloatingUI('Building HTML...');
                const tableClone = table.cloneNode(true);
                delete tableClone.dataset.aaHelperAttached;
                const fullColCount = finalNativeHeaders.length;
                tableClone.querySelectorAll(`tbody tr[${ATTRS.activeRow}]`).forEach((tr) => tr.remove());
                tableClone.querySelectorAll(`[${ATTRS.rowActions}]`).forEach((el) => el.remove());
                tableClone.querySelectorAll('tr').forEach((tr) => {
                    tr.style.display = '';
                    tr.removeAttribute(ATTRS.origIdx);
                    tr.removeAttribute(ATTRS.subRow);
                    tr.removeAttribute(ATTRS.activeRow);
                    tr.removeAttribute(ATTRS.activeModel);
                    tr.removeAttribute(ATTRS.activeVariant);
                    tr.classList.remove('animate-in', 'fade-in-0');
                });
                const cloneTbody = tableClone.querySelector('tbody');
                if (cloneTbody) {
                    if (allowedModels) {
                        for (const group of buildRowGroups(cloneTbody)) {
                            if (!allowedModels.has(getRowModelAndVariant(group.parentTr).modelName)) {
                                group.parentTr.remove();
                                group.childTrs.forEach((tr) => tr.remove());
                            }
                        }
                        for (const name of Object.keys(collapsedParentsMap)) if (!allowedModels.has(name)) delete collapsedParentsMap[name];
                    }
                    Array.from(cloneTbody.querySelectorAll('tr')).forEach((tr) => {
                        if (isChildRow(tr)) {
                            const existing = tr.querySelectorAll('td').length;
                            for (let c = existing; c < fullColCount; c++) {
                                const padTd = document.createElement('td');
                                padTd.className = 'align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] p-1.5 md:p-2';
                                padTd.setAttribute('data-aa-child-pad', '1');
                                tr.appendChild(padTd);
                            }
                        }
                    });
                }
                absolutizeElementTreeUrls(tableClone);
                if (offline) tableClone.querySelectorAll('img').forEach((img) => { img.removeAttribute('srcset'); if (!/^data:image\//i.test(img.getAttribute('src') || '')) img.removeAttribute('src'); });

                // 5. Build standalone HTML document
                const now = new Date();
                const { fileStamp, displayStamp } = formatExportTimestamp(now);
                const indexVersion = detectIntelligenceIndexVersion();
                const exportConfig = {
                    isExportedSnapshot: true,
                    snapshotId: String(Date.now()),
                    initialIndexVersion: indexVersion,
                    superGroupsMeta,
                    collapsedParentsMap,
                    initialExpandedModels: includeConfig ? origExpandedModels.filter((name) => !allowedModels || allowedModels.has(name)) : [],
                    initialShowZakki: includeConfig ? prevShowZakki : true,
                    initialHideNative: includeConfig ? prevHideNative : false,
                    initialCompactHeaders: includeConfig ? prevCompactHeaders : false,
                    initialViewExtras: includeConfig ? normalizeViewExtras(viewExtras) : {},
                    initialZakkiFields: includeConfig ? {
                        order: [...zakkiFieldsConfig.order],
                        enabled: [...zakkiFieldsConfig.enabled],
                    } : createDefaultZakkiFieldsConfig(),
                    initialNativeCatalog: getAllAvailableNativeFields().map((f) => ({
                        colId: f.colId,
                        aliasId: f.aliasId,
                        group: f.group || 'Other',
                        nativeOrder: f.nativeOrder,
                        label: f.label,
                        minWidth: f.minWidth,
                    })),
                    initialRowData: serializeRowDataForSnapshot(allowedModels),
                    initialCodingAgentIndexScores: serializeAgentScoreStore(codingAgentIndexStore, allowedModels),
                    initialSweAtlasScores: serializeAgentScoreStore(sweAtlasScoreStore, allowedModels),
                    initialRewardHackingScores: serializeAgentScoreStore(rewardHackingStore, allowedModels),
                    initialSafetyRefusalScores: serializeAgentScoreStore(safetyRefusalStore, allowedModels),
                    initialModelParameters: serializeModelParameters(allowedModels),
                    initialReleaseDates: serializeReleaseDates(allowedModels),
                    initialCreatorCountries: serializeCreatorCountries(allowedModels),
                    initialModelSlugs: serializeModelSlugs(allowedModels),
                    initialFilterState: includeConfig ? normalizeFilterState(filterState) : createDefaultFilterState(),
                    initialPresets: includeConfig ? loadPresets() : {},
                    initialActivePreset: includeConfig ? activePresetName : '',
                    initialPriorityModels: includeConfig ? [...priorityModels].filter((name) => !allowedModels || allowedModels.has(name)) : [],
                    initialActiveModels: includeConfig ? activeModels.filter((it) => !allowedModels || allowedModels.has(it.model)).map((it) => ({ ...it })) : [],
                    initialFilterEnabled: includeConfig ? filterEnabled : true,
                    initialPriorityEnabled: includeConfig ? priorityEnabled : true,
                    initialActiveEnabled: includeConfig ? activeEnabled : true,
                    initialAnalysisPrefs: includeConfig ? analysisPrefs : normalizeAnalysisPrefs(null),
                    initialCustomSort: includeConfig ? getCustomSortFields() : [],
                    initialAgentStatus: codingAgentsStatus,
                    initialAgentLastSuccessAt: codingAgentsLastSuccessAt,
                };

                const sourceUrl = location.origin + location.pathname + (includeConfig ? location.search : '');
                const snapshotPolicy = offline
                    ? "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"
                    : "default-src 'none'; script-src 'unsafe-inline' https://cdn.sheetjs.com; style-src 'unsafe-inline' https: http:; img-src https: http: data:; font-src https: http: data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
                const offlinePolicy = `<meta http-equiv="Content-Security-Policy" content="${snapshotPolicy}">`;
                const safeRuntimeFn = runLeaderboardHelper.toString().replace(/<\/script/gi, '<\\/script');
                const safeConfigJson = JSON.stringify(exportConfig).replace(/</g, '\\u003c');
                const lightHtmlClass = (document.documentElement.className || '').split(/\s+/).filter((c) => c && c !== 'dark').join(' ');
                const lightBodyClass = (document.body.className || '').split(/\s+/).filter((c) => c && c !== 'dark').join(' ');
                const fullHtml = `<!DOCTYPE html>
<html class="${escapeHtml(lightHtmlClass)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${offlinePolicy}
<title>Artificial Analysis Models Leaderboard Snapshot (${displayStamp})</title>
${collectPageStylesHtml({ offline })}
${sheetJsTag}
</head>
<body class="${escapeHtml(lightBodyClass)}">
<div class="aa-export-banner">
    <div>
        <strong>Artificial Analysis — Interactive Model Leaderboard Snapshot</strong>
        <span style="display:inline-block;margin-left:8px;padding:1px 7px;border-radius:999px;background:#eef2ff;color:#3730a3;font-weight:600;font-size:12px;">Intelligence Index ${escapeHtml(indexVersion)}</span>
        <span style="opacity:0.8;margin-left:8px;">Exported: ${escapeHtml(now.toLocaleString())}</span>
    </div>
    <div>
        Source: <a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(sourceUrl)}</a>
        &nbsp;•&nbsp; Helper controls: bottom-right
    </div>
</div>
<div class="aa-export-table-wrap">
${tableClone.outerHTML}
</div>
<script>
(function () {
    'use strict';
    ${safeRuntimeFn}
    var EXPORT_CONFIG = ${safeConfigJson};
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { runLeaderboardHelper(EXPORT_CONFIG); });
    } else {
        runLeaderboardHelper(EXPORT_CONFIG);
    }
})();
${'<'}/script>
</body>
</html>`;

                const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `artificialanalysis-leaderboard-${offline ? 'offline-' : ''}${fileStamp}.html`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 10000);
            } catch (err) {
                console.error('[AA Helper v2] exportToWebHtml error:', err);
                showToast(`Failed to export HTML: ${err && err.message ? err.message : err}`, 'error');
            } finally {
                try {
                    if (captureStarted && table.isConnected) await restoreExpandedModels(table, new Set(origExpandedModels));
                    if (captureStarted && table.isConnected && originalGroupSpans.length) {
                        const { superRow } = getHeaderRows(table);
                        for (let i = 0; superRow && i < originalGroupSpans.length; i++) {
                            const initial = originalGroupSpans[i];
                            const header = superRow.querySelectorAll('th')[i];
                            const button = header?.querySelector('button');
                            if (!initial.hasToggle || !button || header.colSpan === initial.span) continue;
                            button.click();
                            if (!await waitForCondition(() => superRow.querySelectorAll('th')[i]?.colSpan === initial.span, 5000, 50)) console.warn('[AA Helper] Native column group restore timed out', i);
                        }
                    }
                } catch (restoreErr) {
                    console.error('[AA Helper v2] restore after web export error:', restoreErr);
                }

                if (tableObserver) tableObserver.takeRecords();
                isSyncing = previousSyncing;
                isBusy = false;
                customSortCol = prevCustomSortCol;
                customSortDir = prevCustomSortDir;
                await fullSync();
                updateFloatingUI();
            }
        }

        // ---------------------------------------------------------------------
        // Panels: 1) "zakki" Fields Manager (List + Drag/Drop + Category Select All)
        //         2) Custom Filters & Presets
        // ---------------------------------------------------------------------

        const DRAWER_TABS = [
            { id: 'filters', label: 'Filters', title: 'Filters & Views' },
            { id: 'fields', label: 'Fields', title: 'Zakki Fields' },
            { id: 'priority', label: 'Priority', title: 'Active & Priority Models' },
            { id: 'analysis', label: 'Analysis', title: 'Model Analysis' },
            { id: 'config', label: 'Config', title: 'Config & Updates' },
        ];
        const EXTRA_PANEL_TITLES = {
            'snapshot-export': 'Interactive HTML Export',
        };

        let lastPanelScrollAt = 0;
        let isPointerDownInPanel = false;
        let lastRenderedPanelKey = '';

        function getActivePanelRenderKey() {
            if (!activePanel) return '';
            try {
                if (activePanel === 'fields') {
                    return JSON.stringify([
                        'fields',
                        zakkiFieldsConfig.order,
                        zakkiFieldsConfig.enabled,
                        compactHeaders,
                        analysisPrefs.oneWordHeaders,
                        analysisPrefs.importantFields,
                        analysisPrefs.modelWidth,
                        nativeFieldCatalog.size,
                        nativeFieldGroupFilter,
                        nativeFieldSearchTerm,
                        lastMovedZakkiFieldId,
                    ]);
                }
                if (activePanel === 'priority') {
                    return JSON.stringify([
                        'priority',
                        activeModels,
                        activeEnabled,
                        analysisPrefs.stickyActiveRows,
                        priorityModels,
                        priorityEnabled,
                        filterCounts.visible,
                        filterCounts.total,
                        discoveredModels.size,
                        variantSnapshotCache.size,
                        activeSearchTerm,
                        activePickerFilter,
                        prioritySearchTerm,
                    ]);
                }
                if (activePanel === 'filters') {
                    return JSON.stringify([
                        'filters',
                        filterState,
                        filterEnabled,
                        activePresetName,
                        filterCounts.visible,
                        filterCounts.total,
                        discoveredCreators.size,
                        discoveredVariants.size,
                        discoveredModels.size,
                        Boolean(parameterPromise),
                        creatorSearchTerm,
                        variantCreatorSearchTerm,
                        manualSearchTerm,
                        manualSelectedOnly,
                    ]);
                }
                if (activePanel === 'config') {
                    return JSON.stringify([
                        'config',
                        showZakki,
                        hideNative,
                        compactHeaders,
                        zakkiFieldsConfig.enabled.length,
                        activeModels.length,
                        activeEnabled,
                        priorityModels.length,
                        priorityEnabled,
                        filterEnabled,
                        githubSyncBusy,
                        githubSyncConfig.lastSyncAt,
                        githubSyncConfig.mode,
                        remoteScriptCheck?.remoteVersion || '',
                        Boolean(pendingSyncConflict),
                        configPanelStatus?.text || '',
                    ]);
                }
                if (activePanel === 'analysis') {
                    return JSON.stringify([
                        'analysis',
                        analysisSubTab,
                        analysisPrefs,
                        filterCounts.visible,
                        filterCounts.total,
                        Array.from(comparisonKeys),
                        rowDataCache.size,
                        parameterStore.size,
                        codingAgentsStatus,
                        chartSelectedKey,
                        selectedHistorySnapshotId,
                    ]);
                }
            } catch {
                // fallback to always render
            }
            return `${activePanel}:${Date.now()}`;
        }

        function snapshotScrollableElements(container) {
            if (!container || typeof container.querySelectorAll !== 'function') return [];
            const snaps = [];
            const sel = '.aa-panel-scroll, .zk-dnd-list, .zk-check-grid, .aa-native-field-list, .aa-active-picker-list, .aa-an-compare-list, .aa-fp-creator-list, .aa-fp-variant-creator-list, .aa-fp-manual-list, .aa-prio-filtered-list';
            const nodes = Array.from(container.querySelectorAll(sel));
            nodes.forEach((el, idx) => {
                if (el.scrollTop > 0 || el.scrollLeft > 0) {
                    snaps.push({
                        id: el.id || '',
                        idx,
                        scrollTop: el.scrollTop,
                        scrollLeft: el.scrollLeft,
                    });
                }
            });
            return snaps;
        }

        function restoreScrollableElements(container, snaps) {
            if (!container || !snaps || snaps.length === 0 || typeof container.querySelectorAll !== 'function') return;
            const sel = '.aa-panel-scroll, .zk-dnd-list, .zk-check-grid, .aa-native-field-list, .aa-active-picker-list, .aa-an-compare-list, .aa-fp-creator-list, .aa-fp-variant-creator-list, .aa-fp-manual-list, .aa-prio-filtered-list';
            const nodes = Array.from(container.querySelectorAll(sel));
            for (const s of snaps) {
                let target = null;
                if (s.id) {
                    const escId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(s.id) : s.id;
                    target = container.querySelector(`#${escId}`);
                }
                if (!target && nodes[s.idx]) target = nodes[s.idx];
                if (target) {
                    if (s.scrollTop > 0) target.scrollTop = s.scrollTop;
                    if (s.scrollLeft > 0) target.scrollLeft = s.scrollLeft;
                }
            }
        }

        function withPreservedFocus(container, fn) {
            if (!container) {
                fn();
                return;
            }
            const scrollSnaps = snapshotScrollableElements(container);
            const active = document.activeElement;
            let state = null;
            if (active && container.contains(active)) {
                let selStart = null;
                let selEnd = null;
                try {
                    if (typeof active.selectionStart === 'number') {
                        selStart = active.selectionStart;
                        selEnd = active.selectionEnd;
                    }
                } catch {
                    // ignore non-selectable input types
                }
                const aaClass = Array.from(active.classList || []).find((c) => c.startsWith('aa-')) || '';
                state = {
                    id: active.id || '',
                    tag: active.tagName || '',
                    aaClass,
                    value: typeof active.value === 'string' ? active.value : null,
                    name: active.getAttribute ? active.getAttribute('name') : null,
                    dataIdx: active.getAttribute ? active.getAttribute('data-idx') : null,
                    dataFieldId: active.getAttribute ? active.getAttribute('data-field-id') : null,
                    dataModel: active.getAttribute ? active.getAttribute('data-model') : null,
                    dataGroup: active.getAttribute ? active.getAttribute('data-group') : null,
                    selStart,
                    selEnd,
                };
            }
            fn();
            restoreScrollableElements(container, scrollSnaps);
            if (state) {
                let target = null;
                if (state.id) {
                    const escId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(state.id) : state.id;
                    target = container.querySelector(`#${escId}`);
                }
                if (!target && state.name && state.value !== null) {
                    target = Array.from(container.querySelectorAll(`input[name="${state.name}"]`)).find((el) => el.value === state.value) || null;
                }
                if (!target && state.aaClass) {
                    const candidates = Array.from(container.querySelectorAll(`.${state.aaClass}`));
                    target = candidates.find((el) => {
                        if (state.dataFieldId !== null) return el.getAttribute('data-field-id') === state.dataFieldId;
                        if (state.dataModel !== null) return el.getAttribute('data-model') === state.dataModel;
                        if (state.dataIdx !== null && el.getAttribute('data-idx') !== state.dataIdx) return false;
                        if (state.dataGroup !== null && el.getAttribute('data-group') !== state.dataGroup) return false;
                        if (state.value !== null && typeof el.value === 'string' && el.value !== state.value) return false;
                        return true;
                    }) || null;
                }
                if (target && typeof target.focus === 'function') {
                    try {
                        target.focus({ preventScroll: true });
                        if (state.selStart !== null && typeof target.setSelectionRange === 'function') {
                            target.setSelectionRange(state.selStart, state.selEnd);
                        }
                    } catch {
                        // ignore focus/selection errors on incompatible inputs
                    }
                }
                // Re-apply scroll offsets after focus in case the browser scrolled on focus
                restoreScrollableElements(container, scrollSnaps);
            }
        }

        function closeExportMenu({ restoreFocus = false } = {}) {
            exportMenuOpen = false;
            const menu = document.getElementById('aa-helper-export-menu');
            const btn = document.getElementById('aa-helper-export-menu-btn');
            if (menu) menu.classList.remove('is-open');
            if (btn) {
                btn.setAttribute('aria-expanded', 'false');
                btn.classList.remove('is-active');
                if (restoreFocus) btn.focus({ preventScroll: true });
            }
        }

        function positionExportMenu() {
            const menu = document.getElementById('aa-helper-export-menu');
            const btn = document.getElementById('aa-helper-export-menu-btn');
            if (!menu || !btn) return;
            const rect = btn.getBoundingClientRect();
            const menuW = Math.max(menu.offsetWidth || 230, 230);
            const menuH = menu.offsetHeight || 160;
            const rightEdge = Math.min(window.innerWidth - 8, Math.max(menuW + 8, rect.right));
            const left = Math.max(8, rightEdge - menuW);
            const bottom = Math.max(8, window.innerHeight - rect.top + 8);
            menu.style.left = `${Math.round(left)}px`;
            if (window.innerHeight - bottom - menuH >= 8) {
                menu.style.bottom = `${Math.round(bottom)}px`;
                menu.style.top = 'auto';
            } else {
                menu.style.top = `${Math.max(8, Math.round(rect.bottom + 8))}px`;
                menu.style.bottom = 'auto';
            }
        }

        function closeSyncMenu({ restoreFocus = false } = {}) {
            syncMenuOpen = false;
            const menu = document.getElementById('aa-helper-sync-menu');
            const btn = document.getElementById('aa-helper-sync-menu-btn');
            if (menu) menu.classList.remove('is-open');
            if (btn) {
                btn.setAttribute('aria-expanded', 'false');
                btn.classList.remove('is-active');
                if (restoreFocus) btn.focus({ preventScroll: true });
            }
        }

        function positionSyncMenu() {
            const menu = document.getElementById('aa-helper-sync-menu');
            const btn = document.getElementById('aa-helper-sync-menu-btn');
            if (!menu || !btn) return;
            const rect = btn.getBoundingClientRect();
            const menuW = Math.max(menu.offsetWidth || 240, 240);
            const menuH = menu.offsetHeight || 200;
            const rightEdge = Math.min(window.innerWidth - 8, Math.max(menuW + 8, rect.right));
            const left = Math.max(8, rightEdge - menuW);
            const bottom = Math.max(8, window.innerHeight - rect.top + 8);
            menu.style.left = `${Math.round(left)}px`;
            if (window.innerHeight - bottom - menuH >= 8) {
                menu.style.bottom = `${Math.round(bottom)}px`;
                menu.style.top = 'auto';
            } else {
                menu.style.top = `${Math.max(8, Math.round(rect.bottom + 8))}px`;
                menu.style.bottom = 'auto';
            }
        }

        function closeViewMenu({ restoreFocus = false } = {}) {
            viewMenuOpen = false;
            const menu = document.getElementById('aa-helper-view-menu');
            const btn = document.getElementById('aa-helper-view-menu-btn');
            if (menu) menu.classList.remove('is-open');
            if (btn) {
                btn.setAttribute('aria-expanded', 'false');
                btn.classList.remove('is-active');
                if (restoreFocus) btn.focus({ preventScroll: true });
            }
        }

        function positionViewMenu() {
            const menu = document.getElementById('aa-helper-view-menu');
            const btn = document.getElementById('aa-helper-view-menu-btn');
            if (!menu || !btn) return;
            const rect = btn.getBoundingClientRect();
            const menuW = Math.max(menu.offsetWidth || 256, 256);
            const menuH = menu.offsetHeight || 280;
            const rightEdge = Math.min(window.innerWidth - 8, Math.max(menuW + 8, rect.right));
            const left = Math.max(8, rightEdge - menuW);
            const bottom = Math.max(8, window.innerHeight - rect.top + 8);
            menu.style.left = `${Math.round(left)}px`;
            if (window.innerHeight - bottom - menuH >= 8) {
                menu.style.bottom = `${Math.round(bottom)}px`;
                menu.style.top = 'auto';
            } else {
                menu.style.top = `${Math.max(8, Math.round(rect.bottom + 8))}px`;
                menu.style.bottom = 'auto';
            }
        }

        function openPanel(name, opener = null, { toggle = true, focusTab = true } = {}) {
            closeViewMenu();
            closeExportMenu();
            closeSyncMenu();
            if (toggle && activePanel === name) {
                closePanel();
                return;
            }
            if (!activePanel) {
                lastPanelOpener = opener || document.activeElement || null;
            }
            activePanel = name;
            if (name === 'fields') {
                const table = getTable();
                if (table) harvestFromReactTable(table, { populateSnapshots: false });
            } else if (name === 'priority') {
                const table = getTable();
                if (table) harvestFromReactTable(table, { populateSnapshots: true });
            } else if (name === 'filters') {
                const table = getTable();
                if (table) scanTableFilterMetadata(table);
                requestParameterData(!parameterDataNeeded());
            } else if (name === 'analysis') {
                requestCodingAgentsData();
                if (parameterDataNeeded()) requestParameterData();
                if (releaseDateDataNeeded()) requestReleaseDateData();
                if (creatorCountryDataNeeded()) requestCreatorCountryData();
            } else if (name === 'config') {
                configPanelStatus = null;
            }
            renderActivePanel();
            updateFloatingUI();
            if (focusTab) {
                const panel = document.getElementById('aa-helper-panel');
                const activeTab = panel?.querySelector(`.zk-tab[data-aa-tab="${name}"]`);
                if (activeTab && typeof activeTab.focus === 'function') {
                    activeTab.focus({ preventScroll: true });
                }
            }
        }

        function closePanel({ restoreFocus = true } = {}) {
            configPanelStatus = null;
            activePanel = null;
            renderActivePanel();
            updateFloatingUI();
            if (restoreFocus && lastPanelOpener && lastPanelOpener.isConnected && typeof lastPanelOpener.focus === 'function') {
                lastPanelOpener.focus({ preventScroll: true });
            }
            lastPanelOpener = null;
        }

        function getOrCreatePanelElement() {
            let panel = document.getElementById('aa-helper-panel');
            if (panel) return panel;

            panel = document.createElement('aside');
            panel.id = 'aa-helper-panel';
            panel.className = 'zk-drawer';
            panel.setAttribute('role', 'dialog');
            panel.setAttribute('aria-modal', 'false');
            panel.setAttribute('aria-labelledby', 'aa-helper-drawer-title');
            panel.setAttribute('aria-hidden', 'true');

            const tabsHtml = DRAWER_TABS.map(
                (t) => `<button type="button" class="zk-tab" role="tab" data-aa-tab="${t.id}" aria-selected="false" aria-controls="aa-helper-panel-content" tabindex="-1">${escapeHtml(t.label)}</button>`
            ).join('');

            panel.innerHTML = `
                <div class="zk-drawer__top">
                    <div class="zk-drawer__title-wrap">
                        <span class="zk-brand">Zakki</span>
                        <h2 id="aa-helper-drawer-title" class="zk-drawer__title">Helper</h2>
                    </div>
                    <button type="button" id="aa-helper-drawer-close" class="zk-btn zk-btn--ghost zk-btn--icon" aria-label="Close panel" title="Close (Esc)">✕</button>
                </div>
                <nav class="zk-tabs" role="tablist" aria-label="Helper sections">
                    ${tabsHtml}
                </nav>
                <div id="aa-helper-panel-content" class="zk-drawer__content" role="tabpanel"></div>
            `;

            panel.querySelector('#aa-helper-drawer-close').addEventListener('click', () => {
                closePanel();
            });

            const tabButtons = Array.from(panel.querySelectorAll('.zk-tab'));
            tabButtons.forEach((btn, idx) => {
                btn.addEventListener('click', () => {
                    if (isBusy) return;
                    openPanel(btn.dataset.aaTab, null, { toggle: false, focusTab: true });
                });
                btn.addEventListener('keydown', (e) => {
                    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
                    e.preventDefault();
                    let nextIdx = idx;
                    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabButtons.length;
                    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
                    else if (e.key === 'Home') nextIdx = 0;
                    else if (e.key === 'End') nextIdx = tabButtons.length - 1;
                    const nextTab = tabButtons[nextIdx];
                    if (nextTab && !isBusy) {
                        openPanel(nextTab.dataset.aaTab, null, { toggle: false, focusTab: true });
                    }
                });
            });

            panel.addEventListener('scroll', () => {
                lastPanelScrollAt = Date.now();
            }, { capture: true, passive: true });
            panel.addEventListener('pointerdown', () => {
                isPointerDownInPanel = true;
            }, { capture: true, passive: true });
            const clearPanelPointer = () => { isPointerDownInPanel = false; };
            panel.addEventListener('pointerup', clearPanelPointer, { capture: true, passive: true });
            panel.addEventListener('pointercancel', clearPanelPointer, { capture: true, passive: true });
            panel.addEventListener('mouseleave', clearPanelPointer, { passive: true });

            document.body.appendChild(panel);
            return panel;
        }

        let draggedZakkiFieldId = null;
        let lastMovedZakkiFieldId = '';
        let lastMovedZakkiTimer = null;

        function autoScrollDndList(listEl, clientY) {
            if (!listEl) return;
            const rect = listEl.getBoundingClientRect();
            const edge = 36;
            if (clientY < rect.top + edge) {
                listEl.scrollTop -= Math.max(4, Math.round((rect.top + edge - clientY) / 3));
            } else if (clientY > rect.bottom - edge) {
                listEl.scrollTop += Math.max(4, Math.round((clientY - (rect.bottom - edge)) / 3));
            }
        }

        function moveZakkiFieldOrder(sourceId, targetId, insertBefore) {
            if (!sourceId || !targetId || sourceId === targetId) return;
            const nextOrder = zakkiFieldsConfig.order.filter((id) => id !== sourceId);
            let idx = nextOrder.indexOf(targetId);
            if (idx === -1) return;
            if (!insertBefore) idx += 1;
            nextOrder.splice(idx, 0, sourceId);
            zakkiFieldsConfig.order = nextOrder;
            lastMovedZakkiFieldId = sourceId;
            if (lastMovedZakkiTimer) clearTimeout(lastMovedZakkiTimer);
            lastMovedZakkiTimer = setTimeout(() => {
                lastMovedZakkiFieldId = '';
                const el = document.querySelector(`#aa-zf-order-list .aa-zakki-dnd-item.is-just-moved`);
                if (el) el.classList.remove('is-just-moved');
            }, 900);
            saveZakkiFieldsConfig();
            if (activePanel === 'fields') {
                const content = document.getElementById('aa-helper-panel-content');
                if (content) {
                    withPreservedFocus(content, () => renderFieldsManagerPanel(content));
                    lastRenderedPanelKey = getActivePanelRenderKey();
                }
            }
            fullSync();
        }

        function renderFieldsManagerPanel(panel) {
            const prevBody = panel.querySelector('.aa-panel-scroll');
            const prevBodyTop = prevBody ? prevBody.scrollTop : 0;
            const prevOrderList = panel.querySelector('#aa-zf-order-list');
            const prevOrderTop = prevOrderList ? prevOrderList.scrollTop : 0;
            const prevNativeList = panel.querySelector('.aa-native-field-list');
            const prevNativeTop = prevNativeList ? prevNativeList.scrollTop : 0;

            const enabledSet = new Set(zakkiFieldsConfig.enabled);
            const activeFields = getActiveZakkiFields();
            const allNative = getAllAvailableNativeFields();
            const availableGroups = ['All', ...Array.from(new Set(allNative.map((f) => f.group || 'Other')))];
            if (!availableGroups.includes(nativeFieldGroupFilter)) nativeFieldGroupFilter = 'All';
            const filteredNative = allNative.filter((f) => {
                if (nativeFieldGroupFilter !== 'All' && (f.group || 'Other') !== nativeFieldGroupFilter) return false;
                if (nativeFieldSearchTerm && !f.label.toLowerCase().includes(nativeFieldSearchTerm.toLowerCase())) return false;
                return true;
            });
            const iiV51Ids = getIntelligenceIndexV51FieldIds();

            const customEnabledCount = CUSTOM_FIELDS.filter((f) => enabledSet.has(f.id)).length;
            const nativeEnabledCount = allNative.filter((f) => enabledSet.has(f.id)).length;

            const nativeGroups = [];
            const groupMap = new Map();
            for (const f of filteredNative) {
                const gName = f.group || 'Other';
                if (!groupMap.has(gName)) {
                    const bucket = { name: gName, fields: [] };
                    groupMap.set(gName, bucket);
                    nativeGroups.push(bucket);
                }
                groupMap.get(gName).fields.push(f);
            }

            panel.innerHTML = `
                <div class="zk-panel-head">
                    <div class="zk-panel-head__meta">
                        <span class="zk-badge zk-badge--accent">${activeFields.length} active</span>
                        <span class="zk-hint">Drag or use arrows to reorder columns</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <label class="zk-check" style="padding:2px 6px;white-space:nowrap;" title="Use short 1-word-per-line headers and tighter column widths"><input type="checkbox" id="aa-zf-compact" ${compactHeaders ? 'checked' : ''} />Compact headers</label>
                        <button type="button" id="aa-zf-reset" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost">Reset default</button>
                    </div>
                </div>

                <div class="aa-panel-scroll">
                    <div class="zk-card zk-card--accent">
                        <div class="zk-card__head">
                            <span class="zk-card__title">Column order (left → right)</span>
                            <span class="zk-hint">${activeFields.length} cols · ★ = highlight · 1W = 1 word/line</span>
                        </div>
                        <div class="zk-row" style="gap:6px;margin-bottom:6px;align-items:center;">
                            <span class="zk-field__label" style="white-space:nowrap;">Model width</span>
                            <input type="number" min="20" max="200" step="1" id="aa-zf-model-width" class="zk-input" style="width:74px;" placeholder="auto" value="${analysisPrefs.modelWidth || ''}">
                            <span class="zk-hint">px</span>
                            <button type="button" id="aa-zf-model-width-apply" class="zk-btn zk-btn--sm zk-btn--primary">Apply</button>
                            <button type="button" id="aa-zf-model-width-reset" class="zk-btn zk-btn--sm zk-btn--ghost">Reset</button>
                        </div>
                        <div id="aa-zf-order-list" class="zk-dnd-list">
                            ${
                                activeFields.length === 0
                                    ? '<div class="zk-empty">No columns selected. Check fields below to add them to the Zakki column group.</div>'
                                    : activeFields
                                          .map(
                                              (f, idx) => {
                                                  const isImp = isFieldImportant(f.id);
                                                  const isMoved = lastMovedZakkiFieldId === f.id;
                                                  return `
                                        <div class="zk-dnd-item aa-zakki-dnd-item${isMoved ? ' is-just-moved' : ''}" draggable="true" data-field-id="${escapeHtml(f.id)}">
                                            <div class="zk-dnd-item__main">
                                                <span class="zk-dnd-item__handle" aria-hidden="true" title="Drag to reorder">⋮⋮</span>
                                                <span class="zk-badge ${f.kind === 'custom' ? 'zk-badge--success' : 'zk-badge--accent'}" title="${f.kind === 'custom' ? 'Custom metric' : 'Native field'}">#${idx + 1}</span>
                                                <span class="zk-dnd-item__name" title="${escapeHtml(f.subLabel ? `${f.label} (${f.subLabel})` : f.label)}">${escapeHtml(
                                                    f.subLabel ? `${f.label} (${f.subLabel})` : f.label
                                                )}</span>
                                            </div>
                                            <div class="zk-dnd-item__actions">
                                                <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-zf-important ${isImp ? 'is-active' : ''}" data-field-id="${escapeHtml(
                                                    f.id
                                                )}" aria-pressed="${isImp ? 'true' : 'false'}" title="${isImp ? 'Remove important highlight' : 'Highlight column data as important (without changing order)'}">★</button>
                                                <button type="button" class="zk-btn zk-btn--sm aa-zf-oneword ${isFieldOneWordHeader(f.id) ? 'is-active' : ''}" data-field-id="${escapeHtml(
                                                    f.id
                                                )}" aria-pressed="${isFieldOneWordHeader(f.id) ? 'true' : 'false'}" title="Toggle 1 word per line for ${escapeHtml(f.label)} header (overrides global Compact)">1W</button>
                                                <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-zf-top" data-field-id="${escapeHtml(
                                                    f.id
                                                )}" aria-label="Move ${escapeHtml(f.label)} to first" title="Move to #1 (leftmost)" ${
                                                    idx === 0 ? 'disabled' : ''
                                                }>⤒</button>
                                                <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-zf-up" data-field-id="${escapeHtml(
                                                    f.id
                                                )}" data-idx="${idx}" aria-label="Move ${escapeHtml(f.label)} left" title="Move up / left" ${
                                                    idx === 0 ? 'disabled' : ''
                                                }>↑</button>
                                                <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-zf-down" data-field-id="${escapeHtml(
                                                    f.id
                                                )}" data-idx="${idx}" aria-label="Move ${escapeHtml(f.label)} right" title="Move down / right" ${
                                                    idx === activeFields.length - 1 ? 'disabled' : ''
                                                }>↓</button>
                                                <button type="button" class="zk-btn zk-btn--sm zk-btn--icon zk-btn--danger zk-btn--ghost aa-zf-rm" data-field-id="${escapeHtml(
                                                    f.id
                                                )}" aria-label="Remove ${escapeHtml(f.label)}">×</button>
                                            </div>
                                        </div>`;
                                              }
                                          )
                                          .join('')
                            }
                        </div>
                    </div>

                    <div class="zk-card">
                        <div class="zk-card__head">
                            <span class="zk-card__title">Custom fields <span class="zk-badge zk-badge--neutral">${customEnabledCount}/${CUSTOM_FIELDS.length}</span></span>
                            <div class="zk-card__actions">
                                <button type="button" id="aa-zf-custom-all" class="zk-btn zk-btn--sm">Select all</button>
                                <button type="button" id="aa-zf-custom-none" class="zk-btn zk-btn--sm zk-btn--ghost">Unselect all</button>
                            </div>
                        </div>
                        <div class="zk-check-grid" style="grid-template-columns:repeat(auto-fill,minmax(185px,1fr));max-height:none;">
                            ${CUSTOM_FIELDS.map((f) => {
                                const label = f.subLabel ? `${f.label} (${f.subLabel})` : f.label;
                                return `<label class="zk-check" title="${escapeHtml(f.tooltip)}">
                                    <input type="checkbox" class="aa-zf-cb" value="${escapeHtml(f.id)}" ${
                                        enabledSet.has(f.id) ? 'checked' : ''
                                    } />
                                    <span class="zk-check__text">${escapeHtml(label)}</span>
                                </label>`;
                            }).join('')}
                        </div>
                    </div>

                    <div class="zk-card">
                        <div class="zk-card__head">
                            <span class="zk-card__title">Native website fields <span class="zk-badge zk-badge--neutral">${nativeEnabledCount}/${allNative.length}</span></span>
                            <div class="zk-card__actions">
                                <button type="button" id="aa-zf-ii-v51" class="zk-btn zk-btn--sm" title="Enable Artificial Analysis Intelligence Index v5.1 and its 9 core evaluations">II v5.1 (${iiV51Ids.length})</button>
                                <button type="button" id="aa-zf-native-all" class="zk-btn zk-btn--sm">Select all</button>
                                <button type="button" id="aa-zf-native-none" class="zk-btn zk-btn--sm zk-btn--ghost">Unselect all</button>
                            </div>
                        </div>
                        <div class="zk-row" style="gap:4px;flex-wrap:wrap;" role="group" aria-label="Filter native fields by group">
                            ${availableGroups
                                .map(
                                    (grpName) =>
                                        `<button type="button" class="zk-btn zk-btn--sm ${nativeFieldGroupFilter === grpName ? 'zk-btn--primary' : 'zk-btn--ghost'} aa-zf-group-filter" data-group="${escapeHtml(grpName)}">${escapeHtml(grpName)}</button>`
                                )
                                .join('')}
                        </div>
                        <input id="aa-zf-native-search" class="zk-input" type="search" placeholder="Search native fields..." value="${escapeHtml(nativeFieldSearchTerm)}" />
                        <div class="aa-native-field-list" style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;">
                            ${
                                nativeGroups.length === 0
                                    ? `<div class="zk-empty">${allNative.length === 0 ? 'No native columns detected on the table yet.' : 'No native fields match your search.'}</div>`
                                    : nativeGroups
                                          .map((grp) => {
                                              const allGrpFields = allNative.filter((f) => (f.group || 'Other') === grp.name);
                                              const grpEnabledCount = allGrpFields.filter((f) => enabledSet.has(f.id)).length;
                                              return `<div>
                                                  <div class="zk-card__head" style="padding-bottom:4px;margin-bottom:4px;border-bottom:1px solid var(--zk-border);">
                                                      <span style="font-size:12px;font-weight:700;color:var(--zk-text-2);">${escapeHtml(grp.name)} (${grpEnabledCount}/${allGrpFields.length})</span>
                                                      <div class="zk-card__actions">
                                                          <button type="button" class="zk-btn zk-btn--sm zk-btn--ghost aa-zf-group-all" data-group="${escapeHtml(grp.name)}">All</button>
                                                          <button type="button" class="zk-btn zk-btn--sm zk-btn--ghost aa-zf-group-none" data-group="${escapeHtml(grp.name)}">None</button>
                                                      </div>
                                                  </div>
                                                  <div class="zk-check-grid" style="max-height:none;">
                                                      ${grp.fields
                                                          .map((f) => {
                                                              return `<label class="zk-check" title="${escapeHtml(f.label)}">
                                                                  <input type="checkbox" class="aa-zf-cb" value="${escapeHtml(f.id)}" ${
                                                                      enabledSet.has(f.id) ? 'checked' : ''
                                                                  } />
                                                                  <span class="zk-check__text">${escapeHtml(f.label)}</span>
                                                              </label>`;
                                                          })
                                                          .join('')}
                                                  </div>
                                              </div>`;
                                          })
                                          .join('')
                            }
                        </div>
                    </div>
                </div>
            `;

            const nextBody = panel.querySelector('.aa-panel-scroll');
            if (nextBody && prevBodyTop > 0) nextBody.scrollTop = prevBodyTop;
            const nextOrderList = panel.querySelector('#aa-zf-order-list');
            if (nextOrderList && prevOrderTop > 0) nextOrderList.scrollTop = prevOrderTop;
            const nextNative = panel.querySelector('.aa-native-field-list');
            if (nextNative && prevNativeTop > 0) nextNative.scrollTop = prevNativeTop;

            const compactCb = panel.querySelector('#aa-zf-compact');
            if (compactCb) {
                compactCb.addEventListener('change', () => {
                    compactHeaders = Boolean(compactCb.checked);
                    safeSetStorage(KEYS.compactHeaders, String(compactHeaders));
                    applyBodyStateClasses();
                    fullSync();
                });
            }

            const modelWidthInput = panel.querySelector('#aa-zf-model-width');
            panel.querySelector('#aa-zf-model-width-apply')?.addEventListener('click', () => {
                if (!modelWidthInput || !modelWidthInput.value || !modelWidthInput.validity.valid) {
                    showToast('Enter a Model width from 20 to 200 px.', 'warning');
                    return;
                }
                analysisPrefs.modelWidth = Math.round(modelWidthInput.valueAsNumber);
                saveAnalysisPrefs();
                applyModelColumnWidth();
                fullSync();
            });
            panel.querySelector('#aa-zf-model-width-reset')?.addEventListener('click', () => {
                analysisPrefs.modelWidth = null;
                saveAnalysisPrefs();
                applyModelColumnWidth();
                fullSync();
            });

            panel.querySelectorAll('.aa-zf-important').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const fieldId = btn.dataset.fieldId;
                    if (!fieldId) return;
                    toggleFieldImportant(fieldId);
                });
            });

            panel.querySelectorAll('.aa-zf-oneword').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const fieldId = btn.dataset.fieldId;
                    if (!fieldId) return;
                    const nextVal = !isFieldOneWordHeader(fieldId);
                    analysisPrefs.oneWordHeaders[fieldId] = nextVal;
                    saveAnalysisPrefs();
                    fullSync();
                });
            });

            panel.querySelector('#aa-zf-reset').addEventListener('click', () => {
                const prevCfg = JSON.stringify({ zakkiFieldsConfig, customSortCol, customSortDir });
                zakkiFieldsConfig = createDefaultZakkiFieldsConfig();
                if (customSortCol && !zakkiFieldsConfig.enabled.includes(customSortCol)) {
                    customSortCol = null;
                    customSortDir = null;
                }
                saveZakkiFieldsConfig();
                fullSync();
                showToast('Zakki fields reset to default.', 'info', 6500, {
                    label: 'Undo',
                    onClick: () => {
                        try {
                            const snap = JSON.parse(prevCfg);
                            zakkiFieldsConfig = normalizeZakkiFieldsConfig(snap.zakkiFieldsConfig);
                            customSortCol = snap.customSortCol || null;
                            customSortDir = snap.customSortDir || null;
                            saveZakkiFieldsConfig();
                            fullSync();
                        } catch {
                            // ignore
                        }
                    },
                });
            });

            const toggleCategory = (ids, select) => {
                const set = new Set(zakkiFieldsConfig.enabled);
                if (select) ids.forEach((id) => set.add(id));
                else ids.forEach((id) => set.delete(id));
                zakkiFieldsConfig.enabled = Array.from(set);
                if (customSortCol && !set.has(customSortCol)) {
                    customSortCol = null;
                    customSortDir = null;
                }
                saveZakkiFieldsConfig();
                fullSync();
            };

            panel.querySelector('#aa-zf-custom-all').addEventListener('click', () =>
                toggleCategory(CUSTOM_FIELDS.map((f) => f.id), true)
            );
            panel.querySelector('#aa-zf-custom-none').addEventListener('click', () =>
                toggleCategory(CUSTOM_FIELDS.map((f) => f.id), false)
            );
            panel.querySelector('#aa-zf-ii-v51')?.addEventListener('click', () => {
                const targetIds = getIntelligenceIndexV51FieldIds();
                if (!targetIds.length) {
                    showToast('No Intelligence Index v5.1 columns detected yet. Try clicking Expand columns on the table.', 'info');
                    return;
                }
                const prevCfg = JSON.stringify({ zakkiFieldsConfig, customSortCol, customSortDir });
                const set = new Set(zakkiFieldsConfig.enabled);
                targetIds.forEach((id) => set.add(id));
                zakkiFieldsConfig.enabled = Array.from(set);
                zakkiFieldsConfig = normalizeZakkiFieldsConfig(zakkiFieldsConfig);
                saveZakkiFieldsConfig();
                fullSync();
                showToast(`Enabled ${targetIds.length} Intelligence Index v5.1 field${targetIds.length === 1 ? '' : 's'}.`, 'success', 6500, {
                    label: 'Undo',
                    onClick: () => {
                        try {
                            const snap = JSON.parse(prevCfg);
                            zakkiFieldsConfig = normalizeZakkiFieldsConfig(snap.zakkiFieldsConfig);
                            customSortCol = snap.customSortCol || null;
                            customSortDir = snap.customSortDir || null;
                            saveZakkiFieldsConfig();
                            fullSync();
                        } catch {
                            // ignore
                        }
                    },
                });
            });
            panel.querySelectorAll('.aa-zf-group-filter').forEach((btn) => {
                btn.addEventListener('click', () => {
                    nativeFieldGroupFilter = btn.dataset.group || 'All';
                    withPreservedFocus(panel, () => renderFieldsManagerPanel(panel));
                });
            });
            panel.querySelector('#aa-zf-native-all').addEventListener('click', () =>
                toggleCategory(getAllAvailableNativeFields().map((f) => f.id), true)
            );
            panel.querySelector('#aa-zf-native-none').addEventListener('click', () =>
                toggleCategory(getAllAvailableNativeFields().map((f) => f.id), false)
            );
            panel.querySelectorAll('.aa-zf-group-all').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const gName = btn.dataset.group;
                    toggleCategory(
                        getAllAvailableNativeFields()
                            .filter((f) => (f.group || 'Other') === gName)
                            .map((f) => f.id),
                        true
                    );
                });
            });
            panel.querySelectorAll('.aa-zf-group-none').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const gName = btn.dataset.group;
                    toggleCategory(
                        getAllAvailableNativeFields()
                            .filter((f) => (f.group || 'Other') === gName)
                            .map((f) => f.id),
                        false
                    );
                });
            });

            const searchEl = panel.querySelector('#aa-zf-native-search');
            searchEl.addEventListener('input', (e) => {
                nativeFieldSearchTerm = e.target.value;
                withPreservedFocus(panel, () => renderFieldsManagerPanel(panel));
            });

            panel.querySelectorAll('.aa-zf-cb').forEach((cb) => {
                cb.addEventListener('change', () => {
                    const set = new Set(zakkiFieldsConfig.enabled);
                    if (cb.checked) set.add(cb.value);
                    else set.delete(cb.value);
                    zakkiFieldsConfig.enabled = Array.from(set);
                    if (customSortCol && !set.has(customSortCol)) {
                        customSortCol = null;
                        customSortDir = null;
                    }
                    saveZakkiFieldsConfig();
                    fullSync();
                });
            });

            panel.querySelectorAll('.aa-zf-rm').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const fid = btn.dataset.fieldId;
                    zakkiFieldsConfig.enabled = zakkiFieldsConfig.enabled.filter((id) => id !== fid);
                    if (customSortCol === fid) {
                        customSortCol = null;
                        customSortDir = null;
                    }
                    saveZakkiFieldsConfig();
                    fullSync();
                });
            });

            panel.querySelectorAll('.aa-zf-top').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const fid = btn.dataset.fieldId;
                    if (fid && activeFields.length > 0 && activeFields[0].id !== fid) {
                        moveZakkiFieldOrder(fid, activeFields[0].id, true);
                    }
                });
            });

            panel.querySelectorAll('.aa-zf-up').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.idx, 10);
                    if (idx > 0 && activeFields[idx] && activeFields[idx - 1]) {
                        moveZakkiFieldOrder(activeFields[idx].id, activeFields[idx - 1].id, true);
                    }
                });
            });

            panel.querySelectorAll('.aa-zf-down').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.idx, 10);
                    if (idx >= 0 && idx < activeFields.length - 1) {
                        moveZakkiFieldOrder(activeFields[idx].id, activeFields[idx + 1].id, false);
                    }
                });
            });

            const orderListEl = panel.querySelector('#aa-zf-order-list');
            panel.querySelectorAll('.aa-zakki-dnd-item').forEach((item) => {
                item.addEventListener('dragstart', (e) => {
                    if (e.target && e.target.closest && e.target.closest('button')) {
                        e.preventDefault();
                        return;
                    }
                    draggedZakkiFieldId = item.dataset.fieldId || null;
                    item.classList.add('is-dragging');
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', draggedZakkiFieldId || '');
                    }
                });
                item.addEventListener('dragover', (e) => {
                    if (!draggedZakkiFieldId || draggedZakkiFieldId === item.dataset.fieldId) return;
                    e.preventDefault();
                    autoScrollDndList(orderListEl, e.clientY);
                    const rect = item.getBoundingClientRect();
                    const isTop = e.clientY < rect.top + rect.height / 2;
                    item.classList.toggle('aa-dnd-over-top', isTop);
                    item.classList.toggle('aa-dnd-over-bottom', !isTop);
                });
                item.addEventListener('dragleave', () => {
                    item.classList.remove('aa-dnd-over-top', 'aa-dnd-over-bottom');
                });
                item.addEventListener('drop', (e) => {
                    e.preventDefault();
                    const targetId = item.dataset.fieldId;
                    const rect = item.getBoundingClientRect();
                    const insertBefore = e.clientY < rect.top + rect.height / 2;
                    item.classList.remove('aa-dnd-over-top', 'aa-dnd-over-bottom');
                    const src = draggedZakkiFieldId;
                    draggedZakkiFieldId = null;
                    if (src && targetId && src !== targetId) {
                        moveZakkiFieldOrder(src, targetId, insertBefore);
                    }
                });
                item.addEventListener('dragend', () => {
                    draggedZakkiFieldId = null;
                    panel.querySelectorAll('.aa-zakki-dnd-item').forEach((el) => {
                        el.classList.remove('is-dragging', 'aa-dnd-over-top', 'aa-dnd-over-bottom');
                    });
                });
            });
        }

        function getNumericFieldOptions() {
            return [...CUSTOM_FIELDS, ...getAllAvailableNativeFields()].filter((field) => !['native:actions', 'native:isOpenWeights'].includes(field.id));
        }

        // Parameter quick filters share the existing numericRules store and evaluator.
        // Existing presets with multiple parameter rules are displayed as their AND intersection.
        function getParameterRange(rules, fieldId) {
            const active = rules.filter((rule) => rule.fieldId === fieldId && rule.enabled);
            const mins = active.map((rule) => rule.min).filter(Number.isFinite);
            const maxs = active.map((rule) => rule.max).filter(Number.isFinite);
            return {
                min: mins.length ? Math.max(...mins) : null,
                max: maxs.length ? Math.min(...maxs) : null,
                includeMissing: active.length > 0 && active.every((rule) => rule.includeMissing),
            };
        }

        function setParameterRange(rules, fieldId, min, max, includeMissing) {
            if (!PARAMETER_FIELDS.has(fieldId)) return null;
            if ([min, max].some((v) => v !== null && (!Number.isFinite(v) || v < 0))) return null;
            if (min !== null && max !== null && min > max) return null;
            const others = rules.filter((rule) => rule.fieldId !== fieldId);
            if (min === null && max === null) return others;
            const rule = normalizeNumericRules([{ fieldId, min, max, includeMissing }])[0];
            return rule ? [...others, rule] : null;
        }

        function renderCombinatorButton(id, label, value, title) {
            const isOr = value === 'or';
            return `<button type="button" id="${escapeHtml(id)}" class="zk-seg" title="${escapeHtml(title)}">
                <span class="zk-seg__label">${escapeHtml(label)}</span>
                <span class="zk-seg__opts">
                    <span class="zk-seg__opt${!isOr ? ' is-selected' : ''}">AND</span>
                    <span class="zk-seg__opt${isOr ? ' is-selected' : ''}">OR</span>
                </span>
            </button>`;
        }

        function renderParameterFilterSection() {
            const activeParamCount = filterState.numericRules.filter((r) => r.enabled && PARAMETER_FIELDS.has(r.fieldId)).length;
            const isOpen = filterSectionOpen.params !== null ? filterSectionOpen.params : activeParamCount > 0;
            const rows = [...PARAMETER_FIELDS].map((fieldId) => {
                const label = getFieldMeta(fieldId).label;
                const range = getParameterRange(filterState.numericRules, fieldId);
                return `<div data-aa-param-field="${escapeHtml(fieldId)}" style="display:flex;flex-direction:column;gap:5px;">
                    <span style="font-weight:600;font-size:12.5px;">${escapeHtml(label)} (B)</span>
                    <div class="zk-row">
                        <label class="zk-row" style="gap:4px;"><span class="zk-hint">Min</span><input class="zk-input aa-param-min" style="width:82px;" aria-label="${escapeHtml(label)} minimum (B)" type="number" min="0" step="any" placeholder="No min" value="${range.min ?? ''}"></label>
                        <label class="zk-row" style="gap:4px;"><span class="zk-hint">Max</span><input class="zk-input aa-param-max" style="width:82px;" aria-label="${escapeHtml(label)} maximum (B)" type="number" min="0" step="any" placeholder="No max" value="${range.max ?? ''}"></label>
                        <label class="zk-check" style="padding:2px 4px;"><input class="aa-param-missing" type="checkbox" ${range.includeMissing ? 'checked' : ''}><span>Include N/A</span></label>
                        <button type="button" class="zk-btn zk-btn--sm zk-btn--primary aa-param-apply">Apply</button>
                        <button type="button" class="zk-btn zk-btn--sm zk-btn--ghost aa-param-clear">Clear</button>
                    </div>
                </div>`;
            }).join('');
            return `<details class="zk-card" data-aa-section="params"${isOpen ? ' open' : ''}>
                <summary>
                    <span class="zk-summary-left"><span class="zk-summary-chevron" aria-hidden="true">▸</span><span>Model parameters</span></span>
                    <span class="zk-badge ${activeParamCount > 0 ? 'zk-badge--accent' : 'zk-badge--neutral'}">${activeParamCount > 0 ? `${activeParamCount} active` : 'All'}</span>
                </summary>
                <div class="zk-card__body">
                    <div class="zk-card__actions">
                        ${renderCombinatorButton('aa-fp-param-comb', 'Param rules', filterState.parameterCombinator, 'AND = must match both Total & Active Parameters; OR = match either Total or Active Parameters')}
                        ${renderCombinatorButton('aa-fp-param-link', 'Param link', filterState.parameterLink, 'AND = must pass parameter filter; OR = combine with other filters')}
                    </div>
                    <div class="zk-hint">Units: billions (B); 1T = 1000 B. Sourced from /models/open-source &amp; AA specs. Missing values are excluded unless Include N/A is checked.${parameterPromise ? ' Loading parameter data…' : ''}</div>
                    <div class="zk-row" style="gap:4px;flex-wrap:wrap;" role="group" aria-label="Quick total parameter size buckets">
                        <span class="zk-hint" style="margin-right:2px;">Total size:</span>
                        <button type="button" class="zk-btn zk-btn--sm zk-btn--ghost aa-param-bucket" data-min="" data-max="4">Tiny (&lt;4B)</button>
                        <button type="button" class="zk-btn zk-btn--sm zk-btn--ghost aa-param-bucket" data-min="4" data-max="40">Small (4–40B)</button>
                        <button type="button" class="zk-btn zk-btn--sm zk-btn--ghost aa-param-bucket" data-min="40" data-max="150">Medium (40–150B)</button>
                        <button type="button" class="zk-btn zk-btn--sm zk-btn--ghost aa-param-bucket" data-min="150" data-max="">Large (&gt;150B)</button>
                        <button type="button" class="zk-btn zk-btn--sm zk-btn--ghost aa-param-bucket" data-min="1000" data-max="">1T+</button>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:10px;">${rows}</div>
                </div>
            </details>`;
        }

        function bindParameterFilterControls(panel, refresh) {
            panel.querySelector('#aa-fp-param-comb')?.addEventListener('click', () => {
                filterState.parameterCombinator = filterState.parameterCombinator === 'or' ? 'and' : 'or';
                refresh();
            });
            panel.querySelector('#aa-fp-param-link')?.addEventListener('click', () => {
                filterState.parameterLink = filterState.parameterLink === 'or' ? 'and' : 'or';
                refresh();
            });
            for (const bucketBtn of panel.querySelectorAll('.aa-param-bucket')) {
                bucketBtn.addEventListener('click', () => {
                    const rawMin = bucketBtn.getAttribute('data-min');
                    const rawMax = bucketBtn.getAttribute('data-max');
                    const min = rawMin === '' || rawMin === null ? null : Number(rawMin);
                    const max = rawMax === '' || rawMax === null ? null : Number(rawMax);
                    const existingRange = getParameterRange(filterState.numericRules, 'custom:total-parameters');
                    const next = setParameterRange(filterState.numericRules, 'custom:total-parameters', min, max, existingRange.includeMissing);
                    if (next) {
                        filterState.numericRules = next;
                        refresh();
                    }
                });
            }
            for (const row of panel.querySelectorAll('[data-aa-param-field]')) {
                const fieldId = row.getAttribute('data-aa-param-field');
                const minInput = row.querySelector('.aa-param-min');
                const maxInput = row.querySelector('.aa-param-max');
                const apply = () => {
                    const min = minInput.value === '' ? null : minInput.valueAsNumber;
                    const max = maxInput.value === '' ? null : maxInput.valueAsNumber;
                    const next = setParameterRange(filterState.numericRules, fieldId, min, max, row.querySelector('.aa-param-missing').checked);
                    if (!minInput.validity.valid || !maxInput.validity.valid || !next) {
                        showToast('Enter non-negative parameter bounds in billions (min ≤ max).', 'warning');
                        return;
                    }
                    filterState.numericRules = next;
                    refresh();
                };
                row.querySelector('.aa-param-apply').addEventListener('click', apply);
                row.querySelector('.aa-param-clear').addEventListener('click', () => {
                    filterState.numericRules = setParameterRange(filterState.numericRules, fieldId, null, null, false);
                    refresh();
                });
                for (const input of [minInput, maxInput]) input.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter') { event.preventDefault(); apply(); }
                });
            }
        }

        function renderReleaseDateFilterSection() {
            const rd = normalizeReleaseDateFilter(filterState.releaseDate);
            const active = isReleaseDateFilterActive(rd);
            const isOpen = filterSectionOpen.releaseDate !== null ? filterSectionOpen.releaseDate : active;
            const presets = [
                ['all', 'All'],
                ['30d', 'Last 30d'],
                ['90d', 'Last 90d'],
                ['180d', 'Last 6m'],
                ['365d', 'Last 1y'],
                ['2026', '2026+'],
                ['custom', 'Custom'],
            ];
            return `<details class="zk-card" data-aa-section="releaseDate"${isOpen ? ' open' : ''}>
                <summary>
                    <span class="zk-summary-left"><span class="zk-summary-chevron" aria-hidden="true">▸</span><span>Release date</span></span>
                    <span class="zk-badge ${active ? 'zk-badge--accent' : 'zk-badge--neutral'}">${active ? escapeHtml(rd.preset === 'custom' ? 'Custom' : rd.preset === '2026' ? '2026+' : `Last ${rd.preset}`) : 'All'}</span>
                </summary>
                <div class="zk-card__body">
                    <div class="zk-row" style="gap:4px;flex-wrap:wrap;">
                        ${presets.map(([id, lbl]) => `<button type="button" class="zk-btn zk-btn--sm ${rd.preset === id ? 'zk-btn--primary' : 'zk-btn--ghost'} aa-rd-preset" data-preset="${id}">${lbl}</button>`).join('')}
                    </div>
                    ${rd.preset === 'custom' ? `<div class="zk-row" style="gap:6px;flex-wrap:wrap;">
                        <label class="zk-row" style="gap:4px;"><span class="zk-hint">From</span><input id="aa-rd-from" class="zk-input" type="date" value="${escapeHtml(rd.from)}"></label>
                        <label class="zk-row" style="gap:4px;"><span class="zk-hint">To</span><input id="aa-rd-to" class="zk-input" type="date" value="${escapeHtml(rd.to)}"></label>
                    </div>` : ''}
                    <label class="zk-check"><input id="aa-rd-missing" type="checkbox" ${rd.includeMissing ? 'checked' : ''}><span class="zk-check__text">Include models with unknown release date</span></label>
                </div>
            </details>`;
        }

        function renderNumericFilterSection() {
            const nonParamEntries = filterState.numericRules
                .map((rule, i) => ({ rule, i }))
                .filter(({ rule }) => !PARAMETER_FIELDS.has(rule.fieldId));
            const enabledCount = nonParamEntries.filter(({ rule }) => rule.enabled).length;
            const isOpen = filterSectionOpen.numeric !== null ? filterSectionOpen.numeric : enabledCount > 0;
            const options = getNumericFieldOptions().filter((f) => !PARAMETER_FIELDS.has(f.id)).map((f) => '<option value="' + escapeHtml(f.id) + '">' + escapeHtml(f.label) + '</option>').join('');
            const combLabel = (filterState.numericCombinator || 'and').toUpperCase();
            const rules = nonParamEntries.map(({ rule, i }, pos) => {
                const field = getFieldMeta(rule.fieldId);
                const label = (field?.label || rule.fieldId) + ': ' + (rule.min ?? '−∞') + ' – ' + (rule.max ?? '∞') + (rule.includeMissing ? ' (incl. N/A)' : '');
                const combBadge = pos > 0 ? `<span class="zk-badge zk-badge--neutral" style="font-size:10px;padding:0 5px;">${combLabel}</span>` : '';
                return '<div class="zk-row" style="justify-content:space-between;">' + combBadge + '<label class="zk-check" style="flex:1;"><input class="aa-num-enabled" data-index="' + i + '" type="checkbox" ' + (rule.enabled ? 'checked' : '') + '><span class="zk-check__text">' + escapeHtml(label) + '</span></label><button type="button" class="zk-btn zk-btn--sm zk-btn--icon zk-btn--danger zk-btn--ghost aa-num-delete" data-index="' + i + '" aria-label="Remove numeric rule">×</button></div>';
            }).join('');
            return `<details class="zk-card" data-aa-section="numeric"${isOpen ? ' open' : ''}>
                <summary>
                    <span class="zk-summary-left"><span class="zk-summary-chevron" aria-hidden="true">▸</span><span>Numeric ranges</span></span>
                    <span class="zk-badge ${enabledCount > 0 ? 'zk-badge--accent' : 'zk-badge--neutral'}">${enabledCount > 0 ? `${enabledCount} active` : 'None'}</span>
                </summary>
                <div class="zk-card__body">
                    <div class="zk-card__actions">
                        ${renderCombinatorButton('aa-fp-num-comb', 'Numeric rules', filterState.numericCombinator, 'AND = must match all numeric rules; OR = match any numeric rule')}
                        ${renderCombinatorButton('aa-fp-num-link', 'Numeric link', filterState.numericLink, 'AND = must pass numeric ranges; OR = combine with other filters')}
                    </div>
                    <div class="zk-hint">Canonical units: percentages 0–100, currency USD, time in minutes or seconds as labeled. When Numeric link is AND, Special cases do not bypass numeric ranges.</div>
                    <div class="zk-row">
                        <select id="aa-num-field" class="zk-select" style="flex:1;min-width:145px;">${options}</select>
                        <input id="aa-num-min" class="zk-input" style="width:76px;" type="number" step="any" placeholder="Min">
                        <input id="aa-num-max" class="zk-input" style="width:76px;" type="number" step="any" placeholder="Max">
                    </div>
                    <div class="zk-row" style="justify-content:space-between;">
                        <label class="zk-check" style="padding:2px 4px;"><input id="aa-num-missing" type="checkbox"><span>Include N/A</span></label>
                        <div class="zk-card__actions">
                            <button type="button" id="aa-num-add" class="zk-btn zk-btn--sm zk-btn--primary">Add rule</button>
                            <button type="button" id="aa-num-clear" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost" ${nonParamEntries.length ? '' : 'disabled'}>Clear all</button>
                        </div>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:4px;">${rules || '<div class="zk-empty">No numeric constraints added.</div>'}</div>
                </div>
            </details>`;
        }

        function bindNumericFilterControls(panel, refresh) {
            panel.querySelector('#aa-fp-num-comb')?.addEventListener('click', () => {
                filterState.numericCombinator = filterState.numericCombinator === 'or' ? 'and' : 'or';
                refresh();
            });
            panel.querySelector('#aa-fp-num-link')?.addEventListener('click', () => {
                filterState.numericLink = filterState.numericLink === 'or' ? 'and' : 'or';
                refresh();
            });
            const addNumericRule = () => {
                const fieldId = panel.querySelector('#aa-num-field').value;
                const minInput = panel.querySelector('#aa-num-min');
                const maxInput = panel.querySelector('#aa-num-max');
                const min = minInput.value === '' ? null : minInput.valueAsNumber;
                const max = maxInput.value === '' ? null : maxInput.valueAsNumber;
                const rule = normalizeNumericRules([{ fieldId, min, max, includeMissing: panel.querySelector('#aa-num-missing').checked }])[0];
                if (!rule || !minInput.validity.valid || !maxInput.validity.valid) { showToast('Enter a valid minimum and/or maximum (min ≤ max).', 'warning'); return; }
                filterState.numericRules.push(rule);
                minInput.value = '';
                maxInput.value = '';
                refresh();
            };
            panel.querySelector('#aa-num-add').addEventListener('click', addNumericRule);
            for (const inp of [panel.querySelector('#aa-num-min'), panel.querySelector('#aa-num-max')]) {
                inp?.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') { e.preventDefault(); addNumericRule(); }
                });
            }
            panel.querySelector('#aa-num-clear').addEventListener('click', () => {
                const prev = JSON.stringify({ filterState, activePresetName, manualSearchTerm, manualSelectedOnly });
                filterState.numericRules = filterState.numericRules.filter((r) => PARAMETER_FIELDS.has(r.fieldId));
                refresh();
                showToast('Cleared all numeric range rules (parameter rules preserved).', 'info', 6500, { label: 'Undo', onClick: () => restoreFilterUndoSnapshot(prev) });
            });
            panel.querySelectorAll('.aa-num-enabled').forEach((el) => el.addEventListener('change', () => { const rule = filterState.numericRules[Number(el.dataset.index)]; if (rule) { rule.enabled = el.checked; refresh(); } }));
            panel.querySelectorAll('.aa-num-delete').forEach((el) => el.addEventListener('click', () => { filterState.numericRules.splice(Number(el.dataset.index), 1); refresh(); }));
        }

        function renderLicenseFilterSection() {
            const license = filterState.license;
            const isActive = license.mode !== 'all';
            const isOpen = filterSectionOpen.license !== null ? filterSectionOpen.license : isActive;
            const options = [['all', 'All licenses'], ['open', 'Open (open weights)'], ['proprietary', 'Proprietary (non-open)'], ['unknown', 'Unknown / N/A']];
            const badgeText = license.mode === 'all' ? 'All' : license.mode === 'open' ? 'Open' : license.mode === 'proprietary' ? 'Proprietary' : 'Unknown';
            return `<details class="zk-card" data-aa-section="license"${isOpen ? ' open' : ''}>
                <summary>
                    <span class="zk-summary-left"><span class="zk-summary-chevron" aria-hidden="true">▸</span><span>License</span></span>
                    <span class="zk-badge ${isActive ? 'zk-badge--accent' : 'zk-badge--neutral'}">${badgeText}</span>
                </summary>
                <div class="zk-card__body">
                    <div class="zk-card__actions">
                        ${renderCombinatorButton('aa-fp-license-link', 'License link', license.combinator, 'AND = restrict positive filters to this license. OR = also include models with this license.')}
                    </div>
                    <div class="zk-check-grid" style="grid-template-columns:repeat(auto-fill,minmax(175px,1fr));max-height:none;">
                        ${options.map(([id,label]) => '<label class="zk-check"><input type="radio" name="aa-fp-license" value="' + id + '"' + (license.mode === id ? ' checked' : '') + '><span class="zk-check__text">' + label + '</span></label>').join('')}
                    </div>
                    <div class="zk-hint">Uses the leaderboard License column (open weights, not necessarily open-source).</div>
                </div>
            </details>`;
        }

        function getManualModelChoices(models, items, query = '', selectedOnly = false) {
            const byName = new Map();
            for (const name of models) {
                if (typeof name !== 'string' || !name.trim()) continue;
                const key = name.toLowerCase();
                if (!byName.has(key)) byName.set(key, {name, known:true, enabled:false});
            }
            for (const item of items) {
                if (!item || typeof item.name !== 'string') continue;
                const key = item.name.toLowerCase();
                const existing = byName.get(key);
                byName.set(key, {name:existing?.name || item.name, known:existing?.known || false, enabled:Boolean(existing?.enabled || item.enabled), saved:true, matchMode:item.matchMode});
            }
            const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
            return Array.from(byName.values()).filter((item) => (!selectedOnly || item.enabled) && words.every((word) => item.name.toLowerCase().includes(word))).sort((a,b) => a.name.localeCompare(b.name, undefined, {sensitivity:'base'}));
        }

        function setManualModelSelection(items, choices, enabled, itemMode = null) {
            const result = items.map((item) => ({...item}));
            const index = new Map();
            result.forEach((item,i) => { const key = item.name.toLowerCase(); if (!index.has(key)) index.set(key,[]); index.get(key).push(i); });
            for (const choice of choices) {
                const key = choice.name.toLowerCase();
                const positions = index.get(key);
                if (positions) {
                    for (const i of positions) {
                        result[i].enabled = enabled;
                        if (enabled && choice.known) result[i].matchMode = 'exact';
                        if (enabled && (itemMode === 'include' || itemMode === 'exclude')) result[i].mode = itemMode;
                    }
                } else if (enabled) {
                    index.set(key,[result.length]);
                    result.push({
                        name: choice.name,
                        enabled: true,
                        ...(choice.known ? { matchMode: 'exact' } : {}),
                        ...(itemMode === 'include' || itemMode === 'exclude' ? { mode: itemMode } : {}),
                    });
                }
            }
            return result;
        }

        function manualModelChoices() {
            return getManualModelChoices(getSortedModels(), filterState.manual.items, manualSearchTerm, manualSelectedOnly);
        }

        function renderManualModelChoices(choices) {
            if (!choices.length) return '<div class="zk-empty" style="grid-column:1 / -1;">No matching models.</div>';
            return choices.map((choice) => '<label class="zk-check" title="' + escapeHtml(choice.name) + '"><input class="aa-fp-manual-cb" type="checkbox" value="' + escapeHtml(choice.name) + '"' + (choice.enabled ? ' checked' : '') + '><span class="zk-check__text">' + escapeHtml(choice.name) + (!choice.known ? ' <span class="zk-hint">(saved)</span>' : '') + '</span></label>').join('');
        }

        function renderManualActiveRulesList() {
            const enabledItems = (filterState.manual.items || []).filter((item) => item && item.enabled);
            if (enabledItems.length === 0) {
                return '<div class="zk-empty" style="padding:6px 8px;">No model name rules selected yet.</div>';
            }
            const { includeItems, excludeItems } = getSplitManualItems(filterState.manual);
            const comb = (filterState.manual.combinator || 'or').toUpperCase();
            const summaryParts = [];
            if (includeItems.length > 0) summaryParts.push(`<span class="zk-badge zk-badge--success">${includeItems.length} INC • ${comb}</span>`);
            if (excludeItems.length > 0) summaryParts.push(`<span class="zk-badge zk-badge--warning">${excludeItems.length} EXC</span>`);
            return `
                <div class="zk-card__head" style="margin-bottom:4px;">
                    <span class="zk-hint" style="font-weight:600;color:var(--zk-text);">Active rules (${enabledItems.length}) — click badge to toggle INC/EXC</span>
                    <div class="zk-card__actions" style="gap:4px;">${summaryParts.join('')}</div>
                </div>
                <div style="max-height:115px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:5px;">
                    ${enabledItems
                        .map((item) => {
                            const mode = getManualItemMode(item);
                            const isExc = mode === 'exclude';
                            const badgeClass = isExc ? 'zk-badge--warning' : 'zk-badge--success';
                            const badgeText = isExc ? 'EXC' : `INC·${comb}`;
                            const matchBadge = item.matchMode === 'exact' ? '' : '<span class="zk-hint" style="font-size:10px;">(kw)</span>';
                            return `<span class="aa-filter-chip" style="padding:2px 7px;" title="${escapeHtml(item.name)} — ${isExc ? 'EXCLUDE' : 'INCLUDE (' + comb + ')'}">
                                <span>${escapeHtml(item.name)}</span>
                                ${matchBadge}
                                <button type="button" class="zk-badge ${badgeClass} aa-fp-manual-chip-toggle" data-model="${escapeHtml(item.name)}" style="font-size:10px;padding:0 5px;border:none;cursor:pointer;" title="Click to switch ${escapeHtml(item.name)} to ${isExc ? 'Include' : 'Exclude'}">${badgeText}</button>
                                <button type="button" class="aa-fp-manual-chip-rm" data-model="${escapeHtml(item.name)}" aria-label="Remove ${escapeHtml(item.name)}">×</button>
                            </span>`;
                        })
                        .join('')}
                </div>
            `;
        }

        function updateManualSelectionUI(panel, refreshList = true) {
            const choices = manualModelChoices();
            const list = panel.querySelector('.aa-fp-manual-list');
            const scroll = list.scrollTop;
            if (refreshList) {
                list.innerHTML = renderManualModelChoices(choices);
                list.scrollTop = scroll;
            } else {
                const enabled = new Set(filterState.manual.items.filter((item) => item.enabled).map((item) => item.name.toLowerCase()));
                list.querySelectorAll('.aa-fp-manual-cb').forEach((cb) => {cb.checked = enabled.has(cb.value.toLowerCase());});
            }
            const activeBox = panel.querySelector('#aa-fp-manual-active-rules');
            if (activeBox) activeBox.innerHTML = renderManualActiveRulesList();
            const total = getManualModelChoices(getSortedModels(), filterState.manual.items).length;
            const selected = getManualModelChoices(getSortedModels(), filterState.manual.items, '', true).length;
            const countEl = panel.querySelector('#aa-fp-manual-count');
            if (countEl) countEl.textContent = selected + '/' + total + ' selected';
            const resEl = panel.querySelector('#aa-fp-manual-result-count');
            if (resEl) resEl.textContent = choices.length + ' matching results';
            const summaryBadge = panel.querySelector('#aa-fp-manual-summary-badge');
            if (summaryBadge) {
                const { includeItems, excludeItems } = getSplitManualItems(filterState.manual);
                if (selected === 0) {
                    summaryBadge.textContent = 'None';
                    summaryBadge.className = 'zk-badge zk-badge--neutral';
                } else if (includeItems.length > 0 && excludeItems.length > 0) {
                    summaryBadge.textContent = `${includeItems.length} INC · ${excludeItems.length} EXC`;
                    summaryBadge.className = 'zk-badge zk-badge--accent';
                } else if (excludeItems.length > 0) {
                    summaryBadge.textContent = `${excludeItems.length} (EXC)`;
                    summaryBadge.className = 'zk-badge zk-badge--warning';
                } else {
                    summaryBadge.textContent = `${includeItems.length} (INC·${(filterState.manual.combinator || 'or').toUpperCase()})`;
                    summaryBadge.className = 'zk-badge zk-badge--accent';
                }
            }
        }

        function summarizePresetState(rawPreset) {
            const st = normalizeFilterState(rawPreset);
            const parts = [];
            if (st.creators.mode === 'custom') {
                const c = st.creators.selected;
                parts.push(`Creators: ${c.length <= 2 ? (c.join(', ') || 'None') : c.length}`);
            }
            if (st.variants.mode === 'custom') {
                const v = st.variants.selected;
                const oc = Array.isArray(st.variants.onlyCreators) ? st.variants.onlyCreators : [];
                const ocText = oc.length > 0 ? ` (${oc.length <= 2 ? oc.join(', ') : `${oc.length} creators`})` : '';
                parts.push(`Variants: ${v.length <= 3 ? (v.join(', ') || 'None') : `${v.length} selected`}${ocText}`);
            }
            if (st.license.mode !== 'all') {
                parts.push(`License: ${st.license.mode}`);
            }
            const { includeItems, excludeItems } = getSplitManualItems(st.manual);
            if (includeItems.length > 0 || excludeItems.length > 0) {
                const mParts = [];
                if (includeItems.length > 0) mParts.push(`${includeItems.length} INC`);
                if (excludeItems.length > 0) mParts.push(`${excludeItems.length} EXC`);
                parts.push(`Models: ${mParts.join(', ')}`);
            }
            const paramCount = st.numericRules.filter((r) => r.enabled && PARAMETER_FIELDS.has(r.fieldId)).length;
            if (paramCount > 0) parts.push(`Params: ${paramCount}`);
            const numCount = st.numericRules.filter((r) => r.enabled && !PARAMETER_FIELDS.has(r.fieldId)).length;
            if (numCount > 0) parts.push(`Numeric: ${numCount}`);
            const spCount = st.specialCases.filter((s) => s.enabled).length;
            if (spCount > 0) parts.push(`Special: ${spCount}`);
            return parts.length > 0 ? parts.join(' • ') : 'No active filters (All models)';
        }

        function isPresetModified(presetState, currentState = filterState) {
            if (!presetState) return false;
            try {
                return JSON.stringify(normalizeFilterState(presetState)) !== JSON.stringify(normalizeFilterState(currentState));
            } catch {
                return false;
            }
        }

        // Views helpers (Presets++: optionally bundle columns + sort with filters)
        function captureViewExtra() {
            return normalizeViewExtra({
                showZakki,
                hideNative,
                compactHeaders,
                zakkiFields: zakkiFieldsConfig,
                sort: getCustomSortFields(),
            });
        }

        function isViewModified(name = activePresetName) {
            if (!name) return false;
            const preset = loadPresets()[name];
            if (!preset) return false;
            if (isPresetModified(preset, filterState)) return true;
            const extra = viewExtras[name];
            return Boolean(extra) && JSON.stringify(extra) !== JSON.stringify(captureViewExtra());
        }

        function saveView(name, { includeLayout = true } = {}) {
            const clean = cleanText(name);
            if (!clean) return false;
            const presets = loadPresets();
            presets[clean] = normalizeFilterState(filterState);
            savePresets(presets);
            if (includeLayout) {
                viewExtras[clean] = captureViewExtra();
            } else {
                delete viewExtras[clean];
            }
            saveViewExtras();
            saveActivePresetName(clean);
            return true;
        }

        function applyView(name) {
            const preset = loadPresets()[name];
            if (!preset) return false;
            filterState = normalizeFilterState(preset);
            filterEnabled = true;
            safeSetStorage(KEYS.filterEnabled, 'true');
            saveFilterState();
            const extra = viewExtras[name];
            if (extra) {
                showZakki = extra.showZakki;
                hideNative = extra.hideNative;
                compactHeaders = extra.compactHeaders;
                safeSetStorage(KEYS.showZakki, String(showZakki));
                safeSetStorage(KEYS.hideNative, String(hideNative));
                safeSetStorage(KEYS.compactHeaders, String(compactHeaders));
                if (extra.zakkiFields) {
                    zakkiFieldsConfig = normalizeZakkiFieldsConfig(extra.zakkiFields);
                    saveZakkiFieldsConfig();
                }
                const [first, ...rest] = extra.sort;
                customSortCol = first ? first.id : null;
                customSortDir = first ? first.dir : null;
                customSortExtras = rest.map((s) => ({ ...s }));
                const table = getTable();
                if (table) updateAllZakkiSortButtons(table);
            }
            saveActivePresetName(name);
            applyBodyStateClasses();
            return true;
        }

        function deleteView(name) {
            const presets = loadPresets();
            if (!presets[name]) return null;
            const undo = { presets: JSON.stringify(presets), extras: JSON.stringify(viewExtras), active: activePresetName };
            delete presets[name];
            savePresets(presets);
            delete viewExtras[name];
            saveViewExtras();
            if (activePresetName === name) saveActivePresetName('');
            return undo;
        }

        function describeView(name, preset) {
            const extra = viewExtras[name];
            const filters = summarizePresetState(preset);
            const parts = [filters];
            if (extra) {
                const colCount = extra.zakkiFields ? extra.zakkiFields.enabled.length : 0;
                const layoutBits = [];
                if (colCount) layoutBits.push(`${colCount} cols`);
                if (extra.hideNative) layoutBits.push('hide native');
                if (extra.compactHeaders) layoutBits.push('compact');
                if (extra.sort && extra.sort.length) layoutBits.push(`sorted`);
                if (layoutBits.length) parts.push(`View: ${layoutBits.join(', ')}`);
            }
            return parts.join(' • ');
        }

        function renderFilterPanel(panel) {
            const prevBody = panel.querySelector('.aa-panel-scroll');
            const prevBodyTop = prevBody ? prevBody.scrollTop : 0;
            const prevCreatorList = panel.querySelector('.aa-fp-creator-list');
            const prevCreatorTop = prevCreatorList ? prevCreatorList.scrollTop : 0;
            const prevVarCreatorList = panel.querySelector('.aa-fp-variant-creator-list');
            const prevVarCreatorTop = prevVarCreatorList ? prevVarCreatorList.scrollTop : 0;
            const prevManualList = panel.querySelector('.aa-fp-manual-list');
            const prevManualTop = prevManualList ? prevManualList.scrollTop : 0;
            const focusedManual = prevManualList && prevManualList.contains(document.activeElement) ? document.activeElement.value : null;

            const presets = loadPresets();
            const presetNames = Object.keys(presets).sort((a, b) => a.localeCompare(b));
            const allCreators = getSortedCreators();
            const filteredCreators = creatorSearchTerm
                ? allCreators.filter((c) => c.toLowerCase().includes(creatorSearchTerm.toLowerCase()))
                : allCreators;
            const selectedCreatorsCount =
                filterState.creators.mode === 'all'
                    ? allCreators.length
                    : allCreators.filter((c) => filterState.creators.selected.includes(c)).length;

            const allVariants = getSortedVariants();
            const selectedVariantsCount =
                filterState.variants.mode === 'all'
                    ? allVariants.length
                    : allVariants.filter((v) => filterState.variants.selected.includes(v)).length;

            const allModels = getSortedModels();
            const manualChoices = manualModelChoices();
            const manualSelectedCount = getManualModelChoices(allModels, filterState.manual.items, '', true).length;
            const specialEnabledCount = filterState.specialCases.filter((i) => i.enabled).length;
            const specialOpen = filterSectionOpen.special !== null ? filterSectionOpen.special : specialEnabledCount > 0;
            const isIncludeManual = filterState.manual.includeMode === 'include';
            const showingAllStatuses = isShowingAllModelStatuses();
            const missingSavedModels = !IS_EXPORTED_SNAPSHOT && !showingAllStatuses ? getMissingSavedModelsInCurrentStatus() : [];

            panel.innerHTML = `
                <div class="zk-panel-head">
                    <div class="zk-panel-head__meta">
                        <span class="zk-badge zk-badge--accent">Showing ${filterCounts.visible} / ${filterCounts.total} rows</span>
                        ${!IS_EXPORTED_SNAPSHOT ? `<span class="zk-badge ${showingAllStatuses ? 'zk-badge--success' : 'zk-badge--neutral'}" title="${showingAllStatuses ? 'Website is showing all models including deprecated ones (?status=all)' : 'Website native filter is set to Status: Current (hides deprecated models)'}">${showingAllStatuses ? 'Status: All' : 'Status: Current'}</span>` : ''}
                    </div>
                    <button type="button" id="aa-fp-reset-all" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost">Reset all</button>
                </div>

                <div class="aa-panel-scroll">
                    ${
                        missingSavedModels.length > 0
                            ? `<div class="zk-card zk-card--warning" style="padding:8px 10px;">
                                <div class="zk-row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <span class="zk-hint" style="color:var(--zk-text-1);"><strong>Status: Current</strong> is active — ${missingSavedModels.length} saved model${missingSavedModels.length === 1 ? '' : 's'} not in current table (${escapeHtml(missingSavedModels.slice(0, 3).join(', '))}${missingSavedModels.length > 3 ? `, +${missingSavedModels.length - 3}` : ''}).</span>
                                    <button type="button" id="aa-fp-show-all-status" class="zk-btn zk-btn--sm">Show all (?status=all)</button>
                                </div>
                            </div>`
                            : ''
                    }
                    ${
                        (() => {
                            const summaryLines = getActiveFilterSummaryLines();
                            if (!summaryLines.length) return '';
                            return `<div class="zk-card zk-card--accent" style="padding:8px 10px;">
                                <div class="zk-card__head" style="margin-bottom:4px;">
                                    <span class="zk-card__title" style="font-size:12px;">Active filter rules (${summaryLines.length})</span>
                                </div>
                                <div style="display:flex;flex-direction:column;gap:3px;">
                                    ${summaryLines.map((line) => `<div class="zk-hint" style="color:var(--zk-text);">• ${escapeHtml(line)}</div>`).join('')}
                                </div>
                            </div>`;
                        })()
                    }
                    <!-- Views & Presets -->
                    <div class="zk-card">
                        <div class="zk-card__head">
                            <span class="zk-card__title">Views &amp; Presets</span>
                            <div class="zk-card__actions" style="gap:4px;">
                                ${activePresetName && presets[activePresetName] ? `<span class="zk-badge zk-badge--accent">${escapeHtml(activePresetName)}${viewExtras[activePresetName] ? ' · View' : ''}</span>` : ''}
                                ${activePresetName && presets[activePresetName] && isViewModified(activePresetName) ? '<span class="zk-badge zk-badge--warning" title="Filters, columns, or sort changed since loading — click Save to update">Modified</span>' : ''}
                            </div>
                        </div>
                        <div class="zk-row">
                            <select id="aa-fp-preset-select" class="zk-select" style="flex:1;min-width:140px;">
                                <option value="">-- Select view / preset --</option>
                                ${presetNames
                                    .map((name) => {
                                        const summary = describeView(name, presets[name]);
                                        return `<option value="${escapeHtml(name)}" title="${escapeHtml(summary)}" ${activePresetName === name ? 'selected' : ''}>${escapeHtml(name)}${viewExtras[name] ? ' [View]' : ''}</option>`;
                                    })
                                    .join('')}
                            </select>
                            <button type="button" id="aa-fp-preset-delete" class="zk-btn zk-btn--sm zk-btn--danger" ${
                                activePresetName && presets[activePresetName] ? '' : 'disabled'
                            }>Delete</button>
                        </div>
                        ${
                            activePresetName && presets[activePresetName]
                                ? `<div class="zk-hint" style="padding:4px 8px;border-radius:6px;background:var(--zk-surface-2, #f8fafc);border:1px solid var(--zk-border);"><strong>Saved:</strong> ${escapeHtml(describeView(activePresetName, presets[activePresetName]))}</div>`
                                : ''
                        }
                        <div class="zk-row">
                            <input id="aa-fp-preset-name" class="zk-input" style="flex:1;min-width:140px;" type="text" placeholder="Save current setup as view/preset..." value="${escapeHtml(activePresetName)}" />
                            <button type="button" id="aa-fp-preset-save" class="zk-btn zk-btn--sm zk-btn--primary">Save</button>
                        </div>
                        <label class="zk-check" title="When checked, saving also stores active Zakki columns, Hide Native, Compact headers, and custom sort alongside filters.">
                            <input id="aa-fp-preset-include-layout" type="checkbox" ${!activePresetName || !presets[activePresetName] || viewExtras[activePresetName] ? 'checked' : ''} />
                            <span class="zk-check__text">Also save columns &amp; sort (full View)</span>
                        </label>
                    </div>

                    <!-- Creator -->
                    <details class="zk-card" data-aa-section="creators"${filterSectionOpen.creators ? ' open' : ''}>
                        <summary>
                            <span class="zk-summary-left"><span class="zk-summary-chevron" aria-hidden="true">▸</span><span>Creator</span></span>
                            <span class="zk-badge ${filterState.creators.mode === 'custom' ? 'zk-badge--accent' : 'zk-badge--neutral'}">${selectedCreatorsCount}/${allCreators.length}</span>
                        </summary>
                        <div class="zk-card__body">
                            <div class="zk-card__head">
                                ${renderCombinatorButton('aa-fp-creator-link', 'Creator link', filterState.creators.combinator, 'AND = must match Creator & Variant; OR = match Creator OR Variant (when both are active)')}
                                <div class="zk-card__actions">
                                    <button type="button" id="aa-fp-creator-all" class="zk-btn zk-btn--sm">Select all</button>
                                    <button type="button" id="aa-fp-creator-none" class="zk-btn zk-btn--sm zk-btn--ghost">Unselect all</button>
                                </div>
                            </div>
                            <input id="aa-fp-creator-search" class="zk-input" type="search" placeholder="Search creator..." value="${escapeHtml(creatorSearchTerm)}" />
                            ${
                                filterState.creators.mode === 'custom' && filterState.creators.selected.length > 0
                                    ? `<div style="max-height:76px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:5px;padding:4px 0;">
                                        ${filterState.creators.selected
                                            .map(
                                                (c) => `<span class="aa-filter-chip" style="padding:2px 7px;">
                                                    <span>${escapeHtml(c)}</span>
                                                    <button type="button" class="aa-fp-creator-chip-rm" data-creator="${escapeHtml(c)}" aria-label="Remove ${escapeHtml(c)}">×</button>
                                                </span>`
                                            )
                                            .join('')}
                                    </div>`
                                    : ''
                            }
                            <div class="aa-fp-creator-list zk-check-grid">
                                ${
                                    filteredCreators.length === 0
                                        ? '<div class="zk-empty" style="grid-column:1 / -1;">No creators match your search.</div>'
                                        : filteredCreators
                                              .map((c) => {
                                                  const checked = filterState.creators.mode === 'all' || filterState.creators.selected.includes(c);
                                                  return `<label class="zk-check" title="${escapeHtml(c)}">
                                                      <input type="checkbox" class="aa-fp-creator-cb" value="${escapeHtml(c)}" ${checked ? 'checked' : ''} />
                                                      <span class="zk-check__text">${escapeHtml(c)}</span>
                                                  </label>`;
                                              })
                                              .join('')
                                }
                            </div>
                        </div>
                    </details>

                    <!-- Variant / Effort -->
                    <details class="zk-card" data-aa-section="variants"${filterSectionOpen.variants ? ' open' : ''}>
                        <summary>
                            <span class="zk-summary-left"><span class="zk-summary-chevron" aria-hidden="true">▸</span><span>Variant / Effort</span></span>
                            <span class="zk-badge ${filterState.variants.mode === 'custom' ? 'zk-badge--accent' : 'zk-badge--neutral'}">${selectedVariantsCount}/${allVariants.length}${Array.isArray(filterState.variants.onlyCreators) && filterState.variants.onlyCreators.length > 0 ? ` · ${filterState.variants.onlyCreators.length} creators` : ''}</span>
                        </summary>
                        <div class="zk-card__body">
                            <div class="zk-card__head">
                                <div class="zk-card__actions">
                                    ${renderCombinatorButton('aa-fp-variant-match', 'Tag match', filterState.variants.matchMode, 'OR = match any selected tag (e.g. Reasoning OR High); AND = must match all selected tags')}
                                    ${renderCombinatorButton('aa-fp-variant-link', 'Variant link', filterState.variants.combinator, 'AND = must match Creator & Variant; OR = match Creator OR Variant')}
                                </div>
                                <div class="zk-card__actions">
                                    <button type="button" id="aa-fp-variant-all" class="zk-btn zk-btn--sm">Select all</button>
                                    <button type="button" id="aa-fp-variant-none" class="zk-btn zk-btn--sm zk-btn--ghost">Unselect all</button>
                                </div>
                            </div>
                            <div class="zk-check-grid">
                                ${allVariants
                                    .map((v) => {
                                        const checked = filterState.variants.mode === 'all' || filterState.variants.selected.includes(v);
                                        return `<label class="zk-check" title="${escapeHtml(v)}">
                                            <input type="checkbox" class="aa-fp-variant-cb" value="${escapeHtml(v)}" ${checked ? 'checked' : ''} />
                                            <span class="zk-check__text">${escapeHtml(v)}</span>
                                        </label>`;
                                    })
                                    .join('')}
                            </div>
                            ${(() => {
                                const onlyCreators = Array.isArray(filterState.variants.onlyCreators) ? filterState.variants.onlyCreators : [];
                                const onlyLower = new Set(onlyCreators.map((c) => c.toLowerCase()));
                                const vcSearch = variantCreatorSearchTerm.trim().toLowerCase();
                                const vcList = vcSearch
                                    ? allCreators.filter((c) => c.toLowerCase().includes(vcSearch))
                                    : allCreators;
                                return `
                                <div style="margin-top:6px;padding-top:8px;border-top:1px solid var(--zk-border);display:flex;flex-direction:column;gap:6px;">
                                    <div class="zk-card__head">
                                        <span class="zk-field__label" style="color:var(--zk-text-2);">Apply only to creators <span class="zk-badge ${onlyCreators.length > 0 ? 'zk-badge--accent' : 'zk-badge--neutral'}">${onlyCreators.length > 0 ? `${onlyCreators.length} selected` : 'All creators'}</span></span>
                                        <button type="button" id="aa-fp-variant-creator-reset" class="zk-btn zk-btn--sm zk-btn--ghost" ${onlyCreators.length === 0 ? 'disabled' : ''}>All creators</button>
                                    </div>
                                    <div class="zk-hint">Leave empty to apply Variant/Effort to all creators, or check specific creators (e.g. Google, Anthropic, OpenAI) so other creators are not restricted.</div>
                                    <input id="aa-fp-variant-creator-search" class="zk-input" type="search" placeholder="Filter creators (e.g. Google, Anthropic, OpenAI)..." value="${escapeHtml(variantCreatorSearchTerm)}" />
                                    <div class="aa-fp-variant-creator-list zk-check-grid" style="max-height:130px;">
                                        ${
                                            vcList.length === 0
                                                ? '<div class="zk-empty" style="grid-column:1 / -1;">No creators match.</div>'
                                                : vcList
                                                      .map((c) => {
                                                          const checked = onlyLower.has(c.toLowerCase());
                                                          return `<label class="zk-check" title="${escapeHtml(c)}">
                                                              <input type="checkbox" class="aa-fp-variant-creator-cb" value="${escapeHtml(c)}" ${checked ? 'checked' : ''} />
                                                              <span class="zk-check__text">${escapeHtml(c)}</span>
                                                          </label>`;
                                                      })
                                                      .join('')
                                        }
                                    </div>
                                </div>`;
                            })()}
                        </div>
                    </details>

                    ${renderLicenseFilterSection()}

                    <!-- Model names (manual) -->
                    <details class="zk-card" data-aa-section="manual"${filterSectionOpen.manual ? ' open' : ''}>
                        <summary>
                            <span class="zk-summary-left"><span class="zk-summary-chevron" aria-hidden="true">▸</span><span>Model names</span></span>
                            <span id="aa-fp-manual-summary-badge" class="zk-badge ${manualSelectedCount > 0 ? 'zk-badge--accent' : 'zk-badge--neutral'}">${manualSelectedCount > 0 ? `${manualSelectedCount} selected` : 'None'}</span>
                        </summary>
                        <div class="zk-card__body">
                            <div class="zk-card__head">
                                <div class="zk-card__actions">
                                    <button type="button" id="aa-fp-manual-mode" class="zk-seg" title="Default rule for newly checked models (you can also toggle each model individually below)">
                                        <span class="zk-seg__label">Add as</span>
                                        <span class="zk-seg__opts">
                                            <span class="zk-seg__opt${isIncludeManual ? ' is-selected' : ''}">Include</span>
                                            <span class="zk-seg__opt${!isIncludeManual ? ' is-selected' : ''}">Exclude</span>
                                        </span>
                                    </button>
                                    ${
                                        isIncludeManual || getSplitManualItems(filterState.manual).includeItems.length > 0
                                            ? renderCombinatorButton('aa-fp-manual-comb', 'Include link', filterState.manual.combinator, 'How Include models combine with Creator & Variant: OR = add to results; AND = must match both (Exclude always filters out)')
                                            : '<span class="zk-badge zk-badge--warning" title="Exclude always removes matching models regardless of Creator/Variant filters">Always filters out</span>'
                                    }
                                </div>
                                <span id="aa-fp-manual-count" class="zk-hint"></span>
                            </div>
                            <div id="aa-fp-manual-active-rules" style="border:1px solid var(--zk-border);border-radius:8px;padding:6px 8px;background:var(--zk-surface-2, #f8fafc);">
                                ${renderManualActiveRulesList()}
                            </div>
                            <div class="zk-row">
                                <input id="aa-fp-manual-search" class="zk-input" style="flex:1;min-width:140px;" type="search" placeholder="Search model names..." value="${escapeHtml(manualSearchTerm)}">
                                <label class="zk-check" style="padding:2px 6px;white-space:nowrap;"><input id="aa-fp-manual-selected-only" type="checkbox" ${manualSelectedOnly ? 'checked' : ''}><span>Selected only</span></label>
                            </div>
                            <div class="zk-card__head">
                                <span id="aa-fp-manual-result-count" class="zk-hint"></span>
                                <div class="zk-card__actions">
                                    <button type="button" id="aa-fp-manual-all" class="zk-btn zk-btn--sm">Select results</button>
                                    <button type="button" id="aa-fp-manual-none" class="zk-btn zk-btn--sm zk-btn--ghost">Unselect results</button>
                                    <button type="button" id="aa-fp-manual-clear" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost">Clear all</button>
                                </div>
                            </div>
                            <div class="aa-fp-manual-list zk-check-grid">
                                ${renderManualModelChoices(manualChoices)}
                            </div>
                            <div class="zk-hint">Bulk actions apply only to the current search results; Clear all removes every manual selection.</div>
                            <details>
                                <summary class="zk-hint" style="cursor:pointer;">Optional: add custom names or legacy keywords</summary>
                                <input id="aa-fp-manual-keyword" class="zk-input" style="width:100%;margin-top:6px;" type="text" placeholder="Paste comma/newline-separated names or keywords, press Enter">
                            </details>
                            <datalist id="aa-fp-model-datalist">
                                ${allModels.map((m) => `<option value="${escapeHtml(m)}"></option>`).join('')}
                            </datalist>
                        </div>
                    </details>

                    ${renderParameterFilterSection()}
                    ${renderNumericFilterSection()}
                    ${renderReleaseDateFilterSection()}

                    <!-- Special Cases -->
                    <details class="zk-card zk-card--warning" data-aa-section="special"${specialOpen ? ' open' : ''}>
                        <summary>
                            <span class="zk-summary-left"><span class="zk-summary-chevron" aria-hidden="true">▸</span><span>Special cases (always show)</span></span>
                            <span class="zk-badge ${specialEnabledCount > 0 ? 'zk-badge--warning' : 'zk-badge--neutral'}">${specialEnabledCount}/${filterState.specialCases.length}</span>
                        </summary>
                        <div class="zk-card__body">
                            <div class="zk-card__head">
                                <span class="zk-hint">Override: selected Model + Variant stays visible even if unchecked in Creator/Variant filters.</span>
                                <div class="zk-card__actions">
                                    <button type="button" id="aa-fp-special-all" class="zk-btn zk-btn--sm">Select all</button>
                                    <button type="button" id="aa-fp-special-none" class="zk-btn zk-btn--sm zk-btn--ghost">Unselect all</button>
                                    <button type="button" id="aa-fp-special-clear" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost">Clear</button>
                                </div>
                            </div>
                            <div class="zk-row">
                                <input id="aa-fp-special-model" class="zk-input" style="flex:1;min-width:150px;" list="aa-fp-model-datalist" type="text" placeholder="Model name (e.g. Qwen3.8 27B)..." />
                                <select id="aa-fp-special-variant" class="zk-select" style="min-width:120px;">
                                    <option value="__any__">Any Variant</option>
                                    ${allVariants.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('')}
                                </select>
                                <button type="button" id="aa-fp-special-add" class="zk-btn zk-btn--sm zk-btn--primary">Add</button>
                            </div>
                            <div style="max-height:115px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:6px;">
                                ${
                                    filterState.specialCases.length === 0
                                        ? '<div class="zk-empty" style="width:100%;">No special cases added.</div>'
                                        : filterState.specialCases
                                              .map((it, idx) => {
                                                  const vLabel = it.variant === '__any__' ? 'Any Variant' : it.variant;
                                                  return `<span class="aa-filter-chip" style="padding:3px 8px;">
                                                    <input type="checkbox" class="aa-fp-special-cb" data-idx="${idx}" ${it.enabled ? 'checked' : ''} />
                                                    <span>${escapeHtml(it.model)}</span>
                                                    <span class="zk-badge zk-badge--warning">${escapeHtml(vLabel)}</span>
                                                    <button type="button" class="aa-fp-special-del" data-idx="${idx}" aria-label="Remove ${escapeHtml(it.model)}">×</button>
                                                  </span>`;
                                              })
                                              .join('')
                                }
                            </div>
                        </div>
                    </details>
                </div>
            `;

            const nextBody = panel.querySelector('.aa-panel-scroll');
            if (nextBody && prevBodyTop > 0) nextBody.scrollTop = prevBodyTop;
            const nextCreatorList = panel.querySelector('.aa-fp-creator-list');
            if (nextCreatorList && prevCreatorTop > 0) nextCreatorList.scrollTop = prevCreatorTop;
            const nextVarCreatorList = panel.querySelector('.aa-fp-variant-creator-list');
            if (nextVarCreatorList && prevVarCreatorTop > 0) nextVarCreatorList.scrollTop = prevVarCreatorTop;
            const nextManualList = panel.querySelector('.aa-fp-manual-list');
            if (nextManualList) nextManualList.scrollTop = prevManualTop;
            updateManualSelectionUI(panel, false);
            if (focusedManual !== null && nextManualList) {
                const checkbox = Array.from(nextManualList.querySelectorAll('.aa-fp-manual-cb')).find((el) => el.value === focusedManual);
                if (checkbox) checkbox.focus({preventScroll:true});
            }

            panel.querySelectorAll('details[data-aa-section]').forEach((det) => {
                det.addEventListener('toggle', () => {
                    const sec = det.getAttribute('data-aa-section');
                    if (sec) filterSectionOpen[sec] = det.open;
                });
            });

            const refreshFilters = () => {
                saveFilterState();
                fullSync();
            };
            bindParameterFilterControls(panel, refreshFilters);
            bindNumericFilterControls(panel, refreshFilters);
            panel.querySelectorAll('.aa-rd-preset').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const preset = btn.getAttribute('data-preset') || 'all';
                    filterState.releaseDate = normalizeReleaseDateFilter({ ...filterState.releaseDate, preset });
                    if (isReleaseDateFilterActive(filterState.releaseDate)) requestReleaseDateData();
                    refreshFilters();
                });
            });
            panel.querySelector('#aa-rd-from')?.addEventListener('change', (e) => {
                filterState.releaseDate = normalizeReleaseDateFilter({ ...filterState.releaseDate, preset: 'custom', from: e.target.value });
                requestReleaseDateData();
                refreshFilters();
            });
            panel.querySelector('#aa-rd-to')?.addEventListener('change', (e) => {
                filterState.releaseDate = normalizeReleaseDateFilter({ ...filterState.releaseDate, preset: 'custom', to: e.target.value });
                requestReleaseDateData();
                refreshFilters();
            });
            panel.querySelector('#aa-rd-missing')?.addEventListener('change', (e) => {
                filterState.releaseDate = normalizeReleaseDateFilter({ ...filterState.releaseDate, includeMissing: e.target.checked });
                refreshFilters();
            });
            panel.querySelectorAll('input[name="aa-fp-license"]').forEach((el) => el.addEventListener('change', () => {
                if (!el.checked) return;
                filterState.license = normalizeLicenseFilter({...filterState.license, mode:el.value});
                refreshFilters();
            }));
            panel.querySelector('#aa-fp-license-link').addEventListener('click', () => {
                filterState.license.combinator = filterState.license.combinator === 'and' ? 'or' : 'and';
                refreshFilters();
            });

            panel.querySelector('#aa-fp-show-all-status')?.addEventListener('click', () => {
                location.href = buildShowAllStatusesUrl();
            });
            panel.querySelector('#aa-fp-reset-all').addEventListener('click', () => {
                const prev = JSON.stringify({ filterState, activePresetName, manualSearchTerm, manualSelectedOnly });
                filterState = createDefaultFilterState();
                manualSearchTerm = '';
                manualSelectedOnly = false;
                saveActivePresetName('');
                refreshFilters();
                showToast('All filters reset.', 'info', 6500, {
                    label: 'Undo',
                    onClick: () => restoreFilterUndoSnapshot(prev),
                });
            });

            panel.querySelector('#aa-fp-preset-select').addEventListener('change', (e) => {
                const name = e.target.value;
                if (!name) {
                    saveActivePresetName('');
                    withPreservedFocus(panel, () => renderFilterPanel(panel));
                    return;
                }
                if (applyView(name)) {
                    fullSync();
                    updateFloatingUI();
                    withPreservedFocus(panel, () => renderFilterPanel(panel));
                }
            });

            const savePreset = () => {
                const name = cleanText(panel.querySelector('#aa-fp-preset-name').value);
                if (!name) {
                    showToast('Enter a view or preset name first.', 'warning');
                    return;
                }
                const includeLayout = Boolean(panel.querySelector('#aa-fp-preset-include-layout')?.checked);
                saveView(name, { includeLayout });
                withPreservedFocus(panel, () => renderFilterPanel(panel));
                updateFloatingUI();
                showToast(`${includeLayout ? 'View' : 'Preset'} "${name}" saved.`, 'success');
            };
            panel.querySelector('#aa-fp-preset-save').addEventListener('click', savePreset);
            panel.querySelector('#aa-fp-preset-name').addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    savePreset();
                }
            });

            panel.querySelector('#aa-fp-preset-delete').addEventListener('click', () => {
                if (!activePresetName) return;
                const deletedName = activePresetName;
                const undo = deleteView(deletedName);
                if (!undo) return;
                withPreservedFocus(panel, () => renderFilterPanel(panel));
                updateFloatingUI();
                showToast(`Deleted "${deletedName}".`, 'info', 6500, {
                    label: 'Undo',
                    onClick: () => {
                        try {
                            savePresets(JSON.parse(undo.presets));
                            viewExtras = normalizeViewExtras(JSON.parse(undo.extras));
                            saveViewExtras();
                            saveActivePresetName(undo.active);
                            if (activePanel === 'filters') renderActivePanel();
                            updateFloatingUI();
                        } catch {
                            // ignore
                        }
                    },
                });
            });

            panel.querySelector('#aa-fp-creator-search').addEventListener('input', (e) => {
                creatorSearchTerm = e.target.value;
                withPreservedFocus(panel, () => renderFilterPanel(panel));
            });

            panel.querySelector('#aa-fp-creator-link').addEventListener('click', () => {
                filterState.creators.combinator = filterState.creators.combinator === 'or' ? 'and' : 'or';
                refreshFilters();
            });
            panel.querySelector('#aa-fp-creator-all').addEventListener('click', () => {
                filterState.creators = { ...filterState.creators, mode: 'all', selected: [] };
                refreshFilters();
            });
            panel.querySelector('#aa-fp-creator-none').addEventListener('click', () => {
                filterState.creators = { ...filterState.creators, mode: 'custom', selected: [] };
                refreshFilters();
            });
            panel.querySelectorAll('.aa-fp-creator-chip-rm').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const target = btn.getAttribute('data-creator');
                    filterState.creators = {
                        ...filterState.creators,
                        mode: 'custom',
                        selected: filterState.creators.selected.filter((c) => c !== target),
                    };
                    refreshFilters();
                });
            });
            panel.querySelectorAll('.aa-fp-creator-cb').forEach((cb) => {
                cb.addEventListener('change', () => {
                    const currentSet =
                        filterState.creators.mode === 'all' ? new Set(getSortedCreators()) : new Set(filterState.creators.selected);
                    if (cb.checked) currentSet.add(cb.value);
                    else currentSet.delete(cb.value);
                    const allList = getSortedCreators();
                    if (allList.length > 0 && allList.every((c) => currentSet.has(c))) {
                        filterState.creators = { ...filterState.creators, mode: 'all', selected: [] };
                    } else {
                        filterState.creators = { ...filterState.creators, mode: 'custom', selected: Array.from(currentSet) };
                    }
                    refreshFilters();
                });
            });

            panel.querySelector('#aa-fp-variant-match').addEventListener('click', () => {
                filterState.variants.matchMode = filterState.variants.matchMode === 'and' ? 'or' : 'and';
                refreshFilters();
            });
            panel.querySelector('#aa-fp-variant-link').addEventListener('click', () => {
                filterState.variants.combinator = filterState.variants.combinator === 'or' ? 'and' : 'or';
                refreshFilters();
            });
            panel.querySelector('#aa-fp-variant-all').addEventListener('click', () => {
                filterState.variants = { ...filterState.variants, mode: 'all', selected: [] };
                refreshFilters();
            });
            panel.querySelector('#aa-fp-variant-none').addEventListener('click', () => {
                filterState.variants = { ...filterState.variants, mode: 'custom', selected: [] };
                refreshFilters();
            });
            panel.querySelectorAll('.aa-fp-variant-cb').forEach((cb) => {
                cb.addEventListener('change', () => {
                    const currentSet =
                        filterState.variants.mode === 'all' ? new Set(getSortedVariants()) : new Set(filterState.variants.selected);
                    if (cb.checked) currentSet.add(cb.value);
                    else currentSet.delete(cb.value);
                    const allList = getSortedVariants();
                    if (allList.length > 0 && allList.every((v) => currentSet.has(v))) {
                        filterState.variants = { ...filterState.variants, mode: 'all', selected: [] };
                    } else {
                        filterState.variants = { ...filterState.variants, mode: 'custom', selected: Array.from(currentSet) };
                    }
                    refreshFilters();
                });
            });

            panel.querySelector('#aa-fp-variant-creator-reset')?.addEventListener('click', () => {
                filterState.variants = { ...filterState.variants, onlyCreators: [] };
                refreshFilters();
            });
            panel.querySelector('#aa-fp-variant-creator-search')?.addEventListener('input', (e) => {
                variantCreatorSearchTerm = e.target.value || '';
                withPreservedFocus(panel, () => renderFilterPanel(panel));
            });
            panel.querySelectorAll('.aa-fp-variant-creator-cb').forEach((cb) => {
                cb.addEventListener('change', () => {
                    const cur = Array.isArray(filterState.variants.onlyCreators) ? filterState.variants.onlyCreators.slice() : [];
                    const lower = cb.value.toLowerCase();
                    let next;
                    if (cb.checked) {
                        next = cur.some((c) => c.toLowerCase() === lower) ? cur : [...cur, cb.value];
                    } else {
                        next = cur.filter((c) => c.toLowerCase() !== lower);
                    }
                    filterState.variants = { ...filterState.variants, onlyCreators: next };
                    refreshFilters();
                });
            });

            panel.querySelector('#aa-fp-manual-mode').addEventListener('click', () => {
                const prevMode = filterState.manual.includeMode;
                for (const item of filterState.manual.items) {
                    if (item && item.mode !== 'include' && item.mode !== 'exclude') {
                        item.mode = prevMode === 'exclude' ? 'exclude' : 'include';
                    }
                }
                filterState.manual.includeMode = prevMode === 'include' ? 'exclude' : 'include';
                refreshFilters();
            });
            panel.querySelector('#aa-fp-manual-comb')?.addEventListener('click', () => {
                filterState.manual.combinator = filterState.manual.combinator === 'or' ? 'and' : 'or';
                refreshFilters();
            });
            panel.querySelector('#aa-fp-manual-active-rules')?.addEventListener('click', (e) => {
                const toggleBtn = e.target.closest('.aa-fp-manual-chip-toggle');
                if (toggleBtn) {
                    const targetName = toggleBtn.getAttribute('data-model');
                    if (!targetName) return;
                    const lower = targetName.toLowerCase();
                    for (const item of filterState.manual.items) {
                        if (item.name.toLowerCase() === lower) {
                            item.mode = getManualItemMode(item) === 'exclude' ? 'include' : 'exclude';
                        }
                    }
                    updateManualSelectionUI(panel, false);
                    refreshFilters();
                    return;
                }
                const rmBtn = e.target.closest('.aa-fp-manual-chip-rm');
                if (!rmBtn) return;
                const targetName = rmBtn.getAttribute('data-model');
                if (!targetName) return;
                filterState.manual.items = filterState.manual.items.filter((item) => item.name.toLowerCase() !== targetName.toLowerCase());
                updateManualSelectionUI(panel, manualSelectedOnly);
                refreshFilters();
            });
            const updateManual = (choices, enabled) => {
                filterState.manual.items = setManualModelSelection(filterState.manual.items, choices, enabled, enabled ? filterState.manual.includeMode : null);
                updateManualSelectionUI(panel, manualSelectedOnly);
                refreshFilters();
            };
            panel.querySelector('#aa-fp-manual-search').addEventListener('input', (e) => {
                manualSearchTerm = e.target.value;
                panel.querySelector('.aa-fp-manual-list').scrollTop = 0;
                updateManualSelectionUI(panel);
            });
            panel.querySelector('#aa-fp-manual-selected-only').addEventListener('change', (e) => {
                manualSelectedOnly = e.target.checked;
                updateManualSelectionUI(panel);
            });
            panel.querySelector('#aa-fp-manual-all').addEventListener('click', () => updateManual(manualModelChoices(), true));
            panel.querySelector('#aa-fp-manual-none').addEventListener('click', () => updateManual(manualModelChoices(), false));
            panel.querySelector('#aa-fp-manual-clear').addEventListener('click', () => {
                const prev = JSON.stringify({ filterState, activePresetName, manualSearchTerm, manualSelectedOnly });
                filterState.manual.items = [];
                updateManualSelectionUI(panel);
                refreshFilters();
                showToast('Cleared all manual model selections.', 'info', 6500, {
                    label: 'Undo',
                    onClick: () => restoreFilterUndoSnapshot(prev),
                });
            });
            panel.querySelector('.aa-fp-manual-list').addEventListener('change', (e) => {
                if (!e.target.matches('.aa-fp-manual-cb')) return;
                const choice = manualModelChoices().find((item) => item.name === e.target.value);
                if (choice) updateManual([choice], e.target.checked);
            });
            panel.querySelector('#aa-fp-manual-keyword').addEventListener('keydown', (e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const known = new Map(getSortedModels().map((name) => [name.toLowerCase(),name]));
                const names = e.target.value.split(/[\n,]+/).map(cleanText).filter(Boolean).map((name) => ({name:known.get(name.toLowerCase()) || name,known:known.has(name.toLowerCase())}));
                if (!names.length) return;
                e.target.value = '';
                filterState.manual.items = setManualModelSelection(filterState.manual.items, names, true, filterState.manual.includeMode);
                updateManualSelectionUI(panel);
                refreshFilters();
            });

            panel.querySelector('#aa-fp-special-all').addEventListener('click', () => {
                filterState.specialCases.forEach((it) => {
                    it.enabled = true;
                });
                refreshFilters();
            });
            panel.querySelector('#aa-fp-special-none').addEventListener('click', () => {
                filterState.specialCases.forEach((it) => {
                    it.enabled = false;
                });
                refreshFilters();
            });
            panel.querySelector('#aa-fp-special-clear').addEventListener('click', () => {
                const prev = JSON.stringify({ filterState, activePresetName, manualSearchTerm, manualSelectedOnly });
                filterState.specialCases = [];
                refreshFilters();
                showToast('Cleared all special cases.', 'info', 6500, {
                    label: 'Undo',
                    onClick: () => restoreFilterUndoSnapshot(prev),
                });
            });

            const addSpecial = () => {
                const inputEl = panel.querySelector('#aa-fp-special-model');
                const model = cleanText(inputEl.value);
                const variant = panel.querySelector('#aa-fp-special-variant').value || '__any__';
                if (!model) return;
                const exists = filterState.specialCases.some(
                    (it) => it.model.toLowerCase() === model.toLowerCase() && it.variant.toLowerCase() === variant.toLowerCase()
                );
                if (!exists) filterState.specialCases.push({ model, variant, enabled: true });
                inputEl.value = '';
                refreshFilters();
            };

            panel.querySelector('#aa-fp-special-add').addEventListener('click', addSpecial);
            panel.querySelector('#aa-fp-special-model').addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    addSpecial();
                }
            });
            panel.querySelectorAll('.aa-fp-special-cb').forEach((cb) => {
                cb.addEventListener('change', () => {
                    const idx = parseInt(cb.dataset.idx, 10);
                    if (filterState.specialCases[idx]) {
                        filterState.specialCases[idx].enabled = cb.checked;
                        refreshFilters();
                    }
                });
            });
            panel.querySelectorAll('.aa-fp-special-del').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.idx, 10);
                    if (!Number.isNaN(idx)) {
                        filterState.specialCases.splice(idx, 1);
                        refreshFilters();
                    }
                });
            });
        }

        function exportUserConfigObject() {
            return {
                schema: 'aa-leaderboard-helper-config',
                version: 2,
                exportedAt: new Date().toISOString(),
                intelligenceIndexVersion: detectIntelligenceIndexVersion(),
                showZakki: Boolean(showZakki),
                hideNative: Boolean(hideNative),
                compactHeaders: Boolean(compactHeaders),
                viewExtras: normalizeViewExtras(viewExtras),
                zakkiFields: {
                    order: [...zakkiFieldsConfig.order],
                    enabled: [...zakkiFieldsConfig.enabled],
                },
                filterState: normalizeFilterState(filterState),
                filterPresets: loadPresets(),
                activePreset: activePresetName || '',
                priorityModels: [...priorityModels],
                activeModels: activeModels.map((it) => ({ model: it.model, variant: it.variant })),
                filterEnabled: Boolean(filterEnabled),
                priorityEnabled: Boolean(priorityEnabled),
                activeEnabled: Boolean(activeEnabled),
                analysisPrefs: normalizeAnalysisPrefs(analysisPrefs),
            };
        }

        function validateConfigForImport(parsed) {
            const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
            if (!record(parsed)) throw new Error('Invalid JSON config format.');
            const own = (key) => Object.prototype.hasOwnProperty.call(parsed, key);
            if (own('schema') && parsed.schema !== 'aa-leaderboard-helper-config') throw new Error('Unknown config schema');
            if (own('version') && ![1, 2].includes(parsed.version)) throw new Error('Unsupported config version');
            const booleanKeys = ['showZakki', 'hideNative', 'compactHeaders', 'filterEnabled', 'priorityEnabled', 'activeEnabled'];
            const objectKeys = ['viewExtras', 'zakkiFields', 'filterState', 'filterPresets', 'analysisPrefs'];
            const keys = [...booleanKeys, ...objectKeys, 'activePreset', 'priorityModels', 'activeModels'];
            if (!keys.some(own)) throw new Error('JSON file does not contain an AA Leaderboard Helper configuration.');
            for (const key of booleanKeys) if (own(key) && typeof parsed[key] !== 'boolean') throw new Error('Invalid config field: ' + key);
            for (const key of objectKeys) if (own(key) && !record(parsed[key])) throw new Error('Invalid config field: ' + key);
            if (own('activePreset') && typeof parsed.activePreset !== 'string') throw new Error('Invalid config field: activePreset');
            if (own('priorityModels') && !Array.isArray(parsed.priorityModels)) throw new Error('Invalid config field: priorityModels');
            if (own('activeModels') && !Array.isArray(parsed.activeModels)) throw new Error('Invalid config field: activeModels');
            // Preserve legacy partial configs and let the existing normalizers handle
            // optional nested fields/unknown metrics. Never import arbitrary properties.
            return Object.fromEntries(keys.filter(own).map((key) => [key, parsed[key]]));
        }

        function importUserConfigObject(parsed, { mergePresets = false } = {}) {
            parsed = validateConfigForImport(parsed);
            const next = {};
            const writes = new Map();
            const stage = (key, value, serialized = JSON.stringify(value)) => {
                next[key] = value;
                writes.set(KEYS[key], serialized);
            };
            for (const key of ['showZakki', 'hideNative', 'compactHeaders', 'filterEnabled', 'priorityEnabled', 'activeEnabled']) {
                if (typeof parsed[key] === 'boolean') stage(key, parsed[key], String(parsed[key]));
            }
            if (parsed.viewExtras) stage('viewExtras', normalizeViewExtras({ ...(mergePresets ? viewExtras : {}), ...parsed.viewExtras }));
            if (parsed.zakkiFields) stage('zakkiFields', normalizeZakkiFieldsConfig(parsed.zakkiFields));
            if (parsed.filterState) stage('filterState', normalizeFilterState(parsed.filterState));
            if (parsed.filterPresets) {
                const normalizedPresets = Object.create(null);
                if (mergePresets) {
                    for (const [name, rawPreset] of Object.entries(loadPresets())) normalizedPresets[name] = normalizeFilterState(rawPreset);
                }
                for (const [name, rawPreset] of Object.entries(parsed.filterPresets)) {
                    const cleanName = cleanText(name);
                    if (cleanName && rawPreset && typeof rawPreset === 'object' && !Array.isArray(rawPreset)) {
                        normalizedPresets[cleanName] = normalizeFilterState(rawPreset);
                    }
                }
                stage('filterPresets', normalizedPresets);
            }
            if (typeof parsed.activePreset === 'string') {
                const presets = next.filterPresets || loadPresets();
                const active = parsed.activePreset && Object.prototype.hasOwnProperty.call(presets, parsed.activePreset) ? parsed.activePreset : '';
                stage('activePreset', active, active);
            }
            if (parsed.priorityModels) stage('priorityModels', normalizePriorityModels(parsed.priorityModels));
            if (parsed.activeModels) stage('activeModels', normalizeActiveModels(parsed.activeModels));
            if (parsed.analysisPrefs) stage('analysisPrefs', normalizeAnalysisPrefs(parsed.analysisPrefs));

            // Do not publish in-memory state or schedule cloud sync until all writes
            // succeed. This also prevents malformed imports from being partly applied.
            const changed = commitConfigStorage(writes);
            showZakki = next.showZakki ?? showZakki;
            hideNative = next.hideNative ?? hideNative;
            compactHeaders = next.compactHeaders ?? compactHeaders;
            viewExtras = next.viewExtras ?? viewExtras;
            zakkiFieldsConfig = next.zakkiFields ?? zakkiFieldsConfig;
            filterState = next.filterState ?? filterState;
            activePresetName = next.activePreset ?? activePresetName;
            priorityModels = next.priorityModels ?? priorityModels;
            activeModels = next.activeModels ?? activeModels;
            filterEnabled = next.filterEnabled ?? filterEnabled;
            priorityEnabled = next.priorityEnabled ?? priorityEnabled;
            activeEnabled = next.activeEnabled ?? activeEnabled;
            analysisPrefs = next.analysisPrefs ?? analysisPrefs;

            analysisDirty = false;
            analysisDraft = null;
            if (customSortCol !== null && (!showZakki || !zakkiFieldsConfig.enabled.includes(customSortCol))) {
                customSortCol = null;
                customSortDir = null;
                const table = typeof document !== 'undefined' ? getTable() : null;
                if (table) restoreOriginalDomOrder(table);
            }
            applyBodyStateClasses();
            if (changed) notifyConfigWritten(writes.keys().next().value);
        }

        let configPanelStatus = null; // { ok: boolean, text: string } | null

        function reloadStateFromStorage() {
            const rawShowZakki = safeGetStorage(KEYS.showZakki);
            if (rawShowZakki !== null) showZakki = rawShowZakki !== 'false';
            const rawHideNative = safeGetStorage(KEYS.hideNative);
            if (rawHideNative !== null) hideNative = rawHideNative === 'true';
            const rawCompactHeaders = safeGetStorage(KEYS.compactHeaders);
            if (rawCompactHeaders !== null) compactHeaders = rawCompactHeaders === 'true';
            const rawViewExtras = safeGetStorage(KEYS.viewExtras);
            if (rawViewExtras) {
                try { viewExtras = normalizeViewExtras(JSON.parse(rawViewExtras)); } catch { /* ignore */ }
            }
            const rawFields = safeGetStorage(KEYS.zakkiFields);
            if (rawFields) {
                try { zakkiFieldsConfig = normalizeZakkiFieldsConfig(JSON.parse(rawFields)); } catch { /* ignore */ }
            }
            const rawFilter = safeGetStorage(KEYS.filterState);
            if (rawFilter) {
                try { filterState = normalizeFilterState(JSON.parse(rawFilter)); } catch { /* ignore */ }
            }
            const rawPreset = safeGetStorage(KEYS.activePreset);
            if (rawPreset !== null) activePresetName = rawPreset;
            const rawPriority = safeGetStorage(KEYS.priorityModels);
            if (rawPriority) {
                try {
                    const parsed = JSON.parse(rawPriority);
                    if (Array.isArray(parsed)) priorityModels = Array.from(new Set(parsed.map((x) => cleanText(x)).filter(Boolean)));
                } catch { /* ignore */ }
            }
            const rawActive = safeGetStorage(KEYS.activeModels);
            if (rawActive) {
                try {
                    activeModels = normalizeActiveModels(JSON.parse(rawActive));
                } catch { /* ignore */ }
            }
            const rawFilterEnabled = safeGetStorage(KEYS.filterEnabled);
            if (rawFilterEnabled !== null) filterEnabled = rawFilterEnabled !== 'false';
            const rawPriorityEnabled = safeGetStorage(KEYS.priorityEnabled);
            if (rawPriorityEnabled !== null) priorityEnabled = rawPriorityEnabled !== 'false';
            const rawActiveEnabled = safeGetStorage(KEYS.activeEnabled);
            if (rawActiveEnabled !== null) activeEnabled = rawActiveEnabled !== 'false';
            const rawAnalysis = safeGetStorage(KEYS.analysisPrefs);
            if (rawAnalysis) {
                try { analysisPrefs = normalizeAnalysisPrefs(JSON.parse(rawAnalysis)); } catch { /* ignore */ }
            }
            const rawDock = safeGetStorage(KEYS.dockCollapsed);
            if (rawDock !== null) dockCollapsed = rawDock === 'true';
            analysisDirty = false;
            analysisDraft = null;
            if (customSortCol && !zakkiFieldsConfig.enabled.includes(customSortCol)) {
                customSortCol = null;
                customSortDir = null;
            }
            if (typeof document !== 'undefined' && document.body) {
                applyBodyStateClasses();
            }
        }

        function renderConfigPanel(panel) {
            const prevBody = panel.querySelector('.aa-panel-scroll');
            const prevBodyTop = prevBody ? prevBody.scrollTop : 0;
            const prevPasteEl = panel.querySelector('#aa-cfg-paste-input');
            const prevPasteVal = prevPasteEl ? prevPasteEl.value : '';
            const prevPasteSelStart = prevPasteEl ? prevPasteEl.selectionStart : null;
            const prevPasteSelEnd = prevPasteEl ? prevPasteEl.selectionEnd : null;

            const cfgObj = exportUserConfigObject();
            const jsonStr = JSON.stringify(cfgObj, null, 2);
            const presetCount = Object.keys(cfgObj.filterPresets || {}).length;
            const activeFieldsCount = getActiveZakkiFields().length;
            const activeFiltersCount = countActiveFilterSections();
            const syncInfo = getStorageSyncInfo();

            const statusHtml = configPanelStatus
                ? `<div class="zk-alert ${configPanelStatus.ok ? 'zk-alert--success' : 'zk-alert--danger'}">${escapeHtml(configPanelStatus.text)}</div>`
                : '';

            const gh = normalizeGitHubSyncConfig(githubSyncConfig);
            const draft = githubSyncFormDraft || gh;
            const currentMode = draft.mode === 'repo' ? 'repo' : 'gist';
            const hasToken = Boolean(gh.token);
            const updateVersion = getAvailableUpdateVersion();
            const hasUpdate = Boolean(updateVersion);
            const unsynced = hasUnsyncedLocalChanges();
            const isGistConnected = currentMode === 'gist' && hasToken && Boolean(gh.gistId);
            const syncBadge = pendingSyncConflict
                ? { cls: 'zk-badge--warning', text: 'Conflict' }
                : lastSyncErrorText
                  ? { cls: 'zk-badge--warning', text: 'Sync error' }
                  : unsynced
                    ? { cls: 'zk-badge--warning', text: 'Unsynced changes' }
                    : gh.lastSyncAt && hasToken
                      ? { cls: 'zk-badge--success', text: 'Synced' }
                      : { cls: 'zk-badge--neutral', text: hasToken ? 'Ready' : 'Setup needed' };
            const lastSyncStr = gh.lastSyncAt
                ? `${gh.lastSyncAction === 'push' ? 'Pushed' : gh.lastSyncAction === 'pull' ? 'Pulled' : 'Checked'} ${new Date(gh.lastSyncAt).toLocaleString()}`
                : 'Never synced yet';

            const conflictHtml = pendingSyncConflict
                ? `<div class="zk-card" style="border-color:#f59e0b;background:#fffbeb;">
                      <div class="zk-card__head">
                          <span class="zk-card__title" style="color:#92400e;">Sync Conflict Detected</span>
                          <span class="zk-badge zk-badge--warning">Action needed</span>
                      </div>
                      <div class="zk-hint" style="color:#78350f;">
                          Both your local device and <strong>${escapeHtml(pendingSyncConflict.sourceLabel || 'remote')}</strong> changed since the last sync.
                          <br/>Differences: <strong>${escapeHtml(pendingSyncConflict.summary)}</strong>
                      </div>
                      <div class="zk-row" style="flex-wrap:wrap;gap:6px;">
                          <button type="button" id="aa-gh-conflict-merge" class="zk-btn zk-btn--sm zk-btn--primary" ${githubSyncBusy ? 'disabled' : ''}>Merge presets + Pull &amp; Push</button>
                          <button type="button" id="aa-gh-conflict-pull" class="zk-btn zk-btn--sm" ${githubSyncBusy ? 'disabled' : ''}>Use Remote (Pull)</button>
                          <button type="button" id="aa-gh-conflict-push" class="zk-btn zk-btn--sm" ${githubSyncBusy ? 'disabled' : ''}>Keep Local (Push)</button>
                          <button type="button" id="aa-gh-conflict-dismiss" class="zk-btn zk-btn--sm zk-btn--ghost">Dismiss</button>
                      </div>
                  </div>`
                : '';

            panel.innerHTML = `
                <div class="zk-panel-head">
                    <div class="zk-panel-head__meta">
                        <span class="zk-badge ${syncBadge.cls}">${escapeHtml(syncBadge.text)}</span>
                        <span class="zk-badge ${syncInfo.cloudSyncReady ? 'zk-badge--success' : 'zk-badge--neutral'}">${syncInfo.cloudSyncReady ? 'GM Storage' : 'Local Storage'}</span>
                        <span class="zk-badge zk-badge--neutral">${presetCount} presets</span>
                    </div>
                </div>
                <div class="aa-panel-scroll">
                    ${statusHtml}
                    ${conflictHtml}
                    ${
                        !IS_EXPORTED_SNAPSHOT
                            ? `<div class="zk-card" id="aa-script-updates">
                                  <div class="zk-card__head">
                                      <span class="zk-card__title">Script updates</span>
                                      <span class="zk-badge ${hasUpdate ? 'zk-badge--warning' : 'zk-badge--neutral'}">${hasUpdate ? `v${escapeHtml(updateVersion)} available` : `v${escapeHtml(SCRIPT_VERSION)}`}</span>
                                  </div>
                                  <div class="zk-hint">
                                      ${gh.lastScriptCheckAt ? `Last checked ${escapeHtml(new Date(gh.lastScriptCheckAt).toLocaleString())}. ` : ''}Public repo updates work natively via Tampermonkey (<code>@updateURL</code>) with no token needed. Also checks automatically every 6 hours.
                                  </div>
                                  <div class="zk-row" style="flex-wrap:wrap;gap:6px;">
                                      ${hasUpdate ? `<button type="button" id="aa-gh-install-script" class="zk-btn zk-btn--sm zk-btn--primary">Install v${escapeHtml(updateVersion)}</button><button type="button" id="aa-gh-download-script" class="zk-btn zk-btn--sm">Download .user.js</button>` : ''}
                                      <button type="button" id="aa-gh-check-script" class="zk-btn zk-btn--sm" ${githubSyncBusy ? 'disabled' : ''}>Check now</button>
                                  </div>
                                  <details ${draft.updateToken ? 'open' : ''}>
                                      <summary class="zk-hint" style="cursor:pointer;">Private repository token (optional — not needed for public repos)</summary>
                                      <label class="zk-field" style="margin-top:6px;">
                                          <span class="zk-field__label">Update token (read-only, only if repo is private)</span>
                                          <span class="zk-row" style="flex-wrap:nowrap;">
                                              <input id="aa-gh-update-token" class="zk-input" style="flex:1;min-width:0;" type="password" autocomplete="off" value="${escapeHtml(draft.updateToken || '')}" placeholder="github_pat_..." />
                                              <button type="button" id="aa-gh-update-save" class="zk-btn zk-btn--sm">Save &amp; check</button>
                                          </span>
                                          <span class="zk-hint"><a href="${GITHUB_FINE_GRAINED_TOKEN_URL}" target="_blank" rel="noopener noreferrer" style="color:var(--zk-accent-text);text-decoration:underline;">Create a fine-grained token ↗</a> for <code>${escapeHtml(gh.repo)}</code> with <strong>Contents: Read-only</strong>. Stays in this browser and is never exported or synced.</span>
                                      </label>
                                  </details>
                              </div>`
                            : ''
                    }
                    ${
                        !IS_EXPORTED_SNAPSHOT
                            ? `<div class="zk-card zk-card--accent">
                                  <div class="zk-card__head">
                                      <span class="zk-card__title">Cloud Config Sync (GitHub)</span>
                                  </div>
                                  <div class="zk-hint">
                                      ${
                                          currentMode === 'gist'
                                              ? `Mode: <strong>Secret Gist</strong>${gh.gistId ? ` (<code>${escapeHtml(gh.gistId.slice(0, 10))}…</code> · <a href="https://gist.github.com/${encodeURIComponent(gh.gistId)}" target="_blank" rel="noopener noreferrer" style="color:var(--zk-accent-text);text-decoration:underline;">Open Gist ↗</a>)` : ' (auto-created on first connect)'}`
                                              : `Mode: <strong>GitHub Repo</strong> (<code>${escapeHtml(gh.repo)}</code> · ${escapeHtml(gh.branch)})`
                                      }
                                      <br/>${escapeHtml(lastSyncStr)}
                                      ${gh.autoSync ? ` • <strong>Auto-Sync ON (${escapeHtml(String(gh.autoSyncDelaySec))}s)</strong>` : gh.autoPull ? ' • <strong>Auto-pull ON</strong>' : ''}
                                  </div>
                                  <div class="zk-row" style="flex-wrap:wrap;gap:6px;">
                                      <button type="button" id="aa-gh-smart-sync" class="zk-btn zk-btn--sm zk-btn--primary" ${githubSyncBusy ? 'disabled' : ''} title="Automatically pull remote updates or push local changes (safe conflict detection)">${githubSyncBusy ? 'Syncing…' : 'Smart Sync now'}</button>
                                      <button type="button" id="aa-gh-pull" class="zk-btn zk-btn--sm" ${githubSyncBusy ? 'disabled' : ''}>Pull</button>
                                      <button type="button" id="aa-gh-push" class="zk-btn zk-btn--sm" ${githubSyncBusy ? 'disabled' : ''}>Push</button>
                                      ${hasToken ? `<button type="button" id="aa-gh-copy-pair" class="zk-btn zk-btn--sm" title="Copy a 1-click Pairing Code to connect your other devices with 1 paste (contains your GitHub token)">Copy Pairing Code</button>` : ''}
                                  </div>

                                  <details ${!hasToken ? 'open' : ''}>
                                      <summary class="zk-hint" style="cursor:pointer;font-weight:600;">
                                          ${hasToken ? 'Pair from another device (1-Click Pairing Code)' : 'Already set up on another device? Paste Pairing Code (1 click)'}
                                      </summary>
                                      <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
                                          <div class="zk-hint">Copy the <strong>Pairing Code</strong> from your already-configured device, paste it below, and click <strong>Pair &amp; Sync</strong> — no manual token or Gist setup needed.</div>
                                          <div class="zk-row" style="flex-wrap:nowrap;gap:6px;">
                                              <input id="aa-gh-pair-input" class="zk-input" style="flex:1;min-width:0;" type="password" autocomplete="off" placeholder="AA-PAIR-1:..." />
                                              <button type="button" id="aa-gh-apply-pair" class="zk-btn zk-btn--sm zk-btn--primary" ${githubSyncBusy ? 'disabled' : ''}>Pair &amp; Sync</button>
                                          </div>
                                      </div>
                                  </details>

                                  <details ${!isGistConnected && !(currentMode === 'repo' && hasToken) ? 'open' : ''}>
                                      <summary class="zk-hint" style="cursor:pointer;font-weight:600;">
                                          ${currentMode === 'gist' ? (isGistConnected ? 'Secret Gist setup & settings (Connected ✓)' : 'Guided Secret Gist Setup (2 easy steps)') : 'GitHub Repo Sync settings'}
                                      </summary>
                                      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">
                                          <div class="zk-row" style="gap:6px;align-items:center;">
                                              <span class="zk-hint" style="font-weight:600;">Sync provider:</span>
                                              <div class="zk-seg" role="group" aria-label="Sync provider">
                                                  <button type="button" id="aa-gh-mode-gist" class="zk-seg__btn ${currentMode === 'gist' ? 'is-active' : ''}">Secret Gist (Recommended)</button>
                                                  <button type="button" id="aa-gh-mode-repo" class="zk-seg__btn ${currentMode === 'repo' ? 'is-active' : ''}">GitHub Repo</button>
                                              </div>
                                          </div>

                                          ${
                                              currentMode === 'gist'
                                                  ? `<div style="background:var(--zk-surface);border:1px solid var(--zk-border);border-radius:8px;padding:9px 10px;display:flex;flex-direction:column;gap:7px;">
                                                        <div class="zk-hint" style="color:var(--zk-text);font-weight:600;">Panduan Cepat Setup Secret Gist (Cukup 1 Token, Gist dibuat otomatis!):</div>
                                                        <ol class="zk-hint" style="margin:0 0 0 18px;padding:0;display:flex;flex-direction:column;gap:5px;">
                                                            <li>
                                                                Klik tombol di bawah untuk membuka GitHub dengan scope <code>gist</code> <strong>sudah otomatis tercentang</strong> → scroll ke bawah → klik <strong>Generate token</strong> → copy token (<code>ghp_...</code>).
                                                                <div class="zk-row" style="margin-top:4px;flex-wrap:wrap;gap:6px;">
                                                                    <a href="${GITHUB_GIST_TOKEN_CREATE_URL}" target="_blank" rel="noopener noreferrer" class="zk-btn zk-btn--sm zk-btn--primary" style="text-decoration:none;display:inline-flex;align-items:center;">1. Buat GitHub Token (scope gist) ↗</a>
                                                                    <a href="${GITHUB_FINE_GRAINED_TOKEN_URL}" target="_blank" rel="noopener noreferrer" class="zk-btn zk-btn--sm zk-btn--ghost" style="text-decoration:none;display:inline-flex;align-items:center;" title="Alternatif Fine-grained PAT: pilih Account permissions → Gists: Read and write">Fine-grained PAT ↗</a>
                                                                </div>
                                                            </li>
                                                            <li>Paste token di kotak bawah, lalu klik <strong>Connect &amp; Auto-Setup</strong>. Aplikasi akan <strong>otomatis membuat Secret Gist baru</strong> (atau otomatis menemukan Gist Anda yang sudah ada jika di device kedua).</li>
                                                            <li>Aktifkan <strong>Auto-Sync (2-way)</strong> agar perubahan otomatis tersimpan ke cloud &amp; otomatis ter-pull saat buka halaman.</li>
                                                        </ol>
                                                    </div>`
                                                  : ''
                                          }

                                          <label style="display:flex;flex-direction:column;gap:3px;">
                                              <span class="zk-hint">${currentMode === 'gist' ? 'GitHub Personal Access Token (scope: gist — local only, never exported)' : 'GitHub Fine-grained PAT (Contents: Read & Write — local only, never exported)'}</span>
                                              <div class="zk-row" style="gap:4px;">
                                                  <input id="aa-gh-token" class="zk-input" style="flex:1;" type="password" autocomplete="off" value="${escapeHtml(draft.token || '')}" placeholder="${currentMode === 'gist' ? 'ghp_... or github_pat_...' : 'github_pat_...'}" />
                                                  <button type="button" id="aa-gh-token-toggle" class="zk-btn zk-btn--sm zk-btn--ghost">Show</button>
                                              </div>
                                          </label>

                                          ${
                                              currentMode === 'gist'
                                                  ? `<label style="display:flex;flex-direction:column;gap:3px;">
                                                        <span class="zk-hint">Secret Gist ID <span style="opacity:0.75;">(opsional — biarkan kosong untuk auto-create / auto-discover)</span></span>
                                                        <input id="aa-gh-gist-id" class="zk-input" type="text" value="${escapeHtml(draft.gistId || '')}" placeholder="Kosongkan (otomatis terisi) atau paste Gist ID / URL" />
                                                    </label>`
                                                  : `<div class="zk-row" style="gap:6px;">
                                                        <label style="flex:2;display:flex;flex-direction:column;gap:3px;">
                                                            <span class="zk-hint">Repository (owner/repo)</span>
                                                            <input id="aa-gh-repo" class="zk-input" type="text" value="${escapeHtml(draft.repo || gh.repo)}" placeholder="owner/repo" />
                                                        </label>
                                                        <label style="flex:1;display:flex;flex-direction:column;gap:3px;">
                                                            <span class="zk-hint">Branch</span>
                                                            <input id="aa-gh-branch" class="zk-input" type="text" value="${escapeHtml(draft.branch || gh.branch)}" placeholder="main" />
                                                        </label>
                                                    </div>
                                                    <label style="display:flex;flex-direction:column;gap:3px;">
                                                        <span class="zk-hint">Config file path</span>
                                                        <input id="aa-gh-config-path" class="zk-input" type="text" value="${escapeHtml(draft.configPath || gh.configPath)}" />
                                                    </label>`
                                          }

                                          <details>
                                              <summary class="zk-hint" style="cursor:pointer;">Userscript update source (${escapeHtml(draft.repo || gh.repo)})</summary>
                                              <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
                                                  ${
                                                      currentMode === 'gist'
                                                          ? `<div class="zk-row" style="gap:6px;">
                                                                <label style="flex:2;display:flex;flex-direction:column;gap:3px;">
                                                                    <span class="zk-hint">Userscript Repo (owner/repo)</span>
                                                                    <input id="aa-gh-repo" class="zk-input" type="text" value="${escapeHtml(draft.repo || gh.repo)}" placeholder="owner/repo" />
                                                                </label>
                                                                <label style="flex:1;display:flex;flex-direction:column;gap:3px;">
                                                                    <span class="zk-hint">Branch</span>
                                                                    <input id="aa-gh-branch" class="zk-input" type="text" value="${escapeHtml(draft.branch || gh.branch)}" placeholder="main" />
                                                                </label>
                                                            </div>`
                                                          : ''
                                                  }
                                                  <label style="display:flex;flex-direction:column;gap:3px;">
                                                      <span class="zk-hint">Userscript file path (for Check Update)</span>
                                                      <input id="aa-gh-script-path" class="zk-input" type="text" value="${escapeHtml(draft.scriptPath || gh.scriptPath)}" />
                                                  </label>
                                              </div>
                                          </details>

                                          <div style="display:flex;flex-direction:column;gap:4px;">
                                              <div class="zk-row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                                                  <label class="zk-check" style="padding:2px 4px;flex:1;">
                                                      <input id="aa-gh-autosync" type="checkbox" ${draft.autoSync ? 'checked' : ''} />
                                                      <span><strong>Auto-Sync (2-way)</strong> — auto-pull on load &amp; auto-push after delay</span>
                                                  </label>
                                                  <label class="zk-row" style="gap:4px;align-items:center;" title="Debounce delay before auto-pushing local changes (2–300 seconds)">
                                                      <span class="zk-hint">Delay (s)</span>
                                                      <input id="aa-gh-autosync-delay" class="zk-input" type="number" min="2" max="300" step="1" style="width:66px;height:26px;padding:0 6px;" value="${escapeHtml(String(draft.autoSyncDelaySec ?? gh.autoSyncDelaySec ?? 6))}" />
                                                  </label>
                                              </div>
                                              <label class="zk-check" style="padding:2px 4px;">
                                                  <input id="aa-gh-autopull" type="checkbox" ${draft.autoPull ? 'checked' : ''} />
                                                  <span>Auto-pull only on page load (read-only sync)</span>
                                              </label>
                                          </div>

                                          <div class="zk-row" style="flex-wrap:wrap;gap:6px;justify-content:flex-end;">
                                              <button type="button" id="aa-gh-test" class="zk-btn zk-btn--sm" ${githubSyncBusy ? 'disabled' : ''}>Test connection</button>
                                              <button type="button" id="aa-gh-save" class="zk-btn zk-btn--sm">Save</button>
                                              ${
                                                  currentMode === 'gist'
                                                      ? `<button type="button" id="aa-gh-connect-setup" class="zk-btn zk-btn--sm zk-btn--primary" ${githubSyncBusy ? 'disabled' : ''}>2. Connect &amp; Auto-Setup</button>`
                                                      : ''
                                              }
                                          </div>
                                      </div>
                                  </details>
                              </div>`
                            : ''
                    }
                    <div class="zk-card">
                        <span class="zk-card__title">1. Export config</span>
                        <div class="zk-hint">
                            Includes: <strong>Zakki</strong> (${showZakki ? 'ON' : 'OFF'}),
                            <strong>Hide Native</strong> (${hideNative ? 'ON' : 'OFF'}),
                            <strong>${activeFieldsCount}</strong> Zakki fields &amp; order,
                            <strong>Filter</strong> (${filterEnabled ? 'ON' : 'OFF'}, ${activeFiltersCount} active),
                            <strong>${presetCount}</strong> presets,
                            <strong>Active</strong> (${activeEnabled ? 'ON' : 'OFF'}, ${activeModels.length} models), and
                            <strong>Priority</strong> (${priorityEnabled ? 'ON' : 'OFF'}, ${priorityModels.length} models).
                        </div>
                        <div class="zk-row">
                            <button type="button" id="aa-cfg-download" class="zk-btn zk-btn--sm zk-btn--primary">Download config (.json)</button>
                            <button type="button" id="aa-cfg-copy" class="zk-btn zk-btn--sm">Copy JSON</button>
                        </div>
                    </div>

                    <div class="zk-card">
                        <span class="zk-card__title">2. Import config</span>
                        <div class="zk-hint">Choose an exported <code>.json</code> file from another device, or paste JSON directly below.</div>
                        <div class="zk-row">
                            <input type="file" id="aa-cfg-file-input" accept=".json,application/json" hidden />
                            <button type="button" id="aa-cfg-upload-btn" class="zk-btn zk-btn--sm">Upload config (.json)</button>
                        </div>
                        <textarea id="aa-cfg-paste-input" class="zk-textarea" rows="5" placeholder="Or paste JSON config here..."></textarea>
                        <div class="zk-row" style="justify-content:flex-end;">
                            <button type="button" id="aa-cfg-paste-apply" class="zk-btn zk-btn--sm zk-btn--primary">Apply pasted JSON</button>
                        </div>
                    </div>
                </div>
            `;

            const nextBody = panel.querySelector('.aa-panel-scroll');
            if (nextBody && prevBodyTop > 0) nextBody.scrollTop = prevBodyTop;

            const readGitHubFormValues = () => {
                const base = githubSyncFormDraft || normalizeGitHubSyncConfig(githubSyncConfig);
                const valOf = (sel, fallback) => {
                    const el = panel.querySelector(sel);
                    return el ? el.value : fallback;
                };
                const chkOf = (sel, fallback) => {
                    const el = panel.querySelector(sel);
                    return el ? Boolean(el.checked) : Boolean(fallback);
                };
                return {
                    ...base,
                    mode: currentMode,
                    token: valOf('#aa-gh-token', base.token),
                    gistId: valOf('#aa-gh-gist-id', base.gistId),
                    repo: valOf('#aa-gh-repo', base.repo),
                    branch: valOf('#aa-gh-branch', base.branch),
                    configPath: valOf('#aa-gh-config-path', base.configPath),
                    scriptPath: valOf('#aa-gh-script-path', base.scriptPath),
                    updateToken: valOf('#aa-gh-update-token', base.updateToken),
                    autoSync: chkOf('#aa-gh-autosync', base.autoSync),
                    autoSyncDelaySec: valOf('#aa-gh-autosync-delay', base.autoSyncDelaySec),
                    autoPull: chkOf('#aa-gh-autopull', base.autoPull),
                };
            };

            const syncDraftFromInputs = () => {
                githubSyncFormDraft = readGitHubFormValues();
            };

            ['#aa-gh-token', '#aa-gh-gist-id', '#aa-gh-repo', '#aa-gh-branch', '#aa-gh-config-path', '#aa-gh-script-path', '#aa-gh-update-token', '#aa-gh-autosync-delay'].forEach((sel) => {
                panel.querySelector(sel)?.addEventListener('input', syncDraftFromInputs);
            });
            ['#aa-gh-autosync', '#aa-gh-autopull'].forEach((sel) => {
                panel.querySelector(sel)?.addEventListener('change', syncDraftFromInputs);
            });

            const persistGitHubForm = ({ showFeedback = true } = {}) => {
                const formVals = readGitHubFormValues();
                const previousConfig = githubSyncConfig;
                const prevGistId = githubSyncConfig.gistId;
                const prevMode = githubSyncConfig.mode;
                const previousUpdateTarget = getScriptContentsApiUrl(githubSyncConfig);
                const previousUpdateToken = githubSyncConfig.updateToken || githubSyncConfig.token;
                githubSyncConfig = normalizeGitHubSyncConfig({
                    ...githubSyncConfig,
                    ...formVals,
                    ...(formVals.mode !== prevMode || normalizeGistId(formVals.gistId) !== prevGistId
                        ? { lastRemoteEtag: '', lastSyncedHash: '' }
                        : {}),
                });
                const targetChanged = previousUpdateTarget !== getScriptContentsApiUrl(githubSyncConfig) || previousUpdateToken !== (githubSyncConfig.updateToken || githubSyncConfig.token);
                if (targetChanged) {
                    githubSyncConfig.lastRemoteVersion = '';
                    githubSyncConfig.lastScriptCheckAt = '';
                }
                if (!saveGitHubSyncConfig()) {
                    githubSyncConfig = previousConfig;
                    githubSyncFormDraft = formVals;
                    configPanelStatus = { ok: false, text: 'Could not save Sync settings. Check browser storage and retry.' };
                    renderActivePanel();
                    return false;
                }
                if (targetChanged) {
                    remoteScriptCheck = null;
                    scriptCheckRetryAt = 0;
                }
                githubSyncFormDraft = null;
                if (showFeedback) {
                    const label = githubSyncConfig.mode === 'gist' ? 'Secret Gist' : githubSyncConfig.repo;
                    configPanelStatus = { ok: true, text: `Saved Sync settings (${label}).` };
                    showToast('Saved Sync settings.', 'success');
                }
                return true;
            };

            panel.querySelector('#aa-gh-mode-gist')?.addEventListener('click', () => {
                githubSyncFormDraft = { ...readGitHubFormValues(), mode: 'gist' };
                renderActivePanel();
            });
            panel.querySelector('#aa-gh-mode-repo')?.addEventListener('click', () => {
                githubSyncFormDraft = { ...readGitHubFormValues(), mode: 'repo' };
                renderActivePanel();
            });

            panel.querySelector('#aa-gh-token-toggle')?.addEventListener('click', (e) => {
                const inp = panel.querySelector('#aa-gh-token');
                if (!inp) return;
                const isPwd = inp.type === 'password';
                inp.type = isPwd ? 'text' : 'password';
                e.currentTarget.textContent = isPwd ? 'Hide' : 'Show';
            });
            panel.querySelector('#aa-gh-save')?.addEventListener('click', () => {
                persistGitHubForm({ showFeedback: true });
                renderActivePanel();
                updateFloatingUI();
            });
            panel.querySelector('#aa-gh-test')?.addEventListener('click', () => {
                if (!persistGitHubForm({ showFeedback: false })) return;
                testGitHubSyncConnection({ autoSetup: false });
            });
            panel.querySelector('#aa-gh-connect-setup')?.addEventListener('click', () => {
                if (!persistGitHubForm({ showFeedback: false })) return;
                testGitHubSyncConnection({ autoSetup: true });
            });
            panel.querySelector('#aa-gh-smart-sync')?.addEventListener('click', () => {
                if (githubSyncFormDraft && !persistGitHubForm({ showFeedback: false })) return;
                smartSyncConfig();
            });
            panel.querySelector('#aa-gh-pull')?.addEventListener('click', () => {
                if (githubSyncFormDraft && !persistGitHubForm({ showFeedback: false })) return;
                pullConfigFromGitHub({ force: true });
            });
            panel.querySelector('#aa-gh-push')?.addEventListener('click', () => {
                if (githubSyncFormDraft && !persistGitHubForm({ showFeedback: false })) return;
                pushConfigToGitHub({ force: true });
            });
            panel.querySelector('#aa-gh-copy-pair')?.addEventListener('click', async () => {
                try {
                    if (githubSyncFormDraft && !persistGitHubForm({ showFeedback: false })) return;
                    const code = encodeDevicePairingCode(githubSyncConfig);
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        await navigator.clipboard.writeText(code);
                        configPanelStatus = {
                            ok: true,
                            text: 'Pairing Code copied! Paste it in Config → Cloud Config Sync on your other devices (keep private — contains your GitHub token).',
                        };
                        showToast('Pairing Code copied! Paste on your other devices to connect in 1 click.', 'success', 6000);
                    } else {
                        window.prompt('Copy this Pairing Code (keep private — contains your GitHub token):', code);
                    }
                    renderActivePanel();
                } catch (err) {
                    const msg = err?.message || 'Could not create Pairing Code.';
                    configPanelStatus = { ok: false, text: msg };
                    showToast(msg, 'error', 5000);
                    renderActivePanel();
                }
            });
            const triggerApplyPairing = () => {
                const inp = panel.querySelector('#aa-gh-pair-input');
                applyDevicePairingCode(inp ? inp.value : '');
            };
            panel.querySelector('#aa-gh-apply-pair')?.addEventListener('click', triggerApplyPairing);
            panel.querySelector('#aa-gh-pair-input')?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    triggerApplyPairing();
                }
            });
            panel.querySelector('#aa-gh-conflict-merge')?.addEventListener('click', () => {
                resolveSyncConflict('merge');
            });
            panel.querySelector('#aa-gh-conflict-pull')?.addEventListener('click', () => {
                resolveSyncConflict('pull');
            });
            panel.querySelector('#aa-gh-conflict-push')?.addEventListener('click', () => {
                resolveSyncConflict('push');
            });
            panel.querySelector('#aa-gh-conflict-dismiss')?.addEventListener('click', () => {
                pendingSyncConflict = null;
                renderActivePanel();
                updateFloatingUI();
            });
            panel.querySelector('#aa-gh-check-script')?.addEventListener('click', () => {
                if (githubSyncFormDraft && !persistGitHubForm({ showFeedback: false })) return;
                checkScriptUpdateFromGitHub();
            });
            panel.querySelector('#aa-gh-update-save')?.addEventListener('click', () => {
                if (!persistGitHubForm({ showFeedback: false })) return;
                checkScriptUpdateFromGitHub();
            });
            panel.querySelector('#aa-gh-install-script')?.addEventListener('click', () => {
                installScriptUpdateFromGitHub({ downloadFile: false });
            });
            panel.querySelector('#aa-gh-download-script')?.addEventListener('click', () => {
                installScriptUpdateFromGitHub({ downloadFile: true });
            });

            panel.querySelector('#aa-cfg-download').addEventListener('click', () => {
                try {
                    const { fileStamp } = formatExportTimestamp();
                    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `aa-leaderboard-config-${fileStamp}.json`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 10000);
                    configPanelStatus = { ok: true, text: 'Config .json downloaded successfully.' };
                    renderActivePanel();
                } catch (err) {
                    configPanelStatus = { ok: false, text: `Failed to download config: ${err && err.message ? err.message : err}` };
                    renderActivePanel();
                }
            });

            panel.querySelector('#aa-cfg-copy').addEventListener('click', async () => {
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        await navigator.clipboard.writeText(jsonStr);
                        configPanelStatus = { ok: true, text: 'Config JSON copied to clipboard.' };
                    } else {
                        const ta = panel.querySelector('#aa-cfg-paste-input');
                        if (ta) {
                            ta.value = jsonStr;
                            ta.select();
                            document.execCommand && document.execCommand('copy');
                        }
                        configPanelStatus = { ok: true, text: 'Config JSON placed in the text box to copy.' };
                    }
                } catch (err) {
                    configPanelStatus = { ok: false, text: `Failed to copy config: ${err && err.message ? err.message : err}` };
                }
                renderActivePanel();
            });

            const applyJsonText = async (rawText) => {
                try {
                    const parsed = JSON.parse(String(rawText || '').trim());
                    const prevSnapshot = JSON.stringify(exportUserConfigObject());
                    importUserConfigObject(parsed);
                    configPanelStatus = { ok: true, text: 'Config imported and applied.' };
                    await fullSync();
                    showToast('Configuration imported.', 'success', 10000, {
                        label: 'Undo',
                        onClick: async () => {
                            try {
                                importUserConfigObject(JSON.parse(prevSnapshot));
                                configPanelStatus = { ok: true, text: 'Previous configuration restored.' };
                                await fullSync();
                            } catch {
                                // ignore
                            }
                        },
                    });
                } catch (err) {
                    configPanelStatus = { ok: false, text: `Failed to import config: ${err && err.message ? err.message : err}` };
                    renderActivePanel();
                }
            };

            const fileInput = panel.querySelector('#aa-cfg-file-input');
            panel.querySelector('#aa-cfg-upload-btn').addEventListener('click', () => {
                fileInput.click();
            });
            fileInput.addEventListener('change', () => {
                const file = fileInput.files && fileInput.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => applyJsonText(reader.result);
                reader.onerror = () => {
                    configPanelStatus = { ok: false, text: 'Failed to read config file.' };
                    renderActivePanel();
                };
                reader.readAsText(file);
            });

            panel.querySelector('#aa-cfg-paste-apply').addEventListener('click', () => {
                const ta = panel.querySelector('#aa-cfg-paste-input');
                applyJsonText(ta ? ta.value : '');
            });

            if (prevPasteVal) {
                const freshPaste = panel.querySelector('#aa-cfg-paste-input');
                if (freshPaste) {
                    freshPaste.value = prevPasteVal;
                    if (prevPasteSelStart !== null && prevPasteSelEnd !== null) {
                        freshPaste.setSelectionRange(prevPasteSelStart, prevPasteSelEnd);
                    }
                }
            }
        }

        function getFilteredVisibleModelNames(table) {
            const tbody = table && table.querySelector('tbody');
            if (!tbody) return [];
            const groups = buildRowGroups(tbody);
            const seen = new Set();
            const out = [];
            for (const g of groups) {
                const isVisible =
                    (g.subTr && g.subTr.style.display !== 'none') ||
                    g.parentTr.style.display !== 'none' ||
                    g.childTrs.some((c) => c.style.display !== 'none');
                if (!isVisible) continue;
                const info = getRowModelAndVariant(g.parentTr);
                if (!info.modelName) continue;
                const lower = info.modelName.toLowerCase();
                if (seen.has(lower)) continue;
                seen.add(lower);
                out.push(info.modelName);
            }
            return out;
        }

        function prunePriorityModelsAgainstFilter(table) {
            if (priorityModels.length === 0) return false;
            const tbody = table && table.querySelector('tbody');
            if (!tbody || getRealBodyRows(tbody).length === 0) return false;
            const visibleLower = new Set(getFilteredVisibleModelNames(table).map((m) => m.toLowerCase()));
            const next = priorityModels.filter((m) => visibleLower.has(m.toLowerCase()));
            if (next.length === priorityModels.length) return false;
            priorityModels = next;
            savePriorityModels();
            return true;
        }

        let draggedPriorityModel = null;
        let draggedActiveKey = null;
        let activeSearchTerm = '';
        let activePickerFilter = 'all'; // 'all' | 'visible' | 'selected'
        let activeBatchVariant = 'High';

        function getKnownVariantsForModel(modelName) {
            const out = [];
            const seen = new Set();
            const push = (v) => {
                const clean = cleanText(v);
                if (!clean || clean === '__default__' || clean === '__standalone__') return;
                const lower = clean.toLowerCase();
                if (seen.has(lower)) return;
                seen.add(lower);
                out.push(clean);
            };
            if (modelName) {
                const lower = modelName.toLowerCase();
                for (const [k, snap] of variantSnapshotCache.entries()) {
                    if (k.toLowerCase() === lower && snap && Array.isArray(snap.variants)) {
                        snap.variants.forEach((v) => push(v.variantName));
                    }
                }
                for (const key of rowDataCache.keys()) {
                    const sepIdx = key.indexOf('|||');
                    if (sepIdx > 0 && key.slice(0, sepIdx).toLowerCase() === lower) {
                        push(key.slice(sepIdx + 3));
                    }
                }
            }
            return out;
        }

        function movePriorityModelOrder(sourceName, targetName, insertBefore) {
            if (!sourceName || !targetName || sourceName === targetName) return;
            const next = priorityModels.filter((n) => n !== sourceName);
            let idx = next.indexOf(targetName);
            if (idx === -1) return;
            if (!insertBefore) idx += 1;
            next.splice(idx, 0, sourceName);
            priorityModels = next;
            savePriorityModels();
            fullSync();
        }

        function renderPriorityPanel(panel) {
            const prevBody = panel.querySelector('.aa-panel-scroll');
            const prevBodyTop = prevBody ? prevBody.scrollTop : 0;
            const prevActiveOrder = panel.querySelector('#aa-active-order-list');
            const prevActiveOrderTop = prevActiveOrder ? prevActiveOrder.scrollTop : 0;
            const prevActivePicker = panel.querySelector('.aa-active-picker-list');
            const prevActivePickerTop = prevActivePicker ? prevActivePicker.scrollTop : 0;
            const prevPrioOrder = panel.querySelector('#aa-prio-order-list');
            const prevPrioOrderTop = prevPrioOrder ? prevPrioOrder.scrollTop : 0;
            const prevList = panel.querySelector('.aa-prio-filtered-list');
            const prevListTop = prevList ? prevList.scrollTop : 0;

            const table = getTable();
            const filteredModels = getFilteredVisibleModelNames(table);
            const filteredLowerSet = new Set(filteredModels.map((m) => m.toLowerCase()));
            const allKnownModels = Array.from(new Set([...filteredModels, ...Array.from(discoveredModels)])).sort((a, b) => a.localeCompare(b));
            const activeModelLowerSet = new Set(activeModels.map((it) => it.model.toLowerCase()));
            const activeCountByModelLower = new Map();
            for (const it of activeModels) {
                const k = it.model.toLowerCase();
                activeCountByModelLower.set(k, (activeCountByModelLower.get(k) || 0) + 1);
            }
            const creatorByModelLower = new Map();
            for (const [m, c] of reactCreatorByModel.entries()) {
                if (m && c) creatorByModelLower.set(m.toLowerCase(), c);
            }
            const pickerBaseModels =
                activePickerFilter === 'visible'
                    ? filteredModels
                    : activePickerFilter === 'selected'
                      ? allKnownModels.filter((m) => activeModelLowerSet.has(m.toLowerCase()))
                      : allKnownModels;
            const pickerMatchingModels = pickerBaseModels.filter((m) =>
                matchActiveSearchQuery(m, creatorByModelLower.get(m.toLowerCase()) || '', activeSearchTerm)
            );
            const pickerDisplayedModels = pickerMatchingModels.slice(0, 60);
            const prioLowerSet = new Set(priorityModels.map((m) => m.toLowerCase()));

            const searchLower = prioritySearchTerm.trim().toLowerCase();
            const visibleList = searchLower
                ? filteredModels.filter((m) => m.toLowerCase().includes(searchLower))
                : filteredModels;
            const filteredOutCount = priorityModels.filter((m) => !filteredLowerSet.has(m.toLowerCase())).length;
            const prioMissingInCurrent = !IS_EXPORTED_SNAPSHOT && !isShowingAllModelStatuses()
                ? priorityModels.filter((m) => !Array.from(discoveredModels).some((d) => d.toLowerCase() === m.toLowerCase()))
                : [];

            panel.innerHTML = `
                <div class="zk-panel-head">
                    <div class="zk-panel-head__meta">
                        <span class="zk-badge zk-badge--success">⚡ ${activeModels.length} active</span>
                        <span class="zk-badge zk-badge--warning">📌 ${priorityModels.length} priority</span>
                    </div>
                    <div class="zk-card__actions">
                        <button type="button" id="aa-prio-clear-filtered" class="zk-btn zk-btn--sm" ${filteredOutCount === 0 ? 'disabled' : ''} title="Remove pinned models that are currently hidden by active filters">Remove filtered (${filteredOutCount})</button>
                        <button type="button" id="aa-prio-clear" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost" ${priorityModels.length === 0 ? 'disabled' : ''}>Clear priority</button>
                    </div>
                </div>

                <div class="aa-panel-scroll">
                    <div class="zk-card" style="border-color:#a7f3d0;background:#f0fdf4;">
                        <div class="zk-card__head">
                            <span class="zk-card__title">⚡ Active (model + reasoning)</span>
                            <div class="zk-card__actions">
                                <button type="button" id="aa-active-sticky-toggle" class="zk-switch" role="switch" aria-checked="${analysisPrefs.stickyActiveRows ? 'true' : 'false'}" title="Keep top Active rows stuck below the header while scrolling">
                                    <span class="zk-switch__track"><span class="zk-switch__thumb"></span></span>
                                    <span>Sticky</span>
                                </button>
                                <button type="button" id="aa-active-panel-toggle" class="zk-switch" role="switch" aria-checked="${activeEnabled ? 'true' : 'false'}" title="Show or hide Active rows above Priority">
                                    <span class="zk-switch__track"><span class="zk-switch__thumb"></span></span>
                                    <span>${activeEnabled ? 'ON' : 'OFF'}</span>
                                </button>
                                <button type="button" id="aa-active-clear" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost" ${activeModels.length === 0 ? 'disabled' : ''}>Clear</button>
                            </div>
                        </div>
                        <div class="zk-hint">Shown above Priority without removing models below. Tip: hover any table row to click ⚡ / 📌 or drag ⋮⋮ &amp; Zakki headers directly in the table.</div>
                        <div id="aa-active-order-list" class="zk-dnd-list">
                            ${
                                activeModels.length === 0
                                    ? '<div class="zk-empty">No Active models yet. Click ⚡ on any model/reasoning row in the table or add one below.</div>'
                                    : activeModels
                                          .map((it, idx) => {
                                              const key = getActiveModelKey(it.model, it.variant);
                                              const vLbl = formatActiveVariantLabel(it.variant);
                                              return `
                                                <div class="zk-dnd-item aa-active-dnd-item" draggable="true" data-active-key="${escapeHtml(key)}">
                                                    <div class="zk-dnd-item__main">
                                                        <span class="zk-dnd-item__handle" aria-hidden="true">☰</span>
                                                        <span class="zk-badge zk-badge--success">#${idx + 1}</span>
                                                        <span class="zk-dnd-item__name" title="${escapeHtml(it.model)}${vLbl ? ` (${escapeHtml(vLbl)})` : ''}">${escapeHtml(it.model)}</span>
                                                        ${vLbl ? `<span class="zk-badge zk-badge--neutral">${escapeHtml(vLbl)}</span>` : ''}
                                                    </div>
                                                    <div class="zk-dnd-item__actions">
                                                        <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-active-top" data-idx="${idx}" aria-label="Move ${escapeHtml(it.model)} to top" title="Move to #1" ${
                                                            idx === 0 ? 'disabled' : ''
                                                        }>⤒</button>
                                                        <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-active-up" data-idx="${idx}" aria-label="Move ${escapeHtml(it.model)} up" ${
                                                            idx === 0 ? 'disabled' : ''
                                                        }>↑</button>
                                                        <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-active-down" data-idx="${idx}" aria-label="Move ${escapeHtml(it.model)} down" ${
                                                            idx === activeModels.length - 1 ? 'disabled' : ''
                                                        }>↓</button>
                                                        <button type="button" class="zk-btn zk-btn--sm zk-btn--icon zk-btn--danger zk-btn--ghost aa-active-rm" data-active-key="${escapeHtml(
                                                            key
                                                        )}" aria-label="Remove ${escapeHtml(it.model)}">×</button>
                                                    </div>
                                                </div>`;
                                          })
                                          .join('')
                            }
                        </div>
                        <div style="margin-top:6px;padding-top:8px;border-top:1px solid #a7f3d0;display:flex;flex-direction:column;gap:6px;">
                            <div class="zk-card__head">
                                <span class="zk-field__label" style="color:#065f46;">Quick batch picker <span class="zk-badge zk-badge--neutral">${pickerMatchingModels.length}</span></span>
                                <div class="zk-card__actions" style="gap:3px;">
                                    <button type="button" class="zk-btn zk-btn--sm ${activePickerFilter === 'all' ? 'zk-btn--primary' : 'zk-btn--ghost'} aa-active-scope-btn" data-scope="all">All</button>
                                    <button type="button" class="zk-btn zk-btn--sm ${activePickerFilter === 'visible' ? 'zk-btn--primary' : 'zk-btn--ghost'} aa-active-scope-btn" data-scope="visible">Visible</button>
                                    <button type="button" class="zk-btn zk-btn--sm ${activePickerFilter === 'selected' ? 'zk-btn--primary' : 'zk-btn--ghost'} aa-active-scope-btn" data-scope="selected">Active</button>
                                    <button type="button" id="aa-active-scan-variants" class="zk-btn zk-btn--sm" title="Scan all collapsed models so their exact reasoning variants appear below">Scan variants</button>
                                </div>
                            </div>
                            <input id="aa-active-search" class="zk-input" type="search" placeholder="Search models (comma = multi, e.g. opus 5.6, opus 5.5, sonnet)..." value="${escapeHtml(activeSearchTerm)}" />
                            <div class="aa-active-picker-list">
                                ${
                                    pickerDisplayedModels.length === 0
                                        ? '<div class="zk-empty">No models match your search. Try typing e.g. <code>opus, sonnet</code>.</div>'
                                        : pickerDisplayedModels
                                              .map((modelName) => {
                                                  const mLower = modelName.toLowerCase();
                                                  const creator = creatorByModelLower.get(mLower) || '';
                                                  const knownVars = getKnownVariantsForModel(modelName);
                                                  const activeVarsForModel = activeModels
                                                      .filter((it) => it.model.toLowerCase() === mLower)
                                                      .map((it) => it.variant);
                                                  const chipVars = [];
                                                  const seenVarLower = new Set();
                                                  const pushVar = (v) => {
                                                      const k = v.toLowerCase();
                                                      if (seenVarLower.has(k)) return;
                                                      seenVarLower.add(k);
                                                      chipVars.push(v);
                                                  };
                                                  if (knownVars.length > 0) {
                                                      knownVars.forEach(pushVar);
                                                  } else {
                                                      pushVar('__default__');
                                                      ['Low', 'Medium', 'High', 'Xhigh', 'Max'].forEach(pushVar);
                                                  }
                                                  activeVarsForModel.forEach(pushVar);
                                                  const actCount = activeCountByModelLower.get(mLower) || 0;
                                                  return `
                                                    <div class="aa-active-model-row${actCount > 0 ? ' has-active' : ''}">
                                                        <div class="aa-active-model-row__head">
                                                            <span class="aa-active-model-row__name" title="${escapeHtml(modelName)}">${escapeHtml(modelName)}</span>
                                                            <span class="aa-active-model-row__creator">${escapeHtml(creator)}${actCount > 0 ? ` · ⚡${actCount}` : ''}</span>
                                                        </div>
                                                        <div class="aa-active-variant-chips">
                                                            ${chipVars
                                                                .map((v) => {
                                                                    const isOn = isActiveModel(modelName, v);
                                                                    const lbl = formatActiveVariantLabel(v) || 'Default';
                                                                    return `<button type="button" class="aa-active-var-chip${isOn ? ' is-selected' : ''}" data-model="${escapeHtml(modelName)}" data-variant="${escapeHtml(v)}" aria-pressed="${isOn ? 'true' : 'false'}">${isOn ? '⚡ ' : ''}${escapeHtml(lbl)}</button>`;
                                                                })
                                                                .join('')}
                                                        </div>
                                                    </div>`;
                                              })
                                              .join('')
                                }
                                ${
                                    pickerMatchingModels.length > pickerDisplayedModels.length
                                        ? `<div class="zk-hint" style="text-align:center;padding:4px;">Showing first ${pickerDisplayedModels.length} of ${pickerMatchingModels.length} models — type to narrow down.</div>`
                                        : ''
                                }
                            </div>
                            ${
                                pickerMatchingModels.length > 0
                                    ? `<div class="zk-row" style="gap:6px;align-items:center;justify-content:space-between;padding-top:4px;border-top:1px dashed #a7f3d0;">
                                        <span class="zk-hint">Batch add ${pickerMatchingModels.length} shown as:</span>
                                        <div class="zk-row" style="gap:4px;align-items:center;">
                                            <select id="aa-active-batch-variant" class="zk-select" style="height:26px;font-size:12px;">
                                                ${['__default__', 'Low', 'Medium', 'High', 'Xhigh', 'Max', 'Reasoning', 'Non-reasoning', '__all_known__']
                                                    .map((v) => {
                                                        const lbl = v === '__default__' ? 'Default' : v === '__all_known__' ? 'All known variants' : v;
                                                        return `<option value="${escapeHtml(v)}" ${activeBatchVariant === v ? 'selected' : ''}>${escapeHtml(lbl)}</option>`;
                                                    })
                                                    .join('')}
                                            </select>
                                            <button type="button" id="aa-active-batch-add" class="zk-btn zk-btn--sm zk-btn--primary">+ Add all</button>
                                        </div>
                                    </div>`
                                    : ''
                            }
                        </div>
                    </div>
                    ${
                        prioMissingInCurrent.length > 0
                            ? `<div class="zk-card zk-card--warning" style="padding:8px 10px;">
                                <div class="zk-row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                                    <span class="zk-hint" style="color:var(--zk-text-1);"><strong>Status: Current</strong> hides ${prioMissingInCurrent.length} pinned model${prioMissingInCurrent.length === 1 ? '' : 's'} (${escapeHtml(prioMissingInCurrent.slice(0, 3).join(', '))}${prioMissingInCurrent.length > 3 ? `, +${prioMissingInCurrent.length - 3}` : ''}).</span>
                                    <button type="button" id="aa-prio-show-all-status" class="zk-btn zk-btn--sm">Show all (?status=all)</button>
                                </div>
                            </div>`
                            : ''
                    }
                    <div class="zk-card zk-card--warning">
                        <div class="zk-card__head">
                            <span class="zk-card__title">📌 Priority order (top → bottom)</span>
                            <div class="zk-card__actions">
                                <button type="button" id="aa-prio-panel-toggle" class="zk-switch" role="switch" aria-checked="${priorityEnabled ? 'true' : 'false'}" title="Enable or disable pinning Priority models">
                                    <span class="zk-switch__track"><span class="zk-switch__thumb"></span></span>
                                    <span>${priorityEnabled ? 'ON' : 'OFF'}</span>
                                </button>
                            </div>
                        </div>
                        <div id="aa-prio-order-list" class="zk-dnd-list">
                            ${
                                priorityModels.length === 0
                                    ? '<div class="zk-empty">No pinned models yet. Select models below to pin them at the top of the leaderboard.</div>'
                                    : priorityModels
                                          .map((name, idx) => {
                                              const isHiddenByFilter = !filteredLowerSet.has(name.toLowerCase());
                                              return `
                                                <div class="zk-dnd-item aa-zakki-dnd-item aa-prio-dnd-item" draggable="true" data-model="${escapeHtml(name)}">
                                                    <div class="zk-dnd-item__main">
                                                        <span class="zk-dnd-item__handle" aria-hidden="true">☰</span>
                                                        <span class="zk-badge zk-badge--warning">#${idx + 1}</span>
                                                        <span class="zk-dnd-item__name" title="${escapeHtml(name)}">${escapeHtml(name)}</span>
                                                        ${isHiddenByFilter ? '<span class="zk-badge zk-badge--neutral">filtered out</span>' : ''}
                                                    </div>
                                                    <div class="zk-dnd-item__actions">
                                                        <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-prio-up" data-idx="${idx}" aria-label="Move ${escapeHtml(name)} up" ${
                                                            idx === 0 ? 'disabled' : ''
                                                        }>↑</button>
                                                        <button type="button" class="zk-btn zk-btn--sm zk-btn--icon aa-prio-down" data-idx="${idx}" aria-label="Move ${escapeHtml(name)} down" ${
                                                            idx === priorityModels.length - 1 ? 'disabled' : ''
                                                        }>↓</button>
                                                        <button type="button" class="zk-btn zk-btn--sm zk-btn--icon zk-btn--danger zk-btn--ghost aa-prio-rm" data-model="${escapeHtml(
                                                            name
                                                        )}" aria-label="Unpin ${escapeHtml(name)}">×</button>
                                                    </div>
                                                </div>`;
                                          })
                                          .join('')
                            }
                        </div>
                    </div>

                    <div class="zk-card">
                        <div class="zk-card__head">
                            <span class="zk-card__title">Matching models <span class="zk-badge zk-badge--neutral">${filteredModels.length}</span></span>
                            <div class="zk-card__actions">
                                <button type="button" id="aa-prio-all" class="zk-btn zk-btn--sm">Select all</button>
                                <button type="button" id="aa-prio-none" class="zk-btn zk-btn--sm zk-btn--ghost">Unselect all</button>
                            </div>
                        </div>
                        <input id="aa-prio-search" class="zk-input" type="search" placeholder="Search visible models..." value="${escapeHtml(prioritySearchTerm)}" />
                        <div class="aa-prio-filtered-list zk-check-grid">
                            ${
                                visibleList.length === 0
                                    ? '<div class="zk-empty" style="grid-column:1 / -1;">No models match the current filter.</div>'
                                    : visibleList
                                          .map((name) => {
                                              const checked = prioLowerSet.has(name.toLowerCase());
                                              return `<label class="zk-check" title="${escapeHtml(name)}">
                                                  <input type="checkbox" class="aa-prio-cb" value="${escapeHtml(name)}" ${checked ? 'checked' : ''} />
                                                  <span class="zk-check__text">${escapeHtml(name)}</span>
                                              </label>`;
                                          })
                                          .join('')
                            }
                        </div>
                    </div>
                </div>
            `;

            const nextBody = panel.querySelector('.aa-panel-scroll');
            if (nextBody && prevBodyTop > 0) nextBody.scrollTop = prevBodyTop;
            const nextActiveOrder = panel.querySelector('#aa-active-order-list');
            if (nextActiveOrder && prevActiveOrderTop > 0) nextActiveOrder.scrollTop = prevActiveOrderTop;
            const nextActivePicker = panel.querySelector('.aa-active-picker-list');
            if (nextActivePicker && prevActivePickerTop > 0) nextActivePicker.scrollTop = prevActivePickerTop;
            const nextPrioOrder = panel.querySelector('#aa-prio-order-list');
            if (nextPrioOrder && prevPrioOrderTop > 0) nextPrioOrder.scrollTop = prevPrioOrderTop;
            const nextList = panel.querySelector('.aa-prio-filtered-list');
            if (nextList && prevListTop > 0) nextList.scrollTop = prevListTop;

            panel.querySelector('#aa-active-sticky-toggle')?.addEventListener('click', () => {
                setStickyActiveRows(!analysisPrefs.stickyActiveRows);
            });

            panel.querySelector('#aa-active-panel-toggle')?.addEventListener('click', () => {
                activeEnabled = !activeEnabled;
                safeSetStorage(KEYS.activeEnabled, String(activeEnabled));
                fullSync();
            });

            panel.querySelector('#aa-prio-panel-toggle')?.addEventListener('click', () => {
                priorityEnabled = !priorityEnabled;
                safeSetStorage(KEYS.priorityEnabled, String(priorityEnabled));
                fullSync();
            });

            panel.querySelector('#aa-active-clear')?.addEventListener('click', () => {
                const prev = JSON.stringify(activeModels);
                activeModels = [];
                saveActiveModels();
                fullSync();
                showToast('Cleared all Active models.', 'info', 6500, {
                    label: 'Undo',
                    onClick: () => {
                        try {
                            activeModels = normalizeActiveModels(JSON.parse(prev));
                            saveActiveModels();
                            fullSync();
                        } catch {
                            // ignore
                        }
                    },
                });
            });

            panel.querySelector('#aa-active-search')?.addEventListener('input', (e) => {
                activeSearchTerm = e.target.value || '';
                withPreservedFocus(panel, () => renderPriorityPanel(panel));
            });

            panel.querySelectorAll('.aa-active-scope-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    activePickerFilter = btn.dataset.scope || 'all';
                    withPreservedFocus(panel, () => renderPriorityPanel(panel));
                });
            });

            panel.querySelector('#aa-active-scan-variants')?.addEventListener('click', async () => {
                const t = getTable();
                if (!t || isBusy) return;
                showToast('Scanning reasoning variants across models…', 'info', 2500);
                await ensureVariantSnapshots(t);
                renderActivePanel();
                showToast('Variants updated! Click any reasoning pill to add to Active.', 'success', 3000);
            });

            panel.querySelectorAll('.aa-active-var-chip').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const model = btn.dataset.model || '';
                    const variant = btn.dataset.variant || '__default__';
                    if (!model) return;
                    toggleActiveModel(model, variant, { silentToast: true });
                });
            });

            panel.querySelector('#aa-active-batch-variant')?.addEventListener('change', (e) => {
                activeBatchVariant = e.target.value || 'High';
            });

            panel.querySelector('#aa-active-batch-add')?.addEventListener('click', () => {
                const vSel = panel.querySelector('#aa-active-batch-variant');
                const chosen = vSel ? vSel.value : activeBatchVariant;
                const entries = [];
                for (const m of pickerMatchingModels) {
                    if (chosen === '__all_known__') {
                        const known = getKnownVariantsForModel(m);
                        if (known.length > 0) known.forEach((v) => entries.push({ model: m, variant: v }));
                        else entries.push({ model: m, variant: '__default__' });
                    } else {
                        entries.push({ model: m, variant: chosen });
                    }
                }
                const res = addActiveModelsBatch(entries);
                showToast(
                    res.addedCount > 0 ? `Added ${res.addedCount} model variant${res.addedCount === 1 ? '' : 's'} to Active.` : 'All matching items are already in Active.',
                    res.addedCount > 0 ? 'success' : 'info',
                    3500
                );
            });

            panel.querySelectorAll('.aa-active-rm').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const key = btn.dataset.activeKey || '';
                    const item = activeModels.find((it) => getActiveModelKey(it.model, it.variant) === key);
                    if (item) removeActiveModel(item.model, item.variant);
                });
            });

            panel.querySelectorAll('.aa-active-top').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.idx, 10);
                    if (idx > 0 && idx < activeModels.length) moveActiveModelByIndex(idx, 0);
                });
            });

            panel.querySelectorAll('.aa-active-up').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.idx, 10);
                    if (idx > 0 && idx < activeModels.length) moveActiveModelByIndex(idx, idx - 1);
                });
            });

            panel.querySelectorAll('.aa-active-down').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.idx, 10);
                    if (idx >= 0 && idx + 1 < activeModels.length) moveActiveModelByIndex(idx, idx + 1);
                });
            });

            const activeOrderListEl = panel.querySelector('#aa-active-order-list');
            panel.querySelectorAll('.aa-active-dnd-item').forEach((item) => {
                item.addEventListener('dragstart', (e) => {
                    if (e.target && e.target.closest && e.target.closest('button')) {
                        e.preventDefault();
                        return;
                    }
                    draggedActiveKey = item.dataset.activeKey || '';
                    item.classList.add('is-dragging');
                    e.dataTransfer.effectAllowed = 'move';
                    try { e.dataTransfer.setData('text/plain', draggedActiveKey); } catch { /* ignore */ }
                });
                item.addEventListener('dragover', (e) => {
                    if (!draggedActiveKey || draggedActiveKey === item.dataset.activeKey) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    autoScrollDndList(activeOrderListEl, e.clientY);
                    const rect = item.getBoundingClientRect();
                    const before = e.clientY < rect.top + rect.height / 2;
                    item.classList.toggle('aa-dnd-over-top', before);
                    item.classList.toggle('aa-dnd-over-bottom', !before);
                });
                item.addEventListener('dragleave', () => {
                    item.classList.remove('aa-dnd-over-top', 'aa-dnd-over-bottom');
                });
                item.addEventListener('drop', (e) => {
                    e.preventDefault();
                    const targetKey = item.dataset.activeKey || '';
                    const srcKey = draggedActiveKey;
                    draggedActiveKey = null;
                    item.classList.remove('aa-dnd-over-top', 'aa-dnd-over-bottom');
                    if (srcKey && targetKey && srcKey !== targetKey) {
                        const rect = item.getBoundingClientRect();
                        const before = e.clientY < rect.top + rect.height / 2;
                        moveActiveModelOrder(srcKey, targetKey, before);
                    }
                });
                item.addEventListener('dragend', () => {
                    draggedActiveKey = null;
                    panel.querySelectorAll('.aa-active-dnd-item').forEach((el) => {
                        el.classList.remove('is-dragging', 'aa-dnd-over-top', 'aa-dnd-over-bottom');
                    });
                });
            });

            panel.querySelector('#aa-prio-clear-filtered').addEventListener('click', () => {
                const prev = JSON.stringify(priorityModels);
                if (prunePriorityModelsAgainstFilter(getTable())) {
                    fullSync();
                    showToast('Removed filtered-out pinned models.', 'info', 6500, {
                        label: 'Undo',
                        onClick: () => {
                            try {
                                priorityModels = normalizePriorityModels(JSON.parse(prev));
                                savePriorityModels();
                                fullSync();
                            } catch {
                                // ignore
                            }
                        },
                    });
                }
            });

            panel.querySelector('#aa-prio-show-all-status')?.addEventListener('click', () => {
                location.href = buildShowAllStatusesUrl();
            });
            panel.querySelector('#aa-prio-clear').addEventListener('click', () => {
                const prev = JSON.stringify(priorityModels);
                priorityModels = [];
                savePriorityModels();
                fullSync();
                showToast('Cleared all pinned priority models.', 'info', 6500, {
                    label: 'Undo',
                    onClick: () => {
                        try {
                            priorityModels = normalizePriorityModels(JSON.parse(prev));
                            savePriorityModels();
                            fullSync();
                        } catch {
                            // ignore
                        }
                    },
                });
            });

            panel.querySelector('#aa-prio-search').addEventListener('input', (e) => {
                prioritySearchTerm = e.target.value || '';
                withPreservedFocus(panel, () => renderPriorityPanel(panel));
            });

            panel.querySelector('#aa-prio-all').addEventListener('click', () => {
                const existingLower = new Set(priorityModels.map((m) => m.toLowerCase()));
                for (const m of visibleList) {
                    if (!existingLower.has(m.toLowerCase())) {
                        priorityModels.push(m);
                        existingLower.add(m.toLowerCase());
                    }
                }
                savePriorityModels();
                fullSync();
            });

            panel.querySelector('#aa-prio-none').addEventListener('click', () => {
                const removeSet = new Set(visibleList.map((m) => m.toLowerCase()));
                priorityModels = priorityModels.filter((m) => !removeSet.has(m.toLowerCase()));
                savePriorityModels();
                fullSync();
            });

            panel.querySelectorAll('.aa-prio-cb').forEach((cb) => {
                cb.addEventListener('change', () => {
                    const name = cb.value;
                    const lower = name.toLowerCase();
                    if (cb.checked) {
                        if (!priorityModels.some((m) => m.toLowerCase() === lower)) priorityModels.push(name);
                    } else {
                        priorityModels = priorityModels.filter((m) => m.toLowerCase() !== lower);
                    }
                    savePriorityModels();
                    fullSync();
                });
            });

            panel.querySelectorAll('.aa-prio-rm').forEach((btn) => {
                btn.addEventListener('click', () => {
                    removePriorityModel(btn.dataset.model || '');
                });
            });

            panel.querySelectorAll('.aa-prio-up').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.idx, 10);
                    if (idx > 0 && idx < priorityModels.length) {
                        movePriorityModelOrder(priorityModels[idx], priorityModels[idx - 1], true);
                    }
                });
            });

            panel.querySelectorAll('.aa-prio-down').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.idx, 10);
                    if (idx >= 0 && idx + 1 < priorityModels.length) {
                        movePriorityModelOrder(priorityModels[idx], priorityModels[idx + 1], false);
                    }
                });
            });

            panel.querySelectorAll('.aa-prio-dnd-item').forEach((item) => {
                item.addEventListener('dragstart', (e) => {
                    draggedPriorityModel = item.dataset.model || null;
                    item.classList.add('is-dragging');
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', draggedPriorityModel || '');
                    }
                });
                item.addEventListener('dragend', () => {
                    draggedPriorityModel = null;
                    panel.querySelectorAll('.aa-prio-dnd-item').forEach((el) => el.classList.remove('is-dragging', 'aa-dnd-over-top', 'aa-dnd-over-bottom'));
                });
                item.addEventListener('dragover', (e) => {
                    if (!draggedPriorityModel || draggedPriorityModel === item.dataset.model) return;
                    e.preventDefault();
                    const rect = item.getBoundingClientRect();
                    const before = e.clientY < rect.top + rect.height / 2;
                    item.classList.toggle('aa-dnd-over-top', before);
                    item.classList.toggle('aa-dnd-over-bottom', !before);
                });
                item.addEventListener('dragleave', () => {
                    item.classList.remove('aa-dnd-over-top', 'aa-dnd-over-bottom');
                });
                item.addEventListener('drop', (e) => {
                    e.preventDefault();
                    const targetModel = item.dataset.model;
                    if (!draggedPriorityModel || !targetModel || draggedPriorityModel === targetModel) return;
                    const rect = item.getBoundingClientRect();
                    const insertBefore = e.clientY < rect.top + rect.height / 2;
                    movePriorityModelOrder(draggedPriorityModel, targetModel, insertBefore);
                });
            });
        }

        function computeParetoFrontier(rows) {
            const sorted = rows.filter((row) => Number.isFinite(row.quality) && Number.isFinite(row.cost)).slice().sort((a,b) => a.cost-b.cost || b.quality-a.quality);
            const frontier = [];
            let bestQuality = -Infinity;
            for (let i = 0; i < sorted.length;) {
                let j = i + 1;
                while (j < sorted.length && sorted[j].cost === sorted[i].cost) j++;
                const topQuality = sorted[i].quality;
                if (topQuality > bestQuality) {
                    for (let k = i; k < j && sorted[k].quality === topQuality; k++) frontier.push(sorted[k]);
                    bestQuality = topQuality;
                }
                i = j;
            }
            return frontier;
        }

        function getVisibleAnalysisRows(table) {
            if (!table) return [];
            const tbody = table.querySelector('tbody');
            if (!tbody) return [];
            const seen = new Set();
            const result = [];
            for (const group of buildRowGroups(tbody)) {
                const parent = getRowModelAndVariant(group.parentTr);
                const candidates = group.childTrs.length ? group.childTrs : [group.subTr || group.parentTr];
                for (const row of candidates) {
                    if (row.style.display === 'none') continue;
                    const info = getRowModelAndVariant(row, parent.modelName);
                    const modelName = info.modelName || parent.modelName;
                    const variantName = row.getAttribute(ATTRS.subVariant) || info.variantName;
                    const key = JSON.stringify([modelName, variantName]);
                    if (!modelName || seen.has(key)) continue;
                    seen.add(key);
                    const qualityField = getFieldMeta(analysisPrefs.qualityField);
                    const costField = getFieldMeta(analysisPrefs.costField);
                    result.push({
                        key, modelName, variantName,
                        creator: getRowCreator(group.parentTr, modelName) || 'Unknown',
                        license: getModelLicenseStatus(modelName, variantName) || 'unknown',
                        label: modelName + (variantName && !variantName.startsWith('__') ? ' (' + variantName + ')' : ''),
                        quality: qualityField ? resolveFieldCell(qualityField, modelName, variantName).num : null,
                        cost: costField ? resolveFieldCell(costField, modelName, variantName).num : null,
                    });
                }
            }
            return result;
        }

        function scrollToRowByKey(rowKey) {
            const table = getTable();
            if (!table || !rowKey) return false;
            const tbody = table.querySelector('tbody');
            if (!tbody) return false;
            for (const group of buildRowGroups(tbody)) {
                const parent = getRowModelAndVariant(group.parentTr);
                const candidates = group.childTrs.length ? group.childTrs : [group.subTr || group.parentTr];
                for (const row of candidates) {
                    if (row.style.display === 'none') continue;
                    const info = getRowModelAndVariant(row, parent.modelName);
                    const m = info.modelName || parent.modelName;
                    const v = row.getAttribute(ATTRS.subVariant) || info.variantName;
                    if (JSON.stringify([m, v]) === rowKey || m === rowKey) {
                        if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        row.classList.remove('aa-flash-row');
                        void row.offsetWidth;
                        row.classList.add('aa-flash-row');
                        setTimeout(() => row.classList.remove('aa-flash-row'), 1800);
                        return true;
                    }
                }
            }
            return false;
        }

        // Returns 0..1 per value (1 = best). With enough data the scale spans the 5th–95th percentile,
        // so one extreme outlier cannot flatten every other cell to the same shade.
        function createHeatScale(values, lowerBetter = false) {
            const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
            if (sorted.length < 2 || sorted[0] === sorted[sorted.length - 1]) return null;
            let lo = sorted[0];
            let hi = sorted[sorted.length - 1];
            if (sorted.length >= 20) {
                const pLo = sorted[Math.floor((sorted.length - 1) * 0.05)];
                const pHi = sorted[Math.ceil((sorted.length - 1) * 0.95)];
                if (pHi > pLo) { lo = pLo; hi = pHi; }
            }
            return (value) => {
                const ratio = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
                return lowerBetter ? 1 - ratio : ratio;
            };
        }

        // Indigo mixed into white as an opaque color, so rows cannot shine through the sticky Active rows.
        function heatColor(score) {
            const alpha = 0.05 + 0.21 * score;
            return `rgb(${[79, 70, 229].map((c) => Math.round(255 + (c - 255) * alpha)).join(', ')})`;
        }

        // Facts, not scores: a higher or lower value is neither better nor worse, so the heatmap skips them.
        const HEATMAP_NEUTRAL_FIELDS = new Set([
            'custom:release-date',
            'custom:creator-country',
            'custom:total-parameters',
            'custom:active-parameters',
            'custom:agent-count',
            'custom:total-tok-out',
            'native:actions',
            'native:isOpenWeights',
        ]);

        function setHeatmapEnabled(enabled) {
            analysisPrefs = normalizeAnalysisPrefs({ ...analysisPrefs, heatmap: Boolean(enabled) });
            saveAnalysisPrefs();
            return fullSync();
        }

        function applyConditionalFormatting(table) {
            if (!table) return;
            const byField = new Map();
            for (const td of table.querySelectorAll(`tbody td[${ATTRS.zakkiCol}]`)) {
                const id = td.getAttribute(ATTRS.zakkiCol);
                if (!byField.has(id)) byField.set(id, []);
                byField.get(id).push(td);
            }
            for (const [id, cells] of byField.entries()) {
                for (const td of cells) if (td.style.backgroundColor) td.style.backgroundColor = '';
                if (!analysisPrefs.heatmap || HEATMAP_NEUTRAL_FIELDS.has(id)) continue;
                const valid = cells.filter((td) => td.closest('tr')?.style.display !== 'none' && td.hasAttribute(ATTRS.sortVal)).map((td) => ({ td, value: Number(td.getAttribute(ATTRS.sortVal)) })).filter((cell) => Number.isFinite(cell.value));
                // Active rows are copies of rows below: color them, but do not count them twice in the scale.
                const source = valid.filter((cell) => !cell.td.closest(`tr[${ATTRS.activeRow}]`));
                const heat = createHeatScale((source.length ? source : valid).map((cell) => cell.value), isLowerBetterField(id));
                if (!heat) continue;
                for (const cell of valid) {
                    cell.td.style.backgroundColor = heatColor(heat(cell.value));
                }
            }
        }

        function getAnalysisMethodSignature() {
            return JSON.stringify({ quality: analysisPrefs.qualityField, cost: analysisPrefs.costField, agentMode: analysisPrefs.agentMode, agentName: analysisPrefs.agentName, weight: analysisPrefs.frontierWeight, formula: analysisPrefs.formula });
        }

        const HISTORY_GIST_FILENAME = 'aa-leaderboard-history.json';
        const MAX_HISTORY_SNAPSHOTS = 20;
        let selectedHistorySnapshotId = '';

        function readAnalysisBaseline() {
            try {
                const raw = safeGetStorage(KEYS.analysisBaseline);
                if (!raw) return null;
                const value = JSON.parse(raw);
                return value?.version === 1 && Array.isArray(value.rows) && typeof value.method === 'string' ? value : null;
            } catch { return null; }
        }

        function loadHistorySnapshots() {
            let list = [];
            try {
                const raw = safeGetStorage(KEYS.historySnapshots);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) list = parsed.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.rows));
                }
            } catch { /* ignore */ }
            if (list.length === 0) {
                const legacy = readAnalysisBaseline();
                if (legacy) {
                    list = [{
                        id: 'legacy-' + (Date.parse(legacy.timestamp || '') || Date.now()),
                        label: 'Migrated Baseline',
                        timestamp: legacy.timestamp || new Date().toISOString(),
                        indexVersion: detectIntelligenceIndexVersion(),
                        method: legacy.method,
                        rows: legacy.rows,
                    }];
                }
            }
            return list.sort((a, b) => (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0)).slice(0, MAX_HISTORY_SNAPSHOTS);
        }

        function saveHistorySnapshots(list) {
            const trimmed = (Array.isArray(list) ? list : [])
                .filter((s) => s && typeof s.id === 'string' && Array.isArray(s.rows))
                .sort((a, b) => (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0))
                .slice(0, MAX_HISTORY_SNAPSHOTS);
            safeSetStorage(KEYS.historySnapshots, JSON.stringify(trimmed));
            return trimmed;
        }

        function mergeHistorySnapshots(localList, remoteList) {
            const byId = new Map();
            for (const s of [...(Array.isArray(remoteList) ? remoteList : []), ...(Array.isArray(localList) ? localList : [])]) {
                if (s && typeof s.id === 'string' && Array.isArray(s.rows)) byId.set(s.id, s);
            }
            return Array.from(byId.values())
                .sort((a, b) => (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0))
                .slice(0, MAX_HISTORY_SNAPSHOTS);
        }

        function computeSnapshotDiff(baseSnap, liveRows) {
            if (!baseSnap || !Array.isArray(baseSnap.rows)) return { added: [], removed: [], changed: [] };
            const beforeMap = new Map(baseSnap.rows.filter((r) => typeof r?.key === 'string').map((r) => [r.key, r]));
            const liveMap = new Map(liveRows.map((r) => [r.key, r]));
            const added = liveRows.filter((r) => !beforeMap.has(r.key));
            const removed = baseSnap.rows.filter((r) => typeof r?.key === 'string' && !liveMap.has(r.key));
            const changed = [];
            for (const row of liveRows) {
                const prev = beforeMap.get(row.key);
                if (!prev) continue;
                const dq = Number.isFinite(row.quality) && Number.isFinite(prev.quality) ? row.quality - prev.quality : null;
                const dc = Number.isFinite(row.cost) && Number.isFinite(prev.cost) ? row.cost - prev.cost : null;
                if (dq !== null || dc !== null) changed.push({ ...row, dq, dc });
            }
            changed.sort((a, b) => Math.abs(b.dq || 0) - Math.abs(a.dq || 0) || Math.abs(b.dc || 0) - Math.abs(a.dc || 0));
            return { added, removed, changed };
        }

        async function pushHistoryToGist() {
            const gh = normalizeGitHubSyncConfig(githubSyncConfig);
            if (!gh.token || !gh.gistId) {
                showToast('Connect Secret Gist in Config → Cloud Config Sync first.', 'warning');
                return false;
            }
            const snaps = loadHistorySnapshots();
            const payload = JSON.stringify({ schema: 'aa-leaderboard-history', version: 1, updatedAt: new Date().toISOString(), snapshots: snaps }, null, 2);
            const res = await githubApiRequest({
                url: `https://api.github.com/gists/${encodeURIComponent(gh.gistId)}`,
                method: 'PATCH',
                token: gh.token,
                body: { files: { [HISTORY_GIST_FILENAME]: { content: payload } } },
            });
            if (!res.ok) {
                showToast(`History push failed: ${formatGitHubError(res.status, res.json?.message, 'gist')}`, 'error');
                return false;
            }
            showToast(`Pushed ${snaps.length} history snapshot(s) to Secret Gist.`, 'success');
            return true;
        }

        async function pullHistoryFromGist() {
            const gh = normalizeGitHubSyncConfig(githubSyncConfig);
            if (!gh.token || !gh.gistId) {
                showToast('Connect Secret Gist in Config → Cloud Config Sync first.', 'warning');
                return false;
            }
            const res = await githubApiRequest({
                url: `https://api.github.com/gists/${encodeURIComponent(gh.gistId)}`,
                method: 'GET',
                token: gh.token,
            });
            if (!res.ok) {
                showToast(`History pull failed: ${formatGitHubError(res.status, res.json?.message, 'gist')}`, 'error');
                return false;
            }
            const fileObj = res.json?.files?.[HISTORY_GIST_FILENAME];
            if (!fileObj || (!fileObj.content && !fileObj.raw_url)) {
                showToast('No history backup found in Secret Gist yet.', 'info');
                return false;
            }
            let rawContent = fileObj.content || '';
            if (fileObj.truncated && fileObj.raw_url) {
                try {
                    const rawUrl = new URL(fileObj.raw_url);
                    if (rawUrl.protocol !== 'https:' || rawUrl.hostname !== 'gist.githubusercontent.com') {
                        showToast('History pull failed: unexpected Gist download host.', 'error');
                        return false;
                    }
                    const rawRes = await githubApiRequest({ url: fileObj.raw_url, method: 'GET', token: gh.token, parseJson: false });
                    if (!rawRes.ok || !rawRes.text) {
                        showToast(`History pull failed: ${formatGitHubError(rawRes.status, rawRes.json?.message, 'gist')}`, 'error');
                        return false;
                    }
                    rawContent = rawRes.text;
                } catch {
                    showToast('History pull failed: could not download full Gist history.', 'error');
                    return false;
                }
            }
            let parsed;
            try {
                parsed = JSON.parse(rawContent);
            } catch {
                showToast('History pull failed: Secret Gist history JSON is invalid or truncated.', 'error');
                return false;
            }
            const remoteSnaps = Array.isArray(parsed?.snapshots) ? parsed.snapshots : [];
            const merged = saveHistorySnapshots(mergeHistorySnapshots(loadHistorySnapshots(), remoteSnaps));
            showToast(`Pulled & merged history (${merged.length} total snapshot(s)).`, 'success');
            return true;
        }

        const RADAR_SERIES_COLORS = ['#4f46e5', '#059669', '#d97706', '#dc2626', '#7c3aed', '#0284c7', '#db2777', '#475569'];

        function renderComparisonRadarSvg(comparison, candidateFieldIds) {
            if (!Array.isArray(comparison) || comparison.length < 2) return '';
            const axes = [];
            for (const id of candidateFieldIds) {
                if (axes.length >= 6) break;
                const field = getFieldMeta(id);
                if (!field || id === 'custom:release-date' || id === 'custom:creator-country' || id === 'native:actions' || id === 'native:isOpenWeights') continue;
                const vals = comparison.map((row) => resolveFieldCell(field, row.modelName, row.variantName).num);
                const validNums = vals.filter((v) => Number.isFinite(v));
                if (validNums.length < 2) continue;
                const min = Math.min(...validNums);
                const max = Math.max(...validNums);
                if (max === min) continue;
                axes.push({ id, label: field.label, vals, min, max, lowerBetter: isLowerBetterField(id) });
            }
            if (axes.length < 3) return '';

            const cx = 260, cy = 130, r = 92, n = axes.length;
            const angle = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
            const pt = (i, frac) => `${(cx + Math.cos(angle(i)) * r * frac).toFixed(1)},${(cy + Math.sin(angle(i)) * r * frac).toFixed(1)}`;
            const rings = [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${axes.map((_, i) => pt(i, f)).join(' ')}" fill="none" stroke="#e2e8f0" stroke-width="1"/>`).join('');
            const spokes = axes.map((ax, i) => {
                const cos = Math.cos(angle(i));
                const lx = (cx + cos * (r + 10)).toFixed(1);
                const anchor = Math.abs(cos) < 0.1 ? 'middle' : cos > 0 ? 'start' : 'end';
                const ly = (cy + Math.sin(angle(i)) * (r + 14)).toFixed(1);
                const shortLbl = ax.label.length > 30 ? ax.label.slice(0, 29) + '…' : ax.label;
                return `<line x1="${cx}" y1="${cy}" x2="${(cx + cos * r).toFixed(1)}" y2="${(cy + Math.sin(angle(i)) * r).toFixed(1)}" stroke="#cbd5e1" stroke-width="1"/>` +
                    `<text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="middle" font-size="10.5" font-weight="600" fill="#475569">${escapeHtml(shortLbl)}</text>`;
            }).join('');

            const polygons = comparison.map((row, mIdx) => {
                const color = RADAR_SERIES_COLORS[mIdx % RADAR_SERIES_COLORS.length];
                const pts = axes.map((ax, aIdx) => {
                    const v = ax.vals[mIdx];
                    if (!Number.isFinite(v)) return pt(aIdx, 0.08);
                    let norm = (v - ax.min) / (ax.max - ax.min);
                    if (ax.lowerBetter) norm = 1 - norm;
                    return pt(aIdx, 0.15 + 0.85 * norm);
                }).join(' ');
                return `<polygon points="${pts}" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="1.8"><title>${escapeHtml(row.label)}</title></polygon>`;
            }).join('');

            const legend = comparison.map((row, idx) => {
                const color = RADAR_SERIES_COLORS[idx % RADAR_SERIES_COLORS.length];
                return `<span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--zk-text-1);"><span style="width:8px;height:8px;border-radius:999px;background:${color};display:inline-block;"></span>${escapeHtml(row.label)}</span>`;
            }).join('');

            return `<div style="margin:6px 0 8px;">
                <svg viewBox="0 0 520 260" width="100%" role="img" aria-label="Multi-metric radar chart comparison" style="background:#ffffff;border:1px solid var(--zk-border);border-radius:8px;display:block;">
                    ${rings}${spokes}${polygons}
                </svg>
                <div style="display:flex;flex-wrap:wrap;gap:6px 12px;margin-top:6px;">${legend}</div>
                <div class="zk-hint" style="margin-top:4px;">Each axis scales from the weakest to the strongest selected model (outer edge is always better).</div>
            </div>`;
        }

        function isLowerBetterField(fieldId) {
            const id = String(fieldId || '').toLowerCase();
            if (!id) return false;
            if (id.includes('per-cost') || id.includes('percost')) return false;
            if (id.includes('non-hallucination')) return false;
            return (
                id.includes('cost') ||
                id.includes('price') ||
                id.includes('latency') ||
                id.includes('time') ||
                id.includes('ttft') ||
                id.includes('duration') ||
                id.includes('reward-hacking') ||
                id.includes('refusal') ||
                id.includes('hallucination')
            );
        }

        function findBestCompareIndices(nums, lowerIsBetter = false) {
            const best = new Set();
            let target = lowerIsBetter ? Infinity : -Infinity;
            let validCount = 0;
            for (const v of nums) {
                if (!Number.isFinite(v)) continue;
                validCount += 1;
                if (lowerIsBetter ? v < target : v > target) target = v;
            }
            if (validCount < 2 || !Number.isFinite(target)) return best;
            nums.forEach((v, idx) => {
                if (Number.isFinite(v) && Math.abs(v - target) < 1e-12) best.add(idx);
            });
            if (best.size === validCount) best.clear();
            return best;
        }

        function niceTicks(min, max, count) {
            if (min === max) return [min];
            const raw = (max - min) / count;
            const pow = Math.pow(10, Math.floor(Math.log10(raw)));
            const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) || pow * 10;
            const ticks = [];
            for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) ticks.push(Number(v.toPrecision(12)));
            return ticks;
        }

        function logTicks(min, max) {
            const lo = Math.floor(Math.log10(Math.max(min, 1e-9)));
            const hi = Math.ceil(Math.log10(Math.max(max, 1e-9)));
            const pick = (steps) => {
                const ticks = [];
                for (let e = lo; e <= hi; e++) for (const m of steps) {
                    const v = Number((m * Math.pow(10, e)).toPrecision(6));
                    if (v >= min && v <= max) ticks.push(v);
                }
                return ticks;
            };
            const fine = pick([1, 2, 5]);
            return fine.length <= 7 ? fine : pick([1]);
        }

        function makeChartScale(values, isLog, from, to) {
            const t = (v) => (isLog ? Math.log10(v) : v);
            let min = Math.min(...values);
            let max = Math.max(...values);
            if (min === max) { min = isLog ? min / 2 : min - 1; max = isLog ? max * 2 : max + 1; }
            const pad = (t(max) - t(min)) * 0.06;
            const lo = t(min) - pad;
            const hi = t(max) + pad;
            const inv = (v) => (isLog ? Math.pow(10, v) : v);
            return {
                pos: (v) => from + ((t(v) - lo) / (hi - lo)) * (to - from),
                ticks: isLog ? logTicks(inv(lo), inv(hi)) : niceTicks(lo, hi, 5),
            };
        }

        function getParetoColoring(rows) {
            const mode = analysisPrefs.paretoColorBy || 'frontier';
            const GREY = '#94a3b8';
            if (mode === 'license') {
                return {
                    color: (r) => (r.license === 'proprietary' ? '#4f46e5' : r.license === 'open' ? '#059669' : GREY),
                    legend: [['#4f46e5', 'Proprietary'], ['#059669', 'Open Weights'], [GREY, 'Unknown']],
                };
            }
            if (mode === 'creator') {
                // Rank creators across the entire table so filtering never repaints colors
                const counts = new Map();
                const tbody = getTable()?.querySelector('tbody');
                if (tbody) {
                    for (const g of buildRowGroups(tbody)) {
                        const c = getRowCreator(g.parentTr, getRowModelAndVariant(g.parentTr).modelName) || 'Unknown';
                        counts.set(c, (counts.get(c) || 0) + 1);
                    }
                }
                const top = Array.from(counts.entries())
                    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                    .slice(0, 6)
                    .map(([c]) => c);
                const map = new Map(top.map((c, i) => [c, RADAR_SERIES_COLORS[i % RADAR_SERIES_COLORS.length]]));
                const legend = top.filter((c) => rows.some((r) => (r.creator || 'Unknown') === c)).map((c) => [map.get(c), c]);
                if (rows.some((r) => !map.has(r.creator || 'Unknown'))) legend.push([GREY, 'Other creators']);
                return { color: (r) => map.get(r.creator || 'Unknown') || GREY, legend };
            }
            return {
                color: (_r, isFront) => (isFront ? '#4f46e5' : GREY),
                legend: [['#4f46e5', 'Pareto frontier (best value)'], [GREY, 'Other models']],
            };
        }

        function formatCompactAxisNumber(v) {
            if (!Number.isFinite(v)) return '';
            if (Math.abs(v) >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
            if (Math.abs(v) >= 10) return v.toLocaleString('en-US', { maximumFractionDigits: 1 });
            return v.toLocaleString('en-US', { maximumFractionDigits: 3 });
        }

        function buildDrawerParetoChart(points, frontier, labels) {
            const width = 410;
            const height = 270;
            const m = { l: 50, r: 16, t: 16, b: 44 };
            const useLogX = Boolean(analysisPrefs.paretoLogX);
            const useLogY = Boolean(analysisPrefs.paretoLogY);
            const sx = makeChartScale(points.map((r) => r.cost), useLogX, m.l, width - m.r);
            const sy = makeChartScale(points.map((r) => r.quality), useLogY, height - m.b, m.t);
            const { color, legend } = getParetoColoring(points);
            const frontKeys = new Set(frontier.map((r) => r.key));
            const placed = points.map((r) => ({ row: r, x: sx.pos(r.cost), y: sy.pos(r.quality), front: frontKeys.has(r.key) }));
            placed.sort((a, b) => Number(a.front) - Number(b.front));

            const grid = sy.ticks.map((v) => `<line x1="${m.l}" x2="${width - m.r}" y1="${sy.pos(v).toFixed(1)}" y2="${sy.pos(v).toFixed(1)}" stroke="#e2e8f0"/><text x="${m.l - 6}" y="${(sy.pos(v) + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#64748b">${escapeHtml(formatCompactAxisNumber(v))}</text>`).join('')
                + sx.ticks.map((v) => `<line x1="${sx.pos(v).toFixed(1)}" x2="${sx.pos(v).toFixed(1)}" y1="${m.t}" y2="${height - m.b}" stroke="#f1f5f9"/><text x="${sx.pos(v).toFixed(1)}" y="${height - m.b + 14}" text-anchor="middle" font-size="9" fill="#64748b">${escapeHtml(formatCompactAxisNumber(v))}</text>`).join('');

            const line = placed.filter((p) => p.front).sort((a, b) => a.x - b.x || a.y - b.y).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
            const boxes = placed.filter((p) => p.front).map((p) => [p.x - 5, p.y - 5, p.x + 5, p.y + 5]);
            const texts = [];
            const wanted = placed.filter((p) => p.front || p.row.key === chartSelectedKey || comparisonKeys.has(p.row.key)).sort((a, b) => b.row.quality - a.row.quality);
            for (const p of wanted) {
                const name = p.row.label.length > 24 ? `${p.row.label.slice(0, 22)}…` : p.row.label;
                const w = name.length * 5.2;
                const options = [[p.x + 7, p.y + 3], [p.x - 7 - w, p.y + 3], [p.x - w / 2, p.y - 8], [p.x - w / 2, p.y + 15]];
                const spot = options.find(([lx, ly]) => lx > m.l && lx + w < width - m.r && ly > m.t + 8 && ly < height - m.b - 2 && !boxes.some((b) => lx < b[2] && lx + w > b[0] && ly - 9 < b[3] && ly + 2 > b[1]));
                if (!spot) continue;
                boxes.push([spot[0], spot[1] - 9, spot[0] + w, spot[1] + 2]);
                texts.push(`<text x="${spot[0].toFixed(1)}" y="${spot[1].toFixed(1)}" font-size="9" font-weight="600" fill="#0f172a" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">${escapeHtml(name)}</text>`);
            }

            const svg = `<svg id="aa-an-pareto-svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Quality versus cost Pareto scatterplot" style="background:#ffffff;border:1px solid var(--zk-border);border-radius:8px;display:block;cursor:crosshair;">
                ${grid}
                <path d="M${m.l} ${m.t} V${height - m.b} H${width - m.r}" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
                ${line.length > 1 ? `<polyline points="${line.join(' ')}" fill="none" stroke="#4f46e5" stroke-width="1.6" stroke-dasharray="3,2" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
                ${placed.map((p) => {
                    const isSel = p.row.key === chartSelectedKey || comparisonKeys.has(p.row.key);
                    return `<circle class="aa-pareto-dot" data-key="${escapeHtml(p.row.key)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isSel ? 6 : p.front ? 4.8 : 3.4}" fill="${color(p.row, p.front)}" stroke="${isSel ? '#0f172a' : p.front ? '#1e1b4b' : '#ffffff'}" stroke-width="${isSel ? 1.8 : p.front ? 1.1 : 0.7}" style="cursor:pointer;"/>`;
                }).join('')}
                ${texts.join('')}
                <text x="${(m.l + width - m.r) / 2}" y="${height - 8}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#334155">${escapeHtml(labels.cost)}${useLogX ? ' [log]' : ''} (lower is better)</text>
                <text x="13" y="${(m.t + height - m.b) / 2}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#334155" transform="rotate(-90 13 ${(m.t + height - m.b) / 2})">${escapeHtml(labels.quality)}${useLogY ? ' [log]' : ''} (higher is better)</text>
            </svg>`;
            return { svg, placed, legend, width, height };
        }

        function renderAnalysisPanel(panel) {
            const previousScroll = panel.querySelector('.aa-panel-scroll')?.scrollTop || 0;
            const previousCompareScroll = panel.querySelector('.aa-an-compare-list')?.scrollTop || 0;
            const rows = getVisibleAnalysisRows(getTable());
            const useLogX = Boolean(analysisPrefs.paretoLogX);
            const useLogY = Boolean(analysisPrefs.paretoLogY);
            const valid = rows.filter((row) => Number.isFinite(row.quality) && Number.isFinite(row.cost) && (!useLogX || row.cost > 0) && (!useLogY || row.quality > 0));
            const frontier = computeParetoFrontier(valid);
            const fields = getNumericFieldOptions();
            const activeDraft = analysisDirty && analysisDraft ? analysisDraft : analysisPrefs;
            const draftFormula = activeDraft.formula || analysisPrefs.formula;
            const draftWeight = Number.isFinite(activeDraft.frontierWeight) ? activeDraft.frontierWeight : analysisPrefs.frontierWeight;
            const fieldOptions = (selected, omitFormula = false) => fields.filter((f) => !omitFormula || f.id !== 'custom:formula').map((f) => '<option value="' + escapeHtml(f.id) + '"' + (f.id === selected ? ' selected' : '') + '>' + escapeHtml(f.label) + '</option>').join('');
            const agents = new Set();
            for (const store of [codingAgentIndexStore, sweAtlasScoreStore]) for (const entry of store.exact.values()) for (const item of entry.entries || []) if (item.agent) agents.add(item.agent);
            if (activeDraft.agentName) agents.add(activeDraft.agentName);
            const agentOptions = '<option value="">Select agent</option>' + Array.from(agents).sort((a,b) => a.localeCompare(b)).map((name) => '<option value="' + escapeHtml(name) + '"' + (name === activeDraft.agentName ? ' selected' : '') + '>' + escapeHtml(name) + '</option>').join('');
            const modeOptions = [['best','Best agent'],['mean','Mean of per-agent best'],['median','Median of per-agent best'],['specific','Specific agent']].map(([id,label]) => '<option value="' + id + '"' + (activeDraft.agentMode === id ? ' selected' : '') + '>' + label + '</option>').join('');
            const opOptions = ['+', '-', '*', '/'].map((op) => '<option value="' + op + '"' + (draftFormula.op === op ? ' selected' : '') + '>' + op + '</option>').join('');
            const format = (v) => Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 5 }) : 'N/A';
            const qualityLabel = getFieldMeta(analysisPrefs.qualityField)?.label || 'Quality';
            const costLabel = getFieldMeta(analysisPrefs.costField)?.label || 'Cost';
            const rowHtml = (row) => '<tr><td>' + escapeHtml(row.label) + '</td><td class="zk-num">' + format(row.quality) + '</td><td class="zk-num">' + format(row.cost) + '</td></tr>';
            const tableHeader = '<thead><tr><th>Model / variant</th><th class="zk-num">' + escapeHtml(qualityLabel) + '</th><th class="zk-num">' + escapeHtml(costLabel) + '</th></tr></thead>';

            const paretoChartObj = valid.length ? buildDrawerParetoChart(valid, frontier, { quality: qualityLabel, cost: costLabel }) : null;
            const selectedDot = rows.find((r) => r.key === chartSelectedKey) || null;
            const chartHtml = paretoChartObj
                ? `<div class="aa-chart-box">${paretoChartObj.svg}<div id="aa-chart-tip" hidden></div></div>
                   <div style="display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:5px;">${paretoChartObj.legend.map(([col, lbl]) => `<span style="display:inline-flex;align-items:center;gap:4px;font-size:10.5px;color:var(--zk-text-2);"><span style="width:8px;height:8px;border-radius:999px;background:${col};display:inline-block;"></span>${escapeHtml(lbl)}</span>`).join('')}</div>
                   ${selectedDot ? `<div class="aa-dot-card" style="margin-top:6px;">
                       <div class="zk-row" style="justify-content:space-between;align-items:flex-start;">
                           <div><strong>${escapeHtml(selectedDot.label)}</strong><div class="zk-hint">${escapeHtml(selectedDot.creator || 'Unknown')} · ${escapeHtml(qualityLabel)}: <strong>${format(selectedDot.quality)}</strong> · ${escapeHtml(costLabel)}: <strong>${format(selectedDot.cost)}</strong></div></div>
                           <button type="button" id="aa-dot-close" class="zk-btn zk-btn--sm zk-btn--ghost" style="padding:0 6px;">✕</button>
                       </div>
                       <div class="zk-row" style="gap:6px;">
                           <button type="button" id="aa-dot-show" class="zk-btn zk-btn--sm">Show in table</button>
                           <button type="button" id="aa-dot-compare" class="zk-btn zk-btn--sm">${comparisonKeys.has(selectedDot.key) ? 'Remove from compare' : 'Add to compare'}</button>
                       </div>
                   </div>` : '<div class="zk-hint" style="margin-top:4px;">Hover to inspect · Click dot for actions · Shift+Click to toggle Compare.</div>'}`
                : '<div class="zk-empty">Not enough positive/numeric data to plot Pareto frontier.</div>';

            const visibleRowKeySet = new Set(rows.map((r) => r.key));
            const visibleSelectedCount = Array.from(comparisonKeys).filter((k) => visibleRowKeySet.has(k)).length;
            const hiddenSelectedCount = Math.max(0, comparisonKeys.size - visibleSelectedCount);
            const compareQuery = compareSearchTerm.trim().toLowerCase();
            const compareChoices = compareQuery
                ? rows.filter((row) => row.label.toLowerCase().includes(compareQuery))
                : rows;
            const atCompareLimit = visibleSelectedCount >= 8;
            const compareListHtml = compareChoices.length === 0
                ? '<div class="zk-empty" style="grid-column:1 / -1;">No matching visible variants.</div>'
                : compareChoices.map((row) => {
                    const checked = comparisonKeys.has(row.key);
                    const disabled = !checked && atCompareLimit;
                    return `<label class="zk-check" title="${escapeHtml(row.label)}"><input type="checkbox" class="aa-an-compare-cb" value="${escapeHtml(row.key)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="zk-check__text">${escapeHtml(row.label)}</span></label>`;
                }).join('');
            const comparison = rows.filter((row) => comparisonKeys.has(row.key)).slice(0, 8);
            const compareFields = Array.from(new Set([analysisPrefs.qualityField, analysisPrefs.costField, 'native:intelligenceIndex', 'native:timePerTask', 'native:outputSpeed', 'native:contextWindowTokens', ...getActiveZakkiFields().map((f) => f.id)])).filter((id) => id !== 'native:actions').slice(0, 14);
            const radarHtml = renderComparisonRadarSvg(comparison, compareFields);
            const comparisonHtml = comparison.length
                ? radarHtml + '<div class="zk-table-wrap"><table class="zk-table zk-table--sticky-first"><thead><tr><th>Field</th>' + comparison.map((row) => '<th class="zk-num">' + escapeHtml(row.label) + '</th>').join('') + '</tr></thead><tbody>' + compareFields.map((id) => {
                    const field = getFieldMeta(id);
                    if (!field) return '';
                    const resolved = comparison.map((row) => resolveFieldCell(field, row.modelName, row.variantName));
                    const bestIndices = findBestCompareIndices(resolved.map((c) => c.num), isLowerBetterField(id));
                    return '<tr><td>' + escapeHtml(field.label) + '</td>' + resolved.map((cell, idx) => '<td class="zk-num' + (bestIndices.has(idx) ? ' zk-compare-best' : '') + '">' + escapeHtml(cell.text) + '</td>').join('') + '</tr>';
                }).join('') + '</tbody></table></div>'
                : '<div class="zk-empty">Select up to 8 visible variants above, or click "Compare best-value" to start with the Pareto frontier.</div>';

            const historySnapshots = loadHistorySnapshots();
            const activeSnap = historySnapshots.find((s) => s.id === selectedHistorySnapshotId) || historySnapshots[0] || null;
            if (activeSnap) selectedHistorySnapshotId = activeSnap.id;
            let baselineHtml = '<div class="zk-empty">No historical snapshots saved yet. Click "Save snapshot" to start tracking changes over time.</div>';
            if (activeSnap) {
                const diffObj = computeSnapshotDiff(activeSnap, rows);
                diffObj.changed = diffObj.changed.filter((r) => r.dq || r.dc);
                const sameMethod = activeSnap.method === getAnalysisMethodSignature();
                const newModelsHtml = diffObj.added.length
                    ? `<div class="zk-hint" style="color:#065f46;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;padding:5px 8px;margin-top:4px;"><strong>+${diffObj.added.length} NEW:</strong> ${escapeHtml(diffObj.added.slice(0, 8).map((r) => r.label).join(', '))}${diffObj.added.length > 8 ? ` (+${diffObj.added.length - 8} more)` : ''}</div>`
                    : '';
                const removedHtml = diffObj.removed.length
                    ? `<div class="zk-hint" style="color:#991b1b;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;padding:5px 8px;margin-top:4px;"><strong>-${diffObj.removed.length} Removed/Hidden:</strong> ${escapeHtml(diffObj.removed.slice(0, 6).map((r) => r.label || r.key).join(', '))}${diffObj.removed.length > 6 ? ` (+${diffObj.removed.length - 6} more)` : ''}</div>`
                    : '';
                const diffTableHtml = !sameMethod
                    ? '<div class="zk-alert zk-alert--warning" style="margin-top:4px;">Snapshot Quality/Cost metric differs from current preferences; New/Removed tracking still works.</div>'
                    : diffObj.changed.length
                        ? '<div class="zk-table-wrap" style="max-height:240px;margin-top:6px;"><table class="zk-table"><thead><tr><th>Model</th><th class="zk-num">Δ quality</th><th class="zk-num">Δ cost</th></tr></thead><tbody>' + diffObj.changed.slice(0, 50).map((row) => {
                              const dqCls = row.dq > 0 ? 'zk-delta-pos' : row.dq < 0 ? 'zk-delta-neg' : '';
                              const dcCls = row.dc < 0 ? 'zk-delta-pos' : row.dc > 0 ? 'zk-delta-neg' : '';
                              return '<tr><td>' + escapeHtml(row.label) + '</td><td class="zk-num ' + dqCls + '">' + (row.dq === null ? 'N/A' : (row.dq > 0 ? '+' : '') + format(row.dq)) + '</td><td class="zk-num ' + dcCls + '">' + (row.dc === null ? 'N/A' : (row.dc > 0 ? '+' : '') + format(row.dc)) + '</td></tr>';
                          }).join('') + '</tbody></table></div>'
                        : '<div class="zk-hint" style="margin-top:4px;">No numeric quality/cost changes vs this snapshot.</div>';
                baselineHtml = `<div class="zk-hint">Snapshot: <strong>${escapeHtml(activeSnap.label || 'Unnamed')}</strong> (${escapeHtml(new Date(activeSnap.timestamp).toLocaleString())}) · II ${escapeHtml(activeSnap.indexVersion || 'v?')} · ${activeSnap.rows.length} rows</div>${newModelsHtml}${removedHtml}${diffTableHtml}`;
            }

            const widthFieldSelected = fields.some((f) => f.id === selectedWidthFieldId) ? selectedWidthFieldId : fields[0]?.id;
            const SUBTABS = [
                { id: 'pareto', label: `Pareto (${frontier.length})` },
                { id: 'compare', label: `Compare${visibleSelectedCount ? ` (${visibleSelectedCount})` : ''}` },
                { id: 'history', label: `History${historySnapshots.length ? ` (${historySnapshots.length})` : ''}` },
                { id: 'formulas', label: 'Formulas' },
            ];

            panel.innerHTML = `
                <div class="zk-panel-head" style="flex-direction:column;align-items:stretch;gap:8px;">
                    <div class="zk-row" style="justify-content:space-between;">
                        <div class="zk-panel-head__meta">
                            <span class="zk-badge zk-badge--accent">${rows.length} visible</span>
                            <span class="zk-badge zk-badge--neutral">${frontier.length} Pareto</span>
                        </div>
                        <span class="zk-hint" style="font-size:11px;">${escapeHtml(qualityLabel)} vs ${escapeHtml(costLabel)}</span>
                    </div>
                    <div class="zk-subtabs" role="tablist" aria-label="Analysis views">
                        ${SUBTABS.map((t) => `<button type="button" class="zk-subtab" role="tab" data-aa-subtab="${t.id}" aria-selected="${String(analysisSubTab === t.id)}">${escapeHtml(t.label)}</button>`).join('')}
                    </div>
                </div>
                <div class="aa-panel-scroll">
                    <div data-aa-subpane="pareto"${analysisSubTab === 'pareto' ? '' : ' hidden'}>
                        <section class="zk-card">
                            <div class="zk-card__head">
                                <span class="zk-card__title">Pareto frontier</span>
                                <div class="zk-card__actions">
                                    <button type="button" id="aa-an-compare-pareto" class="zk-btn zk-btn--sm" ${frontier.length === 0 ? 'disabled' : ''} title="Select up to 8 Pareto-optimal variants and switch to Compare">Compare best-value</button>
                                </div>
                            </div>
                            <div class="zk-row" style="gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                                <label class="zk-check"><input id="aa-an-logx" type="checkbox" ${useLogX ? 'checked' : ''}><span class="zk-check__text">Log X</span></label>
                                <label class="zk-check"><input id="aa-an-logy" type="checkbox" ${useLogY ? 'checked' : ''}><span class="zk-check__text">Log Y</span></label>
                                <label class="zk-row" style="gap:4px;"><span class="zk-hint">Color:</span><select id="aa-an-colorby" class="zk-select" style="width:auto;padding:2px 6px;"><option value="frontier"${analysisPrefs.paretoColorBy === 'frontier' ? ' selected' : ''}>Pareto</option><option value="creator"${analysisPrefs.paretoColorBy === 'creator' ? ' selected' : ''}>Creator</option><option value="license"${analysisPrefs.paretoColorBy === 'license' ? ' selected' : ''}>License</option></select></label>
                            </div>
                            <div class="zk-hint">${valid.length} / ${rows.length} visible variants plotted${rows.length > valid.length ? ` (${rows.length - valid.length} missing or ≤0 on log axis)` : ''}.</div>
                            ${chartHtml}
                            <div class="zk-table-wrap" style="margin-top:6px;"><table class="zk-table">${tableHeader}<tbody>${frontier.slice(0, 40).map(rowHtml).join('')}</tbody></table></div>
                        </section>
                    </div>

                    <div data-aa-subpane="compare"${analysisSubTab === 'compare' ? '' : ' hidden'}>
                        <section class="zk-card">
                            <div class="zk-card__head">
                                <span class="zk-card__title">Compare models</span>
                                <div class="zk-card__actions" style="gap:4px;">
                                    <span class="zk-badge zk-badge--accent">${visibleSelectedCount} / 8${hiddenSelectedCount > 0 ? ` (+${hiddenSelectedCount})` : ''}</span>
                                    <button type="button" id="aa-an-compare-best" class="zk-btn zk-btn--sm" ${frontier.length === 0 ? 'disabled' : ''} title="Fill Compare with top Pareto-optimal models">Best value</button>
                                    <button type="button" id="aa-an-compare-md" class="zk-btn zk-btn--sm" ${comparison.length === 0 ? 'disabled' : ''} title="Copy side-by-side comparison as Markdown table">Copy MD</button>
                                    <button type="button" id="aa-an-compare-clear" class="zk-btn zk-btn--sm zk-btn--ghost" ${comparisonKeys.size === 0 ? 'disabled' : ''}>Clear</button>
                                </div>
                            </div>
                            <div class="aa-suggest">
                                <input id="aa-an-compare-quick" class="zk-input" type="search" autocomplete="off" placeholder="${atCompareLimit ? 'Remove a model to add another (max 8)' : 'Quick-add a model (type + Enter)...'}" ${atCompareLimit ? 'disabled' : ''}>
                                <div class="aa-suggest-list" hidden></div>
                            </div>
                            <details ${comparison.length === 0 ? 'open' : ''} style="margin-top:2px;">
                                <summary class="zk-hint" style="cursor:pointer;font-weight:600;">Browse &amp; tick visible variants (${rows.length})</summary>
                                <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;">
                                    <input id="aa-an-compare-search" class="zk-input" type="search" placeholder="Filter variant checklist..." value="${escapeHtml(compareSearchTerm)}">
                                    <div class="aa-an-compare-list zk-check-grid" style="max-height:150px;">${compareListHtml}</div>
                                </div>
                            </details>
                            ${comparisonHtml}
                        </section>
                    </div>

                    <div data-aa-subpane="history"${analysisSubTab === 'history' ? '' : ' hidden'}>
                        <section class="zk-card">
                            <div class="zk-card__head">
                                <span class="zk-card__title">Historical Timeline &amp; Diff (${historySnapshots.length}/${MAX_HISTORY_SNAPSHOTS})</span>
                                <div class="zk-card__actions">
                                    ${!IS_EXPORTED_SNAPSHOT ? '<button type="button" id="aa-an-hist-push" class="zk-btn zk-btn--sm zk-btn--ghost" title="Backup history snapshots to Secret Gist">Gist ↑</button><button type="button" id="aa-an-hist-pull" class="zk-btn zk-btn--sm zk-btn--ghost" title="Pull &amp; merge history snapshots from Secret Gist">Gist ↓</button>' : ''}
                                </div>
                            </div>
                            <div class="zk-row" style="gap:6px;">
                                <input id="aa-an-snap-label" class="zk-input" style="flex:1;min-width:120px;" type="text" placeholder="Snapshot label (optional, e.g. Weekly)..." />
                                <button type="button" id="aa-an-save-baseline" class="zk-btn zk-btn--sm zk-btn--primary">Save snapshot</button>
                            </div>
                            ${historySnapshots.length ? `<div class="zk-row" style="gap:6px;">
                                <select id="aa-an-snap-select" class="zk-select" style="flex:1;min-width:140px;">
                                    ${historySnapshots.map((s) => `<option value="${escapeHtml(s.id)}"${s.id === activeSnap?.id ? ' selected' : ''}>${escapeHtml((s.label || 'Snapshot') + ' — ' + new Date(s.timestamp).toLocaleDateString() + ' (' + s.rows.length + ')')}</option>`).join('')}
                                </select>
                                <button type="button" id="aa-an-del-snap" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost">Delete</button>
                                <button type="button" id="aa-an-clear-baseline" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost">Clear all</button>
                            </div>` : ''}
                            ${baselineHtml}
                        </section>
                    </div>

                    <div data-aa-subpane="formulas"${analysisSubTab === 'formulas' ? '' : ' hidden'} style="display:${analysisSubTab === 'formulas' ? 'flex' : 'none'};flex-direction:column;gap:12px;">
                        <section id="aa-an-prefs-card" class="zk-card">
                            <span class="zk-card__title">Metrics, Agent &amp; Formula</span>
                            <div class="zk-grid-2">
                                <label class="zk-field"><span class="zk-field__label">Quality (higher is better)</span><select id="aa-an-quality" class="zk-select">${fieldOptions(activeDraft.qualityField)}</select></label>
                                <label class="zk-field"><span class="zk-field__label">Cost (lower is better)</span><select id="aa-an-cost" class="zk-select">${fieldOptions(activeDraft.costField)}</select></label>
                                <label class="zk-field"><span class="zk-field__label">Agent aggregation</span><select id="aa-an-mode" class="zk-select">${modeOptions}</select></label>
                                <label class="zk-field"><span class="zk-field__label">Specific agent</span><select id="aa-an-agent" class="zk-select" ${activeDraft.agentMode === 'specific' ? '' : 'disabled'}>${agentOptions}</select></label>
                            </div>
                            <div class="zk-row" style="justify-content:space-between;">
                                <label class="zk-row" style="gap:6px;"><span class="zk-field__label">FrontierCode weight (%)</span><input type="number" min="0" max="100" step="1" id="aa-an-weight" class="zk-input" style="width:74px;" value="${draftWeight}"></label>
                                <span id="aa-an-weight-hint" class="zk-hint">Terminal-Bench: ${100 - draftWeight}%</span>
                            </div>
                            <label class="zk-check"><input id="aa-an-heat" type="checkbox" ${activeDraft.heatmap?'checked':''}><span class="zk-check__text">Relative-value heatmap (better values darker)</span></label>
                            <span class="zk-field__label">Custom formula (canonical units; no JavaScript execution)</span>
                            <div class="zk-row">
                                <select id="aa-an-left" class="zk-select" style="flex:1;min-width:110px;">${fieldOptions(draftFormula.left,true)}</select>
                                <select id="aa-an-op" class="zk-select" style="width:58px;">${opOptions}</select>
                                <select id="aa-an-right" class="zk-select" style="flex:1;min-width:110px;">${fieldOptions(draftFormula.right,true)}</select>
                            </div>
                            <div class="zk-hint">Enable Custom Formula or Coding Agent Count in Fields to show columns.</div>
                            <div class="zk-row" style="justify-content:space-between;">
                                <button type="button" id="aa-an-apply" class="zk-btn zk-btn--sm zk-btn--primary">Apply preferences</button>
                                <span id="aa-an-dirty-badge" class="zk-badge zk-badge--warning"${analysisDirty ? '' : ' hidden'}>Unsaved changes</span>
                            </div>
                        </section>

                        <section class="zk-card">
                            <span class="zk-card__title">Column width</span>
                            <div class="zk-row">
                                <select id="aa-an-width-field" class="zk-select" style="flex:1;min-width:140px;">${fieldOptions(widthFieldSelected)}</select>
                                <input type="number" min="70" max="500" step="1" id="aa-an-width" class="zk-input" style="width:80px;" placeholder="px">
                                <button type="button" id="aa-an-width-apply" class="zk-btn zk-btn--sm zk-btn--primary">Apply</button>
                                <button type="button" id="aa-an-width-reset" class="zk-btn zk-btn--sm zk-btn--ghost">Reset</button>
                            </div>
                            <div class="zk-row" style="margin-top:6px;">
                                <span class="zk-field__label" style="min-width:96px;">Model (sticky)</span>
                                <input type="number" min="20" max="200" step="1" id="aa-an-model-width" class="zk-input" style="width:80px;" placeholder="auto" value="${analysisPrefs.modelWidth || ''}">
                                <span class="zk-hint">px</span>
                                <button type="button" id="aa-an-model-width-apply" class="zk-btn zk-btn--sm zk-btn--primary">Apply</button>
                                <button type="button" id="aa-an-model-width-reset" class="zk-btn zk-btn--sm zk-btn--ghost">Reset</button>
                            </div>
                        </section>
                    </div>
                </div>`;

            const scroll = panel.querySelector('.aa-panel-scroll');
            if (scroll) scroll.scrollTop = previousScroll;
            const compareListEl = panel.querySelector('.aa-an-compare-list');
            if (compareListEl && previousCompareScroll > 0) compareListEl.scrollTop = previousCompareScroll;

            panel.querySelectorAll('.zk-subtab').forEach((btn) => {
                btn.addEventListener('click', () => {
                    analysisSubTab = btn.dataset.aaSubtab || 'pareto';
                    renderAnalysisPanel(panel);
                });
            });

            const prefsCard = panel.querySelector('#aa-an-prefs-card');
            const captureDraft = () => {
                const wVal = panel.querySelector('#aa-an-weight')?.valueAsNumber;
                analysisDraft = {
                    qualityField: panel.querySelector('#aa-an-quality')?.value || analysisPrefs.qualityField,
                    costField: panel.querySelector('#aa-an-cost')?.value || analysisPrefs.costField,
                    agentMode: panel.querySelector('#aa-an-mode')?.value || analysisPrefs.agentMode,
                    agentName: panel.querySelector('#aa-an-agent')?.value || '',
                    frontierWeight: Number.isFinite(wVal) ? wVal : analysisPrefs.frontierWeight,
                    heatmap: Boolean(panel.querySelector('#aa-an-heat')?.checked),
                    formula: {
                        left: panel.querySelector('#aa-an-left')?.value || analysisPrefs.formula.left,
                        op: panel.querySelector('#aa-an-op')?.value || analysisPrefs.formula.op,
                        right: panel.querySelector('#aa-an-right')?.value || analysisPrefs.formula.right,
                    },
                };
            };
            const markDirty = () => {
                analysisDirty = true;
                captureDraft();
                const badge = panel.querySelector('#aa-an-dirty-badge');
                if (badge) badge.hidden = false;
            };
            prefsCard?.querySelectorAll('select, input').forEach((el) => {
                el.addEventListener('change', markDirty);
                if (el.tagName === 'INPUT') el.addEventListener('input', markDirty);
            });

            const modeSel = panel.querySelector('#aa-an-mode');
            const agentSel = panel.querySelector('#aa-an-agent');
            modeSel?.addEventListener('change', () => {
                agentSel.disabled = modeSel.value !== 'specific';
            });
            const weightInp = panel.querySelector('#aa-an-weight');
            const weightHint = panel.querySelector('#aa-an-weight-hint');
            weightInp?.addEventListener('input', () => {
                const v = weightInp.valueAsNumber;
                if (Number.isFinite(v) && v >= 0 && v <= 100 && weightHint) {
                    weightHint.textContent = `Terminal-Bench: ${100 - v}%`;
                }
            });

            panel.querySelector('#aa-an-apply')?.addEventListener('click', () => {
                const weightInput = panel.querySelector('#aa-an-weight');
                if (weightInput.value === '' || !weightInput.validity.valid) { showToast('FrontierCode weight must be between 0 and 100.', 'warning'); return; }
                const mode = panel.querySelector('#aa-an-mode').value, agent = panel.querySelector('#aa-an-agent').value;
                if (mode === 'specific' && !agent) { showToast('Select a specific agent first.', 'warning'); return; }
                analysisDirty = false;
                analysisDraft = null;
                analysisPrefs = normalizeAnalysisPrefs({ ...analysisPrefs, qualityField:panel.querySelector('#aa-an-quality').value, costField:panel.querySelector('#aa-an-cost').value, agentMode:mode, agentName:agent, frontierWeight:weightInput.valueAsNumber, heatmap:panel.querySelector('#aa-an-heat').checked, formula:{left:panel.querySelector('#aa-an-left').value, right:panel.querySelector('#aa-an-right').value, op:panel.querySelector('#aa-an-op').value} });
                saveAnalysisPrefs();
                fullSync();
                showToast('Analysis preferences applied.', 'success');
            });
            panel.querySelector('#aa-an-logx')?.addEventListener('change', (e) => {
                analysisPrefs.paretoLogX = e.target.checked;
                saveAnalysisPrefs();
                withPreservedFocus(panel, () => renderAnalysisPanel(panel));
            });
            panel.querySelector('#aa-an-logy')?.addEventListener('change', (e) => {
                analysisPrefs.paretoLogY = e.target.checked;
                saveAnalysisPrefs();
                withPreservedFocus(panel, () => renderAnalysisPanel(panel));
            });
            panel.querySelector('#aa-an-colorby')?.addEventListener('change', (e) => {
                analysisPrefs.paretoColorBy = e.target.value;
                saveAnalysisPrefs();
                withPreservedFocus(panel, () => renderAnalysisPanel(panel));
            });

            if (paretoChartObj) {
                const box = panel.querySelector('.aa-chart-box');
                const svg = box?.querySelector('svg');
                const tip = box?.querySelector('#aa-chart-tip');
                if (svg && tip) {
                    const nearest = (e) => {
                        const rect = svg.getBoundingClientRect();
                        const scale = rect.width / paretoChartObj.width || 1;
                        const px = (e.clientX - rect.left) / scale;
                        const py = (e.clientY - rect.top) / scale;
                        let hit = null;
                        let dist = 24;
                        for (const p of paretoChartObj.placed) {
                            const d = Math.hypot(p.x - px, p.y - py);
                            if (d <= dist) { dist = d; hit = p; }
                        }
                        return hit ? { hit, scale } : null;
                    };
                    svg.addEventListener('pointermove', (e) => {
                        const found = nearest(e);
                        tip.hidden = !found;
                        if (!found) return;
                        const { hit, scale } = found;
                        tip.innerHTML = `<strong>${escapeHtml(hit.row.label)}</strong>${escapeHtml(hit.row.creator || 'Unknown')}${hit.front ? ' ★ Pareto' : ''}<br>${escapeHtml(qualityLabel)}: ${format(hit.row.quality)}<br>${escapeHtml(costLabel)}: ${format(hit.row.cost)}`;
                        const tx = hit.x * scale;
                        const ty = hit.y * scale;
                        tip.style.left = `${Math.max(4, tx + 12 + tip.offsetWidth > box.clientWidth ? tx - 12 - tip.offsetWidth : tx + 12)}px`;
                        tip.style.top = `${Math.max(4, Math.min(box.clientHeight - tip.offsetHeight - 4, ty - tip.offsetHeight / 2))}px`;
                    });
                    svg.addEventListener('pointerleave', () => { tip.hidden = true; });
                    svg.addEventListener('click', (e) => {
                        const found = nearest(e);
                        if (!found) return;
                        const key = found.hit.row.key;
                        if (e.shiftKey) {
                            if (comparisonKeys.has(key)) comparisonKeys.delete(key);
                            else if (Array.from(comparisonKeys).filter((k) => visibleRowKeySet.has(k)).length < 8) comparisonKeys.add(key);
                            else showToast('You can compare up to 8 visible variants at once.', 'warning');
                            renderAnalysisPanel(panel);
                            return;
                        }
                        chartSelectedKey = key;
                        renderAnalysisPanel(panel);
                    });
                }
            }
            panel.querySelector('#aa-dot-close')?.addEventListener('click', () => { chartSelectedKey = ''; renderAnalysisPanel(panel); });
            panel.querySelector('#aa-dot-show')?.addEventListener('click', () => { if (chartSelectedKey) scrollToRowByKey(chartSelectedKey); });
            panel.querySelector('#aa-dot-compare')?.addEventListener('click', () => {
                if (!chartSelectedKey) return;
                if (comparisonKeys.has(chartSelectedKey)) comparisonKeys.delete(chartSelectedKey);
                else if (Array.from(comparisonKeys).filter((k) => visibleRowKeySet.has(k)).length < 8) comparisonKeys.add(chartSelectedKey);
                else { showToast('You can compare up to 8 visible variants at once.', 'warning'); return; }
                renderAnalysisPanel(panel);
            });

            const widthField = panel.querySelector('#aa-an-width-field'), widthInput = panel.querySelector('#aa-an-width');
            const syncWidth = () => {
                if (!widthField || !widthInput) return;
                selectedWidthFieldId = widthField.value;
                widthInput.value = analysisPrefs.widths[widthField.value] || '';
            };
            widthField?.addEventListener('change', syncWidth);
            syncWidth();
            panel.querySelector('#aa-an-width-apply')?.addEventListener('click', () => {
                if (!widthInput.value || !widthInput.validity.valid) { showToast('Enter a width from 70 to 500 px.', 'warning'); return; }
                analysisPrefs.widths[widthField.value] = widthInput.valueAsNumber; saveAnalysisPrefs(); fullSync();
            });
            panel.querySelector('#aa-an-width-reset')?.addEventListener('click', () => { delete analysisPrefs.widths[widthField.value]; saveAnalysisPrefs(); fullSync(); });
            const anModelWidth = panel.querySelector('#aa-an-model-width');
            panel.querySelector('#aa-an-model-width-apply')?.addEventListener('click', () => {
                if (!anModelWidth || !anModelWidth.value || !anModelWidth.validity.valid) { showToast('Enter a Model width from 20 to 200 px.', 'warning'); return; }
                analysisPrefs.modelWidth = Math.round(anModelWidth.valueAsNumber);
                saveAnalysisPrefs();
                applyModelColumnWidth();
                fullSync();
            });
            panel.querySelector('#aa-an-model-width-reset')?.addEventListener('click', () => {
                analysisPrefs.modelWidth = null;
                saveAnalysisPrefs();
                applyModelColumnWidth();
                fullSync();
            });

            const selectBestValueForCompare = () => {
                comparisonKeys.clear();
                frontier.slice().sort((a, b) => b.quality - a.quality).slice(0, 8).forEach((row) => comparisonKeys.add(row.key));
                analysisSubTab = 'compare';
                renderAnalysisPanel(panel);
                showToast(`Selected ${Math.min(frontier.length, 8)} Pareto-optimal variant(s) to compare.`, 'info');
            };
            panel.querySelector('#aa-an-compare-pareto')?.addEventListener('click', selectBestValueForCompare);
            panel.querySelector('#aa-an-compare-best')?.addEventListener('click', selectBestValueForCompare);

            // Keyboard-navigable quick-add model suggest dropdown
            const quickInput = panel.querySelector('#aa-an-compare-quick');
            const suggestList = panel.querySelector('.aa-suggest-list');
            if (quickInput && suggestList) {
                const showSuggest = () => {
                    const q = quickInput.value.trim().toLowerCase();
                    const matches = rows.filter((r) => !comparisonKeys.has(r.key) && r.label.toLowerCase().includes(q)).slice(0, 30);
                    suggestList.innerHTML = matches.length
                        ? matches.map((r) => `<button type="button" data-key="${escapeHtml(r.key)}">${escapeHtml(r.label)}</button>`).join('')
                        : '<div class="zk-hint" style="padding:6px 8px;">No matching models.</div>';
                    suggestList.hidden = false;
                };
                const pickSuggest = (key) => {
                    if (!key || comparisonKeys.has(key)) return;
                    if (Array.from(comparisonKeys).filter((k) => visibleRowKeySet.has(k)).length >= 8) {
                        showToast('You can compare up to 8 visible variants at once.', 'warning');
                        return;
                    }
                    comparisonKeys.add(key);
                    quickInput.value = '';
                    suggestList.hidden = true;
                    renderAnalysisPanel(panel);
                };
                quickInput.addEventListener('focus', showSuggest);
                quickInput.addEventListener('input', showSuggest);
                quickInput.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        const first = suggestList.querySelector('button[data-key]');
                        if (first) pickSuggest(first.dataset.key);
                    } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        suggestList.querySelector('button[data-key]')?.focus();
                    } else if (e.key === 'Escape') {
                        suggestList.hidden = true;
                    }
                });
                suggestList.addEventListener('keydown', (e) => {
                    const next = e.key === 'ArrowDown' ? 'nextElementSibling' : e.key === 'ArrowUp' ? 'previousElementSibling' : '';
                    if (next) { e.preventDefault(); document.activeElement[next]?.focus(); }
                    else if (e.key === 'Escape') { suggestList.hidden = true; quickInput.focus(); }
                });
                suggestList.addEventListener('pointerdown', (e) => e.preventDefault());
                suggestList.addEventListener('click', (e) => {
                    const btn = e.target.closest('button[data-key]');
                    if (btn) pickSuggest(btn.dataset.key);
                });
                quickInput.closest('.aa-suggest')?.addEventListener('focusout', (e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) suggestList.hidden = true;
                });
            }

            const bindCompareCheckboxes = () => {
                panel.querySelectorAll('.aa-an-compare-cb').forEach((cb) => {
                    cb.addEventListener('change', () => {
                        if (cb.checked) {
                            const currentVisibleSelected = Array.from(comparisonKeys).filter((k) => visibleRowKeySet.has(k)).length;
                            if (currentVisibleSelected >= 8) {
                                cb.checked = false;
                                showToast('You can compare up to 8 visible variants at once.', 'warning');
                                return;
                            }
                            comparisonKeys.add(cb.value);
                        } else {
                            comparisonKeys.delete(cb.value);
                        }
                        withPreservedFocus(panel, () => renderAnalysisPanel(panel));
                    });
                });
            };
            bindCompareCheckboxes();

            panel.querySelector('#aa-an-compare-search')?.addEventListener('input', (e) => {
                compareSearchTerm = e.target.value;
                const listEl = panel.querySelector('.aa-an-compare-list');
                if (!listEl) return;
                const q = compareSearchTerm.trim().toLowerCase();
                const filtered = q ? rows.filter((row) => row.label.toLowerCase().includes(q)) : rows;
                const atLimit = Array.from(comparisonKeys).filter((k) => visibleRowKeySet.has(k)).length >= 8;
                listEl.innerHTML = filtered.length === 0
                    ? '<div class="zk-empty" style="grid-column:1 / -1;">No matching visible variants.</div>'
                    : filtered.map((row) => {
                        const checked = comparisonKeys.has(row.key);
                        const disabled = !checked && atLimit;
                        return `<label class="zk-check" title="${escapeHtml(row.label)}"><input type="checkbox" class="aa-an-compare-cb" value="${escapeHtml(row.key)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="zk-check__text">${escapeHtml(row.label)}</span></label>`;
                    }).join('');
                listEl.scrollTop = 0;
                bindCompareCheckboxes();
            });
            panel.querySelector('#aa-an-compare-md')?.addEventListener('click', async () => {
                if (!comparison.length) return;
                const header = `| Field | ${comparison.map((r) => r.label.replace(/\|/g, '\\|')).join(' | ')} |`;
                const sep = `| --- | ${comparison.map(() => '---:').join(' | ')} |`;
                const body = compareFields.map((id) => {
                    const f = getFieldMeta(id);
                    if (!f) return '';
                    const vals = comparison.map((r) => resolveFieldCell(f, r.modelName, r.variantName).text.replace(/\|/g, '\\|'));
                    return `| ${f.label.replace(/\|/g, '\\|')} | ${vals.join(' | ')} |`;
                }).filter(Boolean).join('\n');
                const md = `${header}\n${sep}\n${body}`;
                try {
                    await navigator.clipboard.writeText(md);
                    showToast('Comparison copied as Markdown table.', 'success');
                } catch {
                    showToast('Clipboard blocked by browser.', 'warning');
                }
            });
            panel.querySelector('#aa-an-compare-clear')?.addEventListener('click', () => {
                comparisonKeys.clear();
                withPreservedFocus(panel, () => renderAnalysisPanel(panel));
            });

            panel.querySelector('#aa-an-save-baseline')?.addEventListener('click', () => {
                if (!rows.length) { showToast('No visible rows to save.', 'warning'); return; }
                const customLbl = cleanText(panel.querySelector('#aa-an-snap-label')?.value || '');
                const nowIso = new Date().toISOString();
                const snap = {
                    id: 'snap-' + Date.now(),
                    label: customLbl || `Snapshot ${new Date().toLocaleDateString()}`,
                    timestamp: nowIso,
                    indexVersion: detectIntelligenceIndexVersion(),
                    method: getAnalysisMethodSignature(),
                    rows: rows.map(({ key, label, quality, cost }) => ({ key, label, quality, cost })),
                };
                const next = saveHistorySnapshots([snap, ...loadHistorySnapshots()]);
                selectedHistorySnapshotId = snap.id;
                safeSetStorage(KEYS.analysisBaseline, JSON.stringify({ version: 1, timestamp: nowIso, method: snap.method, rows: snap.rows }));
                showToast(`Saved "${snap.label}" (${next.length} snapshot(s) in history).`, 'success');
                withPreservedFocus(panel, () => renderAnalysisPanel(panel));
            });
            panel.querySelector('#aa-an-snap-select')?.addEventListener('change', (e) => {
                selectedHistorySnapshotId = e.target.value;
                withPreservedFocus(panel, () => renderAnalysisPanel(panel));
            });
            panel.querySelector('#aa-an-del-snap')?.addEventListener('click', () => {
                const snaps = loadHistorySnapshots();
                const prev = JSON.stringify(snaps);
                const prevBase = safeGetStorage(KEYS.analysisBaseline);
                const next = snaps.filter((s) => s.id !== selectedHistorySnapshotId);
                saveHistorySnapshots(next);
                if (next.length === 0) safeRemoveStorage(KEYS.analysisBaseline);
                selectedHistorySnapshotId = next[0]?.id || '';
                withPreservedFocus(panel, () => renderAnalysisPanel(panel));
                showToast('Snapshot deleted.', 'info', 6500, {
                    label: 'Undo',
                    onClick: () => {
                        safeSetStorage(KEYS.historySnapshots, prev);
                        if (prevBase !== null) safeSetStorage(KEYS.analysisBaseline, prevBase);
                        if (activePanel === 'analysis') renderActivePanel();
                    },
                });
            });
            panel.querySelector('#aa-an-hist-push')?.addEventListener('click', () => { pushHistoryToGist(); });
            panel.querySelector('#aa-an-hist-pull')?.addEventListener('click', async () => {
                if (await pullHistoryFromGist()) { withPreservedFocus(panel, () => renderAnalysisPanel(panel)); }
            });
            panel.querySelector('#aa-an-clear-baseline')?.addEventListener('click', () => {
                const prevHist = safeGetStorage(KEYS.historySnapshots);
                const prevBase = safeGetStorage(KEYS.analysisBaseline);
                safeRemoveStorage(KEYS.historySnapshots);
                safeRemoveStorage(KEYS.analysisBaseline);
                selectedHistorySnapshotId = '';
                withPreservedFocus(panel, () => renderAnalysisPanel(panel));
                if (prevHist || prevBase) {
                    showToast('All historical snapshots cleared.', 'info', 6500, {
                        label: 'Undo',
                        onClick: () => {
                            if (prevHist) safeSetStorage(KEYS.historySnapshots, prevHist);
                            if (prevBase) safeSetStorage(KEYS.analysisBaseline, prevBase);
                            if (activePanel === 'analysis') renderActivePanel();
                        },
                    });
                }
            });
        }

        function renderSnapshotExportPanel(panel) {
            const indexVersion = detectIntelligenceIndexVersion();
            panel.innerHTML = `
                <div class="zk-panel-head">
                    <div class="zk-panel-head__meta">
                        <span class="zk-badge zk-badge--accent">Self-contained snapshot</span>
                        <span class="zk-badge zk-badge--success" title="Detected Artificial Analysis Intelligence Index version">Intelligence Index ${escapeHtml(indexVersion)}</span>
                    </div>
                </div>
                <div class="aa-panel-scroll">
                    <div class="zk-card">
                        <span class="zk-card__title">Export options</span>
                        <label class="zk-check zk-check--block">
                            <input type="checkbox" id="aa-snapshot-config" checked>
                            <div>
                                <div style="font-weight:600;color:var(--zk-text);">Include personal configuration</div>
                                <div class="zk-hint">Embed filters, presets, pinned priorities, field order, and analysis preferences.</div>
                            </div>
                        </label>
                        <label class="zk-check zk-check--block">
                            <input type="checkbox" id="aa-snapshot-all" checked>
                            <div>
                                <div style="font-weight:600;color:var(--zk-text);">Include all model groups</div>
                                <div class="zk-hint">Unchecked: export only groups passing the current filter (including their variants).</div>
                            </div>
                        </label>
                        <label class="zk-check zk-check--block">
                            <input type="checkbox" id="aa-snapshot-offline">
                            <div>
                                <div style="font-weight:600;color:var(--zk-text);">Offline mode</div>
                                <div class="zk-hint">Embed SheetJS, inline accessible styles, and block external asset requests via CSP.</div>
                            </div>
                        </label>
                    </div>
                    <div class="zk-alert zk-alert--warning">
                        Offline export requires internet access while creating the file. Remote logos and fonts may be omitted, and layout can differ slightly from the live page.
                    </div>
                    <button type="button" id="aa-snapshot-run" class="zk-btn zk-btn--primary">Export HTML</button>
                </div>`;
            panel.querySelector('#aa-snapshot-run').addEventListener('click', () => {
                if (isBusy) return;
                const options = { includeConfig: panel.querySelector('#aa-snapshot-config').checked, includeAllModels: panel.querySelector('#aa-snapshot-all').checked, offline: panel.querySelector('#aa-snapshot-offline').checked };
                closePanel({ restoreFocus: false });
                exportToWebHtml(options);
            });
        }

        function renderActivePanel() {
            if (typeof document === 'undefined') return;
            const panel = getOrCreatePanelElement();
            const content = panel.querySelector('#aa-helper-panel-content');
            const titleEl = panel.querySelector('#aa-helper-drawer-title');
            if (!activePanel) {
                panel.classList.remove('is-open');
                panel.setAttribute('aria-hidden', 'true');
                if (document.body) document.body.classList.remove('aa-helper-drawer-open');
                return;
            }
            panel.classList.add('is-open');
            panel.removeAttribute('aria-hidden');
            if (document.body) document.body.classList.add('aa-helper-drawer-open');

            const meta = DRAWER_TABS.find((t) => t.id === activePanel);
            if (titleEl) titleEl.textContent = meta ? meta.title : EXTRA_PANEL_TITLES[activePanel] || 'Helper';
            panel.querySelectorAll('.zk-tab').forEach((tab) => {
                const isSel = tab.dataset.aaTab === activePanel;
                tab.setAttribute('aria-selected', String(isSel));
                tab.tabIndex = isSel ? 0 : -1;
            });

            if (!content) return;
            withPreservedFocus(content, () => {
                if (activePanel === 'fields') renderFieldsManagerPanel(content);
                else if (activePanel === 'filters') renderFilterPanel(content);
                else if (activePanel === 'priority') renderPriorityPanel(content);
                else if (activePanel === 'config') renderConfigPanel(content);
                else if (activePanel === 'snapshot-export') renderSnapshotExportPanel(content);
                else if (activePanel === 'analysis') renderAnalysisPanel(content);
            });
            lastRenderedPanelKey = getActivePanelRenderKey();
        }

        // ---------------------------------------------------------------------
        // Floating Bottom-Right Control Dock
        // ---------------------------------------------------------------------

        function restoreFilterUndoSnapshot(prevJson) {
            try {
                const snap = JSON.parse(prevJson);
                filterState = normalizeFilterState(snap.filterState);
                manualSearchTerm = snap.manualSearchTerm || '';
                manualSelectedOnly = Boolean(snap.manualSelectedOnly);
                saveActivePresetName(snap.activePresetName || '');
                saveFilterState();
                fullSync();
            } catch {
                // ignore malformed undo snapshot
            }
        }

        function formatParameterChipSummary(paramRules) {
            const active = (paramRules || []).filter((r) => r && r.enabled);
            if (active.length === 0) return '';
            if (active.length === 1) {
                const r = active[0];
                const shortName = r.fieldId === 'custom:active-parameters' || r.fieldId === 'custom:active-params' ? 'Active' : 'Total';
                const minStr = Number.isFinite(r.min) ? `${r.min}` : '0';
                const maxStr = Number.isFinite(r.max) ? `${r.max}` : '∞';
                return `Params (${shortName}): ${minStr}–${maxStr}B`;
            }
            return `Params: ${active.length} rules`;
        }

        function openFilterSection(sectionName, opener = null) {
            if (sectionName && Object.prototype.hasOwnProperty.call(filterSectionOpen, sectionName)) {
                filterSectionOpen[sectionName] = true;
            }
            openPanel('filters', opener, { toggle: false, focusTab: false });
            const panel = document.getElementById('aa-helper-panel');
            const target = sectionName ? panel?.querySelector(`details[data-aa-section="${sectionName}"]`) : null;
            if (target) {
                target.open = true;
                if (typeof target.scrollIntoView === 'function') {
                    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }
                const summary = target.querySelector('summary');
                if (summary && typeof summary.focus === 'function') summary.focus({ preventScroll: true });
            }
        }

        function renderFilterChipsBar(table) {
            try {
                if (!table || !table.parentNode || typeof document.createElement !== 'function') return;
                let chipsBar = document.getElementById('aa-helper-chips-bar');
                if (!chipsBar) {
                    chipsBar = document.createElement('div');
                    chipsBar.id = 'aa-helper-chips-bar';
                    table.parentNode.insertBefore(chipsBar, table);
                }

                const chips = [];
                let activeFilterChipCount = 0;
                const addChip = (label, key, section) => {
                    activeFilterChipCount += 1;
                    chips.push(
                        `<span class="aa-filter-chip"><button type="button" class="aa-filter-chip__label" data-aa-chip-section="${escapeHtml(section)}" title="Edit ${escapeHtml(label)}">${escapeHtml(label)}</button><button type="button" data-aa-chip-clear="${escapeHtml(key)}" aria-label="Clear ${escapeHtml(label)}">×</button></span>`
                    );
                };

                if (!filterEnabled) {
                    chips.push('<span class="aa-filter-chip aa-filter-chip--off">Filters: OFF</span>');
                    chips.push('<button type="button" id="aa-chip-enable-filter" class="zk-btn zk-btn--sm">Turn ON</button>');
                } else {
                    if (activePresetName && loadPresets()[activePresetName]) {
                        chips.push(`<span class="aa-filter-chip aa-filter-chip--preset" title="Active filter preset">Preset: ${escapeHtml(activePresetName)}</span>`);
                    }
                    if (filterState.creators.mode === 'custom') {
                        const sel = filterState.creators.selected;
                        const summary = sel.length === 0 ? 'None' : sel.length <= 2 ? sel.join(', ') : `${sel.length} selected`;
                        addChip(`Creator: ${summary}`, 'creators', 'creators');
                    }
                    if (filterState.variants.mode === 'custom') {
                        const sel = filterState.variants.selected;
                        const oc = Array.isArray(filterState.variants.onlyCreators) ? filterState.variants.onlyCreators : [];
                        const ocText = oc.length > 0 ? ` (${oc.length <= 2 ? oc.join(', ') : `${oc.length} creators`})` : '';
                        const summary = sel.length === 0 ? 'None' : sel.length <= 2 ? sel.join(', ') : `${sel.length} selected`;
                        addChip(`Variant: ${summary}${ocText}`, 'variants', 'variants');
                    }
                    if (filterState.license && filterState.license.mode !== 'all') {
                        addChip(`License: ${filterState.license.mode}`, 'license', 'license');
                    }
                    const { includeItems: chipInc, excludeItems: chipExc } = getSplitManualItems(filterState.manual);
                    if (chipInc.length > 0 && chipExc.length > 0) {
                        addChip(`Manual: ${chipInc.length} INC, ${chipExc.length} EXC`, 'manual', 'manual');
                    } else if (chipInc.length > 0) {
                        addChip(`Manual (Include): ${chipInc.length}`, 'manual', 'manual');
                    } else if (chipExc.length > 0) {
                        addChip(`Manual (Exclude): ${chipExc.length}`, 'manual', 'manual');
                    }
                    const splitRules = getSplitNumericRules();
                    const activeParamRules = splitRules.paramRules.filter((r) => r.enabled);
                    if (activeParamRules.length > 0) {
                        addChip(formatParameterChipSummary(activeParamRules), 'params', 'params');
                    }
                    const activeOtherRules = splitRules.otherNumericRules.filter((r) => r.enabled);
                    if (activeOtherRules.length > 0) {
                        addChip(`Numeric: ${activeOtherRules.length}`, 'numeric', 'numeric');
                    }
                    const enabledSpecial = filterState.specialCases.filter((it) => it.enabled);
                    if (enabledSpecial.length > 0) {
                        addChip(`Special: ${enabledSpecial.length}`, 'special', 'special');
                    }
                    if (isReleaseDateFilterActive(filterState.releaseDate)) {
                        const rd = filterState.releaseDate;
                        const rdLbl = rd.preset === 'custom' ? `${rd.from || '…'}–${rd.to || '…'}` : rd.preset === '2026' ? '2026+' : `Last ${rd.preset}`;
                        addChip(`Release: ${rdLbl}`, 'releaseDate', 'releaseDate');
                    }
                }

                const activeSorts = showZakki ? getCustomSortFields() : [];
                let sortChipHtml = '';
                if (activeSorts.length > 0) {
                    const primary = activeSorts[0];
                    const primaryMeta = getFieldMeta(primary.id);
                    const arrow = primary.dir === 'asc' ? '↑' : '↓';
                    const extraText = activeSorts.length > 1 ? ` (+${activeSorts.length - 1})` : '';
                    const sortLabel = `Sort: ${primaryMeta ? primaryMeta.label : primary.id} ${arrow}${extraText}`;
                    sortChipHtml = `<span class="aa-filter-chip aa-filter-chip--sort" title="Custom Zakki sort active (Shift-click Zakki headers for multi-key sort)">${escapeHtml(sortLabel)}<button type="button" data-aa-sort-clear="true" aria-label="Clear custom sort">×</button></span>`;
                }

                const activeCount = activeEnabled ? activeModels.length : 0;
                const activeHtml = activeCount > 0 ? `<button type="button" id="aa-chip-active-open" class="aa-chip-count aa-chip-count--active" title="Manage Active models">⚡ ${activeCount} active</button>` : '';
                const prioCount = priorityEnabled ? priorityModels.length : 0;
                const prioHtml = prioCount > 0 ? `<span class="aa-chip-count aa-chip-count--pinned">📌 ${prioCount} pinned</span>` : '';
                const resetBtnHtml = filterEnabled && activeFilterChipCount > 0 ? '<button type="button" id="aa-chip-reset-all" class="zk-btn zk-btn--sm zk-btn--danger zk-btn--ghost">Reset filters</button>' : '';
                const editBtnHtml = '<button type="button" id="aa-chip-edit-filters" class="zk-btn zk-btn--sm zk-btn--ghost">Edit filters</button>';

                const nextHtml = `
                    <span class="aa-chip-count">${filterCounts.visible}/${filterCounts.total} rows</span>
                    ${activeHtml}
                    ${prioHtml}
                    ${sortChipHtml}
                    ${chips.join('')}
                    ${resetBtnHtml}
                    ${editBtnHtml}
                `;

                withPreservedFocus(chipsBar, () => {
                    chipsBar.innerHTML = nextHtml;

                    const activeOpenBtn = chipsBar.querySelector('#aa-chip-active-open');
                    if (activeOpenBtn) {
                        activeOpenBtn.addEventListener('click', () => {
                            openPanel('priority', activeOpenBtn, { toggle: false });
                        });
                    }

                    const enableBtn = chipsBar.querySelector('#aa-chip-enable-filter');
                    if (enableBtn) {
                        enableBtn.addEventListener('click', async () => {
                            filterEnabled = true;
                            safeSetStorage(KEYS.filterEnabled, 'true');
                            await fullSync();
                        });
                    }
                    const editBtn = chipsBar.querySelector('#aa-chip-edit-filters');
                    if (editBtn) {
                        editBtn.addEventListener('click', () => {
                            openPanel('filters', editBtn, { toggle: false });
                        });
                    }
                    const clearSortBtn = chipsBar.querySelector('[data-aa-sort-clear]');
                    if (clearSortBtn) {
                        clearSortBtn.addEventListener('click', () => {
                            customSortCol = null;
                            customSortDir = null;
                            customSortExtras = [];
                            const t = getTable();
                            if (t) {
                                restoreOriginalDomOrder(t, false);
                                updateAllZakkiSortButtons(t);
                            }
                            fullSync();
                            showToast('Custom sort cleared.', 'info');
                        });
                    }
                    const resetAllBtn = chipsBar.querySelector('#aa-chip-reset-all');
                    if (resetAllBtn) {
                        resetAllBtn.addEventListener('click', () => {
                            const prev = JSON.stringify({ filterState, activePresetName, manualSearchTerm, manualSelectedOnly });
                            filterState = createDefaultFilterState();
                            manualSearchTerm = '';
                            manualSelectedOnly = false;
                            saveActivePresetName('');
                            saveFilterState();
                            fullSync();
                            showToast('All filters reset.', 'info', 6500, {
                                label: 'Undo',
                                onClick: () => restoreFilterUndoSnapshot(prev),
                            });
                        });
                    }
                    chipsBar.querySelectorAll('[data-aa-chip-section]').forEach((btn) => {
                        btn.addEventListener('click', () => {
                            openFilterSection(btn.dataset.aaChipSection, btn);
                        });
                    });
                    chipsBar.querySelectorAll('[data-aa-chip-clear]').forEach((btn) => {
                        btn.addEventListener('click', () => {
                            const k = btn.dataset.aaChipClear;
                            const prev = JSON.stringify({ filterState, activePresetName, manualSearchTerm, manualSelectedOnly });
                            if (k === 'creators') filterState.creators = { ...filterState.creators, mode: 'all', selected: [] };
                            else if (k === 'variants') filterState.variants = { ...filterState.variants, mode: 'all', selected: [], onlyCreators: [] };
                            else if (k === 'license') filterState.license = { mode: 'all', combinator: 'and' };
                            else if (k === 'manual') filterState.manual.items = [];
                            else if (k === 'special') filterState.specialCases = [];
                            else if (k === 'params') filterState.numericRules = filterState.numericRules.filter((r) => !PARAMETER_FIELDS.has(r.fieldId));
                            else if (k === 'numeric') filterState.numericRules = filterState.numericRules.filter((r) => PARAMETER_FIELDS.has(r.fieldId));
                            else if (k === 'releaseDate') filterState.releaseDate = { preset: 'all', from: '', to: '', includeMissing: false };
                            saveActivePresetName('');
                            saveFilterState();
                            fullSync();
                            showToast(`Cleared ${k} filter.`, 'info', 6500, {
                                label: 'Undo',
                                onClick: () => restoreFilterUndoSnapshot(prev),
                            });
                        });
                    });
                });
            } catch {
                // ignore in minimal mock DOM
            }
        }

        // ---------------------------------------------------------------------
        // Quick Command Palette (Alt+Shift+K or dock search button)
        // ---------------------------------------------------------------------
        function buildPaletteItems() {
            const items = [];
            const add = (group, label, hint, run, extra = {}) => items.push({ group, label, hint, run, ...extra });
            const onOff = (v) => (v ? 'On' : 'Off');

            const presets = loadPresets();
            for (const name of Object.keys(presets).sort((a, b) => a.localeCompare(b))) {
                const tag = viewExtras[name] ? 'View' : 'Preset';
                add('Views & Presets', name, name === activePresetName ? `Active ${tag}` : `Open ${tag}`, () => {
                    if (applyView(name)) {
                        fullSync();
                        updateFloatingUI();
                    }
                });
            }

            add('Actions', 'Open Filters & Views', 'Alt+Shift+F', () => openPanel('filters', null, { toggle: false }));
            add('Actions', 'Open Zakki Fields', 'Alt+Shift+Z', () => openPanel('fields', null, { toggle: false }));
            add('Actions', 'Open Priority Models', 'Alt+Shift+P', () => openPanel('priority', null, { toggle: false }));
            add('Actions', 'Open Analysis — Pareto', 'Alt+Shift+A', () => { analysisSubTab = 'pareto'; openPanel('analysis', null, { toggle: false }); });
            add('Actions', 'Open Analysis — Compare', '', () => { analysisSubTab = 'compare'; openPanel('analysis', null, { toggle: false }); });
            add('Actions', 'Open Analysis — History', '', () => { analysisSubTab = 'history'; openPanel('analysis', null, { toggle: false }); });
            add('Actions', 'Open Analysis — Formulas & Widths', '', () => { analysisSubTab = 'formulas'; openPanel('analysis', null, { toggle: false }); });
            add('Actions', 'Open Config & Script Updates', '', () => openPanel('config', null, { toggle: false }));
            add('Actions', filterEnabled ? 'Pause filters' : 'Resume filters', onOff(filterEnabled), async () => {
                filterEnabled = !filterEnabled;
                safeSetStorage(KEYS.filterEnabled, String(filterEnabled));
                await fullSync();
            });
            add('Actions', 'Toggle Zakki columns', onOff(showZakki), async () => {
                showZakki = !showZakki;
                safeSetStorage(KEYS.showZakki, String(showZakki));
                if (!showZakki && customSortCol !== null) {
                    customSortCol = null;
                    customSortDir = null;
                    const t = getTable();
                    if (t) restoreOriginalDomOrder(t);
                }
                await fullSync();
            });
            add('Actions', 'Toggle Hide native columns', onOff(hideNative), () => {
                hideNative = !hideNative;
                safeSetStorage(KEYS.hideNative, String(hideNative));
                applyBodyStateClasses();
                updateFloatingUI();
            });
            add('Actions', 'Toggle Compact 1-word headers', onOff(compactHeaders), async () => {
                compactHeaders = !compactHeaders;
                safeSetStorage(KEYS.compactHeaders, String(compactHeaders));
                applyBodyStateClasses();
                await fullSync();
            });
            add('Actions', 'Toggle Active models', onOff(activeEnabled), async () => {
                activeEnabled = !activeEnabled;
                safeSetStorage(KEYS.activeEnabled, String(activeEnabled));
                await fullSync();
            });
            add('Actions', 'Toggle Sticky Active rows', onOff(analysisPrefs.stickyActiveRows), () => {
                setStickyActiveRows(!analysisPrefs.stickyActiveRows);
            });
            add('Actions', 'Toggle Priority pinned models', onOff(priorityEnabled), async () => {
                priorityEnabled = !priorityEnabled;
                safeSetStorage(KEYS.priorityEnabled, String(priorityEnabled));
                await fullSync();
            });
            add('Actions', 'Toggle Relative-value heatmap', onOff(analysisPrefs.heatmap), () => setHeatmapEnabled(!analysisPrefs.heatmap));
            add('Actions', 'Expand or collapse all models', 'Alt+Shift+E', () => toggleExpandAll());
            add('Actions', 'Export Excel — current view', '', () => exportToXlsx({ allVariants: false }));
            add('Actions', 'Export Excel — all matching variants', '', () => exportToXlsx({ allVariants: true }));
            [['markdown', 'Markdown'], ['csv', 'CSV'], ['json', 'JSON']].forEach(([fmt, lbl]) => {
                add('Actions', `Copy table as ${lbl}`, '', () => copyVisibleTableAs(fmt));
            });
            if (!IS_EXPORTED_SNAPSHOT) {
                add('Actions', 'Export Interactive HTML…', '', () => openPanel('snapshot-export', null, { toggle: false }));
                add('Actions', 'Smart Sync now', '', () => smartSyncConfig());
                add('Actions', 'Check for script update', `v${SCRIPT_VERSION}`, () => checkScriptUpdateFromGitHub());
                add('Actions', 'Refresh Coding Agents data', codingAgentsStatus, async () => {
                    if (codingAgentsPromise) return;
                    const p = ensureCodingAgentsData(true);
                    updateFloatingUI();
                    await p;
                    await fullSync();
                });
            }

            const tbody = getTable()?.querySelector('tbody');
            if (tbody) {
                for (const group of buildRowGroups(tbody)) {
                    const info = getRowModelAndVariant(group.parentTr);
                    if (!info.modelName) continue;
                    const shown = [group.parentTr, ...group.childTrs, group.subTr].some((tr) => tr && tr.style.display !== 'none');
                    const variant = resolveActiveRowVariantForParent(group);
                    add('Models', info.modelName, shown ? getRowCreator(group.parentTr, info.modelName) : 'Hidden by filters', () => {
                        if (shown) scrollToRowByKey(info.modelName);
                        else showToast(`${info.modelName} is hidden by your active filters.`, 'info', 6500);
                    }, { key: JSON.stringify([info.modelName, variant]), model: info.modelName });
                }
            }

            const enabled = new Set(zakkiFieldsConfig.enabled);
            for (const field of [...CUSTOM_FIELDS, ...getAllAvailableNativeFields()]) {
                const isOn = enabled.has(field.id);
                add('Columns', field.label, isOn ? 'Hide column' : 'Show column', async () => {
                    const next = isOn ? zakkiFieldsConfig.enabled.filter((id) => id !== field.id) : [...zakkiFieldsConfig.enabled, field.id];
                    const order = zakkiFieldsConfig.order.includes(field.id) ? zakkiFieldsConfig.order : [...zakkiFieldsConfig.order, field.id];
                    zakkiFieldsConfig = normalizeZakkiFieldsConfig({ ...zakkiFieldsConfig, order, enabled: next });
                    saveZakkiFieldsConfig();
                    if (!isOn && !showZakki) {
                        showZakki = true;
                        safeSetStorage(KEYS.showZakki, 'true');
                    }
                    await fullSync();
                    showToast(`${field.label} column ${isOn ? 'hidden' : 'shown'}.`, 'success');
                });
            }
            return items;
        }

        function searchPaletteItems(items, query) {
            const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
            const limits = { Models: words.length ? 12 : 5, Actions: words.length ? 8 : 9, 'Views & Presets': 6, Columns: words.length ? 8 : 0 };
            const order = words.length ? ['Models', 'Views & Presets', 'Actions', 'Columns'] : ['Views & Presets', 'Actions', 'Models', 'Columns'];
            const phrase = words.join(' ');
            const score = (label) => (label === phrase ? 0 : label.startsWith(phrase) ? 1 : 2);
            return order.flatMap((group) => items
                .filter((it) => it.group === group)
                .map((it) => ({ it, label: it.label.toLowerCase() }))
                .filter(({ label }) => words.every((w) => label.includes(w)))
                .sort((a, b) => (words.length ? score(a.label) - score(b.label) : 0))
                .slice(0, limits[group])
                .map(({ it }) => it));
        }

        function closePalette() {
            document.getElementById('aa-helper-cmdk')?.remove();
        }

        function openPalette() {
            if (isBusy || document.getElementById('aa-helper-cmdk')) return;
            closeViewMenu();
            closeExportMenu();
            closeSyncMenu();
            const returnFocus = document.activeElement;
            const items = buildPaletteItems();
            let results = [];
            let index = 0;
            const root = document.createElement('div');
            root.id = 'aa-helper-cmdk';
            root.innerHTML = `
                <div class="aa-cmdk-box" role="dialog" aria-modal="true" aria-label="Quick search models, views, columns and actions">
                    <input type="text" role="combobox" aria-expanded="true" aria-controls="aa-cmdk-list" aria-label="Quick search" autocomplete="off" spellcheck="false" placeholder="Find a model, view, column, or action… (Alt+Shift+K)">
                    <div class="aa-cmdk-list" id="aa-cmdk-list" role="listbox"></div>
                    <div class="aa-cmdk-foot"><span><kbd class="aa-kbd">Enter</kbd> run / jump</span><span><kbd class="aa-kbd">Shift+Enter</kbd> compare model</span><span><kbd class="aa-kbd">Alt+Enter</kbd> pin priority</span><span><kbd class="aa-kbd">Esc</kbd> close</span></div>
                </div>`;
            const input = root.querySelector('input');
            const list = root.querySelector('.aa-cmdk-list');
            const select = (next) => {
                index = results.length ? (next + results.length) % results.length : 0;
                list.querySelectorAll('.aa-cmdk-item').forEach((el, i) => {
                    el.setAttribute('aria-selected', String(i === index));
                    if (i === index) {
                        el.scrollIntoView({ block: 'nearest' });
                        input.setAttribute('aria-activedescendant', el.id);
                    }
                });
            };
            const render = () => {
                results = searchPaletteItems(items, input.value);
                let group = '';
                list.innerHTML = results.map((it, i) => {
                    const head = it.group !== group ? `<div class="aa-cmdk-group" role="presentation">${escapeHtml(it.group)}</div>` : '';
                    group = it.group;
                    return `${head}<div class="aa-cmdk-item" role="option" id="aa-cmdk-${i}" data-i="${i}" aria-selected="false"><span>${escapeHtml(it.label)}</span><span>${escapeHtml(it.hint || '')}</span></div>`;
                }).join('') || '<div class="zk-empty">No matches. Try part of a model, view, or column name.</div>';
                select(0);
            };
            const run = (i, e) => {
                const item = results[i];
                if (!item) return;
                closePalette();
                if (item.model && e.shiftKey) {
                    const visibleKeys = new Set(getVisibleAnalysisRows(getTable()).map((r) => r.key));
                    const visibleSelected = Array.from(comparisonKeys).filter((k) => visibleKeys.has(k)).length;
                    if (comparisonKeys.has(item.key)) {
                        comparisonKeys.delete(item.key);
                        showToast(`Removed ${item.model} from Compare.`, 'info');
                    } else if (visibleSelected < 8) {
                        comparisonKeys.add(item.key);
                        showToast(`Added ${item.model} to Compare.`, 'success');
                    } else {
                        showToast('Compare supports up to 8 visible variants at once.', 'warning');
                    }
                    if (activePanel === 'analysis') renderActivePanel();
                } else if (item.model && e.altKey) {
                    const exists = priorityModels.some((m) => m.toLowerCase() === item.model.toLowerCase());
                    if (exists) {
                        removePriorityModel(item.model);
                    } else {
                        priorityModels = normalizePriorityModels([item.model, ...priorityModels]);
                        priorityEnabled = true;
                        safeSetStorage(KEYS.priorityEnabled, 'true');
                        showToast(`Pinned ${item.model} to Priority.`, 'success');
                        savePriorityModels();
                        fullSync();
                    }
                } else {
                    item.run();
                }
            };
            input.addEventListener('input', render);
            root.addEventListener('keydown', (e) => {
                e.stopPropagation();
                if (e.key === 'Escape') {
                    e.preventDefault();
                    closePalette();
                    returnFocus?.focus?.({ preventScroll: true });
                } else if (e.key === 'ArrowDown') { e.preventDefault(); select(index + 1); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); select(index - 1); }
                else if (e.key === 'Enter') { e.preventDefault(); run(index, e); }
                else if (e.key === 'Tab') e.preventDefault();
            });
            list.addEventListener('pointermove', (e) => {
                const el = e.target.closest('.aa-cmdk-item');
                if (el && Number(el.dataset.i) !== index) select(Number(el.dataset.i));
            });
            list.addEventListener('click', (e) => {
                const el = e.target.closest('.aa-cmdk-item');
                if (el) run(Number(el.dataset.i), e);
            });
            root.addEventListener('pointerdown', (e) => { if (e.target === root) closePalette(); });
            document.body.appendChild(root);
            render();
            input.focus();
        }

        function createFloatingUI() {
            if (document.getElementById('aa-helper-bar')) return;

            const bar = document.createElement('div');
            bar.id = 'aa-helper-bar';
            if (dockCollapsed) bar.classList.add('aa-bar-collapsed');

            const mkBtn = (id, title, onClick, className = 'zk-btn') => {
                const b = document.createElement('button');
                b.id = id;
                b.type = 'button';
                b.className = className;
                if (title) b.title = title;
                b.addEventListener('click', onClick);
                return b;
            };

            const mkMenuSwitch = (id, labelText, title, onClick) => {
                const b = document.createElement('button');
                b.id = id;
                b.type = 'button';
                b.className = 'zk-menu__switch';
                b.setAttribute('role', 'menuitemcheckbox');
                b.setAttribute('aria-checked', 'false');
                if (title) b.title = title;
                const lbl = document.createElement('span');
                lbl.className = 'zk-menu__label';
                lbl.textContent = labelText;
                const track = document.createElement('span');
                track.className = 'zk-switch__track';
                const thumb = document.createElement('span');
                thumb.className = 'zk-switch__thumb';
                track.appendChild(thumb);
                b.append(lbl, track);
                b.addEventListener('click', onClick);
                return b;
            };

            // Combined compact Brand + Rows Counter pill
            const brand = document.createElement('span');
            brand.id = 'aa-helper-brand-pill';
            brand.className = 'zk-brand';
            const brandName = document.createElement('span');
            brandName.textContent = 'Zakki';
            const brandSep = document.createElement('span');
            brandSep.className = 'zk-brand__sep';
            brandSep.textContent = '·';
            const rowsBadge = document.createElement('span');
            rowsBadge.id = 'aa-helper-rows-badge';
            rowsBadge.className = 'zk-brand__count';
            rowsBadge.textContent = '0/0';
            brand.append(brandName, brandSep, rowsBadge);

            // Split-Button: Filter ON/OFF switch + Filters & Views drawer button
            const filterSplit = document.createElement('div');
            filterSplit.className = 'aa-split-btn';

            const filterToggleBtn = document.createElement('button');
            filterToggleBtn.id = 'aa-helper-filter-toggle-btn';
            filterToggleBtn.type = 'button';
            filterToggleBtn.className = 'aa-split-btn__toggle';
            filterToggleBtn.setAttribute('role', 'switch');
            filterToggleBtn.setAttribute('aria-checked', 'false');
            filterToggleBtn.setAttribute('aria-label', 'Toggle active filters');
            filterToggleBtn.title = 'Enable or disable active filters without clearing settings';
            const fTrack = document.createElement('span');
            fTrack.className = 'zk-switch__track';
            const fThumb = document.createElement('span');
            fThumb.className = 'zk-switch__thumb';
            fTrack.appendChild(fThumb);
            filterToggleBtn.appendChild(fTrack);
            filterToggleBtn.addEventListener('click', async () => {
                if (isBusy) return;
                filterEnabled = !filterEnabled;
                safeSetStorage(KEYS.filterEnabled, String(filterEnabled));
                await fullSync();
            });

            const filterBtn = mkBtn('aa-helper-filter-btn', 'Open Filters & Views (Alt+Shift+F)', () => {
                if (!isBusy) openPanel('filters', filterBtn);
            }, 'zk-btn aa-split-btn__main');

            filterSplit.append(filterToggleBtn, filterBtn);

            // View Popover Menu Button (consolidates Zakki/Native/Compact/Priority toggles, Expand all, Fields, Priority, Agent status)
            const openViewMenu = ({ focusFirst = false } = {}) => {
                closeExportMenu();
                closeSyncMenu();
                viewMenuOpen = true;
                const menu = document.getElementById('aa-helper-view-menu');
                if (menu) {
                    menu.classList.add('is-open');
                    positionViewMenu();
                    if (focusFirst) {
                        const firstItem = menu.querySelector('button:not(:disabled)');
                        if (firstItem && typeof firstItem.focus === 'function') firstItem.focus({ preventScroll: true });
                    }
                }
                viewMenuBtn.setAttribute('aria-expanded', 'true');
                viewMenuBtn.classList.add('is-active');
            };

            const viewMenuBtn = mkBtn('aa-helper-view-menu-btn', 'Table view toggles, Columns, Priority, Expand all & Agent data', () => {
                if (isBusy) return;
                if (viewMenuOpen) closeViewMenu();
                else openViewMenu({ focusFirst: false });
            });
            viewMenuBtn.textContent = 'View ▾';
            viewMenuBtn.setAttribute('aria-haspopup', 'menu');
            viewMenuBtn.setAttribute('aria-expanded', 'false');
            viewMenuBtn.addEventListener('keydown', (e) => {
                if (isBusy) return;
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    openViewMenu({ focusFirst: true });
                }
            });

            const analysisBtn = mkBtn('aa-helper-analysis-btn', 'Model Analysis: Pareto, Compare, History & Formulas (Alt+Shift+A)', () => {
                if (!isBusy) openPanel('analysis', analysisBtn);
            });
            analysisBtn.textContent = 'Analysis';

            const cmdkBtn = mkBtn('aa-helper-cmdk-btn', 'Quick search models, views, columns & actions (Alt+Shift+K)', () => {
                if (!isBusy) openPalette();
            }, 'zk-btn zk-btn--icon');
            cmdkBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
            cmdkBtn.setAttribute('aria-label', 'Quick search (Alt+Shift+K)');

            const openExportMenu = ({ focusFirst = false } = {}) => {
                closeViewMenu();
                closeSyncMenu();
                exportMenuOpen = true;
                const menu = document.getElementById('aa-helper-export-menu');
                if (menu) {
                    menu.classList.add('is-open');
                    positionExportMenu();
                    if (focusFirst) {
                        const firstItem = menu.querySelector('.zk-menu__item:not(:disabled)');
                        if (firstItem && typeof firstItem.focus === 'function') firstItem.focus({ preventScroll: true });
                    }
                }
                exportMenuBtn.setAttribute('aria-expanded', 'true');
                exportMenuBtn.classList.add('is-active');
            };

            const openSyncMenu = ({ focusFirst = false } = {}) => {
                closeViewMenu();
                closeExportMenu();
                syncMenuOpen = true;
                const menu = document.getElementById('aa-helper-sync-menu');
                if (menu) {
                    menu.classList.add('is-open');
                    positionSyncMenu();
                    if (focusFirst) {
                        const firstItem = menu.querySelector('.zk-menu__item:not(:disabled)');
                        if (firstItem && typeof firstItem.focus === 'function') firstItem.focus({ preventScroll: true });
                    }
                }
                syncMenuBtn.setAttribute('aria-expanded', 'true');
                syncMenuBtn.classList.add('is-active');
            };

            const syncMenuBtn = mkBtn('aa-helper-sync-menu-btn', 'Sync config (Pull/Push) and check script updates on GitHub', () => {
                if (isBusy || githubSyncBusy) return;
                if (syncMenuOpen) {
                    closeSyncMenu();
                } else {
                    openSyncMenu({ focusFirst: false });
                }
            });
            syncMenuBtn.textContent = 'Sync ▾';
            syncMenuBtn.setAttribute('aria-haspopup', 'menu');
            syncMenuBtn.setAttribute('aria-expanded', 'false');
            syncMenuBtn.addEventListener('keydown', (e) => {
                if (isBusy || githubSyncBusy) return;
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    openSyncMenu({ focusFirst: true });
                }
            });

            const exportMenuBtn = mkBtn('aa-helper-export-menu-btn', 'Export Excel, Interactive HTML, Markdown/CSV/JSON, or Config', () => {
                if (isBusy) return;
                if (exportMenuOpen) {
                    closeExportMenu();
                } else {
                    openExportMenu({ focusFirst: false });
                }
            });
            exportMenuBtn.textContent = 'Export ▾';
            exportMenuBtn.setAttribute('aria-haspopup', 'menu');
            exportMenuBtn.setAttribute('aria-expanded', 'false');
            exportMenuBtn.addEventListener('keydown', (e) => {
                if (isBusy) return;
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    openExportMenu({ focusFirst: true });
                }
            });

            const statusPill = document.createElement('span');
            statusPill.id = 'aa-helper-status';
            statusPill.className = 'zk-status-pill';
            statusPill.setAttribute('role', 'status');
            statusPill.setAttribute('aria-live', 'polite');
            statusPill.hidden = true;

            const collapseBarBtn = mkBtn('aa-helper-bar-collapse-btn', 'Collapse or expand Zakki toolbar', () => {
                closeViewMenu();
                closeExportMenu();
                closeSyncMenu();
                dockCollapsed = bar.classList.toggle('aa-bar-collapsed');
                safeSetStorage(KEYS.dockCollapsed, String(dockCollapsed));
                collapseBarBtn.textContent = dockCollapsed ? '☰' : '▾';
                collapseBarBtn.setAttribute('aria-expanded', String(!dockCollapsed));
            }, 'zk-btn zk-btn--ghost zk-btn--sm');
            collapseBarBtn.textContent = dockCollapsed ? '☰' : '▾';
            collapseBarBtn.setAttribute('aria-expanded', String(!dockCollapsed));

            const mainGroup = document.createElement('div');
            mainGroup.className = 'aa-tb-group';
            mainGroup.append(filterSplit, viewMenuBtn, analysisBtn, cmdkBtn, exportMenuBtn);
            if (!IS_EXPORTED_SNAPSHOT) mainGroup.append(syncMenuBtn);

            bar.append(brand, mainGroup, statusPill, collapseBarBtn);
            document.body.appendChild(bar);

            // View & Columns Popover Menu
            if (!document.getElementById('aa-helper-view-menu')) {
                const vmenu = document.createElement('div');
                vmenu.id = 'aa-helper-view-menu';
                vmenu.className = 'zk-menu';
                vmenu.setAttribute('role', 'menu');
                vmenu.setAttribute('aria-labelledby', 'aa-helper-view-menu-btn');

                const secToggles = document.createElement('div');
                secToggles.className = 'zk-menu__section-title';
                secToggles.textContent = 'Quick toggles';

                const zakkiToggleBtn = mkMenuSwitch('aa-helper-zakki-toggle-btn', 'Zakki columns', 'Show or hide custom Zakki columns on the table', async () => {
                    if (isBusy) return;
                    showZakki = !showZakki;
                    safeSetStorage(KEYS.showZakki, String(showZakki));
                    if (!showZakki && customSortCol !== null) {
                        customSortCol = null;
                        customSortDir = null;
                        const table = getTable();
                        if (table) restoreOriginalDomOrder(table);
                    }
                    await fullSync();
                });

                const hideNativeBtn = mkMenuSwitch('aa-helper-native-toggle-btn', 'Hide native columns', 'Hide native website columns except Model and Zakki columns', () => {
                    if (isBusy) return;
                    hideNative = !hideNative;
                    safeSetStorage(KEYS.hideNative, String(hideNative));
                    applyBodyStateClasses();
                    layoutStickyTable();
                    updateFloatingUI();
                });

                const compactBtn = mkMenuSwitch('aa-helper-compact-toggle-btn', 'Compact 1-word headers', 'Toggle compact 1-word-per-line Zakki headers and tighter widths', async () => {
                    if (isBusy) return;
                    compactHeaders = !compactHeaders;
                    safeSetStorage(KEYS.compactHeaders, String(compactHeaders));
                    applyBodyStateClasses();
                    await fullSync();
                });

                const activeToggleBtn = mkMenuSwitch('aa-helper-active-toggle-btn', 'Active models', 'Show or hide Active (model + reasoning) rows above Priority', async () => {
                    if (isBusy) return;
                    activeEnabled = !activeEnabled;
                    safeSetStorage(KEYS.activeEnabled, String(activeEnabled));
                    await fullSync();
                });

                const stickyActiveToggleBtn = mkMenuSwitch('aa-helper-sticky-active-toggle-btn', 'Sticky Active rows', 'Keep top Active rows stuck below the header while scrolling', () => {
                    if (isBusy) return;
                    setStickyActiveRows(!analysisPrefs.stickyActiveRows);
                });

                const priorityToggleBtn = mkMenuSwitch('aa-helper-priority-toggle-btn', 'Pin priority models', 'Enable or disable pinning priority models to top', async () => {
                    if (isBusy) return;
                    priorityEnabled = !priorityEnabled;
                    safeSetStorage(KEYS.priorityEnabled, String(priorityEnabled));
                    await fullSync();
                });

                const heatmapBtn = mkMenuSwitch('aa-helper-heatmap-toggle-btn', 'Heatmap', 'Shade Zakki cells by relative value (darker = better)', async () => {
                    if (isBusy) return;
                    await setHeatmapEnabled(!analysisPrefs.heatmap);
                });

                const legend = document.createElement('div');
                legend.className = 'zk-legend';
                legend.setAttribute('role', 'presentation');
                legend.innerHTML = `
                    <div class="zk-menu__section-title">Table colors</div>
                    <div class="zk-legend__row"><i class="zk-legend__swatch is-heat"></i>Heatmap: darker = better</div>
                    <div class="zk-legend__row"><i class="zk-legend__swatch is-important"></i>★ Important column</div>
                    <div class="zk-legend__row"><i class="zk-legend__swatch is-active"></i>⚡ Active model</div>
                    <div class="zk-legend__row"><i class="zk-legend__swatch is-priority"></i>📌 Priority model</div>`;

                const sepRows = document.createElement('div');
                sepRows.className = 'zk-menu__sep';

                const mkViewAction = (id, title, onClick) => {
                    const b = document.createElement('button');
                    b.id = id;
                    b.type = 'button';
                    b.className = 'zk-menu__item';
                    b.setAttribute('role', 'menuitem');
                    if (title) b.title = title;
                    b.addEventListener('click', () => {
                        closeViewMenu();
                        onClick(b);
                    });
                    return b;
                };

                const expandBtn = mkViewAction('aa-helper-expand-btn', 'Expand or collapse all model rows (Alt+Shift+E)', () => {
                    if (!isBusy) toggleExpandAll();
                });

                const fieldsBtn = mkViewAction('aa-helper-fields-btn', 'Configure and reorder columns inside Zakki group (Alt+Shift+Z)', (btn) => {
                    if (!isBusy) openPanel('fields', btn, { toggle: false });
                });

                const priorityBtn = mkViewAction('aa-helper-priority-btn', 'Choose and reorder priority pinned models (Alt+Shift+P)', (btn) => {
                    if (!isBusy) openPanel('priority', btn, { toggle: false });
                });

                vmenu.append(secToggles, zakkiToggleBtn, hideNativeBtn, compactBtn, activeToggleBtn, stickyActiveToggleBtn, priorityToggleBtn, heatmapBtn, legend, sepRows, expandBtn, fieldsBtn, priorityBtn);

                if (!IS_EXPORTED_SNAPSHOT) {
                    const sepAgent = document.createElement('div');
                    sepAgent.className = 'zk-menu__sep';
                    const agentStatusBtn = document.createElement('button');
                    agentStatusBtn.id = 'aa-helper-agent-status-btn';
                    agentStatusBtn.type = 'button';
                    agentStatusBtn.className = 'zk-menu__item';
                    agentStatusBtn.setAttribute('role', 'menuitem');
                    agentStatusBtn.title = 'Coding Agent data status; click to refresh';
                    agentStatusBtn.addEventListener('click', async () => {
                        if (isBusy || IS_EXPORTED_SNAPSHOT || codingAgentsPromise) return;
                        closeViewMenu();
                        const pending = ensureCodingAgentsData(true);
                        updateFloatingUI();
                        await pending;
                        await fullSync();
                    });
                    vmenu.append(sepAgent, agentStatusBtn);
                }

                document.body.appendChild(vmenu);

                vmenu.addEventListener('keydown', (e) => {
                    const items = Array.from(vmenu.querySelectorAll('button:not(:disabled)'));
                    if (items.length === 0) return;
                    const currentIdx = items.indexOf(document.activeElement);
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        items[(currentIdx + 1) % items.length].focus({ preventScroll: true });
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        items[(currentIdx - 1 + items.length) % items.length].focus({ preventScroll: true });
                    } else if (e.key === 'Home') {
                        e.preventDefault();
                        items[0].focus({ preventScroll: true });
                    } else if (e.key === 'End') {
                        e.preventDefault();
                        items[items.length - 1].focus({ preventScroll: true });
                    } else if (e.key === 'Tab') {
                        closeViewMenu();
                    }
                });

            }

            // Export Popover Menu
            if (!document.getElementById('aa-helper-export-menu')) {
                const menu = document.createElement('div');
                menu.id = 'aa-helper-export-menu';
                menu.className = 'zk-menu';
                menu.setAttribute('role', 'menu');
                menu.setAttribute('aria-labelledby', 'aa-helper-export-menu-btn');

                const mkMenuItem = (id, label, title, onClick) => {
                    const b = document.createElement('button');
                    b.id = id;
                    b.type = 'button';
                    b.className = 'zk-menu__item';
                    b.setAttribute('role', 'menuitem');
                    b.textContent = label;
                    if (title) b.title = title;
                    b.addEventListener('click', () => {
                        closeExportMenu();
                        onClick(b);
                    });
                    return b;
                };

                const exportViewBtn = mkMenuItem('aa-helper-export-view-btn', 'Excel — current view', 'Export current table view to Excel without expanding all models', () => {
                    if (!isBusy) exportToXlsx({ allVariants: false });
                });
                const exportBtn = mkMenuItem('aa-helper-export-btn', 'Excel — all matching variants', 'Export all matching model variants to Excel', () => {
                    if (!isBusy) exportToXlsx({ allVariants: true });
                });
                const sepClip = document.createElement('div');
                sepClip.className = 'zk-menu__sep';
                const copyMdBtn = mkMenuItem('aa-helper-copy-md-btn', 'Copy as Markdown table', 'Copy visible table rows & active columns as a Markdown table', () => {
                    if (!isBusy) copyVisibleTableAs('markdown');
                });
                const copyCsvBtn = mkMenuItem('aa-helper-copy-csv-btn', 'Copy as CSV', 'Copy visible table rows & active columns as RFC 4180 CSV', () => {
                    if (!isBusy) copyVisibleTableAs('csv');
                });
                const copyJsonBtn = mkMenuItem('aa-helper-copy-json-btn', 'Copy as JSON', 'Copy visible table rows & active columns as structured JSON', () => {
                    if (!isBusy) copyVisibleTableAs('json');
                });
                menu.append(exportViewBtn, exportBtn, sepClip, copyMdBtn, copyCsvBtn, copyJsonBtn);

                if (!IS_EXPORTED_SNAPSHOT) {
                    const sepHtml = document.createElement('div');
                    sepHtml.className = 'zk-menu__sep';
                    const exportWebBtn = mkMenuItem('aa-helper-export-web-btn', 'Interactive HTML…', 'Export interactive HTML snapshot with sharing options', (btn) => {
                        if (!isBusy) openPanel('snapshot-export', btn, { toggle: false });
                    });
                    menu.append(sepHtml, exportWebBtn);
                }

                const sepCfg = document.createElement('div');
                sepCfg.className = 'zk-menu__sep';
                const configBtn = mkMenuItem('aa-helper-config-btn', 'Config backup / restore…', 'Export or import configuration (.json) across devices', (btn) => {
                    if (!isBusy) openPanel('config', btn, { toggle: false });
                });
                menu.append(sepCfg, configBtn);

                document.body.appendChild(menu);

                menu.addEventListener('keydown', (e) => {
                    const items = Array.from(menu.querySelectorAll('.zk-menu__item:not(:disabled)'));
                    if (items.length === 0) return;
                    const currentIdx = items.indexOf(document.activeElement);
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        items[(currentIdx + 1) % items.length].focus({ preventScroll: true });
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        items[(currentIdx - 1 + items.length) % items.length].focus({ preventScroll: true });
                    } else if (e.key === 'Home') {
                        e.preventDefault();
                        items[0].focus({ preventScroll: true });
                    } else if (e.key === 'End') {
                        e.preventDefault();
                        items[items.length - 1].focus({ preventScroll: true });
                    } else if (e.key === 'Tab') {
                        closeExportMenu();
                    }
                });

            }

            // GitHub Sync Popover Menu (direct in-page access)
            if (!IS_EXPORTED_SNAPSHOT && !document.getElementById('aa-helper-sync-menu')) {
                const smenu = document.createElement('div');
                smenu.id = 'aa-helper-sync-menu';
                smenu.className = 'zk-menu';
                smenu.setAttribute('role', 'menu');
                smenu.setAttribute('aria-labelledby', 'aa-helper-sync-menu-btn');

                const mkSyncItem = (id, label, title, onClick) => {
                    const b = document.createElement('button');
                    b.id = id;
                    b.type = 'button';
                    b.className = 'zk-menu__item';
                    b.setAttribute('role', 'menuitem');
                    b.textContent = label;
                    if (title) b.title = title;
                    b.addEventListener('click', () => {
                        closeSyncMenu();
                        onClick(b);
                    });
                    return b;
                };

                const smartSyncBtn = mkSyncItem('aa-helper-sync-smart-btn', 'Smart Sync now', 'Auto-detect changes: pull remote updates or push local changes safely', () => {
                    smartSyncConfig();
                });
                const pullBtn = mkSyncItem('aa-helper-sync-pull-btn', 'Pull config', 'Download and apply saved config from Secret Gist or GitHub repository', () => {
                    pullConfigFromGitHub({ force: true });
                });
                const pushBtn = mkSyncItem('aa-helper-sync-push-btn', 'Push config', 'Upload current config to Secret Gist or GitHub repository', () => {
                    pushConfigToGitHub({ force: true });
                });
                const sepScript = document.createElement('div');
                sepScript.className = 'zk-menu__sep';
                const checkScriptBtn = mkSyncItem('aa-helper-sync-check-script-btn', 'Check script update', 'Compare installed userscript version with GitHub', () => {
                    checkScriptUpdateFromGitHub();
                });
                const installScriptBtn = mkSyncItem('aa-helper-sync-install-script-btn', 'Install script update from GitHub', 'Open short-lived authenticated download URL so Tampermonkey can confirm the update', () => {
                    installScriptUpdateFromGitHub({ downloadFile: false });
                });
                const sepSet = document.createElement('div');
                sepSet.className = 'zk-menu__sep';
                const settingsBtn = mkSyncItem('aa-helper-sync-settings-btn', 'Sync & update settings…', 'Secret Gist setup, update token, Auto-Sync, and backup/restore', (btn) => {
                    if (!isBusy) openPanel('config', btn, { toggle: false });
                });

                smenu.append(smartSyncBtn, pullBtn, pushBtn, sepScript, checkScriptBtn, installScriptBtn, sepSet, settingsBtn);
                document.body.appendChild(smenu);

                smenu.addEventListener('keydown', (e) => {
                    if (!syncMenuOpen) return;
                    const items = Array.from(smenu.querySelectorAll('.zk-menu__item:not(:disabled)'));
                    if (items.length === 0) return;
                    const currentIdx = items.indexOf(document.activeElement);
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        items[(currentIdx + 1) % items.length].focus({ preventScroll: true });
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        items[(currentIdx - 1 + items.length) % items.length].focus({ preventScroll: true });
                    } else if (e.key === 'Home') {
                        e.preventDefault();
                        items[0].focus({ preventScroll: true });
                    } else if (e.key === 'End') {
                        e.preventDefault();
                        items[items.length - 1].focus({ preventScroll: true });
                    } else if (e.key === 'Tab') {
                        closeSyncMenu();
                    }
                });

            }

            updateFloatingUI();
        }

        function setBtnWithBadge(btn, label, countText = null) {
            btn.textContent = '';
            const lbl = document.createElement('span');
            lbl.textContent = label;
            btn.appendChild(lbl);
            if (countText !== null && countText !== '') {
                const badge = document.createElement('span');
                badge.className = 'zk-badge zk-badge--accent';
                badge.textContent = String(countText);
                btn.appendChild(badge);
            }
        }

        function updateFloatingUI(statusText = null) {
            if (typeof document === 'undefined') return;
            const brandPill = document.getElementById('aa-helper-brand-pill');
            const viewMenuBtn = document.getElementById('aa-helper-view-menu-btn');
            const cmdkBtn = document.getElementById('aa-helper-cmdk-btn');
            const expandBtn = document.getElementById('aa-helper-expand-btn');
            const zakkiBtn = document.getElementById('aa-helper-zakki-toggle-btn');
            const nativeBtn = document.getElementById('aa-helper-native-toggle-btn');
            const compactBtn = document.getElementById('aa-helper-compact-toggle-btn');
            const fieldsBtn = document.getElementById('aa-helper-fields-btn');
            const filterToggleBtn = document.getElementById('aa-helper-filter-toggle-btn');
            const filterBtn = document.getElementById('aa-helper-filter-btn');
            const activeToggleBtn = document.getElementById('aa-helper-active-toggle-btn');
            const stickyActiveToggleBtn = document.getElementById('aa-helper-sticky-active-toggle-btn');
            const heatmapToggleBtn = document.getElementById('aa-helper-heatmap-toggle-btn');
            const priorityToggleBtn = document.getElementById('aa-helper-priority-toggle-btn');
            const priorityBtn = document.getElementById('aa-helper-priority-btn');
            const exportMenuBtn = document.getElementById('aa-helper-export-menu-btn');
            const syncMenuBtn = document.getElementById('aa-helper-sync-menu-btn');
            const installScriptItem = document.getElementById('aa-helper-sync-install-script-btn');
            const exportBtn = document.getElementById('aa-helper-export-btn');
            const exportWebBtn = document.getElementById('aa-helper-export-web-btn');
            const exportViewBtn = document.getElementById('aa-helper-export-view-btn');
            const configBtn = document.getElementById('aa-helper-config-btn');
            const agentStatusBtn = document.getElementById('aa-helper-agent-status-btn');
            const analysisBtn = document.getElementById('aa-helper-analysis-btn');
            const rowsBadge = document.getElementById('aa-helper-rows-badge');
            const statusPill = document.getElementById('aa-helper-status');
            if (!expandBtn || !zakkiBtn || !nativeBtn || !fieldsBtn || !filterBtn || !exportBtn) return;

            const table = getTable();
            const state = getExpandState(table);
            const busy = isBusy || Boolean(statusText);
            const activeFilters = countActiveFilterSections();
            const updateVersion = getAvailableUpdateVersion();

            if (rowsBadge) {
                rowsBadge.textContent = `${filterCounts.visible}/${filterCounts.total}`;
            }
            if (brandPill) {
                brandPill.title = [
                    `Artificial Analysis Leaderboard Helper v${SCRIPT_VERSION}`,
                    `Visible rows: ${filterCounts.visible} / ${filterCounts.total}`,
                    `Active filters: ${activeFilters}${filterEnabled ? '' : ' (paused)'}`,
                    `Active models: ${activeModels.length}${activeEnabled ? '' : ' (paused)'}`,
                    `Pinned priority models: ${priorityModels.length}${priorityEnabled ? '' : ' (paused)'}`,
                    !IS_EXPORTED_SNAPSHOT ? `Coding Agents data: ${codingAgentsStatus}` : '',
                ].filter(Boolean).join('\n');
            }

            if (statusPill) {
                if (busy) {
                    statusPill.hidden = false;
                    statusPill.textContent = '';
                    const spin = document.createElement('span');
                    spin.className = 'zk-spinner';
                    const txt = document.createElement('span');
                    txt.textContent = statusText || 'Working…';
                    statusPill.append(spin, txt);
                } else {
                    statusPill.hidden = true;
                    statusPill.textContent = '';
                }
            }

            [viewMenuBtn, cmdkBtn, expandBtn, zakkiBtn, nativeBtn, compactBtn, fieldsBtn, filterToggleBtn, filterBtn, activeToggleBtn, priorityToggleBtn, priorityBtn, exportMenuBtn, syncMenuBtn, exportBtn, exportViewBtn, exportWebBtn, agentStatusBtn, analysisBtn, configBtn].forEach((b) => {
                if (b) b.disabled = busy;
            });

            if (viewMenuBtn) {
                const agentAlertColor =
                    !IS_EXPORTED_SNAPSHOT && codingAgentsStatus === 'loading'
                        ? '#4f46e5'
                        : !IS_EXPORTED_SNAPSHOT && (codingAgentsStatus === 'partial' || codingAgentsStatus === 'stale')
                          ? '#f59e0b'
                          : !IS_EXPORTED_SNAPSHOT && codingAgentsStatus === 'error'
                            ? '#ef4444'
                            : '';
                viewMenuBtn.textContent = '';
                if (agentAlertColor) {
                    const dot = document.createElement('span');
                    dot.className = 'aa-status-dot';
                    dot.style.background = agentAlertColor;
                    viewMenuBtn.appendChild(dot);
                }
                const lbl = document.createElement('span');
                lbl.textContent = 'View ▾';
                viewMenuBtn.appendChild(lbl);
                viewMenuBtn.classList.toggle('is-active', viewMenuOpen || activePanel === 'fields' || activePanel === 'priority');
            }

            if (syncMenuBtn) {
                syncMenuBtn.disabled = busy || githubSyncBusy;
                const ghCfg = normalizeGitHubSyncConfig(githubSyncConfig);
                const unsynced = hasUnsyncedLocalChanges();
                const dotColor = githubSyncBusy
                    ? '#4f46e5'
                    : pendingSyncConflict || lastSyncErrorText
                      ? '#ef4444'
                      : unsynced
                        ? '#f59e0b'
                        : ghCfg.token && ghCfg.lastSyncAt
                          ? '#10b981'
                          : '';
                syncMenuBtn.textContent = '';
                if (dotColor) {
                    const dot = document.createElement('span');
                    dot.className = 'aa-status-dot';
                    dot.style.background = dotColor;
                    syncMenuBtn.appendChild(dot);
                }
                const lbl = document.createElement('span');
                lbl.textContent = githubSyncBusy ? 'Syncing…' : 'Sync ▾';
                syncMenuBtn.appendChild(lbl);
                if (!githubSyncBusy && updateVersion) {
                    const badge = document.createElement('span');
                    badge.className = 'zk-badge zk-badge--accent';
                    badge.textContent = `v${updateVersion}`;
                    syncMenuBtn.appendChild(badge);
                }
                const tipParts = [
                    `Config Sync (${ghCfg.mode === 'gist' ? 'Secret Gist' : ghCfg.repo})`,
                    ghCfg.lastSyncAt ? `Last synced: ${new Date(ghCfg.lastSyncAt).toLocaleString()}` : 'Not synced yet',
                ];
                if (updateVersion) tipParts.push(`Update v${updateVersion} available`);
                if (pendingSyncConflict) tipParts.push('Conflict detected — click to resolve');
                else if (unsynced) tipParts.push('Unsynced local changes');
                else if (lastSyncErrorText) tipParts.push(`Last error: ${lastSyncErrorText}`);
                syncMenuBtn.title = tipParts.join('\n');
                syncMenuBtn.classList.toggle('is-active', syncMenuOpen);
            }
            if (installScriptItem) {
                installScriptItem.textContent = updateVersion ? `Install update v${updateVersion}` : 'Install script from GitHub';
            }

            const panel = document.getElementById('aa-helper-panel');
            if (panel) panel.inert = busy;

            if (agentStatusBtn) {
                const dotColor =
                    codingAgentsStatus === 'ready'
                        ? '#10b981'
                        : codingAgentsStatus === 'loading'
                          ? '#4f46e5'
                          : codingAgentsStatus === 'partial' || codingAgentsStatus === 'stale'
                            ? '#f59e0b'
                            : '#ef4444';
                agentStatusBtn.textContent = '';
                const leftWrap = document.createElement('span');
                leftWrap.className = 'zk-menu__label';
                const dot = document.createElement('span');
                dot.className = 'aa-status-dot';
                dot.style.background = dotColor;
                leftWrap.append(dot, document.createTextNode('Coding Agents: ' + codingAgentsStatus));
                const hint = document.createElement('span');
                hint.style.fontSize = '11px';
                hint.style.color = 'var(--zk-muted)';
                hint.textContent = 'Refresh';
                agentStatusBtn.append(leftWrap, hint);
                agentStatusBtn.disabled = busy || codingAgentsStatus === 'loading';
                agentStatusBtn.title = 'Coding Agents: ' + codingAgentsStatus + (codingAgentsLastSuccessAt ? '\nLast success: ' + new Date(codingAgentsLastSuccessAt).toLocaleString() : '') + (codingAgentsError ? '\n' + codingAgentsError : '') + '\nClick to refresh';
            }

            expandBtn.disabled = busy || state.total === 0;
            if (state.total === 0) expandBtn.textContent = 'Expand all (0)';
            else if (state.collapsed.length > 0) expandBtn.textContent = `Expand all (${state.expanded.length}/${state.total})`;
            else expandBtn.textContent = `Collapse all (${state.total})`;

            if (busy) return;

            zakkiBtn.setAttribute('aria-checked', String(showZakki));
            nativeBtn.setAttribute('aria-checked', String(hideNative));
            if (compactBtn) compactBtn.setAttribute('aria-checked', String(compactHeaders));

            const activeFieldCount = getActiveZakkiFields().length;
            setBtnWithBadge(fieldsBtn, 'Manage columns…', activeFieldCount > 0 ? activeFieldCount : null);

            if (filterToggleBtn) {
                filterToggleBtn.setAttribute('aria-checked', String(filterEnabled));
            }
            setBtnWithBadge(filterBtn, 'Filters', activeFilters > 0 ? activeFilters : null);
            filterBtn.classList.toggle('is-active', activePanel === 'filters');

            if (activeToggleBtn) {
                activeToggleBtn.setAttribute('aria-checked', String(activeEnabled));
            }
            if (stickyActiveToggleBtn) {
                stickyActiveToggleBtn.disabled = busy;
                stickyActiveToggleBtn.setAttribute('aria-checked', String(analysisPrefs.stickyActiveRows));
            }
            if (priorityToggleBtn) {
                priorityToggleBtn.setAttribute('aria-checked', String(priorityEnabled));
            }
            if (heatmapToggleBtn) {
                heatmapToggleBtn.disabled = busy;
                heatmapToggleBtn.setAttribute('aria-checked', String(analysisPrefs.heatmap));
            }
            if (priorityBtn) {
                const totalPinned = activeModels.length + priorityModels.length;
                setBtnWithBadge(priorityBtn, 'Manage Active & Priority…', totalPinned > 0 ? totalPinned : null);
            }

            exportBtn.disabled = state.total === 0 && !table;
            if (exportViewBtn) exportViewBtn.disabled = !table;
            if (exportWebBtn) exportWebBtn.disabled = state.total === 0 && !table;
            if (exportMenuBtn) {
                exportMenuBtn.classList.toggle('is-active', exportMenuOpen || activePanel === 'snapshot-export');
            }
            if (analysisBtn) analysisBtn.classList.toggle('is-active', activePanel === 'analysis');
        }

        // ---------------------------------------------------------------------
        // Sync & Lifecycle
        // ---------------------------------------------------------------------

        let activeSyncPromise = null;
        let pendingFullSync = false;
        const syncWaiters = [];

        function fullSync() {
            pendingFullSync = true;
            const completion = new Promise((resolve) => syncWaiters.push(resolve));
            drainSyncQueue();
            return completion;
        }

        function drainSyncQueue() {
            if (activeSyncPromise || isBusy || !pendingFullSync) return;
            activeSyncPromise = Promise.resolve().then(async () => {
                while (pendingFullSync && !isBusy) {
                    pendingFullSync = false;
                    const waiters = syncWaiters.splice(0);
                    try { await syncOnce(); }
                    finally { waiters.forEach((resolve) => resolve()); }
                }
            }).catch((err) => console.error('[AA Helper] Sync queue:', err)).finally(() => {
                activeSyncPromise = null;
                drainSyncQueue();
            });
        }

        let panelRefreshTimer = null;

        function refreshActivePanelIfStale() {
            clearTimeout(panelRefreshTimer);
            panelRefreshTimer = null;
            if (!activePanel || activePanel === 'snapshot-export' || getActivePanelRenderKey() === lastRenderedPanelKey) return;
            if (
                draggedZakkiFieldId ||
                draggedPriorityModel ||
                draggedActiveKey ||
                isPointerDownInPanel ||
                Date.now() - lastPanelScrollAt < 600
            ) {
                // Do not rebuild under the user's hand, but retry afterwards so the drawer never stays stale.
                panelRefreshTimer = setTimeout(refreshActivePanelIfStale, 650);
                return;
            }
            const panel = document.getElementById('aa-helper-panel');
            const activeEl = document.activeElement;
            const tag = activeEl ? activeEl.tagName : '';
            const isInteractingInPanel =
                panel &&
                activeEl &&
                panel.contains(activeEl) &&
                (tag === 'TEXTAREA' ||
                    tag === 'SELECT' ||
                    (tag === 'INPUT' && !['checkbox', 'radio', 'button'].includes((activeEl.type || '').toLowerCase())));
            if (!isInteractingInPanel) renderActivePanel();
        }

        async function syncOnce() {
            const table = getTable();
            if (!table || !isReactHydrated(table)) return;

            try {
                removeAllActiveRows(table);
                removeAllSubstituteRows(table);
                if (!customSortCol || !customSortDir) stampOriginalOrder(table);

                await ensureDataHarvested(table);
                if (getTable() !== table || !table.isConnected) return;
                if ((showZakki && getActiveZakkiFields().some((f) => requiresAgentData(f.id))) || (filterEnabled && filterState.numericRules.some((r) => r.enabled && requiresAgentData(r.fieldId)))) requestCodingAgentsData();
                if (parameterDataNeeded()) requestParameterData();
                if (releaseDateDataNeeded()) requestReleaseDateData();
                if (creatorCountryDataNeeded()) requestCreatorCountryData();

                const activeNeedsVariants =
                    activeEnabled &&
                    activeModels.some((it) => it.variant && !it.variant.startsWith('__') && !findVariantSnapshotForModel(it.model, it.variant));
                if (
                    activeNeedsVariants ||
                    (filterEnabled && (filterState.variants.mode === 'custom' || filterState.license.mode !== 'all' || filterState.specialCases.some((it) => it.enabled) || filterState.numericRules.some((it) => it.enabled)))
                ) {
                    await ensureVariantSnapshots(table);
                } else {
                    harvestVariantSnapshotsFromVisibleDom(table);
                }

                if (getTable() !== table || !table.isConnected) return;
                syncZakkiGroup(table);
                applyCustomFilters(table);
                renderFilterChipsBar(table);

                if (getCustomSortFields().length > 0) {
                    applyCustomSort(table);
                } else {
                    if (customSortCol !== null || customSortDir !== null || customSortExtras.length > 0) {
                        customSortCol = null;
                        customSortDir = null;
                        customSortExtras = [];
                        updateAllZakkiSortButtons(table);
                    }
                    if (IS_EXPORTED_SNAPSHOT && nativeSortOrigColIdx !== null && nativeSortDir !== null) {
                        applyNativeSort(table);
                    } else {
                        restoreOriginalDomOrder(table, false);
                    }
                }

                syncActiveRows(table);
                syncRowControls(table);
                applyConditionalFormatting(table);
                layoutStickyTable(table);
                refreshActivePanelIfStale();
                updateFloatingUI();
            } catch (err) {
                console.error('[AA Helper v2] fullSync error:', err);
            }
        }

        function requestCodingAgentsData() {
            if (IS_EXPORTED_SNAPSHOT || codingAgentsLoaded || codingAgentsPromise || (codingAgentsLastFailAt && Date.now() - codingAgentsLastFailAt < 15000)) return;
            ensureCodingAgentsData().then(() => { updateFloatingUI(); fullSync(); });
        }

        function scheduleSync() {
            if (isSyncing) return;
            clearTimeout(syncTimer);
            syncTimer = setTimeout(() => fullSync(), 120);
        }

        let bypassExpandCaptureOnce = false;
        const manualExpandingModels = new Set();

        function markManualExpanding(modelName) {
            if (!modelName) return;
            manualExpandingModels.add(modelName);
            setTimeout(() => manualExpandingModels.delete(modelName), 600);
        }

        function extractVisibleTableDataset(table = getTable()) {
            if (!table) return { headers: [], rows: [] };
            const activeFields = showZakki ? getActiveZakkiFields() : [];
            const headers = ['Model', 'Variant', 'Creator'];
            const colDefs = [];
            if (showZakki && activeFields.length > 0) {
                for (const f of activeFields) {
                    if (f.id === 'native:actions') continue;
                    headers.push(f.label);
                    colDefs.push({ type: 'field', field: f });
                }
            }
            if (!hideNative) {
                const nativeNames = getNativeColNames(table);
                for (let i = 1; i < nativeNames.length; i++) {
                    const colId = nativeNames[i];
                    if (colId === 'actions') continue;
                    if (colDefs.some((c) => c.field?.colId === colId)) continue;
                    const meta = getFieldMeta(`native:${colId}`);
                    headers.push(meta ? meta.label : colId);
                    colDefs.push({ type: 'native', idx: i, colId });
                }
            }
            const tbody = table.querySelector('tbody');
            const rows = [];
            if (!tbody) return { headers, rows };
            for (const group of buildRowGroups(tbody)) {
                const parent = getRowModelAndVariant(group.parentTr);
                const creator = getRowCreator(group.parentTr, parent.modelName) || '';
                const candidates = group.childTrs.length ? group.childTrs : [group.subTr || group.parentTr];
                for (const tr of candidates) {
                    if (tr.style.display === 'none') continue;
                    const info = getRowModelAndVariant(tr, parent.modelName);
                    const modelName = info.modelName || parent.modelName;
                    const variantName = tr.getAttribute(ATTRS.subVariant) || info.variantName;
                    const cleanVariant = variantName && !variantName.startsWith('__') ? variantName : '';
                    const cells = [modelName, cleanVariant, creator];
                    const rawObj = { Model: modelName, Variant: cleanVariant, Creator: creator };
                    const nativeTds = Array.from(tr.querySelectorAll(`td:not([${ATTRS.zakkiCol}])`));
                    for (let cIdx = 0; cIdx < colDefs.length; cIdx++) {
                        const def = colDefs[cIdx];
                        const hName = headers[cIdx + 3];
                        if (def.type === 'field') {
                            const resolved = resolveFieldCell(def.field, modelName, variantName);
                            cells.push(resolved.text || '--');
                            rawObj[hName] = Number.isFinite(resolved.num) && def.field.id !== 'custom:release-date' && def.field.id !== 'custom:creator-country' ? resolved.num : (resolved.text || '--');
                        } else {
                            const td = nativeTds[def.idx];
                            const txt = td ? cleanText(td.textContent) : '--';
                            cells.push(txt || '--');
                            rawObj[hName] = txt || '--';
                        }
                    }
                    rows.push({ cells, rawObj });
                }
            }
            return { headers, rows };
        }

        function formatDatasetAsMarkdown(dataset) {
            if (!dataset || !dataset.headers.length) return '';
            const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
            const head = `| ${dataset.headers.map(esc).join(' | ')} |`;
            const sep = `| ${dataset.headers.map((_, i) => (i < 3 ? '---' : '---:')).join(' | ')} |`;
            const body = dataset.rows.map((r) => `| ${r.cells.map(esc).join(' | ')} |`).join('\n');
            return `${head}\n${sep}\n${body}`;
        }

        function formatDatasetAsCsv(dataset) {
            if (!dataset || !dataset.headers.length) return '';
            const esc = (v) => {
                let s = String(v ?? '');
                // CSV quoting alone does not stop spreadsheet formula interpretation.
                // Keep ordinary signed numeric values numeric.
                if (/^[\s\uFEFF]*[=+@-]/.test(s) && !/^[+-]?\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?%?$/.test(s.trim())) s = "'" + s;
                else if (/^[\t\r\n]/.test(s)) s = "'" + s;
                return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
            };
            const lines = [dataset.headers.map(esc).join(',')];
            for (const r of dataset.rows) lines.push(r.cells.map(esc).join(','));
            return lines.join('\r\n');
        }

        function formatDatasetAsJson(dataset) {
            return JSON.stringify((dataset?.rows || []).map((r) => r.rawObj), null, 2);
        }

        async function copyVisibleTableAs(fmt = 'markdown') {
            const ds = extractVisibleTableDataset(getTable());
            if (!ds.rows.length) { showToast('No visible rows to copy.', 'warning'); return false; }
            const text = fmt === 'csv' ? formatDatasetAsCsv(ds) : fmt === 'json' ? formatDatasetAsJson(ds) : formatDatasetAsMarkdown(ds);
            try {
                await navigator.clipboard.writeText(text);
                showToast(`Copied ${ds.rows.length} row(s) as ${fmt.toUpperCase()}.`, 'success');
                return true;
            } catch {
                showToast('Clipboard write blocked by browser.', 'warning');
                return false;
            }
        }

        function attachListeners() {
            const table = getTable();
            if (!table || table.dataset.aaHelperAttached) return;
            table.dataset.aaHelperAttached = 'true';
            if (tableListenerController) tableListenerController.abort();
            tableListenerController = new AbortController();

            table.addEventListener(
                'click',
                (e) => {
                    if (isBusy && e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); return; }
                    if (isSyncing) return;

                    const th = e.target.closest('thead tr:nth-child(2) th');
                    if (th && !th.hasAttribute(ATTRS.zakkiCol) && e.target.closest('button')) {
                        removeAllActiveRows(table);
                        removeAllSubstituteRows(table);
                        if (IS_EXPORTED_SNAPSHOT) {
                            e.preventDefault();
                            e.stopPropagation();
                            const origColIdx = parseInt(th.getAttribute(ATTRS.origColIdx) || '-1', 10);
                            if (origColIdx >= 0) cycleNativeSort(table, origColIdx);
                            fullSync(); // puts the removed Active rows back
                            return;
                        }
                        if (customSortCol !== null || customSortDir !== null || (priorityEnabled && priorityModels.length > 0)) {
                            customSortCol = null;
                            customSortDir = null;
                            restoreOriginalDomOrder(table, true);
                            updateAllZakkiSortButtons(table);
                        }
                        setTimeout(() => {
                            if (!isSyncing && table.isConnected && getTable() === table) {
                                table.querySelectorAll(`tbody tr[${ATTRS.origIdx}]`).forEach((r) => r.removeAttribute(ATTRS.origIdx));
                                scheduleSync();
                            }
                        }, 60);
                        return;
                    }

                    const rowExpandBtn = e.target.closest('tbody tr td:first-child button[aria-expanded]');
                    const groupToggleBtn = e.target.closest('thead tr:nth-child(1) th button');
                    if (rowExpandBtn) {
                        const parentTr = rowExpandBtn.closest('tr');
                        if (parentTr && (parentTr.hasAttribute(ATTRS.subRow) || parentTr.hasAttribute(ATTRS.activeRow))) return;
                        if (IS_EXPORTED_SNAPSHOT && parentTr) {
                            e.preventDefault();
                            e.stopPropagation();
                            setSnapshotRowExpanded(table, parentTr, rowExpandBtn.getAttribute('aria-expanded') !== 'true');
                            return;
                        }
                        if (bypassExpandCaptureOnce) {
                            bypassExpandCaptureOnce = false;
                            return;
                        }
                        removeAllActiveRows(table);
                        if ((customSortCol !== null && customSortDir !== null) || (priorityEnabled && priorityModels.length > 0)) {
                            const moved = restoreOriginalDomOrder(table, true);
                            if (moved) {
                                e.preventDefault();
                                e.stopPropagation();
                                setTimeout(() => {
                                    if (!rowExpandBtn.isConnected || getTable() !== table) return;
                                    bypassExpandCaptureOnce = true;
                                    try {
                                        rowExpandBtn.click();
                                    } finally {
                                        bypassExpandCaptureOnce = false;
                                    }
                                }, 0);
                            }
                        }
                    } else if (groupToggleBtn) {
                        removeAllActiveRows(table);
                        removeAllSubstituteRows(table);
                        if (IS_EXPORTED_SNAPSHOT) {
                            e.preventDefault();
                            e.stopPropagation();
                            const superTh = groupToggleBtn.closest('th');
                            const grp = superTh ? snapshotColGroups.find((g) => g.superTh === superTh) : null;
                            if (grp) toggleSnapshotColGroup(table, grp.gIdx);
                            return;
                        }
                        if ((customSortCol !== null && customSortDir !== null) || (priorityEnabled && priorityModels.length > 0)) {
                            restoreOriginalDomOrder(table, true);
                        }
                        setTimeout(() => {
                            if (!isSyncing && table.isConnected && getTable() === table) scheduleSync();
                        }, 50);
                    }
                },
                { capture: true, signal: tableListenerController.signal }
            );

            if (!IS_EXPORTED_SNAPSHOT) {
                if (tableObserver) tableObserver.disconnect();
                tableObserver = new MutationObserver(() => {
                    if (!isSyncing) scheduleSync();
                });
                tableObserver.observe(table, { childList: true, subtree: true });
            }
        }

        function bindPageListeners(signal) {
            document.addEventListener('pointerdown', (e) => {
                const outside = (menu, button) => !document.getElementById(menu)?.contains(e.target) && !document.getElementById(button)?.contains(e.target);
                if (viewMenuOpen && outside('aa-helper-view-menu', 'aa-helper-view-menu-btn')) closeViewMenu();
                if (exportMenuOpen && outside('aa-helper-export-menu', 'aa-helper-export-menu-btn')) closeExportMenu();
                if (syncMenuOpen && outside('aa-helper-sync-menu', 'aa-helper-sync-menu-btn')) closeSyncMenu();
            }, { signal });
            window.addEventListener('resize', () => {
                if (viewMenuOpen) positionViewMenu();
                if (exportMenuOpen) positionExportMenu();
                if (syncMenuOpen) positionSyncMenu();
                layoutStickyTable();
            }, { signal });
            document.addEventListener('keydown', (e) => {
                if (!isBusy && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.target?.closest?.('input, textarea, select, [contenteditable="true"]') && getTable()) {
                    const key = e.key.toLowerCase();
                    if (['a', 'f', 'e', 'p', 'z', 'k'].includes(key)) {
                        e.preventDefault();
                        if (key === 'e') toggleExpandAll();
                        else if (key === 'a') openPanel('analysis');
                        else if (key === 'f') openPanel('filters');
                        else if (key === 'p') openPanel('priority');
                        else if (key === 'z') openPanel('fields');
                        else if (key === 'k') {
                            if (document.getElementById('aa-helper-cmdk')) closePalette();
                            else openPalette();
                        }
                    }
                }
                if (e.key === 'Escape' && !isBusy) {
                    if (document.getElementById('aa-helper-cmdk')) {
                        closePalette();
                        return;
                    }
                    if (viewMenuOpen) {
                        closeViewMenu({ restoreFocus: true });
                        return;
                    }
                    if (exportMenuOpen) {
                        closeExportMenu({ restoreFocus: true });
                        return;
                    }
                    if (syncMenuOpen) {
                        closeSyncMenu({ restoreFocus: true });
                        return;
                    }
                    if (activePanel && !draggedZakkiFieldId && !draggedPriorityModel && !draggedActiveKey) {
                        closePanel();
                    }
                }
            }, { signal });
        }

        function init() {
            const pageListeners = new AbortController();
            bindPageListeners(pageListeners.signal);
            if (IS_EXPORTED_SNAPSHOT) {
                ensureHelperStyles();
                applyBodyStateClasses();
                createFloatingUI();
                const table = getTable();
                if (table) {
                    initSnapshotModel(table);
                    attachListeners();
                    fullSync();
                }
                return;
            }

            let didAutoPull = false;
            let bootTimer = null;
            let bootElapsed = 0;
            let activationTimer = null;
            let updateCheckTimer = null;
            let remoteTabSyncTimer = null;
            const gmListenerIds = [];
            const historyRestorers = [];
            const stopActivation = () => {
                clearTimeout(activationTimer);
                activationTimer = null;
            };

            const hideHelperUI = () => {
                const bar = document.getElementById('aa-helper-bar');
                const panel = document.getElementById('aa-helper-panel');
                const chipsBar = document.getElementById('aa-helper-chips-bar');
                if (bar) bar.style.display = 'none';
                if (chipsBar) chipsBar.style.display = 'none';
                if (panel) {
                    panel.classList.remove('is-open');
                    panel.setAttribute('aria-hidden', 'true');
                }
                if (document.body) document.body.classList.remove('aa-helper-drawer-open');
                closePalette();
                closeViewMenu();
                closeExportMenu();
                closeSyncMenu();
                activePanel = null;
            };

            const runInitialCloudSync = () => {
                if (didAutoPull) return;
                didAutoPull = true;
                const ghCfg = normalizeGitHubSyncConfig(githubSyncConfig);
                if (ghCfg.autoSync && isCloudSyncConfigured(ghCfg)) {
                    smartSyncConfig({ silent: true });
                } else if (ghCfg.autoPull && isCloudSyncConfigured(ghCfg)) {
                    pullConfigFromGitHub({ silent: true });
                }
                // Check for a new script version now (every 6h), and again when the tab becomes visible later
                const checkWhenDue = () => {
                    if (!document.hidden && !githubSyncBusy && isLeaderboardModelsRoute() && isScriptCheckDue()) {
                        checkScriptUpdateFromGitHub({ silent: true });
                    }
                };
                const scheduleCheck = (delay) => {
                    clearTimeout(updateCheckTimer);
                    updateCheckTimer = setTimeout(() => {
                        updateCheckTimer = null;
                        checkWhenDue();
                    }, delay);
                };
                scheduleCheck(4500);
                document.addEventListener('visibilitychange', () => scheduleCheck(1000), { signal: pageListeners.signal });
            };

            // Real-time Multi-Tab & Tampermonkey Cloud Sync listener
            if (!IS_EXPORTED_SNAPSHOT && typeof GM_addValueChangeListener === 'function') {
                for (const watchedKey of SYNCED_CONFIG_STORAGE_KEYS) {
                    try {
                        const listenerId = GM_addValueChangeListener(watchedKey, (_name, _oldVal, _newVal, remote) => {
                            if (!remote || isApplyingRemoteConfig) return;
                            if (remoteTabSyncTimer) clearTimeout(remoteTabSyncTimer);
                            remoteTabSyncTimer = setTimeout(() => {
                                remoteTabSyncTimer = null;
                                isApplyingRemoteConfig = true;
                                try {
                                    reloadStateFromStorage();
                                } finally {
                                    isApplyingRemoteConfig = false;
                                }
                                if (isLeaderboardModelsRoute()) {
                                    fullSync();
                                    renderActivePanel();
                                    updateFloatingUI();
                                }
                            }, 200);
                        });
                        gmListenerIds.push(listenerId);
                    } catch {
                        // ignore if unsupported by userscript manager
                    }
                }
            }

            const activateOnLeaderboard = () => {
                if (!isLeaderboardModelsRoute()) {
                    hideHelperUI();
                    return false;
                }
                ensureHelperStyles();
                applyBodyStateClasses();
                let bar = document.getElementById('aa-helper-bar');
                if (!bar) {
                    createFloatingUI();
                    bar = document.getElementById('aa-helper-bar');
                }
                if (bar) bar.style.display = 'flex';
                const chipsBar = document.getElementById('aa-helper-chips-bar');
                if (chipsBar) chipsBar.style.display = '';
                const table = getTable();
                if (table && table.querySelector('tbody tr') && isReactHydrated(table)) {
                    if (!table.dataset.aaHelperAttached) attachListeners();
                    stopActivation();
                    activationTimer = setTimeout(async () => {
                        activationTimer = null;
                        if (!isLeaderboardModelsRoute() || !table.isConnected || getTable() !== table) return;
                        await fullSync();
                        if (isLeaderboardModelsRoute() && table.isConnected && getTable() === table) runInitialCloudSync();
                    }, 150);
                    return true;
                }
                return false;
            };

            const stopBootPolling = () => {
                if (bootTimer) {
                    clearInterval(bootTimer);
                    bootTimer = null;
                }
            };

            const startBootPolling = () => {
                stopBootPolling();
                if (!isLeaderboardModelsRoute()) return;
                bootElapsed = 0;
                if (activateOnLeaderboard()) return;
                bootTimer = setInterval(() => {
                    bootElapsed += 300;
                    if (!isLeaderboardModelsRoute()) {
                        stopBootPolling();
                        hideHelperUI();
                        return;
                    }
                    if (activateOnLeaderboard() || bootElapsed >= 30000) {
                        stopBootPolling();
                    }
                }, 300);
            };

            let lastObservedPath = typeof location !== 'undefined' ? location.pathname : '';
            let lastObservedSearch = typeof location !== 'undefined' ? location.search : '';
            const handleUrlChange = () => {
                const currentPath = typeof location !== 'undefined' ? location.pathname : '';
                const currentSearch = typeof location !== 'undefined' ? location.search : '';
                const pathChanged = currentPath !== lastObservedPath;
                const searchChanged = currentSearch !== lastObservedSearch;
                if (!pathChanged && !searchChanged) return;
                lastObservedPath = currentPath;
                lastObservedSearch = currentSearch;
                lastCoreRows = null;
                lastCoreColumns = '';
                if (!isLeaderboardModelsRoute()) {
                    stopBootPolling();
                    stopActivation();
                    detachTargetTable();
                    hideHelperUI();
                    return;
                }
                if (pathChanged) {
                    startBootPolling();
                } else {
                    scheduleSync();
                }
            };

            startBootPolling();
            window.addEventListener('popstate', handleUrlChange, { signal: pageListeners.signal });

            // Hook Next.js App Router client-side navigations (pushState / replaceState)
            try {
                const pageWin = typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window;
                const hist = pageWin && pageWin.history;
                if (hist && !hist.__aaHelperHistoryHooked) {
                    hist.__aaHelperHistoryHooked = true;
                    ['pushState', 'replaceState'].forEach((method) => {
                        const orig = hist[method];
                        if (typeof orig !== 'function') return;
                        const wrapped = function () {
                            const ret = orig.apply(this, arguments);
                            setTimeout(() => { if (!pageListeners.signal.aborted) handleUrlChange(); }, 0);
                            return ret;
                        };
                        hist[method] = wrapped;
                        historyRestorers.push(() => { if (hist[method] === wrapped) hist[method] = orig; });
                    });
                }
            } catch {
                // Sandbox fallback: bodyObserver below still detects pathname/search changes
            }

            let bodyObsTimer = null;
            const bodyObserver = new MutationObserver(() => {
                if (isSyncing) return;
                handleUrlChange();
                if (bodyObsTimer) return;
                bodyObsTimer = setTimeout(() => {
                    bodyObsTimer = null;
                    if (!isLeaderboardModelsRoute()) {
                        detachTargetTable();
                        hideHelperUI();
                        return;
                    }
                    const table = getTable();
                    if (!table) {
                        hideHelperUI();
                        return;
                    }
                    ensureHelperStyles();
                    applyBodyStateClasses();
                    let bar = document.getElementById('aa-helper-bar');
                    if (!bar) {
                        createFloatingUI();
                        bar = document.getElementById('aa-helper-bar');
                    }
                    if (bar) bar.style.display = 'flex';
                    const chipsBar = document.getElementById('aa-helper-chips-bar');
                    if (chipsBar) chipsBar.style.display = '';
                    if (!table.dataset.aaHelperAttached && table.querySelector('tbody tr') && isReactHydrated(table)) {
                        attachListeners();
                        if (!didAutoPull && (githubSyncConfig.autoSync || githubSyncConfig.autoPull)) {
                            fullSync().then(() => {
                                if (isLeaderboardModelsRoute() && table.isConnected && getTable() === table) runInitialCloudSync();
                            });
                        } else {
                            scheduleSync();
                        }
                    }
                }, 100);
            });
            bodyObserver.observe(document.body, { childList: true, subtree: true });
            window.addEventListener('pagehide', (event) => {
                // A BFCache return resumes this page; only dispose on real unload.
                if (event.persisted) return;
                pageListeners.abort();
                bodyObserver.disconnect();
                tableObserver?.disconnect();
                tableListenerController?.abort();
                stopBootPolling();
                stopActivation();
                for (const timer of [bodyObsTimer, updateCheckTimer, remoteTabSyncTimer, syncTimer, autoPushDebounceTimer, panelRefreshTimer]) clearTimeout(timer);
                if (typeof GM_removeValueChangeListener === 'function') {
                    for (const id of gmListenerIds) {
                        try { GM_removeValueChangeListener(id); } catch { /* manager already detached */ }
                    }
                }
                for (const restore of historyRestorers) {
                    try { restore(); } catch { /* sandbox may prevent restoration */ }
                }
            }, { signal: pageListeners.signal });
        }

        init();
    }

    runLeaderboardHelper({ isExportedSnapshot: false });
})();
