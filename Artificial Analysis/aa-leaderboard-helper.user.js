// ==UserScript==
// @name         Artificial Analysis Leaderboard Helper
// @namespace    https://artificialanalysis.ai/
// @version      2.3.5
// @description  Configurable "Zakki" column group (Coding Agent Index from /agents/coding-agents, Frontier+Terminal Index, SWE-Atlas-QnA-AA, Total & Active Parameters from /models/open-source & AA specs, custom + native fields grouped by super-header with drag-and-drop order), Hide Native toggle, Expand/Collapse All, AND/OR Filters & Presets, Priority Models (drag-and-drop pin to top), Config Export/Import, and XLSX/HTML Export
// @author       Antigravity
// @match        https://artificialanalysis.ai/leaderboards/models*
// @require      https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    function runLeaderboardHelper(RUNTIME_CONFIG) {
        const cfg = RUNTIME_CONFIG || {};
        const IS_EXPORTED_SNAPSHOT = Boolean(cfg.isExportedSnapshot);
        const SNAP_PREFIX = IS_EXPORTED_SNAPSHOT ? `aa_snap_${cfg.snapshotId || 'default'}_` : 'aa_helper_v2_';

        const KEYS = {
            showZakki: `${SNAP_PREFIX}show_zakki`,
            hideNative: `${SNAP_PREFIX}hide_native`,
            zakkiFields: `${SNAP_PREFIX}zakki_fields`,
            filterState: `${SNAP_PREFIX}filter_state`,
            filterPresets: `${SNAP_PREFIX}filter_presets`,
            activePreset: `${SNAP_PREFIX}active_preset`,
            priorityModels: `${SNAP_PREFIX}priority_models`,
            filterEnabled: `${SNAP_PREFIX}filter_enabled`,
            priorityEnabled: `${SNAP_PREFIX}priority_enabled`,
            analysisPrefs: `${SNAP_PREFIX}analysis_prefs`,
            analysisBaseline: `${SNAP_PREFIX}analysis_baseline`,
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
        };

        // ---------------------------------------------------------------------
        // Storage Helpers
        // ---------------------------------------------------------------------

        function safeGetStorage(key) {
            try {
                return localStorage.getItem(key);
            } catch {
                return null;
            }
        }

        function safeSetStorage(key, val) {
            try {
                localStorage.setItem(key, val);
            } catch {
                // ignore quota or file:// restrictions
            }
        }

        function safeRemoveStorage(key) {
            try {
                localStorage.removeItem(key);
            } catch {
                // ignore
            }
        }

        function cleanText(str) {
            return (str || '').replace(/\s+/g, ' ').trim();
        }

        function escapeHtml(str) {
            return String(str || '')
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
                label: 'Frontier+Terminal Index',
                subLabel: '',
                tooltip: 'Frontier+Terminal Index: 50% FrontierCode-AA 2.0 + 50% Terminal-Bench 4.1 (mengikuti Coding Agent Index tanpa SWE-Atlas-QnA-AA)',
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
                label: 'Frontier+Terminal Index / Cost per Task',
                subLabel: '',
                tooltip: 'Cost-efficiency proxy: Frontier+Terminal Index divided by AA Intelligence Index Cost per Task (USD), not agent benchmark execution cost',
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
            { id: 'custom:formula', kind: 'custom', label: 'Custom Formula', subLabel: '', tooltip: 'User-configured binary numeric formula (Analysis panel)', minWidth: '135px', bold: false }
        );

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

        function saveZakkiFieldsConfig() {
            safeSetStorage(KEYS.zakkiFields, JSON.stringify(zakkiFieldsConfig));
        }

        function createDefaultFilterState() {
            return {
                creators: { mode: 'all', selected: [], combinator: 'and' },
                variants: { mode: 'all', selected: [], combinator: 'and', matchMode: 'or' },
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
            };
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
                },
                license: normalizeLicenseFilter(raw.license),
                manual: {
                    includeMode: raw.manual?.includeMode === 'exclude' ? 'exclude' : 'include',
                    combinator: raw.manual?.combinator === 'and' ? 'and' : 'or',
                    items: Array.isArray(raw.manual?.items)
                        ? raw.manual.items
                              .filter((it) => it && typeof it.name === 'string' && it.name.trim())
                              .map((it) => ({ name: it.name.trim(), enabled: it.enabled !== false, ...(it.matchMode === 'exact' ? { matchMode: 'exact' } : {}) }))
                        : [],
                },
                numericRules: normalizeNumericRules(raw.numericRules),
                parameterCombinator: raw.parameterCombinator === 'or' ? 'or' : 'and',
                parameterLink: raw.parameterLink === 'or' ? 'or' : 'and',
                numericCombinator: raw.numericCombinator === 'or' ? 'or' : 'and',
                numericLink: raw.numericLink === 'or' ? 'or' : 'and',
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
        let codingAgentsLoaded = false;
        let codingAgentsPromise = null;
        let codingAgentsLastFailAt = 0;
        let codingAgentsLastSuccessAt = IS_EXPORTED_SNAPSHOT && Number.isFinite(cfg.initialAgentLastSuccessAt) ? cfg.initialAgentLastSuccessAt : 0;
        let codingAgentsStatus = IS_EXPORTED_SNAPSHOT ? 'snapshot (' + (cfg.initialAgentStatus || 'captured') + ')' : 'idle';
        let codingAgentsError = '';

        if (IS_EXPORTED_SNAPSHOT) {
            hydrateAgentScoreStore(codingAgentIndexStore, cfg.initialCodingAgentIndexScores);
            hydrateAgentScoreStore(sweAtlasScoreStore, cfg.initialSweAtlasScores);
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

        function normalizeAnalysisPrefs(raw) {
            const validField = (id, fallback) => typeof id === 'string' && getFieldMeta(id) && !['native:actions', 'native:isOpenWeights'].includes(id) ? id : fallback;
            const formulaField = (id, fallback) => id === 'custom:formula' ? fallback : validField(id, fallback);
            const widths = Object.create(null);
            for (const [id, val] of Object.entries(raw?.widths || {})) if (typeof id === 'string' && getFieldMeta(id) && Number.isFinite(val) && val >= 70 && val <= 500) widths[id] = Math.round(val);
            return {
                agentMode: ['best', 'mean', 'median', 'specific'].includes(raw?.agentMode) ? raw.agentMode : 'best',
                agentName: typeof raw?.agentName === 'string' ? raw.agentName.trim() : '',
                frontierWeight: Number.isFinite(raw?.frontierWeight) ? Math.max(0, Math.min(100, raw.frontierWeight)) : 50,
                heatmap: raw?.heatmap === true,
                qualityField: validField(raw?.qualityField, 'custom:cai'),
                costField: validField(raw?.costField, 'native:intelligenceIndexCostPerTask'),
                formula: { left: formulaField(raw?.formula?.left, 'custom:cai'), right: formulaField(raw?.formula?.right, 'native:intelligenceIndexCostPerTask'), op: ['+', '-', '*', '/'].includes(raw?.formula?.op) ? raw.formula.op : '/' },
                widths,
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

        function savePriorityModels() {
            safeSetStorage(KEYS.priorityModels, JSON.stringify(priorityModels));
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
        let activePanel = null; // null | 'fields' | 'filters' | 'priority' | 'config'
        let creatorSearchTerm = '';
        let manualSearchTerm = '';
        let manualSelectedOnly = false;
        let nativeFieldSearchTerm = '';
        let prioritySearchTerm = '';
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

        function showToast(message, type = 'info', durationMs = 4200) {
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
                const closeBtn = document.createElement('button');
                closeBtn.type = 'button';
                closeBtn.className = 'aa-toast-close';
                closeBtn.setAttribute('aria-label', 'Dismiss notification');
                closeBtn.textContent = '×';
                const dismiss = () => {
                    if (toast.parentNode) toast.remove();
                };
                closeBtn.addEventListener('click', dismiss);
                toast.append(msgSpan, closeBtn);
                container.appendChild(toast);
                if (durationMs > 0) setTimeout(dismiss, durationMs);
            } catch {
                // ignore in headless/minimal mock environments
            }
        }

        function ensureHelperStyles() {
            if (document.getElementById('aa-helper-v2-styles')) return;
            const style = document.createElement('style');
            style.id = 'aa-helper-v2-styles';
            style.textContent = `
                :root {
                    --aa-surface: rgba(17, 24, 39, 0.95);
                    --aa-panel-bg: rgba(17, 24, 39, 0.97);
                    --aa-border: rgba(255, 255, 255, 0.14);
                    --aa-btn-bg: #1f2937;
                    --aa-btn-hover: #374151;
                    --aa-accent: #2563eb;
                    --aa-text: #f9fafb;
                }
                table[data-aa-helper-target] thead tr:nth-child(1) th:first-child,
                table[data-aa-helper-target] thead tr:nth-child(2) th:first-child,
                table[data-aa-helper-target] tbody tr td:first-child {
                    position: sticky !important;
                    left: 0;
                }
                body.aa-helper-zakki-on table[data-aa-helper-target] thead tr:nth-child(1) th:first-child,
                body.aa-helper-zakki-on table[data-aa-helper-target] thead tr:nth-child(2) th:first-child,
                body.aa-helper-zakki-on table[data-aa-helper-target] tbody tr td:first-child {
                    min-width: 235px !important;
                }
                table[data-aa-helper-target] tbody tr td:first-child {
                    z-index: 10;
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
                th[${ATTRS.zakkiSuper}] {
                    background: linear-gradient(180deg, #e0e7ff 0%, #eef2ff 100%) !important;
                    color: #312e81 !important;
                    font-weight: 700 !important;
                    border-right: 1px solid #c7d2fe !important;
                }
                th[${ATTRS.zakkiCol}] {
                    background-color: #f5f7ff !important;
                    border-right: 1px solid #e0e7ff !important;
                }
                .aa-zakki-dnd-item.aa-dnd-over-top {
                    box-shadow: inset 0 2px 0 0 #3b82f6;
                }
                .aa-zakki-dnd-item.aa-dnd-over-bottom {
                    box-shadow: inset 0 -2px 0 0 #3b82f6;
                }
                html.dark table[data-aa-helper-target] th[${ATTRS.zakkiSuper}], html[data-theme="dark"] table[data-aa-helper-target] th[${ATTRS.zakkiSuper}] { background: #312e81 !important; color: #e0e7ff !important; }
                html.dark table[data-aa-helper-target] th[${ATTRS.zakkiCol}], html[data-theme="dark"] table[data-aa-helper-target] th[${ATTRS.zakkiCol}] { background: #1e293b !important; color: #f1f5f9 !important; border-color: #475569 !important; }
                table[data-aa-helper-target] tbody tr[${ATTRS.priorityRow}="1"] td:first-child {
                    box-shadow: inset 3px 0 0 #f59e0b;
                }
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
                    padding: 7px 9px;
                    border-radius: 12px;
                    background: var(--aa-surface);
                    color: var(--aa-text);
                    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
                    border: 1px solid var(--aa-border);
                    font-family: system-ui, -apple-system, sans-serif;
                    font-size: 12px;
                    backdrop-filter: blur(10px);
                }
                #aa-helper-bar.aa-bar-collapsed .aa-tb-group,
                #aa-helper-bar.aa-bar-collapsed .aa-tb-sep {
                    display: none;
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
                    background: rgba(255, 255, 255, 0.14);
                    margin: 0 2px;
                }
                .aa-split-group {
                    display: inline-flex;
                    align-items: stretch;
                    border-radius: 6px;
                    overflow: hidden;
                }
                .aa-split-group > button {
                    border-radius: 0 !important;
                }
                .aa-split-group > button:first-child {
                    border-top-left-radius: 6px !important;
                    border-bottom-left-radius: 6px !important;
                    border-right-width: 0 !important;
                }
                .aa-split-group > button:last-child {
                    border-top-right-radius: 6px !important;
                    border-bottom-right-radius: 6px !important;
                }
                #aa-helper-bar button,
                #aa-helper-panel button,
                #aa-helper-chips-bar button {
                    transition: background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
                }
                #aa-helper-bar button:focus-visible,
                #aa-helper-panel button:focus-visible,
                #aa-helper-panel input:focus-visible,
                #aa-helper-panel select:focus-visible,
                #aa-helper-panel textarea:focus-visible,
                #aa-helper-chips-bar button:focus-visible {
                    outline: 2px solid #60a5fa;
                    outline-offset: 2px;
                }
                #aa-helper-bar button:disabled {
                    opacity: 0.55;
                    cursor: not-allowed !important;
                }
                .aa-status-dot {
                    display: inline-block;
                    width: 7px;
                    height: 7px;
                    border-radius: 999px;
                    margin-right: 5px;
                    vertical-align: middle;
                }
                #aa-helper-toast-container {
                    position: fixed;
                    right: 16px;
                    bottom: 84px;
                    z-index: 10001;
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
                    border-radius: 8px;
                    background: rgba(17, 24, 39, 0.97);
                    color: #f9fafb;
                    font-family: system-ui, -apple-system, sans-serif;
                    font-size: 12px;
                    font-weight: 500;
                    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.35);
                    border: 1px solid rgba(255, 255, 255, 0.16);
                    animation: aaToastIn 0.16s ease-out;
                }
                .aa-toast-success { border-left: 4px solid #22c55e; }
                .aa-toast-warning { border-left: 4px solid #f59e0b; }
                .aa-toast-error { border-left: 4px solid #ef4444; }
                .aa-toast-info { border-left: 4px solid #3b82f6; }
                .aa-toast-close {
                    background: none;
                    border: none;
                    color: #9ca3af;
                    cursor: pointer;
                    font-size: 16px;
                    line-height: 1;
                    padding: 0 2px;
                }
                .aa-toast-close:hover { color: #ffffff; }
                @keyframes aaToastIn {
                    from { opacity: 0; transform: translateY(6px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                #aa-helper-chips-bar {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 6px;
                    margin: 6px 0 8px;
                    padding: 6px 10px;
                    border-radius: 8px;
                    background: rgba(31, 41, 55, 0.92);
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    color: #f3f4f6;
                    font-family: system-ui, -apple-system, sans-serif;
                    font-size: 11px;
                }
                .aa-chip-count {
                    font-weight: 700;
                    color: #e0e7ff;
                    background: rgba(67, 56, 202, 0.45);
                    border: 1px solid rgba(129, 140, 248, 0.4);
                    padding: 2px 8px;
                    border-radius: 999px;
                }
                .aa-filter-chip {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 2px 8px;
                    border-radius: 999px;
                    background: rgba(55, 65, 81, 0.85);
                    border: 1px solid rgba(255, 255, 255, 0.16);
                    color: #f9fafb;
                }
                .aa-filter-chip button {
                    background: none;
                    border: none;
                    color: #fca5a5;
                    cursor: pointer;
                    font-weight: 700;
                    padding: 0 2px;
                    line-height: 1;
                }
                .aa-chip-action {
                    cursor: pointer;
                    padding: 2px 8px;
                    border-radius: 999px;
                    border: 1px solid rgba(255, 255, 255, 0.2);
                    background: #1f2937;
                    color: #e5e7eb;
                    font-size: 11px;
                    font-weight: 600;
                }
                @media (max-width: 900px) {
                    #aa-helper-bar {
                        right: 8px;
                        bottom: 8px;
                        max-width: calc(100vw - 16px);
                        padding: 6px;
                        gap: 4px;
                    }
                    #aa-helper-panel {
                        right: 8px !important;
                        max-width: calc(100vw - 16px) !important;
                    }
                    .aa-tb-sep { display: none; }
                }
                @media (prefers-reduced-motion: reduce) {
                    .aa-toast,
                    #aa-helper-bar button,
                    #aa-helper-panel button {
                        animation: none !important;
                        transition: none !important;
                    }
                }
            `;
            document.head.appendChild(style);
        }

        function applyBodyStateClasses() {
            if (!document.body) return;
            const activeCount = getActiveZakkiFields().length;
            document.body.classList.toggle('aa-helper-zakki-on', showZakki && activeCount > 0);
            document.body.classList.toggle('aa-helper-hide-native', hideNative);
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

        function getTable() {
            if (IS_EXPORTED_SNAPSHOT) {
                const snapshot = document.querySelector('.aa-export-table-wrap table') || document.querySelector('table');
                if (snapshot) snapshot.dataset.aaHelperTarget = '1';
                return snapshot;
            }
            if (!location.pathname.startsWith('/leaderboards/models')) {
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
            if (!targetTable) return;
            if (tableObserver) tableObserver.disconnect();
            if (tableListenerController) tableListenerController.abort();
            tableObserver = null;
            tableListenerController = null;
            if (targetTable.isConnected) {
                removeAllSubstituteRows(targetTable);
                restoreOriginalDomOrder(targetTable, true);
                removeZakkiGroup(targetTable);
                targetTable.querySelectorAll('tbody tr').forEach((row) => {
                    row.style.display = '';
                    row.removeAttribute(ATTRS.priorityRow);
                    row.removeAttribute(ATTRS.origIdx);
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
            return Object.keys(table).some((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactProps$'));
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
            return Array.from(tbody.querySelectorAll(`tr:not([${ATTRS.subRow}]):not([${ATTRS.snapCollapsed}="1"])`));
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
            const matched = [];
            for (const token of tokens) {
                const lower = token.toLowerCase();
                if (CANONICAL_VARIANT_MAP.has(lower)) {
                    const cat = CANONICAL_VARIANT_MAP.get(lower);
                    if (!matched.includes(cat)) matched.push(cat);
                }
            }
            if (matched.length > 0) return matched;
            const nonFallback = tokens.find((t) => !/fallback$/i.test(t));
            return [nonFallback || tokens[0] || 'Other'];
        }

        function getRowModelAndVariant(tr, currentParentName = '') {
            const firstTd = tr.querySelector('td:first-child');
            if (!firstTd) return { modelName: '', variantName: '', isChild: false };

            if (isChildRow(tr)) {
                const div = firstTd.querySelector('div');
                return {
                    modelName: currentParentName,
                    variantName: cleanText(div ? div.textContent : firstTd.textContent),
                    isChild: true,
                };
            }

            const btn = getExpandButton(tr);
            if (btn) {
                const variantSpan = btn.querySelector('span.text-neutral-500');
                const variantName = variantSpan ? cleanText(variantSpan.textContent) : '__default__';
                const clone = btn.cloneNode(true);
                clone.querySelectorAll('svg, img, span.text-neutral-500').forEach((el) => el.remove());
                return { modelName: cleanText(clone.textContent), variantName, isChild: false };
            }

            const div = firstTd.querySelector('div.border-l-4') || firstTd;
            const variantSpan = div.querySelector('span.text-neutral-500');
            const variantName = variantSpan ? cleanText(variantSpan.textContent) : '__standalone__';
            const clone = div.cloneNode(true);
            clone.querySelectorAll('svg, img, span.text-neutral-500').forEach((el) => el.remove());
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

        function resolveDomNumeric(text, colId, cached, preferReact) {
            const parsed = parseGenericSortNum(text, colId);
            if (parsed === null || !preferReact || !Number.isFinite(cached?.num)) return parsed;
            const raw = cached.num;
            const percent = /%$/.test(cleanText(text));
            const oldPercent = /%$/.test(cleanText(cached.text));
            const tolerance = Math.max(0.05, Math.abs(parsed) * 0.005);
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
            'aa-briefcase',
            'gdpval-aa-normalized',
            'aa-3d',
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
            'frontiercode-2-0', 'terminalbench-4-0', 'terminalbench-4-1',
            'swe-atlas-qna', 'gpqa', 'mmlu-pro', 'hle', 'livecodebench',
            'aime', 'aime-2025', 'math-500', 'ifbench', 'lcr', 'scicode',
        ]);
        const observedPercentFields = new Set();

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
                text = typeof val === 'number' ? val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : String(val);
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
            } else if (colId === 'omniscience-accuracy' || colId === 'omniscience-non-hallucination') {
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

        function formatParameterBillions(value) {
            return positiveParameter(value) === null ? '--' : value.toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' B';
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
                    }

                    if (!nextIndex.exact.size && !nextSwe.exact.size) throw new Error('No valid Coding Agents benchmark records');
                    for (const [target, next] of [[codingAgentIndexStore, nextIndex], [sweAtlasScoreStore, nextSwe]]) {
                        target.exact = next.exact;
                        target.lower = next.lower;
                    }
                    for (const store of [codingAgentIndexStore, sweAtlasScoreStore]) {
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

        function aggregateAgentScore(entry, mode = 'best', specific = '') {
            if (!entry) return null;
            const byAgent = new Map();
            for (const item of entry.entries || []) {
                if (!Number.isFinite(item?.score)) continue;
                const key = cleanText(item.agent || 'Unknown').toLowerCase();
                if (!byAgent.has(key) || item.score > byAgent.get(key)) byAgent.set(key, item.score);
            }
            if (mode === 'specific') return byAgent.get(cleanText(specific).toLowerCase()) ?? null;
            if (mode === 'best') return Number.isFinite(entry.score) ? entry.score : null;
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
            const fiberKey = Object.keys(table).find((k) => k.startsWith('__reactFiber$'));
            if (!fiberKey) return null;
            let fiber = table[fiberKey];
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
            const fiberKey = Object.keys(th).find((k) => k.startsWith('__reactFiber$'));
            if (!fiberKey) return null;
            const startFiber = th[fiberKey];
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
            ['FrontierCode-AA 2.0', 'frontiercode-2-0'],
            ['Terminal-Bench 4.1', 'terminalbench-4-1'],
            ['Terminal-Bench 4.0', 'terminalbench-4-0'],
            ['Context Window', 'contextWindowTokens'],
            ['License', 'isOpenWeights'],
            ['Further Analysis', 'actions'],
        ];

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
            const time = typeof timeRaw === 'number' && Number.isFinite(timeRaw) ? timeRaw : null;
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
            if (['custom:aa-cai', 'custom:swe-atlas', 'custom:agent-count'].includes(fieldId)) return true;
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
                        return {
                            text,
                            html: `<div class="text-center font-medium">${text}</div>`,
                            num: score,
                            title: cai ? describeAgentAggregation(cai, formatIndexScore) : 'No exact variant match',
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
                        const title = record ? record.source + ' /models/' + slug + ' (billions)' : slug && parameterPromise ? 'Loading AA model specifications' : 'No verified parameter data';
                        return { text, html: '<div class="text-center">' + escapeHtml(text) + '</div>', num: val, title };
                    }
                    case 'custom:agent-count': {
                        const count = getAgentCount(lookupAgentScoreEntry(codingAgentIndexStore, modelName, variantName));
                        const text = formatWholeNumber(count);
                        return { text, html: '<div class="text-center">' + text + '</div>', num: count, title: 'Distinct tested agents for exact variant' };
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
            const btn = th.querySelector('button');
            if (!btn) return;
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
            const th = document.createElement('th');
            th.className =
                'text-left align-middle font-medium [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] text-black h-9 p-0 bg-brand-blue-light';
            th.setAttribute('colspan', '1');
            th.setAttribute(ATTRS.zakkiCol, fieldMeta.id);
            th.style.cssText = `position: sticky; top: 36px; z-index: 20; border-right: 1px solid hsl(var(--neutral-200)); min-width: ${fieldMeta.minWidth}; max-width: 9007199254740991px;`;
            th.title = fieldMeta.tooltip || fieldMeta.label;
            applyFieldWidth(th, fieldMeta);

            const dir = customSortCol === fieldMeta.id ? customSortDir : null;
            const subHtml = fieldMeta.subLabel
                ? `<span class="text-[10px] text-muted-foreground font-normal" style="text-wrap:balance">${escapeHtml(fieldMeta.subLabel)}</span>`
                : '';

            th.innerHTML = `<button type="button" class="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring leading-none hover:underline px-1.5 md:px-2 py-1 rounded-none h-full w-full" style="cursor:pointer;">
                <span class="flex flex-col gap-0.5 min-w-0 text-[11px] leading-tight">
                    <span style="text-wrap:balance">${escapeHtml(fieldMeta.label)}</span>
                    ${subHtml}
                </span>
                ${createSortIconSvg(dir)}
            </button>`;

            const btn = th.querySelector('button');
            if (btn) {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    cycleCustomSort(table, fieldMeta.id, e.shiftKey);
                });
            }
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
            const width = override ? override + 'px' : field.minWidth;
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
                if (td.className !== desiredClass) td.className = desiredClass;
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
                    const source = PARAMETER_FIELDS.has(f.id) ? 'AA model parameter metadata (B)' : f.kind === 'custom' ? (['custom:aa-cai', 'custom:swe-atlas', 'custom:agent-count'].includes(f.id) ? 'Coding Agents / ' + codingAgentsStatus : 'Calculated from AA model metrics') : 'AA model leaderboard';
                    td.title = [resolved.title, 'Source: ' + source, 'Model: ' + modelName + ' | Variant: ' + variantName, 'Status: ' + (Number.isFinite(resolved.num) ? 'Available' : resolved.text === '--' ? 'Unavailable' : 'Text'), Number.isFinite(resolved.num) ? 'Raw value: ' + resolved.num : ''].filter(Boolean).join('\n');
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
                        zakkiSuperTh.textContent = 'Zakki';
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
                    if (mName && !map.has(mName.toLowerCase())) {
                        map.set(mName.toLowerCase(), idx++);
                    }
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
            return [{ id: customSortCol, dir: customSortDir }, ...customSortExtras.filter((sort) => sort.id !== customSortCol && enabled.has(sort.id))];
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
            if (!customSortCol || !customSortDir) {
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
            const sorts = getCustomSortFields();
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
            return Array.from(table.querySelectorAll(`tbody tr:not([${ATTRS.subRow}]) td:first-child button[aria-expanded]`));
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

        function matchesManualNameList(modelName, knownLowerSet) {
            const enabled = filterState.manual.items.filter((it) => it.enabled);
            if (enabled.length === 0) return null;
            const lower = (modelName || '').toLowerCase();
            return enabled.some((item) => item.matchMode === 'exact' ? lower === item.name.toLowerCase() : matchesModelNeedle(modelName, item.name, knownLowerSet));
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

        function matchesHardNumericConstraints(modelName, variantName) {
            const { paramRules, otherNumericRules } = getSplitNumericRules();
            if (paramRules.length > 0 && filterState.parameterLink === 'and' && !matchesNumericRules(modelName, variantName, paramRules, filterState.parameterCombinator)) {
                return false;
            }
            if (otherNumericRules.length > 0 && filterState.numericLink === 'and' && !matchesNumericRules(modelName, variantName, otherNumericRules, filterState.numericCombinator)) {
                return false;
            }
            return true;
        }

        function evaluateRowFilter(creator, variantCats, modelName, knownLowerSet, variantName = '') {
            if (!matchesHardNumericConstraints(modelName, variantName)) return false;
            if (matchesSpecialCase(modelName, variantCats, variantName, knownLowerSet)) return true;

            const creatorActive = filterState.creators.mode === 'custom';
            const variantActive = filterState.variants.mode === 'custom';
            const manualHit = matchesManualNameList(modelName, knownLowerSet);
            const manualIncludeActive = manualHit !== null && filterState.manual.includeMode === 'include';
            const manualExcludeActive = manualHit !== null && filterState.manual.includeMode === 'exclude';

            const facetActive = creatorActive || variantActive;
            const creatorPass = !creatorActive || filterState.creators.selected.includes(creator);
            const variantPass = !variantActive || (
                filterState.variants.matchMode === 'and'
                    ? filterState.variants.selected.length > 0 && filterState.variants.selected.every((v) => variantCats.includes(v))
                    : variantCats.some((c) => filterState.variants.selected.includes(c))
            );
            let pass = (creatorActive && variantActive && (filterState.creators.combinator === 'or' || filterState.variants.combinator === 'or'))
                ? (creatorPass || variantPass)
                : (creatorPass && variantPass);
            let hasOtherPositive = facetActive;

            if (manualIncludeActive) {
                pass = !hasOtherPositive ? manualHit : filterState.manual.combinator === 'and' ? pass && manualHit : pass || manualHit;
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

            return pass && (!manualExcludeActive || !manualHit);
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
                showToast('SheetJS (XLSX) belum termuat. Silakan refresh halaman.', 'error');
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
                const trs = Array.from(tbody.querySelectorAll(`tr:not([${ATTRS.snapCollapsed}="1"])`));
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

                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'Models Leaderboard');
                const { fileStamp } = formatExportTimestamp();
                XLSX.writeFile(wb, `artificialanalysis-models-${fileStamp}.xlsx`);
            } catch (err) {
                console.error('[AA Helper] XLSX export failed:', err);
                showToast(`Gagal export XLSX: ${err?.message || err}`, 'error');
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

            removeAllSubstituteRows(table);
            removeZakkiGroup(table);

            grp.expanded = !grp.expanded;
            const allBodyRows = Array.from(tbody.querySelectorAll(`tr:not([${ATTRS.subRow}])`));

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
                    const allBodyRows = Array.from(tbody.querySelectorAll(`tr:not([${ATTRS.subRow}])`));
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
        function absolutizeElementTreeUrls(root) {
            if (!root) return;
            root.querySelectorAll('script, iframe, frame, object, embed, base, meta, link, template, form, foreignObject, animate, set').forEach((el) => el.remove());
            root.querySelectorAll('*').forEach((el) => {
                for (const attr of Array.from(el.attributes)) {
                    const name = attr.name.toLowerCase();
                    if (name.startsWith('on') || ['srcdoc', 'action', 'formaction', 'ping'].includes(name)) {
                        el.removeAttribute(attr.name);
                    } else if (['href', 'xlink:href', 'src', 'poster'].includes(name)) {
                        const fixed = absolutizeUrl(attr.value, location.origin, name === 'src' || name === 'poster' ? 'src' : 'href');
                        if (fixed) el.setAttribute(attr.name, fixed);
                        else el.removeAttribute(attr.name);
                    } else if (name === 'srcset') {
                        if (/data:/i.test(attr.value)) { el.removeAttribute(attr.name); continue; }
                        const fixed = attr.value.split(',').map((part) => {
                            const [raw, ...descriptor] = part.trim().split(/\s+/);
                            const url = absolutizeUrl(raw, location.origin, 'src');
                            return url ? [url, ...descriptor].join(' ') : '';
                        }).filter(Boolean).join(', ');
                        if (fixed) el.setAttribute(attr.name, fixed);
                        else el.removeAttribute(attr.name);
                    }
                }
                if (el.matches('a[target="_blank"]')) el.setAttribute('rel', 'noopener noreferrer');
            });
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
                body { margin: 0; padding: 0 16px 76px 16px; }
                .aa-export-banner {
                    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
                    gap: 8px; padding: 10px 14px; margin: 12px 0; border-radius: 10px;
                    background: #111827; color: #f9fafb; font-family: system-ui, -apple-system, sans-serif; font-size: 12px;
                }
                .aa-export-banner a { color: #93c5fd; text-decoration: underline; }
                .aa-export-table-wrap { overflow-x: auto; border: 1px solid #e5e7eb; border-radius: 10px; background: #fff; }
                ${offline ? '.aa-export-table-wrap table { border-collapse: collapse; font-family: system-ui,sans-serif; font-size:12px; } .aa-export-table-wrap th,.aa-export-table-wrap td { padding:6px; border-bottom:1px solid #d1d5db; } .aa-export-table-wrap button { cursor:pointer; }' : ''}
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
                const sheetJsTag = offline ? await getOfflineSheetJsScriptTag() : '<script src="https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js">' + '<' + '/script>';
                captureStarted = true;
                await Promise.all([ensureDataHarvested(table), ensureCodingAgentsData()]);
                if (parameterDataNeeded()) await ensureParameterData();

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
                tableClone.querySelectorAll('tr').forEach((tr) => {
                    tr.style.display = '';
                    tr.removeAttribute(ATTRS.origIdx);
                    tr.removeAttribute(ATTRS.subRow);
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
                const exportConfig = {
                    isExportedSnapshot: true,
                    snapshotId: String(Date.now()),
                    superGroupsMeta,
                    collapsedParentsMap,
                    initialExpandedModels: includeConfig ? origExpandedModels.filter((name) => !allowedModels || allowedModels.has(name)) : [],
                    initialShowZakki: includeConfig ? prevShowZakki : true,
                    initialHideNative: includeConfig ? prevHideNative : false,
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
                    initialModelParameters: serializeModelParameters(allowedModels),
                    initialModelSlugs: serializeModelSlugs(allowedModels),
                    initialFilterState: includeConfig ? normalizeFilterState(filterState) : createDefaultFilterState(),
                    initialPresets: includeConfig ? loadPresets() : {},
                    initialActivePreset: includeConfig ? activePresetName : '',
                    initialPriorityModels: includeConfig ? [...priorityModels].filter((name) => !allowedModels || allowedModels.has(name)) : [],
                    initialFilterEnabled: includeConfig ? filterEnabled : true,
                    initialPriorityEnabled: includeConfig ? priorityEnabled : true,
                    initialAnalysisPrefs: includeConfig ? analysisPrefs : normalizeAnalysisPrefs(null),
                    initialCustomSort: includeConfig ? getCustomSortFields() : [],
                    initialAgentStatus: codingAgentsStatus,
                    initialAgentLastSuccessAt: codingAgentsLastSuccessAt,
                };

                const sourceUrl = includeConfig ? location.href : location.origin + location.pathname;
                const offlinePolicy = offline ? '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' data:; style-src \'unsafe-inline\'; img-src data:; font-src data:; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">' : '';
                const safeRuntimeFn = runLeaderboardHelper.toString().replace(/<\/script/gi, '<\\/script');
                const safeConfigJson = JSON.stringify(exportConfig).replace(/</g, '\\u003c');
                const fullHtml = `<!DOCTYPE html>
<html class="${escapeHtml(document.documentElement.className || '')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${offlinePolicy}
<title>Artificial Analysis Models Leaderboard Snapshot (${displayStamp})</title>
${collectPageStylesHtml({ offline })}
${sheetJsTag}
</head>
<body class="${escapeHtml(document.body.className || '')}">
<div class="aa-export-banner">
    <div>
        <strong>Artificial Analysis — Interactive Model Leaderboard Snapshot</strong>
        <span style="opacity:0.8;margin-left:8px;">Exported: ${escapeHtml(now.toLocaleString())}</span>
    </div>
    <div style="opacity:0.9;">
        Source: <a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(sourceUrl)}</a>
        &nbsp;•&nbsp; Controls bottom-right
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
                showToast(`Gagal export web HTML: ${err && err.message ? err.message : err}`, 'error');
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

        function getOrCreatePanelElement() {
            let panel = document.getElementById('aa-helper-panel');
            if (panel) return panel;

            panel = document.createElement('div');
            panel.id = 'aa-helper-panel';
            panel.setAttribute('role', 'dialog');
            panel.setAttribute('aria-modal', 'false');
            panel.setAttribute('aria-label', 'AA Leaderboard Helper Panel');
            panel.style.cssText = [
                'position: fixed',
                'right: 16px',
                'bottom: 68px',
                'z-index: 9999',
                'width: 600px',
                'max-width: calc(100vw - 32px)',
                'max-height: 78vh',
                'display: none',
                'flex-direction: column',
                'border-radius: 12px',
                'background: rgba(17, 24, 39, 0.97)',
                'color: #f9fafb',
                'box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45)',
                'border: 1px solid rgba(255, 255, 255, 0.14)',
                'font-family: system-ui, -apple-system, sans-serif',
                'font-size: 12px',
                'backdrop-filter: blur(10px)',
                'overflow: hidden',
            ].join(';');
            document.body.appendChild(panel);
            return panel;
        }

        const MINI_BTN =
            'cursor:pointer;padding:3px 8px;border-radius:5px;border:1px solid rgba(255,255,255,0.2);background:#1f2937;color:#e5e7eb;font-size:11px;font-weight:600;';
        const INPUT_CSS =
            'background:#111827;color:#f9fafb;border:1px solid rgba(255,255,255,0.2);border-radius:6px;padding:4px 8px;font-size:12px;outline:none;';

        let draggedZakkiFieldId = null;

        function moveZakkiFieldOrder(sourceId, targetId, insertBefore) {
            if (!sourceId || !targetId || sourceId === targetId) return;
            const nextOrder = zakkiFieldsConfig.order.filter((id) => id !== sourceId);
            let idx = nextOrder.indexOf(targetId);
            if (idx === -1) return;
            if (!insertBefore) idx += 1;
            nextOrder.splice(idx, 0, sourceId);
            zakkiFieldsConfig.order = nextOrder;
            saveZakkiFieldsConfig();
            fullSync();
        }

        function renderFieldsManagerPanel(panel) {
            const prevBody = panel.querySelector('.aa-panel-scroll');
            const prevBodyTop = prevBody ? prevBody.scrollTop : 0;
            const prevNativeList = panel.querySelector('.aa-native-field-list');
            const prevNativeTop = prevNativeList ? prevNativeList.scrollTop : 0;

            const enabledSet = new Set(zakkiFieldsConfig.enabled);
            const activeFields = getActiveZakkiFields();
            const allNative = getAllAvailableNativeFields();
            const filteredNative = nativeFieldSearchTerm
                ? allNative.filter((f) => f.label.toLowerCase().includes(nativeFieldSearchTerm.toLowerCase()))
                : allNative;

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
                <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(31,41,55,0.75);">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <span style="font-weight:700;font-size:13px;">Header "Zakki" — Field Manager</span>
                        <span style="font-size:11px;color:#c7d2fe;background:rgba(79,70,229,0.28);padding:2px 8px;border-radius:999px;">
                            ${activeFields.length} active
                        </span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;">
                        <button type="button" id="aa-zf-reset" style="${MINI_BTN};background:#7f1d1d;border-color:#ef4444;">Reset Default</button>
                        <button type="button" id="aa-panel-close" style="${MINI_BTN};padding:3px 9px;">✕</button>
                    </div>
                </div>

                <div class="aa-panel-scroll" style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;">
                    <!-- 1. Drag & Drop Active Column Order -->
                    <div style="background:rgba(49,46,129,0.28);border:1px solid rgba(129,140,248,0.35);border-radius:8px;padding:10px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                            <span style="font-weight:700;color:#e0e7ff;">Urutan Kolom di Header "Zakki" (Drag & Drop)</span>
                            <span style="font-size:11px;color:#a5b4fc;">Kiri → Kanan</span>
                        </div>
                        <div id="aa-zf-order-list" style="display:flex;flex-direction:column;gap:4px;max-height:175px;overflow-y:auto;">
                            ${
                                activeFields.length === 0
                                    ? '<div style="color:#9ca3af;font-size:11px;padding:4px 0;">Belum ada field yang dipilih. Centang field di bawah untuk memunculkan kolom di grup "Zakki".</div>'
                                    : activeFields
                                          .map(
                                              (f, idx) => `
                                        <div class="aa-zakki-dnd-item" draggable="true" data-field-id="${escapeHtml(f.id)}"
                                             style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:6px;background:rgba(17,24,39,0.88);border:1px solid rgba(255,255,255,0.14);cursor:grab;">
                                            <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                                                <span style="color:#818cf8;font-size:12px;user-select:none;">☰</span>
                                                <span style="font-size:10px;padding:1px 5px;border-radius:4px;background:${
                                                    f.kind === 'custom' ? 'rgba(16,185,129,0.2)' : 'rgba(59,130,246,0.2)'
                                                };color:${f.kind === 'custom' ? '#6ee7b7' : '#93c5fd'};">
                                                    ${f.kind === 'custom' ? 'Custom' : 'Native'}
                                                </span>
                                                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(
                                                    f.subLabel ? `${f.label} (${f.subLabel})` : f.label
                                                )}</span>
                                            </div>
                                            <div style="display:flex;align-items:center;gap:3px;flex-none;">
                                                <button type="button" class="aa-zf-up" data-idx="${idx}" style="${MINI_BTN};padding:1px 6px;" ${
                                                    idx === 0 ? 'disabled' : ''
                                                }>↑</button>
                                                <button type="button" class="aa-zf-down" data-idx="${idx}" style="${MINI_BTN};padding:1px 6px;" ${
                                                    idx === activeFields.length - 1 ? 'disabled' : ''
                                                }>↓</button>
                                                <button type="button" class="aa-zf-rm" data-field-id="${escapeHtml(
                                                    f.id
                                                )}" style="cursor:pointer;background:none;border:none;color:#f87171;font-weight:700;padding:0 5px;">×</button>
                                            </div>
                                        </div>`
                                          )
                                          .join('')
                            }
                        </div>
                    </div>

                    <!-- 2. Custom Fields -->
                    <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                            <span style="font-weight:700;color:#6ee7b7;">Custom Fields (${customEnabledCount}/${CUSTOM_FIELDS.length})</span>
                            <div style="display:flex;gap:6px;">
                                <button type="button" id="aa-zf-custom-all" style="${MINI_BTN}">Select All</button>
                                <button type="button" id="aa-zf-custom-none" style="${MINI_BTN}">Unselect All</button>
                            </div>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:5px 10px;">
                            ${CUSTOM_FIELDS.map((f) => {
                                const label = f.subLabel ? `${f.label} (${f.subLabel})` : f.label;
                                return `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;" title="${escapeHtml(f.tooltip)}">
                                    <input type="checkbox" class="aa-zf-cb" value="${escapeHtml(f.id)}" ${
                                        enabledSet.has(f.id) ? 'checked' : ''
                                    } />
                                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(label)}</span>
                                </label>`;
                            }).join('')}
                        </div>
                    </div>

                    <!-- 3. Native Website Fields -->
                    <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                            <span style="font-weight:700;color:#93c5fd;">Native Website Fields (${nativeEnabledCount}/${allNative.length})</span>
                            <div style="display:flex;align-items:center;gap:6px;">
                                <input id="aa-zf-native-search" type="text" placeholder="Search field..." value="${escapeHtml(
                                    nativeFieldSearchTerm
                                )}" style="${INPUT_CSS};width:130px;padding:2px 7px;font-size:11px;" />
                                <button type="button" id="aa-zf-native-all" style="${MINI_BTN}">Select All</button>
                                <button type="button" id="aa-zf-native-none" style="${MINI_BTN}">Unselect All</button>
                            </div>
                        </div>
                        <div class="aa-native-field-list" style="max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;">
                            ${nativeGroups
                                .map((grp) => {
                                    const allGrpFields = allNative.filter((f) => (f.group || 'Other') === grp.name);
                                    const grpEnabledCount = allGrpFields.filter((f) => enabledSet.has(f.id)).length;
                                    return `<div>
                                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;padding-bottom:3px;border-bottom:1px solid rgba(255,255,255,0.08);">
                                            <span style="font-size:11px;font-weight:700;color:#bfdbfe;">${escapeHtml(grp.name)} (${grpEnabledCount}/${allGrpFields.length})</span>
                                            <div style="display:flex;gap:4px;">
                                                <button type="button" class="aa-zf-group-all" data-group="${escapeHtml(grp.name)}" style="${MINI_BTN};padding:1px 6px;font-size:10px;">All</button>
                                                <button type="button" class="aa-zf-group-none" data-group="${escapeHtml(grp.name)}" style="${MINI_BTN};padding:1px 6px;font-size:10px;">None</button>
                                            </div>
                                        </div>
                                        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:5px 10px;">
                                            ${grp.fields
                                                .map((f) => {
                                                    return `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;" title="${escapeHtml(f.label)}">
                                                        <input type="checkbox" class="aa-zf-cb" value="${escapeHtml(f.id)}" ${
                                                            enabledSet.has(f.id) ? 'checked' : ''
                                                        } />
                                                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(f.label)}</span>
                                                    </label>`;
                                                })
                                                .join('')}
                                        </div>
                                    </div>`;
                                })
                                .join('')}
                        </div>
                    </div>
                </div>
            `;

            const nextBody = panel.querySelector('.aa-panel-scroll');
            if (nextBody && prevBodyTop > 0) nextBody.scrollTop = prevBodyTop;
            const nextNative = panel.querySelector('.aa-native-field-list');
            if (nextNative && prevNativeTop > 0) nextNative.scrollTop = prevNativeTop;

            // Events
            panel.querySelector('#aa-panel-close').addEventListener('click', () => {
                activePanel = null;
                renderActivePanel();
                updateFloatingUI();
            });

            panel.querySelector('#aa-zf-reset').addEventListener('click', () => {
                zakkiFieldsConfig = createDefaultZakkiFieldsConfig();
                if (customSortCol && !zakkiFieldsConfig.enabled.includes(customSortCol)) {
                    customSortCol = null;
                    customSortDir = null;
                }
                saveZakkiFieldsConfig();
                fullSync();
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
                const pos = e.target.selectionStart;
                nativeFieldSearchTerm = e.target.value;
                renderFieldsManagerPanel(panel);
                const fresh = document.getElementById('aa-zf-native-search');
                if (fresh) {
                    fresh.focus();
                    if (pos !== null) fresh.setSelectionRange(pos, pos);
                }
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

            panel.querySelectorAll('.aa-zakki-dnd-item').forEach((item) => {
                item.addEventListener('dragstart', (e) => {
                    draggedZakkiFieldId = item.dataset.fieldId || null;
                    item.style.opacity = '0.45';
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', draggedZakkiFieldId || '');
                    }
                });
                item.addEventListener('dragover', (e) => {
                    if (!draggedZakkiFieldId || draggedZakkiFieldId === item.dataset.fieldId) return;
                    e.preventDefault();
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
                        el.style.opacity = '';
                        el.classList.remove('aa-dnd-over-top', 'aa-dnd-over-bottom');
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
            const val = value === 'or' ? 'OR' : 'AND';
            const bg = val === 'OR' ? '#0f766e' : '#1d4ed8';
            return `<button type="button" id="${escapeHtml(id)}" style="${MINI_BTN};background:${bg};" title="${escapeHtml(title)}">${escapeHtml(label)}: ${val}</button>`;
        }

        function renderParameterFilterSection() {
            const rows = [...PARAMETER_FIELDS].map((fieldId) => {
                const label = getFieldMeta(fieldId).label;
                const range = getParameterRange(filterState.numericRules, fieldId);
                return `<div data-aa-param-field="${escapeHtml(fieldId)}" style="display:flex;flex-direction:column;gap:5px;">
                    <span style="font-weight:600;">${escapeHtml(label)} (B)</span>
                    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                        <label style="display:flex;gap:4px;align-items:center;">Min <input class="aa-param-min" aria-label="${escapeHtml(label)} minimum (B)" type="number" min="0" step="any" placeholder="No min" value="${range.min ?? ''}" style="${INPUT_CSS};width:86px;"></label>
                        <label style="display:flex;gap:4px;align-items:center;">Max <input class="aa-param-max" aria-label="${escapeHtml(label)} maximum (B)" type="number" min="0" step="any" placeholder="No max" value="${range.max ?? ''}" style="${INPUT_CSS};width:86px;"></label>
                        <label><input class="aa-param-missing" type="checkbox" ${range.includeMissing ? 'checked' : ''}> Include N/A</label>
                        <button type="button" class="aa-param-apply" style="${MINI_BTN};background:#2563eb;">Apply</button>
                        <button type="button" class="aa-param-clear" style="${MINI_BTN}">Clear</button>
                    </div>
                </div>`;
            }).join('');
            return `<div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">
                    <span style="font-weight:700;">Model Parameter Filters</span>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;">
                        ${renderCombinatorButton('aa-fp-param-comb', 'Param Rules', filterState.parameterCombinator, 'AND = wajib cocok Total & Active Parameters; OR = cukup salah satu Total atau Active Parameters')}
                        ${renderCombinatorButton('aa-fp-param-link', 'Param Link', filterState.parameterLink, 'AND = wajib lolos filter parameter; OR = gabungkan (OR) dengan filter lain')}
                    </div>
                </div>
                <div style="font-size:11px;color:#9ca3af;margin-bottom:8px;">Units: billions (B); 1T = 1000 B. Sourced from /models/open-source &amp; AA specs. Inclusive bounds. Leave either bound empty for no limit. Missing values are excluded unless Include N/A is checked.${parameterPromise ? ' Loading AA parameter data; results update progressively.' : ''}</div>
                <div style="display:flex;flex-direction:column;gap:10px;">${rows}</div>
            </div>`;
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

        function renderNumericFilterSection() {
            const options = getNumericFieldOptions().filter((f) => !PARAMETER_FIELDS.has(f.id)).map((f) => '<option value="' + escapeHtml(f.id) + '">' + escapeHtml(f.label) + '</option>').join('');
            const rules = filterState.numericRules.map((rule, i) => {
                const field = getFieldMeta(rule.fieldId);
                const label = (field?.label || rule.fieldId) + ': ' + (rule.min ?? '−∞') + ' – ' + (rule.max ?? '∞') + (rule.includeMissing ? ' (incl. N/A)' : '');
                return '<label style="display:flex;gap:6px;align-items:center;"><input class="aa-num-enabled" data-index="' + i + '" type="checkbox" ' + (rule.enabled ? 'checked' : '') + '><span style="flex:1;">' + escapeHtml(label) + '</span><button type="button" class="aa-num-delete" data-index="' + i + '" style="' + MINI_BTN + '">×</button></label>';
            }).join('');
            return `<div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">
                    <span style="font-weight:700;">Numeric ranges</span>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;">
                        ${renderCombinatorButton('aa-fp-num-comb', 'Numeric Rules', filterState.numericCombinator, 'AND = wajib lolos semua aturan numeric; OR = cukup salah satu aturan numeric')}
                        ${renderCombinatorButton('aa-fp-num-link', 'Numeric Link', filterState.numericLink, 'AND = wajib lolos numeric ranges; OR = gabungkan (OR) dengan filter lain')}
                    </div>
                </div>
                <div style="font-size:11px;color:#9ca3af;margin-bottom:6px;">Canonical units: percentages use 0–100, currency USD, time minutes or seconds as labeled. When Numeric Link is AND, Special Cases do not bypass numeric ranges.</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                    <select id="aa-num-field" style="${INPUT_CSS};flex:1;min-width:145px;">${options}</select>
                    <input id="aa-num-min" type="number" step="any" placeholder="Min" style="${INPUT_CSS};width:84px;">
                    <input id="aa-num-max" type="number" step="any" placeholder="Max" style="${INPUT_CSS};width:84px;">
                    <label><input id="aa-num-missing" type="checkbox"> Include N/A</label>
                    <button type="button" id="aa-num-add" style="${MINI_BTN}">Add</button>
                    <button type="button" id="aa-num-clear" style="${MINI_BTN}">Clear all numeric</button>
                </div>
                <div style="display:flex;flex-direction:column;gap:5px;margin-top:8px;">${rules || '<span style="color:#9ca3af;">No numeric constraints</span>'}</div>
            </div>`;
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
            panel.querySelector('#aa-num-add').addEventListener('click', () => {
                const fieldId = panel.querySelector('#aa-num-field').value;
                const minInput = panel.querySelector('#aa-num-min');
                const maxInput = panel.querySelector('#aa-num-max');
                const min = minInput.value === '' ? null : minInput.valueAsNumber;
                const max = maxInput.value === '' ? null : maxInput.valueAsNumber;
                const rule = normalizeNumericRules([{ fieldId, min, max, includeMissing: panel.querySelector('#aa-num-missing').checked }])[0];
                if (!rule || !minInput.validity.valid || !maxInput.validity.valid) { showToast('Enter a valid minimum and/or maximum (min ≤ max).', 'warning'); return; }
                filterState.numericRules.push(rule);
                refresh();
            });
            panel.querySelector('#aa-num-clear').addEventListener('click', () => { filterState.numericRules = []; refresh(); });
            panel.querySelectorAll('.aa-num-enabled').forEach((el) => el.addEventListener('change', () => { const rule = filterState.numericRules[Number(el.dataset.index)]; if (rule) { rule.enabled = el.checked; refresh(); } }));
            panel.querySelectorAll('.aa-num-delete').forEach((el) => el.addEventListener('click', () => { filterState.numericRules.splice(Number(el.dataset.index), 1); refresh(); }));
        }

        function renderLicenseFilterSection() {
            const license = filterState.license;
            const options = [['all', 'All licenses'], ['open', 'Open (open weights)'], ['proprietary', 'Proprietary (non-open)'], ['unknown', 'Unknown / N/A']];
            return `<div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">
                    <strong>License</strong>
                    ${renderCombinatorButton('aa-fp-license-link', 'License Link', license.combinator, 'AND = restrict positive filters to this license. OR = also include models with this license.')}
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:6px 14px;">
                    ${options.map(([id,label]) => '<label style="display:flex;align-items:center;gap:4px;"><input type="radio" name="aa-fp-license" value="' + id + '"' + (license.mode === id ? ' checked' : '') + '> ' + label + '</label>').join('')}
                </div>
                <div style="font-size:11px;color:#9ca3af;margin-top:6px;">Uses the leaderboard License column (open weights, not necessarily open-source). AND/OR links to Creator + Variant + Manual Include. Hard AND numeric ranges and Manual Exclude still apply; Special Cases remain always-show overrides.</div>
            </div>`;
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

        function setManualModelSelection(items, choices, enabled) {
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
                    }
                } else if (enabled) {
                    index.set(key,[result.length]);
                    result.push({name:choice.name,enabled:true,...(choice.known ? {matchMode:'exact'} : {})});
                }
            }
            return result;
        }

        function manualModelChoices() {
            return getManualModelChoices(getSortedModels(), filterState.manual.items, manualSearchTerm, manualSelectedOnly);
        }

        function renderManualModelChoices(choices) {
            if (!choices.length) return '<span style="font-size:11px;color:#9ca3af;">No matching models.</span>';
            return choices.map((choice) => '<label style="display:flex;align-items:flex-start;gap:5px;min-width:0;overflow-wrap:anywhere;padding:2px 0;"><input class="aa-fp-manual-cb" type="checkbox" value="' + escapeHtml(choice.name) + '"' + (choice.enabled ? ' checked' : '') + '><span>' + escapeHtml(choice.name) + (!choice.known ? ' <span style="color:#9ca3af;font-size:10px;">(saved name/keyword)</span>' : '') + '</span></label>').join('');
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
            const total = getManualModelChoices(getSortedModels(), filterState.manual.items).length;
            const selected = getManualModelChoices(getSortedModels(), filterState.manual.items, '', true).length;
            panel.querySelector('#aa-fp-manual-count').textContent = selected + '/' + total + ' selected';
            panel.querySelector('#aa-fp-manual-result-count').textContent = choices.length + ' matching results';
        }

        function renderFilterPanel(panel) {
            const prevBody = panel.querySelector('.aa-panel-scroll');
            const prevBodyTop = prevBody ? prevBody.scrollTop : 0;
            const prevCreatorList = panel.querySelector('.aa-fp-creator-list');
            const prevCreatorTop = prevCreatorList ? prevCreatorList.scrollTop : 0;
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
            const specialEnabledCount = filterState.specialCases.filter((i) => i.enabled).length;

            panel.innerHTML = `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(31,41,55,0.75);">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <span style="font-weight:700;font-size:13px;">Custom Filters & Presets</span>
                        <span style="font-size:11px;color:#93c5fd;background:rgba(59,130,246,0.18);padding:2px 8px;border-radius:999px;">
                            Showing ${filterCounts.visible} / ${filterCounts.total} rows
                        </span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;">
                        <button type="button" id="aa-fp-reset-all" style="${MINI_BTN};background:#7f1d1d;border-color:#ef4444;">Reset All</button>
                        <button type="button" id="aa-panel-close" style="${MINI_BTN};padding:3px 9px;">✕</button>
                    </div>
                </div>

                <div class="aa-panel-scroll" style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:14px;">
                    <!-- Presets -->
                    <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                        <div style="font-weight:700;margin-bottom:6px;color:#e5e7eb;">Presets</div>
                        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                            <select id="aa-fp-preset-select" style="${INPUT_CSS};flex:1;min-width:140px;">
                                <option value="">-- Select Preset --</option>
                                ${presetNames
                                    .map(
                                        (name) =>
                                            `<option value="${escapeHtml(name)}" ${activePresetName === name ? 'selected' : ''}>${escapeHtml(name)}</option>`
                                    )
                                    .join('')}
                            </select>
                            <input id="aa-fp-preset-name" type="text" placeholder="Preset name..." value="${escapeHtml(activePresetName)}" style="${INPUT_CSS};width:150px;" />
                            <button type="button" id="aa-fp-preset-save" style="${MINI_BTN};background:#2563eb;border-color:#3b82f6;">Save</button>
                            <button type="button" id="aa-fp-preset-delete" style="${MINI_BTN};background:#991b1b;border-color:#dc2626;" ${
                                activePresetName && presets[activePresetName] ? '' : 'disabled'
                            }>Delete</button>
                        </div>
                    </div>

                    ${renderParameterFilterSection()}
                    ${renderNumericFilterSection()}
                    ${renderLicenseFilterSection()}
                    <!-- 1. Creator -->
                    <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                            <span style="font-weight:700;">1. Creator (${selectedCreatorsCount}/${allCreators.length})</span>
                            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                                ${renderCombinatorButton('aa-fp-creator-link', 'Creator Link', filterState.creators.combinator, 'AND = wajib cocok Creator & Variant; OR = cocok Creator ATAU Variant (saat keduanya aktif)')}
                                <input id="aa-fp-creator-search" type="text" placeholder="Search creator..." value="${escapeHtml(
                                    creatorSearchTerm
                                )}" style="${INPUT_CSS};width:130px;padding:2px 7px;font-size:11px;" />
                                <button type="button" id="aa-fp-creator-all" style="${MINI_BTN}">Select All</button>
                                <button type="button" id="aa-fp-creator-none" style="${MINI_BTN}">Unselect All</button>
                            </div>
                        </div>
                        <div class="aa-fp-creator-list" style="max-height:135px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:4px 8px;">
                            ${filteredCreators
                                .map((c) => {
                                    const checked = filterState.creators.mode === 'all' || filterState.creators.selected.includes(c);
                                    return `<label style="display:flex;align-items:center;gap:5px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                        <input type="checkbox" class="aa-fp-creator-cb" value="${escapeHtml(c)}" ${checked ? 'checked' : ''} />
                                        <span style="overflow:hidden;text-overflow:ellipsis;" title="${escapeHtml(c)}">${escapeHtml(c)}</span>
                                    </label>`;
                                })
                                .join('')}
                        </div>
                    </div>

                    <!-- 2. Variant / Effort -->
                    <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                            <span style="font-weight:700;">2. Variant / Effort (${selectedVariantsCount}/${allVariants.length})</span>
                            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                                ${renderCombinatorButton('aa-fp-variant-match', 'Variant Match', filterState.variants.matchMode, 'OR = cocok salah satu tag variant (misal Reasoning ATAU High); AND = wajib cocok semua tag yang dipilih (misal Reasoning DAN High)')}
                                ${renderCombinatorButton('aa-fp-variant-link', 'Variant Link', filterState.variants.combinator, 'AND = wajib cocok Creator & Variant; OR = cocok Creator ATAU Variant (saat keduanya aktif)')}
                                <button type="button" id="aa-fp-variant-all" style="${MINI_BTN}">Select All</button>
                                <button type="button" id="aa-fp-variant-none" style="${MINI_BTN}">Unselect All</button>
                            </div>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,1fr));gap:4px 8px;">
                            ${allVariants
                                .map((v) => {
                                    const checked = filterState.variants.mode === 'all' || filterState.variants.selected.includes(v);
                                    return `<label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                                        <input type="checkbox" class="aa-fp-variant-cb" value="${escapeHtml(v)}" ${checked ? 'checked' : ''} />
                                        <span>${escapeHtml(v)}</span>
                                    </label>`;
                                })
                                .join('')}
                        </div>
                    </div>

                    <!-- 3. Manual Model Name List -->
                    <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                            <span style="font-weight:700;">3. Manual Model Name (<span id="aa-fp-manual-count"></span>)</span>
                            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                                <button type="button" id="aa-fp-manual-mode" style="${MINI_BTN};background:${
                                    filterState.manual.includeMode === 'include' ? '#065f46' : '#9a3412'
                                };">${filterState.manual.includeMode === 'include' ? 'Mode: Include' : 'Mode: Exclude'}</button>
                                ${renderCombinatorButton('aa-fp-manual-comb', 'Manual Link', filterState.manual.combinator, 'Cara gabung Manual Name (Include) dengan filter Creator & Variant: OR = tambah ke hasil Creator+Variant; AND = wajib cocok semua')}
                                <button type="button" id="aa-fp-manual-all" style="${MINI_BTN}">Select All Results</button>
                                <button type="button" id="aa-fp-manual-none" style="${MINI_BTN}">Unselect All Results</button>
                                <button type="button" id="aa-fp-manual-clear" style="${MINI_BTN};background:#7f1d1d;">Clear All</button>
                            </div>
                        </div>
                        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px;">
                            <input id="aa-fp-manual-search" type="search" placeholder="Search model names..." value="${escapeHtml(manualSearchTerm)}" style="${INPUT_CSS};flex:1;min-width:140px;">
                            <label style="white-space:nowrap;"><input id="aa-fp-manual-selected-only" type="checkbox" ${manualSelectedOnly ? 'checked' : ''}> Selected only</label>
                        </div>
                        <div id="aa-fp-manual-result-count" style="color:#9ca3af;font-size:11px;margin-bottom:6px;"></div>
                        <div class="aa-fp-manual-list" style="max-height:235px;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:4px 8px;">
                            ${renderManualModelChoices(manualChoices)}
                        </div>
                        <div style="font-size:11px;color:#9ca3af;margin-top:6px;">Check or uncheck models directly. Bulk actions apply only to the current search results; Clear All removes every manual selection.</div>
                        <details style="margin-top:6px;">
                            <summary style="cursor:pointer;color:#9ca3af;">Optional: add custom names / legacy keywords</summary>
                            <input id="aa-fp-manual-keyword" type="text" placeholder="Paste names or keywords, press Enter" style="${INPUT_CSS};box-sizing:border-box;width:100%;margin-top:5px;">
                        </details>
                        <datalist id="aa-fp-model-datalist">
                            ${allModels.map((m) => `<option value="${escapeHtml(m)}"></option>`).join('')}
                        </datalist>
                    </div>

                    <!-- 4. Special Cases -->
                    <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(245,158,11,0.35);border-radius:8px;padding:10px;">
                        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
                            <span style="font-weight:700;color:#fcd34d;">4. Special Cases — Always Show (OR Override) (${specialEnabledCount}/${filterState.specialCases.length})</span>
                            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                                <button type="button" id="aa-fp-special-all" style="${MINI_BTN}">Select All</button>
                                <button type="button" id="aa-fp-special-none" style="${MINI_BTN}">Unselect All</button>
                                <button type="button" id="aa-fp-special-clear" style="${MINI_BTN};background:#7f1d1d;">Clear</button>
                            </div>
                        </div>
                        <div style="font-size:11px;color:#9ca3af;margin-bottom:8px;">
                            Exception override: selected Model + Variant will still appear even if unchecked in Creator/Variant filters.
                        </div>
                        <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">
                            <input id="aa-fp-special-model" list="aa-fp-model-datalist" type="text" placeholder="Model name (e.g. Qwen3.8 27B)..." style="${INPUT_CSS};flex:1;min-width:170px;" />
                            <select id="aa-fp-special-variant" style="${INPUT_CSS};min-width:140px;">
                                <option value="__any__">Any Variant</option>
                                ${allVariants.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('')}
                            </select>
                            <button type="button" id="aa-fp-special-add" style="${MINI_BTN};background:#d97706;border-color:#f59e0b;color:#fff;padding:4px 12px;">Add</button>
                        </div>
                        <div style="max-height:110px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:6px;">
                            ${
                                filterState.specialCases.length === 0
                                    ? '<span style="color:#9ca3af;font-size:11px;">No special cases added.</span>'
                                    : filterState.specialCases
                                          .map((it, idx) => {
                                              const vLabel = it.variant === '__any__' ? 'Any Variant' : it.variant;
                                              return `<span style="display:inline-flex;align-items:center;gap:5px;background:#111827;border:1px solid rgba(245,158,11,0.45);border-radius:999px;padding:2px 8px;">
                                                <input type="checkbox" class="aa-fp-special-cb" data-idx="${idx}" ${it.enabled ? 'checked' : ''} />
                                                <span>${escapeHtml(it.model)}</span>
                                                <span style="font-size:10px;background:rgba(245,158,11,0.22);color:#fcd34d;padding:1px 6px;border-radius:999px;">${escapeHtml(vLabel)}</span>
                                                <button type="button" class="aa-fp-special-del" data-idx="${idx}" style="cursor:pointer;background:none;border:none;color:#f87171;font-weight:700;padding:0 2px;">×</button>
                                              </span>`;
                                          })
                                          .join('')
                            }
                        </div>
                    </div>
                </div>
            `;

            const nextBody = panel.querySelector('.aa-panel-scroll');
            if (nextBody && prevBodyTop > 0) nextBody.scrollTop = prevBodyTop;
            const nextCreatorList = panel.querySelector('.aa-fp-creator-list');
            if (nextCreatorList && prevCreatorTop > 0) nextCreatorList.scrollTop = prevCreatorTop;
            const nextManualList = panel.querySelector('.aa-fp-manual-list');
            nextManualList.scrollTop = prevManualTop;
            updateManualSelectionUI(panel, false);
            if (focusedManual !== null) {
                const checkbox = Array.from(nextManualList.querySelectorAll('.aa-fp-manual-cb')).find((el) => el.value === focusedManual);
                if (checkbox) checkbox.focus({preventScroll:true});
            }

            const refreshFilters = () => {
                saveFilterState();
                fullSync();
            };
            bindParameterFilterControls(panel, refreshFilters);
            bindNumericFilterControls(panel, refreshFilters);
            panel.querySelectorAll('input[name="aa-fp-license"]').forEach((el) => el.addEventListener('change', () => {
                if (!el.checked) return;
                filterState.license = normalizeLicenseFilter({...filterState.license, mode:el.value});
                refreshFilters();
            }));
            panel.querySelector('#aa-fp-license-link').addEventListener('click', () => {
                filterState.license.combinator = filterState.license.combinator === 'and' ? 'or' : 'and';
                refreshFilters();
            });

            panel.querySelector('#aa-panel-close').addEventListener('click', () => {
                activePanel = null;
                renderActivePanel();
                updateFloatingUI();
            });

            panel.querySelector('#aa-fp-reset-all').addEventListener('click', () => {
                filterState = createDefaultFilterState();
                manualSearchTerm = '';
                manualSelectedOnly = false;
                saveActivePresetName('');
                refreshFilters();
            });

            panel.querySelector('#aa-fp-preset-select').addEventListener('change', (e) => {
                const name = e.target.value;
                if (!name) {
                    saveActivePresetName('');
                    renderFilterPanel(panel);
                    return;
                }
                const loaded = loadPresets();
                if (loaded[name]) {
                    filterState = normalizeFilterState(loaded[name]);
                    saveActivePresetName(name);
                    refreshFilters();
                }
            });

            panel.querySelector('#aa-fp-preset-save').addEventListener('click', () => {
                const name = cleanText(panel.querySelector('#aa-fp-preset-name').value);
                if (!name) {
                    showToast('Masukkan nama preset terlebih dahulu.', 'warning');
                    return;
                }
                const allPresets = loadPresets();
                allPresets[name] = normalizeFilterState(filterState);
                savePresets(allPresets);
                saveActivePresetName(name);
                renderFilterPanel(panel);
            });

            panel.querySelector('#aa-fp-preset-delete').addEventListener('click', () => {
                if (!activePresetName) return;
                const allPresets = loadPresets();
                if (!allPresets[activePresetName]) return;
                delete allPresets[activePresetName];
                savePresets(allPresets);
                saveActivePresetName('');
                renderFilterPanel(panel);
            });

            panel.querySelector('#aa-fp-creator-search').addEventListener('input', (e) => {
                const pos = e.target.selectionStart;
                creatorSearchTerm = e.target.value;
                renderFilterPanel(panel);
                const fresh = document.getElementById('aa-fp-creator-search');
                if (fresh) {
                    fresh.focus();
                    if (pos !== null) fresh.setSelectionRange(pos, pos);
                }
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

            panel.querySelector('#aa-fp-manual-mode').addEventListener('click', () => {
                filterState.manual.includeMode = filterState.manual.includeMode === 'include' ? 'exclude' : 'include';
                refreshFilters();
            });
            panel.querySelector('#aa-fp-manual-comb').addEventListener('click', () => {
                filterState.manual.combinator = filterState.manual.combinator === 'or' ? 'and' : 'or';
                refreshFilters();
            });
            const updateManual = (choices, enabled) => {
                filterState.manual.items = setManualModelSelection(filterState.manual.items, choices, enabled);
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
                filterState.manual.items = [];
                updateManualSelectionUI(panel);
                refreshFilters();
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
                filterState.manual.items = setManualModelSelection(filterState.manual.items, names, true);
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
                filterState.specialCases = [];
                refreshFilters();
            });

            const addSpecial = () => {
                const model = cleanText(panel.querySelector('#aa-fp-special-model').value);
                const variant = panel.querySelector('#aa-fp-special-variant').value || '__any__';
                if (!model) return;
                const exists = filterState.specialCases.some(
                    (it) => it.model.toLowerCase() === model.toLowerCase() && it.variant.toLowerCase() === variant.toLowerCase()
                );
                if (!exists) filterState.specialCases.push({ model, variant, enabled: true });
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
                showZakki: Boolean(showZakki),
                hideNative: Boolean(hideNative),
                zakkiFields: {
                    order: [...zakkiFieldsConfig.order],
                    enabled: [...zakkiFieldsConfig.enabled],
                },
                filterState: normalizeFilterState(filterState),
                filterPresets: loadPresets(),
                activePreset: activePresetName || '',
                priorityModels: [...priorityModels],
                filterEnabled: Boolean(filterEnabled),
                priorityEnabled: Boolean(priorityEnabled),
                analysisPrefs: normalizeAnalysisPrefs(analysisPrefs),
            };
        }

        function importUserConfigObject(parsed) {
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                throw new Error('Format JSON config tidak valid.');
            }
            const hasKnownKey =
                parsed.schema === 'aa-leaderboard-helper-config' ||
                'zakkiFields' in parsed ||
                'filterState' in parsed ||
                'filterPresets' in parsed ||
                'showZakki' in parsed ||
                'hideNative' in parsed ||
                'priorityModels' in parsed ||
                'filterEnabled' in parsed ||
                'priorityEnabled' in parsed || 'analysisPrefs' in parsed;
            if (parsed.schema !== undefined && parsed.schema !== 'aa-leaderboard-helper-config') throw new Error('Unknown config schema');
            if (parsed.version !== undefined && ![1, 2].includes(parsed.version)) throw new Error('Unsupported config version');
            if (!hasKnownKey) {
                throw new Error('File JSON tidak berisi konfigurasi AA Leaderboard Helper.');
            }

            if (typeof parsed.showZakki === 'boolean') {
                showZakki = parsed.showZakki;
                safeSetStorage(KEYS.showZakki, String(showZakki));
            }
            if (typeof parsed.hideNative === 'boolean') {
                hideNative = parsed.hideNative;
                safeSetStorage(KEYS.hideNative, String(hideNative));
            }
            if (parsed.zakkiFields && typeof parsed.zakkiFields === 'object') {
                zakkiFieldsConfig = normalizeZakkiFieldsConfig(parsed.zakkiFields);
                saveZakkiFieldsConfig();
            }
            if (parsed.filterState && typeof parsed.filterState === 'object') {
                filterState = normalizeFilterState(parsed.filterState);
                saveFilterState();
            }
            if (parsed.filterPresets && typeof parsed.filterPresets === 'object' && !Array.isArray(parsed.filterPresets)) {
                const normalizedPresets = Object.create(null);
                for (const [name, rawPreset] of Object.entries(parsed.filterPresets)) {
                    const cleanName = cleanText(name);
                    if (cleanName && rawPreset && typeof rawPreset === 'object') {
                        normalizedPresets[cleanName] = normalizeFilterState(rawPreset);
                    }
                }
                savePresets(normalizedPresets);
            }
            if (typeof parsed.activePreset === 'string') {
                const presets = loadPresets();
                const nextActive = parsed.activePreset && presets[parsed.activePreset] ? parsed.activePreset : '';
                saveActivePresetName(nextActive);
            }
            if (Array.isArray(parsed.priorityModels)) {
                priorityModels = normalizePriorityModels(parsed.priorityModels);
                savePriorityModels();
            }
            if (typeof parsed.filterEnabled === 'boolean') {
                filterEnabled = parsed.filterEnabled;
                safeSetStorage(KEYS.filterEnabled, String(filterEnabled));
            }
            if (parsed.analysisPrefs && typeof parsed.analysisPrefs === 'object') {
                analysisPrefs = normalizeAnalysisPrefs(parsed.analysisPrefs);
                saveAnalysisPrefs();
            }
            if (typeof parsed.priorityEnabled === 'boolean') {
                priorityEnabled = parsed.priorityEnabled;
                safeSetStorage(KEYS.priorityEnabled, String(priorityEnabled));
            }

            if (customSortCol !== null && (!showZakki || !zakkiFieldsConfig.enabled.includes(customSortCol))) {
                customSortCol = null;
                customSortDir = null;
                const table = getTable();
                if (table) restoreOriginalDomOrder(table);
            }
            applyBodyStateClasses();
        }

        let configPanelStatus = null; // { ok: boolean, text: string } | null

        function renderConfigPanel(panel) {
            const prevPasteEl = panel.querySelector('#aa-cfg-paste-input');
            const prevPasteVal = prevPasteEl ? prevPasteEl.value : '';
            const prevPasteSelStart = prevPasteEl ? prevPasteEl.selectionStart : null;
            const prevPasteSelEnd = prevPasteEl ? prevPasteEl.selectionEnd : null;

            const cfgObj = exportUserConfigObject();
            const jsonStr = JSON.stringify(cfgObj, null, 2);
            const presetCount = Object.keys(cfgObj.filterPresets || {}).length;
            const activeFieldsCount = getActiveZakkiFields().length;
            const activeFiltersCount = countActiveFilterSections();

            const statusHtml = configPanelStatus
                ? `<div style="padding:8px 10px;border-radius:6px;font-size:11px;font-weight:600;border:1px solid ${
                      configPanelStatus.ok ? 'rgba(34,197,94,0.45)' : 'rgba(239,68,68,0.45)'
                  };background:${configPanelStatus.ok ? 'rgba(22,163,74,0.18)' : 'rgba(220,38,38,0.18)'};color:${
                      configPanelStatus.ok ? '#86efac' : '#fca5a5'
                  };">${escapeHtml(configPanelStatus.text)}</div>`
                : '';

            panel.innerHTML = `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,0.12);">
                    <div>
                        <div style="font-size:14px;font-weight:700;">Sync Config (Export / Import)</div>
                        <div style="font-size:11px;color:#9ca3af;">Ekstrak pengaturan ke file .json untuk dipindahkan ke device lain</div>
                    </div>
                    <button type="button" id="aa-panel-close" style="${MINI_BTN}">Tutup</button>
                </div>
                <div class="aa-panel-scroll" style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;">
                    ${statusHtml}
                    <div style="padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:8px;">
                        <div style="font-weight:700;color:#e5e7eb;">1. Extract / Export Config</div>
                        <div style="font-size:11px;color:#9ca3af;">
                            Mencakup: <strong style="color:#f3f4f6;">Zakki</strong> (${showZakki ? 'ON' : 'OFF'}),
                            <strong style="color:#f3f4f6;">Hide Native</strong> (${hideNative ? 'ON' : 'OFF'}),
                            <strong style="color:#f3f4f6;">${activeFieldsCount}</strong> Zakki fields &amp; urutannya,
                            <strong style="color:#f3f4f6;">Filter</strong> (${filterEnabled ? 'ON' : 'OFF'}, ${activeFiltersCount} aktif),
                            <strong style="color:#f3f4f6;">${presetCount}</strong> presets, dan
                            <strong style="color:#f3f4f6;">Priority</strong> (${priorityEnabled ? 'ON' : 'OFF'}, ${priorityModels.length} model).
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;">
                            <button type="button" id="aa-cfg-download" style="${MINI_BTN}background:#2563eb;border-color:#60a5fa;">Download Config (.json)</button>
                            <button type="button" id="aa-cfg-copy" style="${MINI_BTN}">Copy JSON</button>
                        </div>
                    </div>

                    <div style="padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:8px;">
                        <div style="font-weight:700;color:#e5e7eb;">2. Upload / Import Config</div>
                        <div style="font-size:11px;color:#9ca3af;">Pilih file <code>.json</code> hasil export dari device lain, atau paste JSON langsung di bawah.</div>
                        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                            <input type="file" id="aa-cfg-file-input" accept=".json,application/json" style="display:none;" />
                            <button type="button" id="aa-cfg-upload-btn" style="${MINI_BTN}background:#0f766e;border-color:#14b8a6;">Upload Config (.json)</button>
                        </div>
                        <textarea id="aa-cfg-paste-input" rows="4" placeholder="Atau paste isi JSON config di sini..." style="${INPUT_CSS}width:100%;box-sizing:border-box;font-family:monospace;font-size:11px;resize:vertical;"></textarea>
                        <div style="display:flex;justify-content:flex-end;">
                            <button type="button" id="aa-cfg-paste-apply" style="${MINI_BTN}">Apply Pasted JSON</button>
                        </div>
                    </div>
                </div>
            `;

            panel.querySelector('#aa-panel-close').addEventListener('click', () => {
                configPanelStatus = null;
                activePanel = null;
                renderActivePanel();
                updateFloatingUI();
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
                    configPanelStatus = { ok: true, text: 'File config .json berhasil didownload.' };
                    renderActivePanel();
                } catch (err) {
                    configPanelStatus = { ok: false, text: `Gagal download config: ${err && err.message ? err.message : err}` };
                    renderActivePanel();
                }
            });

            panel.querySelector('#aa-cfg-copy').addEventListener('click', async () => {
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        await navigator.clipboard.writeText(jsonStr);
                        configPanelStatus = { ok: true, text: 'Config JSON berhasil disalin ke clipboard.' };
                    } else {
                        const ta = panel.querySelector('#aa-cfg-paste-input');
                        if (ta) {
                            ta.value = jsonStr;
                            ta.select();
                            document.execCommand && document.execCommand('copy');
                        }
                        configPanelStatus = { ok: true, text: 'Config JSON siap disalin dari kotak teks.' };
                    }
                } catch (err) {
                    configPanelStatus = { ok: false, text: `Gagal menyalin config: ${err && err.message ? err.message : err}` };
                }
                renderActivePanel();
            });

            const applyJsonText = async (rawText) => {
                try {
                    const parsed = JSON.parse(String(rawText || '').trim());
                    importUserConfigObject(parsed);
                    configPanelStatus = { ok: true, text: 'Config berhasil di-import & langsung diterapkan!' };
                    await fullSync();
                } catch (err) {
                    configPanelStatus = { ok: false, text: `Gagal import config: ${err && err.message ? err.message : err}` };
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
                    configPanelStatus = { ok: false, text: 'Gagal membaca file config.' };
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
            const prevList = panel.querySelector('.aa-prio-filtered-list');
            const prevListTop = prevList ? prevList.scrollTop : 0;

            const table = getTable();
            const filteredModels = getFilteredVisibleModelNames(table);
            const filteredLowerSet = new Set(filteredModels.map((m) => m.toLowerCase()));
            const prioLowerSet = new Set(priorityModels.map((m) => m.toLowerCase()));

            const searchLower = prioritySearchTerm.trim().toLowerCase();
            const visibleList = searchLower
                ? filteredModels.filter((m) => m.toLowerCase().includes(searchLower))
                : filteredModels;
            const filteredOutCount = priorityModels.filter((m) => !filteredLowerSet.has(m.toLowerCase())).length;

            panel.innerHTML = `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(31,41,55,0.75);">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <span style="font-weight:700;font-size:13px;">Priority Models (Pin di Atas)</span>
                        <span style="font-size:11px;color:#fde68a;background:rgba(217,119,6,0.28);padding:2px 8px;border-radius:999px;">
                            ${priorityModels.length} pinned
                        </span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;">
                        <button type="button" id="aa-prio-clear-filtered" style="${MINI_BTN};${
                            filteredOutCount > 0 ? 'background:#92400e;border-color:#f59e0b;' : 'opacity:0.5;cursor:not-allowed;'
                        }" ${filteredOutCount === 0 ? 'disabled' : ''} title="Hapus model dari urutan prioritas yang sudah terbuang oleh filter">Clear Terfilter (${filteredOutCount})</button>
                        <button type="button" id="aa-prio-clear" style="${MINI_BTN};background:#7f1d1d;border-color:#ef4444;">Clear All</button>
                        <button type="button" id="aa-panel-close" style="${MINI_BTN};padding:3px 9px;">✕</button>
                    </div>
                </div>

                <div class="aa-panel-scroll" style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;">
                    <div style="background:rgba(120,53,15,0.24);border:1px solid rgba(245,158,11,0.35);border-radius:8px;padding:10px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                            <span style="font-weight:700;color:#fef3c7;">Urutan Prioritas (Drag &amp; Drop)</span>
                            <span style="font-size:11px;color:#fcd34d;">Paling Atas → Bawah</span>
                        </div>
                        <div id="aa-prio-order-list" style="display:flex;flex-direction:column;gap:4px;max-height:190px;overflow-y:auto;">
                            ${
                                priorityModels.length === 0
                                    ? '<div style="color:#9ca3af;font-size:11px;padding:4px 0;">Belum ada model prioritas. Centang model dari daftar hasil filter di bawah untuk menaruhnya di paling atas tabel.</div>'
                                    : priorityModels
                                          .map((name, idx) => {
                                              const isHiddenByFilter = !filteredLowerSet.has(name.toLowerCase());
                                              return `
                                                <div class="aa-zakki-dnd-item aa-prio-dnd-item" draggable="true" data-model="${escapeHtml(name)}"
                                                     style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:6px;background:rgba(17,24,39,0.88);border:1px solid rgba(255,255,255,0.14);cursor:grab;">
                                                    <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                                                        <span style="color:#f59e0b;font-size:12px;user-select:none;">☰</span>
                                                        <span style="font-size:10px;color:#fcd34d;font-weight:700;">#${idx + 1}</span>
                                                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</span>
                                                        ${
                                                            isHiddenByFilter
                                                                ? '<span style="font-size:10px;padding:1px 5px;border-radius:4px;background:rgba(107,114,128,0.3);color:#9ca3af;">terfilter</span>'
                                                                : ''
                                                        }
                                                    </div>
                                                    <div style="display:flex;align-items:center;gap:3px;flex-none;">
                                                        <button type="button" class="aa-prio-up" data-idx="${idx}" style="${MINI_BTN};padding:1px 6px;" ${
                                                            idx === 0 ? 'disabled' : ''
                                                        }>↑</button>
                                                        <button type="button" class="aa-prio-down" data-idx="${idx}" style="${MINI_BTN};padding:1px 6px;" ${
                                                            idx === priorityModels.length - 1 ? 'disabled' : ''
                                                        }>↓</button>
                                                        <button type="button" class="aa-prio-rm" data-model="${escapeHtml(
                                                            name
                                                        )}" style="cursor:pointer;background:none;border:none;color:#f87171;font-weight:700;padding:0 5px;">×</button>
                                                    </div>
                                                </div>`;
                                          })
                                          .join('')
                            }
                        </div>
                    </div>

                    <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                            <span style="font-weight:700;color:#93c5fd;">Model Hasil Filter Saat Ini (${filteredModels.length})</span>
                            <div style="display:flex;align-items:center;gap:6px;">
                                <input id="aa-prio-search" type="text" placeholder="Search model..." value="${escapeHtml(
                                    prioritySearchTerm
                                )}" style="${INPUT_CSS};width:130px;padding:2px 7px;font-size:11px;" />
                                <button type="button" id="aa-prio-all" style="${MINI_BTN}">Select All</button>
                                <button type="button" id="aa-prio-none" style="${MINI_BTN}">Unselect All</button>
                            </div>
                        </div>
                        <div class="aa-prio-filtered-list" style="max-height:220px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(215px,1fr));gap:5px 10px;">
                            ${
                                visibleList.length === 0
                                    ? '<div style="color:#9ca3af;font-size:11px;">Tidak ada model yang lolos filter saat ini.</div>'
                                    : visibleList
                                          .map((name) => {
                                              const checked = prioLowerSet.has(name.toLowerCase());
                                              return `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;" title="${escapeHtml(name)}">
                                                  <input type="checkbox" class="aa-prio-cb" value="${escapeHtml(name)}" ${checked ? 'checked' : ''} />
                                                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</span>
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
            const nextList = panel.querySelector('.aa-prio-filtered-list');
            if (nextList && prevListTop > 0) nextList.scrollTop = prevListTop;

            panel.querySelector('#aa-panel-close').addEventListener('click', () => {
                activePanel = null;
                renderActivePanel();
                updateFloatingUI();
            });

            panel.querySelector('#aa-prio-clear-filtered').addEventListener('click', () => {
                if (prunePriorityModelsAgainstFilter(getTable())) {
                    fullSync();
                }
            });

            panel.querySelector('#aa-prio-clear').addEventListener('click', () => {
                priorityModels = [];
                savePriorityModels();
                fullSync();
            });

            panel.querySelector('#aa-prio-search').addEventListener('input', (e) => {
                const pos = e.target.selectionStart;
                prioritySearchTerm = e.target.value || '';
                renderPriorityPanel(panel);
                const inp = panel.querySelector('#aa-prio-search');
                if (inp) {
                    inp.focus();
                    if (pos !== null) inp.setSelectionRange(pos, pos);
                }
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
                    const lower = (btn.dataset.model || '').toLowerCase();
                    priorityModels = priorityModels.filter((m) => m.toLowerCase() !== lower);
                    savePriorityModels();
                    fullSync();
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
                    item.style.opacity = '0.5';
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', draggedPriorityModel || '');
                    }
                });
                item.addEventListener('dragend', () => {
                    draggedPriorityModel = null;
                    item.style.opacity = '1';
                    panel.querySelectorAll('.aa-prio-dnd-item').forEach((el) => el.classList.remove('aa-dnd-over-top', 'aa-dnd-over-bottom'));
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
                        label: modelName + (variantName && !variantName.startsWith('__') ? ' (' + variantName + ')' : ''),
                        quality: qualityField ? resolveFieldCell(qualityField, modelName, variantName).num : null,
                        cost: costField ? resolveFieldCell(costField, modelName, variantName).num : null,
                    });
                }
            }
            return result;
        }

        function applyConditionalFormatting(table) {
            if (!table) return;
            const byField = new Map();
            for (const td of table.querySelectorAll(`tbody td[${ATTRS.zakkiCol}]`)) {
                const id = td.getAttribute(ATTRS.zakkiCol);
                if (!byField.has(id)) byField.set(id, []);
                byField.get(id).push(td);
            }
            for (const cells of byField.values()) {
                for (const td of cells) if (td.style.backgroundColor) td.style.backgroundColor = '';
                if (!analysisPrefs.heatmap) continue;
                const valid = cells.filter((td) => td.closest('tr')?.style.display !== 'none' && td.hasAttribute(ATTRS.sortVal)).map((td) => ({ td, value: Number(td.getAttribute(ATTRS.sortVal)) })).filter((cell) => Number.isFinite(cell.value));
                if (!valid.length) continue;
                const min = valid.reduce((a,c) => Math.min(a,c.value), Infinity);
                const max = valid.reduce((a,c) => Math.max(a,c.value), -Infinity);
                if (max === min) continue;
                for (const cell of valid) cell.td.style.backgroundColor = 'rgba(59,130,246,' + (0.05 + 0.24 * (cell.value-min)/(max-min)).toFixed(3) + ')';
            }
        }

        function getAnalysisMethodSignature() {
            return JSON.stringify({ quality: analysisPrefs.qualityField, cost: analysisPrefs.costField, agentMode: analysisPrefs.agentMode, agentName: analysisPrefs.agentName, weight: analysisPrefs.frontierWeight, formula: analysisPrefs.formula });
        }

        function readAnalysisBaseline() {
            try {
                const raw = safeGetStorage(KEYS.analysisBaseline);
                if (!raw) return null;
                const value = JSON.parse(raw);
                return value?.version === 1 && Array.isArray(value.rows) && typeof value.method === 'string' ? value : null;
            } catch { return null; }
        }

        function renderAnalysisPanel(panel) {
            const previousScroll = panel.querySelector('.aa-panel-scroll')?.scrollTop || 0;
            const rows = getVisibleAnalysisRows(getTable());
            const frontier = computeParetoFrontier(rows);
            const valid = rows.filter((row) => Number.isFinite(row.quality) && Number.isFinite(row.cost));
            const fields = getNumericFieldOptions();
            const fieldOptions = (selected, omitFormula = false) => fields.filter((f) => !omitFormula || f.id !== 'custom:formula').map((f) => '<option value="' + escapeHtml(f.id) + '"' + (f.id === selected ? ' selected' : '') + '>' + escapeHtml(f.label) + '</option>').join('');
            const agents = new Set();
            for (const store of [codingAgentIndexStore, sweAtlasScoreStore]) for (const entry of store.exact.values()) for (const item of entry.entries || []) if (item.agent) agents.add(item.agent);
            if (analysisPrefs.agentName) agents.add(analysisPrefs.agentName);
            const agentOptions = '<option value="">Select agent</option>' + Array.from(agents).sort((a,b) => a.localeCompare(b)).map((name) => '<option value="' + escapeHtml(name) + '"' + (name === analysisPrefs.agentName ? ' selected' : '') + '>' + escapeHtml(name) + '</option>').join('');
            const modeOptions = [['best','Best agent'],['mean','Mean of per-agent best'],['median','Median of per-agent best'],['specific','Specific agent']].map(([id,label]) => '<option value="' + id + '"' + (analysisPrefs.agentMode === id ? ' selected' : '') + '>' + label + '</option>').join('');
            const opOptions = ['+', '-', '*', '/'].map((op) => '<option value="' + op + '"' + (analysisPrefs.formula.op === op ? ' selected' : '') + '>' + op + '</option>').join('');
            const format = (v) => Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 5 }) : 'N/A';
            const qualityLabel = getFieldMeta(analysisPrefs.qualityField)?.label || 'Quality';
            const costLabel = getFieldMeta(analysisPrefs.costField)?.label || 'Cost';
            const rowHtml = (row) => '<tr><td style="padding:4px;">' + escapeHtml(row.label) + '</td><td style="padding:4px;text-align:right;">' + format(row.quality) + '</td><td style="padding:4px;text-align:right;">' + format(row.cost) + '</td></tr>';
            const tableHeader = '<thead><tr><th style="text-align:left;">Model / variant</th><th>' + escapeHtml(qualityLabel) + '</th><th>' + escapeHtml(costLabel) + '</th></tr></thead>';
            let chart = '';
            if (valid.length) {
                const minX = valid.reduce((a,r) => Math.min(a,r.cost), Infinity), maxX = valid.reduce((a,r) => Math.max(a,r.cost), -Infinity);
                const minY = valid.reduce((a,r) => Math.min(a,r.quality), Infinity), maxY = valid.reduce((a,r) => Math.max(a,r.quality), -Infinity);
                const x = (v) => 35 + (maxX === minX ? 145 : (v-minX)/(maxX-minX)*290);
                const y = (v) => 185 - (maxY === minY ? 80 : (v-minY)/(maxY-minY)*160);
                const frontKeys = new Set(frontier.map((r) => r.key));
                const points = valid.map((row) => '<circle cx="' + x(row.cost).toFixed(2) + '" cy="' + y(row.quality).toFixed(2) + '" r="' + (frontKeys.has(row.key) ? 4 : 2.5) + '" fill="' + (frontKeys.has(row.key) ? '#2dd4bf' : '#9ca3af') + '"><title>' + escapeHtml(row.label + ' | ' + format(row.quality) + ' / ' + format(row.cost)) + '</title></circle>').join('');
                chart = '<svg viewBox="0 0 350 215" width="100%" role="img" aria-label="Quality versus cost Pareto scatterplot"><path d="M35 20 V185 H325" fill="none" stroke="#9ca3af"/>' + points + '<text x="35" y="201" font-size="9" fill="#d1d5db">' + escapeHtml(format(minX)) + '</text><text x="325" y="201" text-anchor="end" font-size="9" fill="#d1d5db">' + escapeHtml(format(maxX)) + '</text><text x="30" y="25" text-anchor="end" font-size="9" fill="#d1d5db">' + escapeHtml(format(maxY)) + '</text><text x="30" y="185" text-anchor="end" font-size="9" fill="#d1d5db">' + escapeHtml(format(minY)) + '</text></svg>';
            }
            const compareOptions = rows.map((row) => '<option value="' + escapeHtml(row.key) + '"' + (comparisonKeys.has(row.key) ? ' selected' : '') + '>' + escapeHtml(row.label) + '</option>').join('');
            const comparison = rows.filter((row) => comparisonKeys.has(row.key)).slice(0,8);
            const compareFields = Array.from(new Set([analysisPrefs.qualityField, analysisPrefs.costField, 'native:intelligenceIndex', 'native:timePerTask', 'native:outputSpeed', ...getActiveZakkiFields().map((f) => f.id)])).filter((id) => id !== 'native:actions').slice(0,12);
            const comparisonHtml = comparison.length ? '<div style="overflow:auto;"><table style="width:100%;font-size:11px;border-collapse:collapse;"><thead><tr><th>Field</th>' + comparison.map((row) => '<th style="padding:4px;">' + escapeHtml(row.label) + '</th>').join('') + '</tr></thead><tbody>' + compareFields.map((id) => {
                const field = getFieldMeta(id);
                return field ? '<tr><td style="padding:4px;">' + escapeHtml(field.label) + '</td>' + comparison.map((row) => '<td style="padding:4px;text-align:right;">' + escapeHtml(resolveFieldCell(field,row.modelName,row.variantName).text) + '</td>').join('') + '</tr>' : '';
            }).join('') + '</tbody></table></div>' : '<div style="color:#9ca3af;">Select up to 8 visible model variants to compare.</div>';
            const baseline = readAnalysisBaseline();
            let baselineHtml = '<span style="color:#9ca3af;">No baseline saved.</span>';
            if (baseline) {
                if (baseline.method !== getAnalysisMethodSignature()) baselineHtml = '<span style="color:#fbbf24;">Baseline methodology differs; save a new baseline to compare.</span>';
                else {
                    const before = new Map(baseline.rows.filter((row) => typeof row?.key === 'string').map((row) => [row.key,row]));
                    const diff = valid.filter((row) => before.has(row.key) && Number.isFinite(before.get(row.key).quality) && Number.isFinite(before.get(row.key).cost)).map((row) => ({ ...row, dq: row.quality-before.get(row.key).quality, dc: row.cost-before.get(row.key).cost })).sort((a,b) => Math.abs(b.dq)-Math.abs(a.dq));
                    baselineHtml = '<div>Baseline: ' + escapeHtml(baseline.timestamp || '') + ' · ' + diff.length + ' comparable variants</div><div style="max-height:180px;overflow:auto;"><table style="width:100%;font-size:11px;"><thead><tr><th>Model</th><th>Δ quality</th><th>Δ cost</th></tr></thead><tbody>' + diff.slice(0,30).map((row) => '<tr><td>' + escapeHtml(row.label) + '</td><td style="text-align:right;">' + format(row.dq) + '</td><td style="text-align:right;">' + format(row.dc) + '</td></tr>').join('') + '</tbody></table></div>';
                }
            }
            panel.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid #374151;"><strong>Model Analysis</strong><button type="button" id="aa-panel-close" style="${MINI_BTN}">Tutup</button></div>
                <div class="aa-panel-scroll" style="padding:14px;display:flex;flex-direction:column;gap:14px;overflow:auto;">
                    <section style="display:flex;flex-direction:column;gap:6px;">
                        <strong>Analysis preferences</strong>
                        <label>Quality (higher is better) <select id="aa-an-quality" style="${INPUT_CSS};max-width:100%;">${fieldOptions(analysisPrefs.qualityField)}</select></label>
                        <label>Cost (lower is better) <select id="aa-an-cost" style="${INPUT_CSS};max-width:100%;">${fieldOptions(analysisPrefs.costField)}</select></label>
                        <label>Agent aggregation <select id="aa-an-mode" style="${INPUT_CSS};">${modeOptions}</select></label>
                        <label>Specific agent <select id="aa-an-agent" style="${INPUT_CSS};max-width:100%;">${agentOptions}</select></label>
                        <label>FrontierCode weight (%) <input type="number" min="0" max="100" step="1" id="aa-an-weight" value="${analysisPrefs.frontierWeight}" style="${INPUT_CSS};width:80px;"> · Terminal-Bench = 100 − Frontier</label>
                        <label><input id="aa-an-heat" type="checkbox" ${analysisPrefs.heatmap?'checked':''}> Relative-value heatmap (higher values darker, not a quality judgment)</label>
                        <strong>Custom formula (canonical units; no JavaScript execution)</strong>
                        <div style="display:flex;flex-wrap:wrap;gap:5px;"><select id="aa-an-left" style="${INPUT_CSS};flex:1;">${fieldOptions(analysisPrefs.formula.left,true)}</select><select id="aa-an-op" style="${INPUT_CSS};">${opOptions}</select><select id="aa-an-right" style="${INPUT_CSS};flex:1;">${fieldOptions(analysisPrefs.formula.right,true)}</select></div>
                        <div style="font-size:11px;color:#9ca3af;">Enable Custom Formula or Coding Agent Count in Zakki Fields to show columns. Formula results combine raw units; choose compatible metrics.</div>
                        <button type="button" id="aa-an-apply" style="${MINI_BTN};background:#2563eb;">Apply preferences</button>
                    </section>
                    <section style="display:flex;flex-direction:column;gap:6px;">
                        <strong>Column width</strong>
                        <div style="display:flex;flex-wrap:wrap;gap:5px;"><select id="aa-an-width-field" style="${INPUT_CSS};flex:1;">${fieldOptions(fields[0]?.id)}</select><input type="number" min="70" max="500" step="1" id="aa-an-width" placeholder="px" style="${INPUT_CSS};width:90px;"><button type="button" id="aa-an-width-apply" style="${MINI_BTN}">Apply</button><button type="button" id="aa-an-width-reset" style="${MINI_BTN}">Reset</button></div>
                    </section>
                    <section><strong>Pareto frontier</strong><div style="color:#9ca3af;font-size:11px;">${valid.length} / ${rows.length} visible variants with both values; ${frontier.length} nondominated. Teal = Pareto frontier. Horizontal: ${escapeHtml(costLabel)}; vertical: ${escapeHtml(qualityLabel)}.</div>${chart}<div style="max-height:220px;overflow:auto;"><table style="width:100%;font-size:11px;">${tableHeader}<tbody>${frontier.slice(0,40).map(rowHtml).join('')}</tbody></table></div></section>
                    <section><strong>Compare selected models</strong><div style="font-size:11px;color:#9ca3af;">Ctrl/Command-click to select up to 8 variants.</div><select multiple size="5" id="aa-an-compare" style="${INPUT_CSS};width:100%;">${compareOptions}</select>${comparisonHtml}</section>
                    <section><strong>Historical comparison</strong><div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" id="aa-an-save-baseline" style="${MINI_BTN}">Save current baseline</button><button type="button" id="aa-an-clear-baseline" style="${MINI_BTN}">Clear baseline</button></div>${baselineHtml}</section>
                </div>`;
            panel.querySelector('#aa-panel-close').addEventListener('click', () => { activePanel = null; renderActivePanel(); updateFloatingUI(); });
            const scroll = panel.querySelector('.aa-panel-scroll');
            if (scroll) scroll.scrollTop = previousScroll;
            panel.querySelector('#aa-an-apply').addEventListener('click', () => {
                const weightInput = panel.querySelector('#aa-an-weight');
                if (weightInput.value === '' || !weightInput.validity.valid) { showToast('FrontierCode weight must be between 0 and 100.', 'warning'); return; }
                const mode = panel.querySelector('#aa-an-mode').value, agent = panel.querySelector('#aa-an-agent').value;
                if (mode === 'specific' && !agent) { showToast('Select a specific agent first.', 'warning'); return; }
                analysisPrefs = normalizeAnalysisPrefs({ ...analysisPrefs, qualityField:panel.querySelector('#aa-an-quality').value, costField:panel.querySelector('#aa-an-cost').value, agentMode:mode, agentName:agent, frontierWeight:weightInput.valueAsNumber, heatmap:panel.querySelector('#aa-an-heat').checked, formula:{left:panel.querySelector('#aa-an-left').value, right:panel.querySelector('#aa-an-right').value, op:panel.querySelector('#aa-an-op').value} });
                saveAnalysisPrefs();
                fullSync();
            });
            const widthField = panel.querySelector('#aa-an-width-field'), widthInput = panel.querySelector('#aa-an-width');
            const syncWidth = () => { widthInput.value = analysisPrefs.widths[widthField.value] || ''; };
            widthField.addEventListener('change',syncWidth); syncWidth();
            panel.querySelector('#aa-an-width-apply').addEventListener('click', () => {
                if (!widthInput.value || !widthInput.validity.valid) { showToast('Enter a width from 70 to 500 px.', 'warning'); return; }
                analysisPrefs.widths[widthField.value] = widthInput.valueAsNumber; saveAnalysisPrefs(); fullSync();
            });
            panel.querySelector('#aa-an-width-reset').addEventListener('click', () => { delete analysisPrefs.widths[widthField.value]; saveAnalysisPrefs(); fullSync(); });
            panel.querySelector('#aa-an-compare').addEventListener('change', (e) => {
                const selected = Array.from(e.target.selectedOptions).slice(0,8).map((o) => o.value);
                comparisonKeys.clear(); selected.forEach((key) => comparisonKeys.add(key)); renderAnalysisPanel(panel);
            });
            panel.querySelector('#aa-an-save-baseline').addEventListener('click', () => {
                if (!valid.length) { showToast('No comparable numeric rows to save.', 'warning'); return; }
                const serialized = JSON.stringify({version:1,timestamp:new Date().toISOString(),method:getAnalysisMethodSignature(),rows:valid.map(({key,quality,cost})=>({key,quality,cost}))});
                safeSetStorage(KEYS.analysisBaseline,serialized);
                if (safeGetStorage(KEYS.analysisBaseline) !== serialized) showToast('Could not save baseline (storage unavailable or quota exceeded).', 'error');
                else showToast('Baseline saved.', 'success');
                renderAnalysisPanel(panel);
            });
            panel.querySelector('#aa-an-clear-baseline').addEventListener('click', () => { safeRemoveStorage(KEYS.analysisBaseline); renderAnalysisPanel(panel); });
        }

        function renderSnapshotExportPanel(panel) {
            panel.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid #374151;">
                    <strong>Interactive HTML export</strong>
                    <button type="button" id="aa-panel-close" style="${MINI_BTN}">Tutup</button>
                </div>
                <div class="aa-panel-scroll" style="padding:14px;display:flex;flex-direction:column;gap:12px;overflow:auto;">
                    <label><input type="checkbox" id="aa-snapshot-config" checked> Include personal filters, presets, priorities, field order and analysis preferences</label>
                    <label><input type="checkbox" id="aa-snapshot-all" checked> Include all model groups (unchecked: groups passing current filter, including all their variants)</label>
                    <label><input type="checkbox" id="aa-snapshot-offline"> Offline mode: embed SheetJS, inline accessible styles, block external asset requests</label>
                    <div style="color:#9ca3af;font-size:11px;">Offline export requires internet while creating the file; remote logos/fonts may be omitted and appearance can differ. Lightweight export can load external assets. Review sharing settings first.</div>
                    <button type="button" id="aa-snapshot-run" style="${MINI_BTN};background:#2563eb;">Export HTML</button>
                </div>`;
            panel.querySelector('#aa-panel-close').addEventListener('click', () => { activePanel = null; renderActivePanel(); updateFloatingUI(); });
            panel.querySelector('#aa-snapshot-run').addEventListener('click', () => {
                if (isBusy) return;
                const options = { includeConfig: panel.querySelector('#aa-snapshot-config').checked, includeAllModels: panel.querySelector('#aa-snapshot-all').checked, offline: panel.querySelector('#aa-snapshot-offline').checked };
                activePanel = null;
                renderActivePanel();
                exportToWebHtml(options);
            });
        }

        function renderActivePanel() {
            const panel = getOrCreatePanelElement();
            if (!activePanel) {
                panel.style.display = 'none';
                return;
            }
            panel.style.display = 'flex';
            const bar = document.getElementById('aa-helper-bar');
            if (bar) panel.style.bottom = (bar.offsetHeight + 24) + 'px';
            if (activePanel === 'fields') renderFieldsManagerPanel(panel);
            else if (activePanel === 'filters') renderFilterPanel(panel);
            else if (activePanel === 'priority') renderPriorityPanel(panel);
            else if (activePanel === 'config') renderConfigPanel(panel);
            else if (activePanel === 'snapshot-export') renderSnapshotExportPanel(panel);
            else if (activePanel === 'analysis') renderAnalysisPanel(panel);
        }

        // ---------------------------------------------------------------------
        // Floating Bottom-Right Control Bar
        // ---------------------------------------------------------------------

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
                const addChip = (label, key) => {
                    chips.push(`<span class="aa-filter-chip">${escapeHtml(label)}<button type="button" data-aa-chip-clear="${escapeHtml(key)}" aria-label="Clear ${escapeHtml(label)}">×</button></span>`);
                };

                if (!filterEnabled) {
                    chips.push('<span class="aa-filter-chip" style="border-color:rgba(245,158,11,0.45);color:#fde68a;">Filters: OFF</span>');
                    chips.push('<button type="button" id="aa-chip-enable-filter" class="aa-chip-action">Turn ON</button>');
                } else {
                    if (filterState.creators.mode === 'custom') {
                        const sel = filterState.creators.selected;
                        const summary = sel.length === 0 ? 'None' : sel.length <= 2 ? sel.join(', ') : `${sel.length} selected`;
                        addChip(`Creator: ${summary}`, 'creators');
                    }
                    if (filterState.variants.mode === 'custom') {
                        const sel = filterState.variants.selected;
                        const summary = sel.length === 0 ? 'None' : sel.length <= 2 ? sel.join(', ') : `${sel.length} selected`;
                        addChip(`Variant: ${summary}`, 'variants');
                    }
                    if (filterState.license && filterState.license.mode !== 'all') {
                        addChip(`License: ${filterState.license.mode}`, 'license');
                    }
                    const enabledManual = filterState.manual.items.filter((it) => it.enabled);
                    if (enabledManual.length > 0) {
                        const prefix = filterState.manual.includeMode === 'exclude' ? 'Exclude' : 'Include';
                        addChip(`Manual (${prefix}): ${enabledManual.length}`, 'manual');
                    }
                    const enabledSpecial = filterState.specialCases.filter((it) => it.enabled);
                    if (enabledSpecial.length > 0) {
                        addChip(`Special: ${enabledSpecial.length}`, 'special');
                    }
                    const enabledRules = filterState.numericRules.filter((it) => it.enabled);
                    if (enabledRules.length > 0) {
                        addChip(`Numeric Rules: ${enabledRules.length}`, 'rules');
                    }
                }

                const prioCount = priorityEnabled ? priorityModels.length : 0;
                const prioHtml = prioCount > 0 ? `<span class="aa-chip-count" style="background:rgba(180,83,9,0.45);border-color:rgba(245,158,11,0.45);color:#fef3c7;">★ ${prioCount} pinned</span>` : '';
                const resetBtnHtml = filterEnabled && chips.length > 1 ? '<button type="button" id="aa-chip-reset-all" class="aa-chip-action">Reset Filters</button>' : '';

                chipsBar.innerHTML = `
                    <span class="aa-chip-count">${filterCounts.visible}/${filterCounts.total} rows</span>
                    ${prioHtml}
                    ${chips.join('')}
                    ${resetBtnHtml}
                `;

                const enableBtn = chipsBar.querySelector('#aa-chip-enable-filter');
                if (enableBtn) {
                    enableBtn.addEventListener('click', async () => {
                        filterEnabled = true;
                        safeSetStorage(KEYS.filterEnabled, 'true');
                        await fullSync();
                    });
                }
                const resetAllBtn = chipsBar.querySelector('#aa-chip-reset-all');
                if (resetAllBtn) {
                    resetAllBtn.addEventListener('click', () => {
                        filterState = createDefaultFilterState();
                        saveActivePresetName('');
                        saveFilterState();
                        fullSync();
                    });
                }
                chipsBar.querySelectorAll('[data-aa-chip-clear]').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        const k = btn.dataset.aaChipClear;
                        if (k === 'creators') filterState.creators = { mode: 'all', selected: [] };
                        else if (k === 'variants') filterState.variants = { mode: 'all', selected: [] };
                        else if (k === 'license') filterState.license = { mode: 'all', link: 'and' };
                        else if (k === 'manual') filterState.manual.items = [];
                        else if (k === 'special') filterState.specialCases = [];
                        else if (k === 'rules') filterState.numericRules = [];
                        saveActivePresetName('');
                        saveFilterState();
                        fullSync();
                    });
                });
            } catch {
                // ignore in minimal mock DOM
            }
        }

        function createFloatingUI() {
            if (document.getElementById('aa-helper-bar')) return;

            const bar = document.createElement('div');
            bar.id = 'aa-helper-bar';

            const btnStyle = [
                'cursor: pointer',
                'border: 1px solid rgba(255,255,255,0.18)',
                'border-radius: 6px',
                'padding: 6px 10px',
                'font-size: 12px',
                'font-weight: 600',
                'color: #ffffff',
                'background: #1f2937',
                'transition: background 0.15s ease',
                'white-space: nowrap',
            ].join(';');

            const mkBtn = (id, title, onClick) => {
                const b = document.createElement('button');
                b.id = id;
                b.type = 'button';
                b.style.cssText = btnStyle;
                if (title) b.title = title;
                b.addEventListener('click', onClick);
                return b;
            };

            const expandBtn = mkBtn('aa-helper-expand-btn', 'Expand atau Collapse semua baris model', () => {
                if (!isBusy) toggleExpandAll();
            });

            const zakkiToggleBtn = mkBtn('aa-helper-zakki-toggle-btn', 'Tampilkan/sembunyikan grup header "Zakki"', async () => {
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

            const hideNativeBtn = mkBtn('aa-helper-native-toggle-btn', 'Sembunyikan semua header & kolom bawaan website kecuali Model & Zakki', () => {
                if (isBusy) return;
                hideNative = !hideNative;
                safeSetStorage(KEYS.hideNative, String(hideNative));
                applyBodyStateClasses();
                updateFloatingUI();
            });

            const fieldsBtn = mkBtn('aa-helper-fields-btn', 'Pilih & atur urutan field di dalam header "Zakki"', () => {
                activePanel = activePanel === 'fields' ? null : 'fields';
                if (activePanel === 'fields') {
                    const table = getTable();
                    if (table) harvestFromReactTable(table, { populateSnapshots: false });
                }
                renderActivePanel();
                updateFloatingUI();
            });

            const filterToggleBtn = mkBtn('aa-helper-filter-toggle-btn', 'Aktifkan/nonaktifkan Filter tanpa menghapus setting filter', async () => {
                if (isBusy) return;
                filterEnabled = !filterEnabled;
                safeSetStorage(KEYS.filterEnabled, String(filterEnabled));
                await fullSync();
            });

            const filterBtn = mkBtn('aa-helper-filter-btn', 'Filter Creator, Variant, Manual List & Presets', () => {
                activePanel = activePanel === 'filters' ? null : 'filters';
                if (activePanel === 'filters') {
                    const table = getTable();
                    if (table) scanTableFilterMetadata(table);
                    requestParameterData(!parameterDataNeeded());
                }
                renderActivePanel();
                updateFloatingUI();
            });

            const priorityToggleBtn = mkBtn('aa-helper-priority-toggle-btn', 'Aktifkan/nonaktifkan Priority Models tanpa menghapus daftar prioritas', async () => {
                if (isBusy) return;
                priorityEnabled = !priorityEnabled;
                safeSetStorage(KEYS.priorityEnabled, String(priorityEnabled));
                await fullSync();
            });

            const priorityBtn = mkBtn('aa-helper-priority-btn', 'Pilih & atur urutan model prioritas di atas tabel (dari hasil filter)', () => {
                activePanel = activePanel === 'priority' ? null : 'priority';
                renderActivePanel();
                updateFloatingUI();
            });

            const exportBtn = mkBtn('aa-helper-export-btn', 'Export semua variant yang cocok dengan filter ke Excel', () => {
                if (!isBusy) exportToXlsx({ allVariants: true });
            });
            const exportViewBtn = mkBtn('aa-helper-export-view-btn', 'Export tampilan saat ini ke Excel tanpa expand semua model', () => {
                if (!isBusy) exportToXlsx({ allVariants: false });
            });
            exportViewBtn.textContent = 'Export View .xlsx';

            const analysisBtn = mkBtn('aa-helper-analysis-btn', 'Model Analysis: Pareto, comparison, formula, metrics and baseline (Alt+Shift+A)', () => {
                if (isBusy) return;
                activePanel = activePanel === 'analysis' ? null : 'analysis';
                if (activePanel === 'analysis') {
                    requestCodingAgentsData();
                    if (parameterDataNeeded()) requestParameterData();
                }
                renderActivePanel(); updateFloatingUI();
            });
            analysisBtn.textContent = 'Analysis';
            const agentStatusBtn = mkBtn('aa-helper-agent-status-btn', 'Status Coding Agent data; click to refresh', async () => {
                if (isBusy || IS_EXPORTED_SNAPSHOT || codingAgentsPromise) return;
                const pending = ensureCodingAgentsData(true);
                updateFloatingUI();
                await pending;
                await fullSync();
            });
            const configBtn = mkBtn('aa-helper-config-btn', 'Extract / Upload Config (.json) untuk sinkronisasi antar device', () => {
                configPanelStatus = null;
                activePanel = activePanel === 'config' ? null : 'config';
                renderActivePanel();
                updateFloatingUI();
            });

            const viewGroup = document.createElement('div');
            viewGroup.className = 'aa-tb-group';
            viewGroup.append(expandBtn, zakkiToggleBtn, hideNativeBtn);

            const dataGroup = document.createElement('div');
            dataGroup.className = 'aa-tb-group';
            const filterSplit = document.createElement('div');
            filterSplit.className = 'aa-split-group';
            filterSplit.append(filterToggleBtn, filterBtn);
            const prioSplit = document.createElement('div');
            prioSplit.className = 'aa-split-group';
            prioSplit.append(priorityToggleBtn, priorityBtn);
            dataGroup.append(fieldsBtn, filterSplit, prioSplit, analysisBtn);

            const outputGroup = document.createElement('div');
            outputGroup.className = 'aa-tb-group';
            outputGroup.append(exportBtn, exportViewBtn);
            if (!IS_EXPORTED_SNAPSHOT) {
                const exportWebBtn = mkBtn('aa-helper-export-web-btn', 'Export interactive HTML snapshot with sharing options', () => {
                    if (isBusy) return;
                    activePanel = activePanel === 'snapshot-export' ? null : 'snapshot-export';
                    renderActivePanel();
                    updateFloatingUI();
                });
                outputGroup.appendChild(exportWebBtn);
            }
            if (!IS_EXPORTED_SNAPSHOT) outputGroup.appendChild(agentStatusBtn);
            outputGroup.appendChild(configBtn);

            const sep1 = document.createElement('span');
            sep1.className = 'aa-tb-sep';
            const sep2 = document.createElement('span');
            sep2.className = 'aa-tb-sep';

            const collapseBarBtn = mkBtn('aa-helper-bar-collapse-btn', 'Sembunyikan/tampilkan toolbar Zakki', () => {
                const collapsed = bar.classList.toggle('aa-bar-collapsed');
                collapseBarBtn.textContent = collapsed ? '☰ Zakki' : '▾';
                collapseBarBtn.setAttribute('aria-expanded', String(!collapsed));
            });
            collapseBarBtn.textContent = '▾';
            collapseBarBtn.setAttribute('aria-expanded', 'true');
            collapseBarBtn.style.padding = '6px 8px';

            bar.append(viewGroup, sep1, dataGroup, sep2, outputGroup, collapseBarBtn);
            document.body.appendChild(bar);
            updateFloatingUI();
        }

        function updateFloatingUI(statusText = null) {
            const expandBtn = document.getElementById('aa-helper-expand-btn');
            const zakkiBtn = document.getElementById('aa-helper-zakki-toggle-btn');
            const nativeBtn = document.getElementById('aa-helper-native-toggle-btn');
            const fieldsBtn = document.getElementById('aa-helper-fields-btn');
            const filterToggleBtn = document.getElementById('aa-helper-filter-toggle-btn');
            const filterBtn = document.getElementById('aa-helper-filter-btn');
            const priorityToggleBtn = document.getElementById('aa-helper-priority-toggle-btn');
            const priorityBtn = document.getElementById('aa-helper-priority-btn');
            const exportBtn = document.getElementById('aa-helper-export-btn');
            const exportWebBtn = document.getElementById('aa-helper-export-web-btn');
            const exportViewBtn = document.getElementById('aa-helper-export-view-btn');
            const configBtn = document.getElementById('aa-helper-config-btn');
            const agentStatusBtn = document.getElementById('aa-helper-agent-status-btn');
            const analysisBtn = document.getElementById('aa-helper-analysis-btn');
            if (!expandBtn || !zakkiBtn || !nativeBtn || !fieldsBtn || !filterBtn || !exportBtn) return;

            const table = getTable();
            const state = getExpandState(table);
            const busy = isBusy || Boolean(statusText);

            [expandBtn, zakkiBtn, nativeBtn, fieldsBtn, filterToggleBtn, filterBtn, priorityToggleBtn, priorityBtn, exportBtn, exportViewBtn, exportWebBtn, agentStatusBtn, analysisBtn, configBtn].forEach((b) => {
                if (b) b.disabled = busy;
            });

            const panel = document.getElementById('aa-helper-panel');
            if (panel) panel.inert = busy;
            if (agentStatusBtn) {
                const dotColor =
                    codingAgentsStatus === 'ready'
                        ? '#22c55e'
                        : codingAgentsStatus === 'loading'
                          ? '#3b82f6'
                          : codingAgentsStatus === 'partial' || codingAgentsStatus === 'stale'
                            ? '#f59e0b'
                            : '#ef4444';
                agentStatusBtn.textContent = '';
                const dot = document.createElement('span');
                dot.className = 'aa-status-dot';
                dot.style.background = dotColor;
                agentStatusBtn.appendChild(dot);
                agentStatusBtn.appendChild(document.createTextNode('Agent: ' + codingAgentsStatus));
                agentStatusBtn.disabled = busy || codingAgentsStatus === 'loading';
                agentStatusBtn.title = 'Coding Agents: ' + codingAgentsStatus + (codingAgentsLastSuccessAt ? '\nLast success: ' + new Date(codingAgentsLastSuccessAt).toLocaleString() : '') + (codingAgentsError ? '\n' + codingAgentsError : '') + '\nClick to refresh';
            }
            if (busy) {
                if (statusText) expandBtn.textContent = statusText;
                return;
            }

            expandBtn.disabled = state.total === 0;
            if (state.total === 0) expandBtn.textContent = 'Expand All (0)';
            else if (state.collapsed.length > 0) expandBtn.textContent = `Expand All (${state.expanded.length}/${state.total})`;
            else expandBtn.textContent = `Collapse All (${state.total}/${state.total})`;

            zakkiBtn.textContent = showZakki ? 'Zakki: ON' : 'Zakki: OFF';
            zakkiBtn.setAttribute('aria-pressed', String(showZakki));
            zakkiBtn.style.background = showZakki ? '#4338ca' : '#374151';
            zakkiBtn.style.borderColor = showZakki ? '#818cf8' : 'rgba(255,255,255,0.18)';

            nativeBtn.textContent = hideNative ? 'Hide Native: ON' : 'Hide Native: OFF';
            nativeBtn.setAttribute('aria-pressed', String(hideNative));
            nativeBtn.style.background = hideNative ? '#0f766e' : '#374151';
            nativeBtn.style.borderColor = hideNative ? '#14b8a6' : 'rgba(255,255,255,0.18)';

            const activeFieldCount = getActiveZakkiFields().length;
            fieldsBtn.textContent = `Zakki Fields (${activeFieldCount})`;
            fieldsBtn.style.background = activePanel === 'fields' ? '#2563eb' : '#1f2937';
            fieldsBtn.style.borderColor = activePanel === 'fields' ? '#60a5fa' : 'rgba(255,255,255,0.18)';

            const activeFilters = countActiveFilterSections();
            if (filterToggleBtn) {
                filterToggleBtn.textContent = filterEnabled ? 'Filter: ON' : 'Filter: OFF';
                filterToggleBtn.setAttribute('aria-pressed', String(filterEnabled));
                filterToggleBtn.style.background = filterEnabled ? '#b45309' : '#374151';
                filterToggleBtn.style.borderColor = filterEnabled ? '#f59e0b' : 'rgba(255,255,255,0.18)';
            }
            filterBtn.textContent = activeFilters > 0 ? `Filters (${activeFilters})` : 'Filters';
            filterBtn.style.background = activePanel === 'filters' ? '#2563eb' : filterEnabled && activeFilters > 0 ? '#92400e' : '#1f2937';
            filterBtn.style.borderColor = filterEnabled && activeFilters > 0 ? '#f59e0b' : 'rgba(255,255,255,0.18)';

            if (priorityToggleBtn) {
                priorityToggleBtn.textContent = priorityEnabled ? 'Priority: ON' : 'Priority: OFF';
                priorityToggleBtn.setAttribute('aria-pressed', String(priorityEnabled));
                priorityToggleBtn.style.background = priorityEnabled ? '#92400e' : '#374151';
                priorityToggleBtn.style.borderColor = priorityEnabled ? '#f59e0b' : 'rgba(255,255,255,0.18)';
            }
            if (priorityBtn) {
                priorityBtn.textContent = priorityModels.length > 0 ? `Priority (${priorityModels.length})` : 'Priority';
                priorityBtn.style.background = activePanel === 'priority' ? '#2563eb' : priorityEnabled && priorityModels.length > 0 ? '#78350f' : '#1f2937';
                priorityBtn.style.borderColor = priorityEnabled && priorityModels.length > 0 ? '#f59e0b' : 'rgba(255,255,255,0.18)';
            }

            exportBtn.disabled = state.total === 0 && !table;
            exportBtn.textContent = 'Export All .xlsx';
            if (exportViewBtn) exportViewBtn.disabled = !table;
            if (exportWebBtn) {
                exportWebBtn.disabled = state.total === 0 && !table;
                exportWebBtn.textContent = 'Export Web (.html)';
            }
            if (analysisBtn) analysisBtn.style.background = activePanel === 'analysis' ? '#2563eb' : '#1f2937';
            if (configBtn) {
                configBtn.textContent = 'Config';
                configBtn.style.background = activePanel === 'config' ? '#2563eb' : '#1f2937';
                configBtn.style.borderColor = activePanel === 'config' ? '#60a5fa' : 'rgba(255,255,255,0.18)';
            }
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

        async function syncOnce() {
            const table = getTable();
            if (!table || !isReactHydrated(table)) return;

            try {
                removeAllSubstituteRows(table);
                if (!customSortCol || !customSortDir) stampOriginalOrder(table);

                await ensureDataHarvested(table);
                if (getTable() !== table || !table.isConnected) return;
                if ((showZakki && getActiveZakkiFields().some((f) => requiresAgentData(f.id))) || (filterEnabled && filterState.numericRules.some((r) => r.enabled && requiresAgentData(r.fieldId)))) requestCodingAgentsData();
                if (parameterDataNeeded()) requestParameterData();

                if (filterEnabled && (filterState.variants.mode === 'custom' || filterState.license.mode !== 'all' || filterState.specialCases.some((it) => it.enabled) || filterState.numericRules.some((it) => it.enabled))) {
                    await ensureVariantSnapshots(table);
                } else {
                    harvestVariantSnapshotsFromVisibleDom(table);
                }

                if (getTable() !== table || !table.isConnected) return;
                syncZakkiGroup(table);
                applyCustomFilters(table);
                renderFilterChipsBar(table);

                if (customSortCol && customSortDir) {
                    applyCustomSort(table);
                } else if (IS_EXPORTED_SNAPSHOT && nativeSortOrigColIdx !== null && nativeSortDir !== null) {
                    applyNativeSort(table);
                } else {
                    restoreOriginalDomOrder(table, false);
                }

                applyConditionalFormatting(table);
                if (activePanel) {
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
                    if (!isInteractingInPanel && activePanel !== 'snapshot-export') renderActivePanel();
                }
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
                        removeAllSubstituteRows(table);
                        if (IS_EXPORTED_SNAPSHOT) {
                            e.preventDefault();
                            e.stopPropagation();
                            const origColIdx = parseInt(th.getAttribute(ATTRS.origColIdx) || '-1', 10);
                            if (origColIdx >= 0) cycleNativeSort(table, origColIdx);
                            return;
                        }
                        if (customSortCol !== null || customSortDir !== null || (priorityEnabled && priorityModels.length > 0)) {
                            customSortCol = null;
                            customSortDir = null;
                            restoreOriginalDomOrder(table, true);
                            updateAllZakkiSortButtons(table);
                        }
                        setTimeout(() => {
                            if (!isSyncing) {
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
                        if (parentTr && parentTr.hasAttribute(ATTRS.subRow)) return;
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
                        if ((customSortCol !== null && customSortDir !== null) || (priorityEnabled && priorityModels.length > 0)) {
                            const moved = restoreOriginalDomOrder(table, true);
                            if (moved) {
                                e.preventDefault();
                                e.stopPropagation();
                                setTimeout(() => {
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
                            if (!isSyncing) scheduleSync();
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

        function init() {
            ensureHelperStyles();
            applyBodyStateClasses();
            createFloatingUI();

            document.addEventListener('keydown', (e) => {
                if (!isBusy && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.target?.closest?.('input, textarea, select, [contenteditable="true"]') && getTable()) {
                    const key = e.key.toLowerCase();
                    if (['a','f','e'].includes(key)) {
                        e.preventDefault();
                        if (key === 'e') toggleExpandAll();
                        else { activePanel = activePanel === (key === 'a' ? 'analysis' : 'filters') ? null : (key === 'a' ? 'analysis' : 'filters'); if (activePanel === 'analysis') { requestCodingAgentsData(); if (parameterDataNeeded()) requestParameterData(); } else if (activePanel === 'filters') { requestParameterData(!parameterDataNeeded()); } renderActivePanel(); updateFloatingUI(); }
                    }
                }
                if (e.key === 'Escape' && activePanel && !isBusy) {
                    configPanelStatus = null;
                    activePanel = null;
                    renderActivePanel();
                    updateFloatingUI();
                }
            });

            if (IS_EXPORTED_SNAPSHOT) {
                const table = getTable();
                if (table) {
                    initSnapshotModel(table);
                    attachListeners();
                    fullSync();
                }
                return;
            }

            let bootElapsed = 0;
            const bootInterval = setInterval(() => {
                bootElapsed += 300;
                const table = getTable();
                if (table && table.querySelector('tbody tr') && isReactHydrated(table)) {
                    clearInterval(bootInterval);
                    attachListeners();
                    setTimeout(() => fullSync(), 150);
                } else if (bootElapsed >= 30000) {
                    clearInterval(bootInterval);
                }
            }, 300);

            let bodyObsTimer = null;
            const bodyObserver = new MutationObserver(() => {
                if (isSyncing) return;
                if (bodyObsTimer) return;
                bodyObsTimer = setTimeout(() => {
                    bodyObsTimer = null;
                    const table = getTable();
                    const bar = document.getElementById('aa-helper-bar');
                    const panel = document.getElementById('aa-helper-panel');
                    if (!table) {
                        if (bar) bar.style.display = 'none';
                        if (panel) panel.style.display = 'none';
                        activePanel = null;
                        return;
                    }
                    if (!bar) createFloatingUI();
                    else bar.style.display = 'flex';
                    if (table && !table.dataset.aaHelperAttached && table.querySelector('tbody tr') && isReactHydrated(table)) {
                        attachListeners();
                        scheduleSync();
                    }
                }, 100);
            });
            bodyObserver.observe(document.body, { childList: true, subtree: true });
        }

        init();
    }

    runLeaderboardHelper({ isExportedSnapshot: false });
})();
