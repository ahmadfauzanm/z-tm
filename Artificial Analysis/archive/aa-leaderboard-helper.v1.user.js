// ==UserScript==
// @name         Artificial Analysis Leaderboard Helper
// @namespace    https://artificialanalysis.ai/
// @version      1.1.1
// @description  Expand/Collapse all model variants, add sortable Coding Agent Index, SWE-Atlas-QnA-AA & Speed columns, reorderable header groups, and export leaderboard to XLSX/HTML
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
    const SNAP_STORAGE_PREFIX = IS_EXPORTED_SNAPSHOT
        ? `aa_snap_${cfg.snapshotId || 'default'}_`
        : 'aa_helper_';
    const STORAGE_KEY_SHOW_CAI = IS_EXPORTED_SNAPSHOT
        ? `${SNAP_STORAGE_PREFIX}show_cai`
        : 'aa_helper_show_coding_agent_index';
    const STORAGE_KEY_FILTER_STATE = IS_EXPORTED_SNAPSHOT
        ? `${SNAP_STORAGE_PREFIX}filter_state`
        : 'aa_helper_filter_state_v1';
    const STORAGE_KEY_FILTER_PRESETS = IS_EXPORTED_SNAPSHOT
        ? `${SNAP_STORAGE_PREFIX}presets`
        : 'aa_helper_filter_presets_v1';
    const STORAGE_KEY_ACTIVE_PRESET = IS_EXPORTED_SNAPSHOT
        ? `${SNAP_STORAGE_PREFIX}active_preset`
        : 'aa_helper_active_preset_v1';
    const STORAGE_KEY_GROUP_ORDER = IS_EXPORTED_SNAPSHOT
        ? `${SNAP_STORAGE_PREFIX}group_order`
        : 'aa_helper_group_order_v1';
    const STORAGE_KEY_FULL_WIDTH = IS_EXPORTED_SNAPSHOT
        ? `${SNAP_STORAGE_PREFIX}full_width`
        : 'aa_helper_full_width_v1';
    const CUSTOM_COL_ATTR = 'data-aa-custom-col';
    const CUSTOM_COL_VALUE = 'coding-agent-index';
    const CUSTOM_COL_CAI_COST = 'cai-cost-per-task';
    const CUSTOM_COL_COST_TIME = 'cost-per-time';
    const CUSTOM_COL_FC = 'frontiercode';
    const CUSTOM_COL_TB = 'terminalbench';
    const CUSTOM_COL_SWE_ATLAS = 'swe-atlas-qna';
    const CUSTOM_COL_AVG_TOK_MIN = 'avg-tok-min';
    const CUSTOM_COL_TOTAL_TOK_OUT = 'total-tok-out';
    const MOVED_COL_ATTR = 'data-aa-moved-col';
    const MOVED_GROUP_ATTR = 'data-aa-moved-group';
    const NATIVE_GROUP_ORDER = ['Intelligence', 'Price', 'Speed', 'Latency', 'Features'];
    const DEFAULT_GROUP_ORDER = ['Price', 'Speed', 'Intelligence', 'Latency', 'Features'];
    const ORIG_NATIVE_IDX_ATTR = 'data-aa-orig-native-idx';
    const INTEL_ANCHOR_ATTR = 'data-aa-intel-anchor';
    const ORIG_INDEX_ATTR = 'data-aa-orig-idx';
    const SUB_ROW_ATTR = 'data-aa-sub-row';
    const SNAP_COLLAPSED_ATTR = 'data-aa-snap-collapsed';
    const ORIG_COL_IDX_ATTR = 'data-aa-orig-col-idx';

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

    // Cache: `${modelName}|||${variantName}` -> { fc: number|null, tb: number|null, cost: number|null, time: number|null }
    const scoreCache = new Map();
    // Cache: modelKey (exact & lower) -> { score: number, bestAgents: string[], entries: Array<{ agent: string, score: number }> }
    const sweAtlasScoreMap = new Map();
    const sweAtlasLowerMap = new Map();
    let sweAtlasLoaded = false;
    let sweAtlasPromise = null;
    if (IS_EXPORTED_SNAPSHOT && cfg.initialSweAtlasScores && typeof cfg.initialSweAtlasScores === 'object') {
        for (const [k, v] of Object.entries(cfg.initialSweAtlasScores)) {
            if (v && typeof v.score === 'number' && Number.isFinite(v.score)) {
                sweAtlasScoreMap.set(k, v);
                sweAtlasLowerMap.set(k.toLowerCase(), v);
            }
        }
        sweAtlasLoaded = true;
    }
    // Cache: modelName -> { colSig: number, variants: Array<{ variantName: string, cats: string[], byColName: Map<string, string> }> }
    const variantSnapshotCache = new Map();
    const reactCreatorByModel = new Map();
    const discoveredCreators = new Set();
    const discoveredVariants = new Set(BASE_VARIANT_ORDER);
    const discoveredModels = new Set();

    let showCodingAgentIndex = (() => {
        const stored = safeGetStorage(STORAGE_KEY_SHOW_CAI);
        if (stored !== null) return stored !== 'false';
        if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialShowCai === 'boolean') return cfg.initialShowCai;
        return true;
    })();
    function normalizeGroupOrder(raw) {
        if (!Array.isArray(raw)) return [...DEFAULT_GROUP_ORDER];
        const valid = raw.filter((g) => NATIVE_GROUP_ORDER.includes(g));
        const unique = Array.from(new Set(valid));
        for (const g of DEFAULT_GROUP_ORDER) {
            if (!unique.includes(g)) unique.push(g);
        }
        return unique;
    }
    let groupOrder = (() => {
        const stored = safeGetStorage(STORAGE_KEY_GROUP_ORDER);
        if (stored) {
            try {
                return normalizeGroupOrder(JSON.parse(stored));
            } catch {
                // ignore
            }
        }
        if (IS_EXPORTED_SNAPSHOT && Array.isArray(cfg.initialGroupOrder)) {
            return normalizeGroupOrder(cfg.initialGroupOrder);
        }
        return [...DEFAULT_GROUP_ORDER];
    })();
    let fullWidthMode = (() => {
        const stored = safeGetStorage(STORAGE_KEY_FULL_WIDTH);
        if (stored !== null) return stored === 'true';
        if (IS_EXPORTED_SNAPSHOT && typeof cfg.initialFullWidth === 'boolean') return cfg.initialFullWidth;
        return false;
    })();
    let customSortCol = null; // null | CUSTOM_COL_VALUE | CUSTOM_COL_FC | CUSTOM_COL_TB | CUSTOM_COL_SWE_ATLAS | CUSTOM_COL_AVG_TOK_MIN | CUSTOM_COL_TOTAL_TOK_OUT
    let customSortDir = null; // null | 'desc' | 'asc'
    let nativeSortOrigColIdx = null; // snapshot-only native sort column index
    let nativeSortDir = null; // null | 'desc' | 'asc'
    let isBusy = false;
    let isSyncing = false;
    let syncTimer = null;
    let tableObserver = null;
    let filterPanelOpen = false;
    let creatorSearchTerm = '';
    let filterCounts = { visible: 0, total: 0 };

    // Snapshot-only runtime structures (used when IS_EXPORTED_SNAPSHOT === true)
    let snapshotInitialized = false;
    const snapshotRowChildrenMap = new Map(); // parentTr -> childTr[]
    const snapshotColGroups = []; // { gIdx, superTh, hasToggle, expanded, startCol, endCol, keepIndices, collapsedButtonHtml, expandedButtonHtml }
    const snapshotDetachedThs = new Map(); // origColIdx -> th
    const snapshotDetachedTds = new WeakMap(); // tr -> Map<origColIdx, td>

    function createDefaultFilterState() {
        return {
            creators: { mode: 'all', selected: [] },
            variants: { mode: 'all', selected: [] },
            manual: {
                includeMode: 'include', // 'include' | 'exclude'
                combinator: 'or', // 'or' | 'and'
                items: [], // Array<{ name: string, enabled: boolean }>
            },
            specialCases: [], // Array<{ model: string, variant: string, enabled: boolean }>
        };
    }

    function normalizeFilterState(raw) {
        const def = createDefaultFilterState();
        if (!raw || typeof raw !== 'object') return def;
        return {
            creators: {
                mode: raw.creators?.mode === 'custom' ? 'custom' : 'all',
                selected: Array.isArray(raw.creators?.selected) ? [...raw.creators.selected] : [],
            },
            variants: {
                mode: raw.variants?.mode === 'custom' ? 'custom' : 'all',
                selected: Array.isArray(raw.variants?.selected) ? [...raw.variants.selected] : [],
            },
            manual: {
                includeMode: raw.manual?.includeMode === 'exclude' ? 'exclude' : 'include',
                combinator: raw.manual?.combinator === 'and' ? 'and' : 'or',
                items: Array.isArray(raw.manual?.items)
                    ? raw.manual.items
                          .filter((it) => it && typeof it.name === 'string' && it.name.trim())
                          .map((it) => ({ name: it.name.trim(), enabled: it.enabled !== false }))
                    : [],
            },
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

    function loadFilterState() {
        try {
            const raw = safeGetStorage(STORAGE_KEY_FILTER_STATE);
            if (raw) return normalizeFilterState(JSON.parse(raw));
        } catch {
            // ignore
        }
        if (IS_EXPORTED_SNAPSHOT && cfg.initialFilterState) {
            return normalizeFilterState(cfg.initialFilterState);
        }
        return createDefaultFilterState();
    }

    function saveFilterState() {
        safeSetStorage(STORAGE_KEY_FILTER_STATE, JSON.stringify(filterState));
    }

    function loadPresets() {
        try {
            const raw = safeGetStorage(STORAGE_KEY_FILTER_PRESETS);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') return parsed;
            }
        } catch {
            // ignore
        }
        if (IS_EXPORTED_SNAPSHOT && cfg.initialPresets && typeof cfg.initialPresets === 'object') {
            return JSON.parse(JSON.stringify(cfg.initialPresets));
        }
        return {};
    }

    function savePresets(presets) {
        safeSetStorage(STORAGE_KEY_FILTER_PRESETS, JSON.stringify(presets));
    }

    let filterState = loadFilterState();
    let activePresetName = (() => {
        const stored = safeGetStorage(STORAGE_KEY_ACTIVE_PRESET);
        if (stored !== null) return stored;
        return IS_EXPORTED_SNAPSHOT && cfg.initialActivePreset ? cfg.initialActivePreset : '';
    })();

    function saveActivePresetName(name) {
        activePresetName = name || '';
        if (activePresetName) safeSetStorage(STORAGE_KEY_ACTIVE_PRESET, activePresetName);
        else safeRemoveStorage(STORAGE_KEY_ACTIVE_PRESET);
    }

    function runWithoutObserving(fn) {
        isSyncing = true;
        try {
            return fn();
        } finally {
            if (tableObserver) tableObserver.takeRecords();
            isSyncing = false;
        }
    }

    // -------------------------------------------------------------------------
    // DOM Query Helpers
    // -------------------------------------------------------------------------

    function getTable() {
        return document.querySelector('.overflow-auto table') || document.querySelector('table');
    }

    function isReactHydrated(table) {
        if (!table) return false;
        if (IS_EXPORTED_SNAPSHOT) return true;
        return Object.keys(table).some((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactProps$'));
    }

    function getRealBodyRows(tbody) {
        if (!tbody) return [];
        return Array.from(tbody.querySelectorAll(`tr:not([${SUB_ROW_ATTR}]):not([${SNAP_COLLAPSED_ATTR}="1"])`));
    }

    function getHeaderRows(table) {
        if (!table) return { superRow: null, metricRow: null };
        const thead = table.querySelector('thead');
        if (!thead) return { superRow: null, metricRow: null };
        const trs = thead.querySelectorAll('tr');
        return {
            superRow: trs[0] || null,
            metricRow: trs[1] || null,
        };
    }

    function findSuperThByPrefix(superRow, prefix) {
        if (!superRow) return null;
        const nativeSuperThs = Array.from(superRow.querySelectorAll(`th:not([${CUSTOM_COL_ATTR}])`));
        return nativeSuperThs.find((th) => cleanText(th.textContent).startsWith(prefix)) || null;
    }

    function getIntelSuperTh(superRow) {
        if (!superRow) return null;
        const intelTh = findSuperThByPrefix(superRow, 'Intelligence');
        if (intelTh) return intelTh;
        const nativeSuperThs = Array.from(superRow.querySelectorAll(`th:not([${CUSTOM_COL_ATTR}])`));
        return nativeSuperThs[1] || null;
    }

    function getSuperGroupSpans(superRow) {
        const modelSuperTh = superRow.querySelector(`th:not([${CUSTOM_COL_ATTR}])`);
        if (!modelSuperTh) return null;
        const modelSpan = parseInt(modelSuperTh.getAttribute('colspan') || '1', 10);
        const spansMap = new Map();
        for (const gName of NATIVE_GROUP_ORDER) {
            const sth = findSuperThByPrefix(superRow, gName);
            if (!sth) continue;
            const origSpan = sth.dataset.aaOrigColspan
                ? parseInt(sth.dataset.aaOrigColspan, 10)
                : parseInt(sth.getAttribute('colspan') || '1', 10);
            spansMap.set(gName, { superTh: sth, origSpan });
        }
        return { modelSuperTh, modelSpan, spansMap };
    }

    function alignRowByGroupOrder(rowEl, cellSelector, modelSpan, spansMap, targetOrder, tagCells) {
        const nativeCells = Array.from(rowEl.querySelectorAll(`${cellSelector}:not([${CUSTOM_COL_ATTR}])`));
        if (nativeCells.length <= modelSpan) return;
        const anchorHead = nativeCells[modelSpan - 1];
        if (!anchorHead) return;

        const hasAnyMoved = nativeCells.some((el) => el.hasAttribute(MOVED_GROUP_ATTR));
        const grouped = new Map();
        for (const gName of NATIVE_GROUP_ORDER) grouped.set(gName, []);

        if (!hasAnyMoved) {
            let cursor = modelSpan;
            for (const gName of NATIVE_GROUP_ORDER) {
                const info = spansMap.get(gName);
                if (!info) continue;
                const slice = nativeCells.slice(cursor, cursor + info.origSpan);
                grouped.set(gName, slice);
                cursor += info.origSpan;
            }
        } else {
            for (const cell of nativeCells) {
                const gName = cell.getAttribute(MOVED_GROUP_ATTR);
                if (gName && grouped.has(gName)) {
                    grouped.get(gName).push(cell);
                }
            }
        }

        let refAfter = anchorHead;
        for (const gName of targetOrder) {
            const cells = grouped.get(gName) || [];
            for (const cell of cells) {
                if (tagCells) {
                    if (cell.getAttribute(MOVED_GROUP_ATTR) !== gName) {
                        cell.setAttribute(MOVED_GROUP_ATTR, gName);
                    }
                } else if (cell.hasAttribute(MOVED_GROUP_ATTR)) {
                    cell.removeAttribute(MOVED_GROUP_ATTR);
                }
                if (refAfter.nextElementSibling !== cell) {
                    rowEl.insertBefore(cell, refAfter.nextElementSibling);
                }
                refAfter = cell;
            }
        }
    }

    function moveFrontGroupsAfterModel(table) {
        if (!table) return;
        runWithoutObserving(() => {
            const { superRow, metricRow } = getHeaderRows(table);
            if (!superRow || !metricRow) return;
            const layout = getSuperGroupSpans(superRow);
            if (!layout) return;

            const { modelSuperTh, modelSpan, spansMap } = layout;
            let superAnchor = modelSuperTh;
            for (const gName of groupOrder) {
                const info = spansMap.get(gName);
                if (!info) continue;
                const sth = info.superTh;
                if (sth.getAttribute(MOVED_GROUP_ATTR) !== gName) {
                    sth.setAttribute(MOVED_GROUP_ATTR, gName);
                }
                if (superAnchor.nextElementSibling !== sth) {
                    superRow.insertBefore(sth, superAnchor.nextElementSibling);
                }
                superAnchor = sth;
            }

            alignRowByGroupOrder(metricRow, 'th', modelSpan, spansMap, groupOrder, true);
            const tbody = table.querySelector('tbody');
            if (tbody) {
                Array.from(tbody.querySelectorAll(`tr:not([${SUB_ROW_ATTR}])`)).forEach((tr) => {
                    alignRowByGroupOrder(tr, 'td', modelSpan, spansMap, groupOrder, true);
                });
            }
            attachSuperHeaderDragAndDrop(table);
        });
    }

    function restoreMovedFrontGroups(table) {
        if (!table) return;
        runWithoutObserving(() => {
            const { superRow, metricRow } = getHeaderRows(table);
            if (!superRow || !metricRow) return;
            const layout = getSuperGroupSpans(superRow);
            if (!layout) return;

            const { modelSuperTh, modelSpan, spansMap } = layout;
            let superAnchor = modelSuperTh;
            for (const gName of NATIVE_GROUP_ORDER) {
                const info = spansMap.get(gName);
                if (!info) continue;
                const sth = info.superTh;
                if (sth.hasAttribute(MOVED_GROUP_ATTR)) {
                    sth.removeAttribute(MOVED_GROUP_ATTR);
                }
                if (superAnchor.nextElementSibling !== sth) {
                    superRow.insertBefore(sth, superAnchor.nextElementSibling);
                }
                superAnchor = sth;
            }

            alignRowByGroupOrder(metricRow, 'th', modelSpan, spansMap, NATIVE_GROUP_ORDER, false);
            const tbody = table.querySelector('tbody');
            if (tbody) {
                Array.from(tbody.querySelectorAll(`tr:not([${SUB_ROW_ATTR}])`)).forEach((tr) => {
                    alignRowByGroupOrder(tr, 'td', modelSpan, spansMap, NATIVE_GROUP_ORDER, false);
                });
            }
        });
    }

    let draggedGroupName = null;
    function attachSuperHeaderDragAndDrop(table) {
        const { superRow } = getHeaderRows(table);
        if (!superRow) return;
        for (const gName of NATIVE_GROUP_ORDER) {
            const sth = findSuperThByPrefix(superRow, gName);
            if (!sth) continue;
            sth.setAttribute('draggable', 'true');
            sth.dataset.aaDndGroup = gName;
            if (!sth.title) sth.title = 'Drag kiri/kanan untuk mengubah urutan grup header';
            if (sth.dataset.aaDndAttached) continue;
            sth.dataset.aaDndAttached = '1';

            sth.addEventListener('dragstart', (e) => {
                draggedGroupName = sth.dataset.aaDndGroup || null;
                sth.classList.add('aa-dnd-dragging');
                if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', draggedGroupName || '');
                }
            });
            sth.addEventListener('dragover', (e) => {
                if (!draggedGroupName || draggedGroupName === sth.dataset.aaDndGroup) return;
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                const rect = sth.getBoundingClientRect();
                const isLeft = e.clientX < rect.left + rect.width / 2;
                sth.classList.toggle('aa-dnd-over-left', isLeft);
                sth.classList.toggle('aa-dnd-over-right', !isLeft);
            });
            sth.addEventListener('dragleave', () => {
                sth.classList.remove('aa-dnd-over-left', 'aa-dnd-over-right');
            });
            sth.addEventListener('drop', (e) => {
                e.preventDefault();
                const targetGroup = sth.dataset.aaDndGroup;
                const rect = sth.getBoundingClientRect();
                const insertBefore = e.clientX < rect.left + rect.width / 2;
                sth.classList.remove('aa-dnd-over-left', 'aa-dnd-over-right');
                if (!draggedGroupName || !targetGroup || draggedGroupName === targetGroup) return;

                const nextOrder = groupOrder.filter((g) => g !== draggedGroupName);
                let targetIdx = nextOrder.indexOf(targetGroup);
                if (targetIdx === -1) return;
                if (!insertBefore) targetIdx += 1;
                nextOrder.splice(targetIdx, 0, draggedGroupName);
                groupOrder = normalizeGroupOrder(nextOrder);
                safeSetStorage(STORAGE_KEY_GROUP_ORDER, JSON.stringify(groupOrder));
                draggedGroupName = null;
                fullSync();
            });
            sth.addEventListener('dragend', () => {
                draggedGroupName = null;
                superRow.querySelectorAll('th').forEach((el) => {
                    el.classList.remove('aa-dnd-dragging', 'aa-dnd-over-left', 'aa-dnd-over-right');
                });
            });
        }
    }

    function applyFullWidthState(table) {
        if (document.body) {
            document.body.classList.toggle('aa-helper-fullwidth', fullWidthMode);
        }
        if (!table) return;
        const wrap = table.parentElement;
        if (wrap) wrap.classList.add('aa-helper-scroll-wrap');
        const container = table.closest('.container');
        if (container) container.classList.add('aa-helper-wide-container');
    }

    function attachTableHorizontalScroll(table) {
        if (!table) return;
        applyFullWidthState(table);
        const wrap = table.parentElement;
        if (!wrap || wrap.dataset.aaHscrollAttached) return;
        wrap.dataset.aaHscrollAttached = '1';

        let isDown = false;
        let dragging = false;
        let startX = 0;
        let startScrollLeft = 0;

        wrap.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            if (e.target.closest('button, a, input, select, textarea, [draggable="true"]')) return;
            const sel = window.getSelection();
            if (sel && sel.toString().length > 0) return;
            isDown = true;
            dragging = false;
            startX = e.clientX;
            startScrollLeft = wrap.scrollLeft;
        });

        window.addEventListener('mousemove', (e) => {
            if (!isDown) return;
            const dx = e.clientX - startX;
            if (!dragging && Math.abs(dx) > 5) {
                dragging = true;
                wrap.classList.add('aa-helper-dragging');
            }
            if (dragging) {
                wrap.scrollLeft = startScrollLeft - dx;
            }
        });

        window.addEventListener('mouseup', () => {
            if (!isDown) return;
            isDown = false;
            dragging = false;
            wrap.classList.remove('aa-helper-dragging');
        });

        wrap.addEventListener(
            'wheel',
            (e) => {
                if (e.shiftKey && Math.abs(e.deltaY) > 0) {
                    e.preventDefault();
                    wrap.scrollLeft += e.deltaY;
                }
            },
            { passive: false }
        );
    }

    function ensureHelperStyles() {
        if (document.getElementById('aa-helper-dynamic-styles')) return;
        const style = document.createElement('style');
        style.id = 'aa-helper-dynamic-styles';
        style.textContent = `
            body.aa-helper-cai-on table thead tr:nth-child(1) th:first-child,
            body.aa-helper-cai-on table thead tr:nth-child(2) th:first-child,
            body.aa-helper-cai-on table tbody tr td:first-child {
                min-width: 235px !important;
            }
            body.aa-helper-cai-on table tbody tr td:first-child div.border-l-4:not(.border-transparent) {
                text-wrap: normal !important;
                white-space: nowrap;
            }
            body.aa-helper-cai-on table tbody tr td:first-child button[aria-expanded] {
                white-space: nowrap;
            }
            body.aa-helper-cai-on table tbody tr td:first-child span.text-neutral-500::before {
                content: "\\A";
                white-space: pre;
            }
            body.aa-helper-cai-on table tbody tr td:first-child span.text-neutral-500 {
                font-size: 11px;
                line-height: 1.25;
            }
            table thead tr:nth-child(1) th:first-child,
            table thead tr:nth-child(2) th:first-child,
            table tbody tr td:first-child {
                position: sticky;
                left: 0;
            }
            table tbody tr td:first-child {
                z-index: 10;
                background-color: hsl(var(--background, 0 0% 100%));
            }
            .aa-helper-scroll-wrap {
                overflow-x: auto !important;
                scrollbar-width: thin;
                cursor: grab;
            }
            .aa-helper-scroll-wrap.aa-helper-dragging {
                cursor: grabbing !important;
                user-select: none !important;
            }
            body.aa-helper-fullwidth .aa-helper-wide-container {
                max-width: 100% !important;
                width: 100% !important;
                padding-left: 16px !important;
                padding-right: 16px !important;
            }
            table thead tr:nth-child(1) th[draggable="true"] {
                cursor: grab;
            }
            table thead tr:nth-child(1) th.aa-dnd-dragging {
                opacity: 0.45;
            }
            table thead tr:nth-child(1) th.aa-dnd-over-left {
                box-shadow: inset 3px 0 0 0 #2563eb;
            }
            table thead tr:nth-child(1) th.aa-dnd-over-right {
                box-shadow: inset -3px 0 0 0 #2563eb;
            }
        `;
        document.head.appendChild(style);
    }

    function getNativeMetricHeaders(table) {
        const { metricRow } = getHeaderRows(table);
        if (!metricRow) return [];
        return Array.from(metricRow.querySelectorAll(`th:not([${CUSTOM_COL_ATTR}])`));
    }

    function isChildRow(tr) {
        const firstTd = tr.querySelector('td:first-child');
        if (!firstTd) return false;
        return Boolean(firstTd.querySelector('div.border-transparent'));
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

        const tokens = variantLabel
            .split(',')
            .map((t) => cleanText(t))
            .filter(Boolean);

        const matched = [];
        for (const token of tokens) {
            const lower = token.toLowerCase();
            if (CANONICAL_VARIANT_MAP.has(lower)) {
                const cat = CANONICAL_VARIANT_MAP.get(lower);
                if (!matched.includes(cat)) matched.push(cat);
            }
        }

        if (matched.length > 0) return matched;

        // Dynamic fallback for any future or custom variant names (excluding "Default Fallback" boilerplate)
        const nonFallback = tokens.find((t) => !/fallback$/i.test(t));
        const label = nonFallback || tokens[0] || 'Other';
        return [label];
    }

    function getRowModelAndVariant(tr, currentParentName = '') {
        const firstTd = tr.querySelector('td:first-child');
        if (!firstTd) return { modelName: '', variantName: '', isChild: false };

        if (isChildRow(tr)) {
            const div = firstTd.querySelector('div');
            const variantName = cleanText(div ? div.textContent : firstTd.textContent);
            return { modelName: currentParentName, variantName, isChild: true };
        }

        const btn = getExpandButton(tr);
        if (btn) {
            const variantSpan = btn.querySelector('span.text-neutral-500');
            const variantName = variantSpan ? cleanText(variantSpan.textContent) : '__default__';
            const clone = btn.cloneNode(true);
            clone.querySelectorAll('svg, img, span.text-neutral-500').forEach((el) => el.remove());
            const modelName = cleanText(clone.textContent);
            return { modelName, variantName, isChild: false };
        }

        const div = firstTd.querySelector('div.border-l-4') || firstTd;
        const variantSpan = div.querySelector('span.text-neutral-500');
        const variantName = variantSpan ? cleanText(variantSpan.textContent) : '__standalone__';
        const clone = div.cloneNode(true);
        clone.querySelectorAll('svg, img, span.text-neutral-500').forEach((el) => el.remove());
        const modelName = cleanText(clone.textContent);
        return { modelName, variantName, isChild: false };
    }

    function cleanText(str) {
        return (str || '').replace(/\s+/g, ' ').trim();
    }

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

    function computeCodingAgentIndex(fc, tb) {
        if (fc === null || tb === null) return null;
        return 0.6 * fc + 0.4 * tb;
    }

    function computeCaiPerCost(fc, tb, cost) {
        const cai = computeCodingAgentIndex(fc, tb);
        if (cai === null || cost === null || !Number.isFinite(cost) || cost <= 0) return null;
        return cai / cost;
    }

    function parseMinutesValue(text) {
        if (!text) return null;
        const cleaned = cleanText(text).replace(/\u2212/g, '-').replace(/,/g, '').replace(/\s*min(?:utes?)?$/i, '');
        if (!cleaned || cleaned === '--' || cleaned === 'N/A' || cleaned === '-') return null;
        const val = parseFloat(cleaned);
        return Number.isFinite(val) ? val : null;
    }

    function computeCostPerTime(cost, time) {
        if (cost === null || time === null || !Number.isFinite(cost) || !Number.isFinite(time) || time <= 0) return null;
        return cost / time;
    }

    function formatIndexScore(score) {
        if (score === null || !Number.isFinite(score)) return '--';
        return score.toFixed(1);
    }

    function formatRatioScore(score) {
        if (score === null || !Number.isFinite(score)) return '--';
        return `${score.toFixed(1)} / $`;
    }

    function formatCostPerTimeScore(score) {
        if (score === null || !Number.isFinite(score)) return '--';
        return `$${score.toFixed(1)} / min`;
    }

    function formatPercentScore(val) {
        if (val === null || !Number.isFinite(val)) return '--';
        return `${val.toFixed(1)}%`;
    }

    function parseNumberValue(text) {
        if (!text) return null;
        const cleaned = cleanText(text).replace(/\u2212/g, '-').replace(/,/g, '');
        if (!cleaned || cleaned === '--' || cleaned === 'N/A' || cleaned === '-') return null;
        const val = parseFloat(cleaned);
        return Number.isFinite(val) ? val : null;
    }

    function computeAvgTokMin(avgTokS) {
        if (avgTokS === null || !Number.isFinite(avgTokS)) return null;
        return avgTokS * 60;
    }

    function computeTotalTokOut(timeMin, avgTokS) {
        if (timeMin === null || avgTokS === null || !Number.isFinite(timeMin) || !Number.isFinite(avgTokS)) return null;
        return timeMin * avgTokS * 60;
    }

    function formatTokPerSec(val) {
        if (val === null || !Number.isFinite(val)) return '--';
        return Number.isInteger(val) ? String(val) : val.toFixed(1);
    }

    function formatWholeNumber(val) {
        if (val === null || !Number.isFinite(val)) return '--';
        return Math.round(val).toLocaleString('en-US');
    }

    // -------------------------------------------------------------------------
    // Score Extraction & Caching (Works in both Collapsed & Expanded Columns)
    // -------------------------------------------------------------------------

    function findMetricIndicesInDom(table) {
        const headers = getNativeMetricHeaders(table);
        let fcIdx = -1;
        let tbIdx = -1;
        let costCurIdx = -1;
        let timeCurIdx = -1;
        let avgTokSIdx = -1;
        headers.forEach((th, idx) => {
            const txt = cleanText(th.textContent);
            const origAttr = th.getAttribute(ORIG_NATIVE_IDX_ATTR);
            const nativeIdx = origAttr !== null ? parseInt(origAttr, 10) : idx;
            if (txt.startsWith('FrontierCode-AA 2.0')) fcIdx = nativeIdx;
            else if (txt.startsWith('Terminal-Bench 4.0')) tbIdx = nativeIdx;
            else if (txt.startsWith('Cost per Task')) costCurIdx = idx;
            else if (txt.startsWith('Time per Task')) timeCurIdx = idx;
            else if (txt.startsWith('Average') && txt.toLowerCase().includes('tok/s')) avgTokSIdx = idx;
        });
        return { fcIdx, tbIdx, costCurIdx, timeCurIdx, avgTokSIdx };
    }

    function harvestScoresFromVisibleDom(table) {
        const { fcIdx, tbIdx, costCurIdx, timeCurIdx, avgTokSIdx } = findMetricIndicesInDom(table);
        const tbody = table.querySelector('tbody');
        if (!tbody) return false;

        if (fcIdx === -1 || tbIdx === -1) {
            // Even when Intelligence is collapsed, keep Cost/Time/Average tok/s fresh
            if (costCurIdx !== -1 || timeCurIdx !== -1 || avgTokSIdx !== -1) {
                let currentParentName = '';
                for (const tr of getRealBodyRows(tbody)) {
                    const info = getRowModelAndVariant(tr, currentParentName);
                    if (!info.isChild) {
                        currentParentName = info.modelName;
                        if (isExpandedParentRow(tr)) continue;
                    }
                    const key = `${info.modelName}|||${info.variantName}`;
                    const prev = scoreCache.get(key);
                    const allNativeTds = Array.from(tr.querySelectorAll(`td:not([${CUSTOM_COL_ATTR}])`));
                    const costVal =
                        costCurIdx !== -1 && allNativeTds[costCurIdx]
                            ? parseCurrencyValue(allNativeTds[costCurIdx].textContent)
                            : prev
                              ? prev.cost
                              : null;
                    const timeVal =
                        timeCurIdx !== -1 && allNativeTds[timeCurIdx]
                            ? parseMinutesValue(allNativeTds[timeCurIdx].textContent)
                            : prev
                              ? prev.time
                              : null;
                    const avgVal =
                        avgTokSIdx !== -1 && allNativeTds[avgTokSIdx]
                            ? parseNumberValue(allNativeTds[avgTokSIdx].textContent)
                            : prev
                              ? prev.avgTokS
                              : undefined;
                    scoreCache.set(key, {
                        fc: prev ? prev.fc : null,
                        tb: prev ? prev.tb : null,
                        hasIntel: prev ? Boolean(prev.hasIntel) : false,
                        cost: costVal,
                        time: timeVal,
                        avgTokS: avgVal,
                    });
                }
            }
            return false;
        }

        let currentParentName = '';
        const rows = getRealBodyRows(tbody);
        for (const tr of rows) {
            const info = getRowModelAndVariant(tr, currentParentName);
            if (!info.isChild) {
                currentParentName = info.modelName;
                if (isExpandedParentRow(tr)) continue; // expanded parent row has empty metric cells
            }

            const movedFcTd = tr.querySelector(`td[${MOVED_COL_ATTR}="${CUSTOM_COL_FC}"]`);
            const movedTbTd = tr.querySelector(`td[${MOVED_COL_ATTR}="${CUSTOM_COL_TB}"]`);
            const allNativeTds = Array.from(tr.querySelectorAll(`td:not([${CUSTOM_COL_ATTR}])`));

            let fcText = '';
            let tbText = '';
            if (movedFcTd && movedTbTd) {
                fcText = movedFcTd.textContent;
                tbText = movedTbTd.textContent;
            } else {
                const unmovedNativeTds = Array.from(
                    tr.querySelectorAll(`td:not([${CUSTOM_COL_ATTR}]):not([${MOVED_COL_ATTR}])`)
                );
                // If this row hasn't had FC/TB moved yet, unmovedNativeTds matches original React indices
                const sourceTds = movedFcTd || movedTbTd ? unmovedNativeTds : allNativeTds;
                fcText = sourceTds[fcIdx] ? sourceTds[fcIdx].textContent : '';
                tbText = sourceTds[tbIdx] ? sourceTds[tbIdx].textContent : '';
            }

            const costText = costCurIdx !== -1 && allNativeTds[costCurIdx] ? allNativeTds[costCurIdx].textContent : '';
            const timeText = timeCurIdx !== -1 && allNativeTds[timeCurIdx] ? allNativeTds[timeCurIdx].textContent : '';
            const avgText = avgTokSIdx !== -1 && allNativeTds[avgTokSIdx] ? allNativeTds[avgTokSIdx].textContent : '';
            const key = `${info.modelName}|||${info.variantName}`;
            const prev = scoreCache.get(key);
            const costVal = costCurIdx !== -1 ? parseCurrencyValue(costText) : prev ? prev.cost : null;
            const timeVal = timeCurIdx !== -1 ? parseMinutesValue(timeText) : prev ? prev.time : null;
            const avgVal = avgTokSIdx !== -1 ? parseNumberValue(avgText) : prev ? prev.avgTokS : undefined;
            scoreCache.set(key, {
                fc: parsePercentValue(fcText),
                tb: parsePercentValue(tbText),
                hasIntel: true,
                cost: costVal,
                time: timeVal,
                avgTokS: avgVal,
            });
        }
        return true;
    }

    function hasMissingCacheForVisibleRows(table) {
        const tbody = table.querySelector('tbody');
        if (!tbody) return false;
        let currentParentName = '';
        for (const tr of getRealBodyRows(tbody)) {
            const info = getRowModelAndVariant(tr, currentParentName);
            if (!info.isChild) {
                currentParentName = info.modelName;
                if (isExpandedParentRow(tr)) continue;
            }
            const key = `${info.modelName}|||${info.variantName}`;
            const entry = scoreCache.get(key);
            if (!entry || !entry.hasIntel) return true;
        }
        return false;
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

    // -------------------------------------------------------------------------
    // SWE-Atlas-QnA-AA Fetcher (from /agents/coding-agents, max score per model)
    // -------------------------------------------------------------------------

    function extractNextRscText(htmlText) {
        const marker = 'self.__next_f.push(';
        const chunks = [];
        let pos = 0;
        while (pos < htmlText.length) {
            const start = htmlText.indexOf(marker, pos);
            if (start === -1) break;
            const arrStart = start + marker.length;
            let inStr = false;
            let escaped = false;
            let depth = 0;
            let end = -1;
            for (let i = arrStart; i < htmlText.length; i++) {
                const ch = htmlText[i];
                if (inStr) {
                    if (escaped) {
                        escaped = false;
                    } else if (ch === '\\') {
                        escaped = true;
                    } else if (ch === '"') {
                        inStr = false;
                    }
                } else {
                    if (ch === '"') {
                        inStr = true;
                    } else if (ch === '[') {
                        depth++;
                    } else if (ch === ']') {
                        depth--;
                        if (depth === 0) {
                            end = i + 1;
                            break;
                        }
                    }
                }
            }
            if (end === -1) break;
            try {
                const parsed = JSON.parse(htmlText.slice(arrStart, end));
                if (Array.isArray(parsed) && parsed[0] === 1 && typeof parsed[1] === 'string') {
                    chunks.push(parsed[1]);
                }
            } catch {
                // ignore malformed chunk
            }
            pos = end;
        }
        return chunks.join('');
    }

    function extractJsonArraysByKey(text, keyName) {
        const token = `"${keyName}":[`;
        const results = [];
        let searchPos = 0;
        while (searchPos < text.length) {
            const idx = text.indexOf(token, searchPos);
            if (idx === -1) break;
            const arrStart = idx + token.length - 1;
            let inStr = false;
            let escaped = false;
            let depth = 0;
            let endIdx = -1;
            for (let i = arrStart; i < text.length; i++) {
                const ch = text[i];
                if (inStr) {
                    if (escaped) {
                        escaped = false;
                    } else if (ch === '\\') {
                        escaped = true;
                    } else if (ch === '"') {
                        inStr = false;
                    }
                } else {
                    if (ch === '"') {
                        inStr = true;
                    } else if (ch === '[') {
                        depth++;
                    } else if (ch === ']') {
                        depth--;
                        if (depth === 0) {
                            endIdx = i + 1;
                            break;
                        }
                    }
                }
            }
            if (endIdx === -1) break;
            try {
                const arr = JSON.parse(text.slice(arrStart, endIdx));
                if (Array.isArray(arr)) results.push(arr);
            } catch {
                // ignore
            }
            searchPos = endIdx;
        }
        return results;
    }

    function addSweAtlasEntry(key, agent, score) {
        if (!key) return;
        const lower = key.toLowerCase();
        let rec = sweAtlasScoreMap.get(key);
        if (!rec) {
            rec = { score, bestAgents: [agent], entries: [{ agent, score }] };
            sweAtlasScoreMap.set(key, rec);
            sweAtlasLowerMap.set(lower, rec);
        } else {
            rec.entries.push({ agent, score });
            if (score > rec.score + 1e-9) {
                rec.score = score;
                rec.bestAgents = [agent];
            } else if (Math.abs(score - rec.score) <= 1e-9 && !rec.bestAgents.includes(agent)) {
                rec.bestAgents.push(agent);
            }
        }
    }

    async function ensureSweAtlasScores() {
        if (sweAtlasLoaded || IS_EXPORTED_SNAPSHOT) return;
        if (sweAtlasPromise) return sweAtlasPromise;

        sweAtlasPromise = (async () => {
            try {
                const resp = await fetch('/agents/coding-agents', { credentials: 'same-origin' });
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const htmlText = await resp.text();
                const rscText = extractNextRscText(htmlText);

                const rowArrays = extractJsonArraysByKey(rscText, 'rows');
                const rows =
                    rowArrays.find((arr) => arr.some((x) => x && typeof x === 'object' && Array.isArray(x.evals))) ||
                    [];
                const benchArrays = extractJsonArraysByKey(rscText, 'benchmarkRows');
                const benchmarkRows =
                    benchArrays.find((arr) =>
                        arr.some(
                            (x) =>
                                (typeof x === 'string' && x.includes(':rows:')) ||
                                (x && typeof x === 'object' && Array.isArray(x.evals))
                        )
                    ) || [];

                const sourceRows = benchmarkRows.length > 0 ? benchmarkRows : rows;
                const resolved = sourceRows
                    .map((item) => {
                        if (typeof item === 'string') {
                            const m = item.match(/:rows:(\d+)$/);
                            if (m) return rows[parseInt(m[1], 10)] || null;
                            return null;
                        }
                        return item && typeof item === 'object' ? item : null;
                    })
                    .filter(Boolean);

                for (const r of resolved) {
                    const evalItem = Array.isArray(r.evals)
                        ? r.evals.find((e) => e && e.datasetIndexName === 'swe-atlas-qna')
                        : null;
                    const reward = evalItem && evalItem.mean ? evalItem.mean.reward : null;
                    if (typeof reward !== 'number' || !Number.isFinite(reward)) continue;

                    const score = reward * 100;
                    const agent = cleanText(r.agentName || (r.display && r.display.agent) || 'Unknown');
                    const candidates = new Set();
                    const dispModel = cleanText(r.display && r.display.model);
                    const modelName = cleanText(r.model && r.model.name);
                    if (dispModel) candidates.add(dispModel);
                    if (modelName) candidates.add(modelName);
                    for (const c of candidates) {
                        addSweAtlasEntry(c, agent, score);
                    }
                }

                for (const rec of sweAtlasScoreMap.values()) {
                    rec.entries.sort((a, b) => b.score - a.score);
                }
                sweAtlasLoaded = true;
            } catch (err) {
                console.warn('[AA Helper] Failed to fetch SWE-Atlas-QnA-AA from /agents/coding-agents:', err);
            } finally {
                sweAtlasPromise = null;
            }
        })();

        return sweAtlasPromise;
    }

    function lookupSweAtlasEntry(modelName, variantName) {
        if (!modelName) return null;
        const cleanModel = cleanText(modelName);
        const cleanVar = cleanText(variantName);
        const candidates = [];
        if (cleanVar && cleanVar !== '__standalone__' && cleanVar !== '__default__') {
            candidates.push(`${cleanModel} (${cleanVar})`);
            const stripped = cleanText(cleanVar.replace(/,\s*Default Fallback$/i, ''));
            if (stripped && stripped !== cleanVar) {
                candidates.push(`${cleanModel} (${stripped})`);
            }
        }
        candidates.push(cleanModel);

        for (const c of candidates) {
            if (sweAtlasScoreMap.has(c)) return sweAtlasScoreMap.get(c);
        }
        for (const c of candidates) {
            const hit = sweAtlasLowerMap.get(c.toLowerCase());
            if (hit) return hit;
        }
        return null;
    }

    function formatSweAtlasTooltip(entry) {
        if (!entry || typeof entry.score !== 'number' || !Number.isFinite(entry.score)) return '';
        const bestStr = (entry.bestAgents || []).join(', ');
        const entries = Array.isArray(entry.entries) ? entry.entries : [];
        if (entries.length <= 1) {
            return `Agent: ${bestStr} (${formatPercentScore(entry.score)})`;
        }
        const topList = entries
            .slice(0, 5)
            .map((e) => `${e.agent}: ${formatPercentScore(e.score)}`)
            .join(' | ');
        const extra = entries.length > 5 ? ` (+${entries.length - 5} more)` : '';
        return `Max: ${formatPercentScore(entry.score)} (${bestStr}) — ${entries.length} agents: ${topList}${extra}`;
    }

    function serializeSweAtlasScores() {
        const out = {};
        for (const [k, v] of sweAtlasScoreMap.entries()) {
            out[k] = {
                score: v.score,
                bestAgents: Array.isArray(v.bestAgents) ? v.bestAgents : [],
                entries: Array.isArray(v.entries) ? v.entries : [],
            };
        }
        return out;
    }

    // -------------------------------------------------------------------------
    // Direct React Fiber Extraction (Instant, Zero-Freeze on ?status=all)
    // -------------------------------------------------------------------------

    function getReactTableInstance(table) {
        if (!table || IS_EXPORTED_SNAPSHOT) return null;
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
        ['Terminal-Bench 4.0', 'terminalbench-4-0'],
        ['Context Window', 'contextWindowTokens'],
        ['License', 'isOpenWeights'],
        ['Further Analysis', 'actions'],
    ];

    function inferColIdFromHeaderName(headerName, fallbackCol) {
        if (headerName) {
            for (const [prefix, colId] of HEADER_PREFIX_TO_COL_ID) {
                if (headerName.startsWith(prefix)) return colId;
            }
        }
        return fallbackCol ? fallbackCol.id : null;
    }

    function formatUsdValue(val) {
        if (val === null || val === undefined || !Number.isFinite(val)) return '--';
        if (Math.abs(val) >= 0.1) {
            return '$' + val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        return '$' + val.toFixed(4).replace(/\.?0+$/, '');
    }

    function formatReactCellHtml(colId, val) {
        if (val === null || val === undefined || (typeof val === 'number' && !Number.isFinite(val))) {
            return '<div class="text-center">--</div>';
        }
        let text = '--';
        if (colId === 'intelligenceIndex' || colId === 'omniscience' || colId === 'aa-briefcase' || colId === 'gdpval-aa-normalized' || colId === 'aa-3d' || colId === 'code2video-aa') {
            text = typeof val === 'number' ? String(Math.round(val)) : String(val);
        } else if (
            colId === 'intelligenceIndexCostPerTask' ||
            colId === 'price1mInputTokens' ||
            colId === 'price1mOutputTokens' ||
            colId === 'cacheHitPrice' ||
            colId === 'cacheWritePrice'
        ) {
            text = typeof val === 'number' ? formatUsdValue(val) : String(val);
        } else if (colId === 'timePerTask') {
            text = typeof val === 'number' ? val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : String(val);
        } else if (colId === 'timeToFirstAnswerToken' || colId === 'timeToFirstToken') {
            text = typeof val === 'number' ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(val);
        } else if (colId === 'outputSpeed') {
            text = typeof val === 'number' ? Math.round(val).toLocaleString('en-US') : String(val);
        } else if (colId === 'omniscience-accuracy' || colId === 'omniscience-non-hallucination') {
            text = typeof val === 'number' ? `${(val * 100).toFixed(2)}%` : String(val);
        } else if (colId === 'isOpenWeights') {
            text = val ? 'Open' : 'Proprietary';
        } else if (typeof val === 'number') {
            text = `${(val * 100).toFixed(1)}%`;
        } else {
            text = String(val);
        }
        return `<div class="text-center">${escapeHtml(text)}</div>`;
    }

    const SAME_FOR_GROUP_COLS = new Set(['release', 'contextWindowTokens', 'isOpenWeights', 'actions']);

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
            const colSig = nativeColNames.length;
            const visibleCols = typeof reactTable.getVisibleLeafColumns === 'function' ? reactTable.getVisibleLeafColumns() : [];

            // Map each DOM native header (even if moved by moveFrontGroupsAfterModel) to its React column ID
            const colMetaForHeaders = nativeHeaders.map((th, idx) => {
                const colId =
                    findColIdFromThFiber(th) ||
                    inferColIdFromHeaderName(nativeColNames[idx], th.hasAttribute(MOVED_GROUP_ATTR) ? null : visibleCols[idx]);
                return { colName: nativeColNames[idx], colId };
            });

            // 1. Populate scoreCache for every single model + variant in O(N) without expanding UI columns
            for (const row of flatRows) {
                const orig = row.original;
                if (!orig) continue;
                const modelName = cleanText((orig.release && orig.release.name) || orig.shortName || orig.name || '');
                if (!modelName) continue;

                const scores = orig.scores || {};
                const fcRaw = scores['frontiercode-2-0'];
                const tbRaw = scores['terminalbench-4-0'];
                const fc = typeof fcRaw === 'number' && Number.isFinite(fcRaw) ? fcRaw * 100 : null;
                const tb = typeof tbRaw === 'number' && Number.isFinite(tbRaw) ? tbRaw * 100 : null;
                const cost = typeof orig.intelligenceIndexCostPerTask === 'number' && Number.isFinite(orig.intelligenceIndexCostPerTask)
                    ? orig.intelligenceIndexCostPerTask
                    : null;
                const time = typeof orig.intelligenceIndexTimePerTask === 'number' && Number.isFinite(orig.intelligenceIndexTimePerTask)
                    ? orig.intelligenceIndexTimePerTask
                    : null;

                const suffix = orig.suffix ? cleanText(orig.suffix) : '';
                if (suffix) {
                    const key = `${modelName}|||${suffix}`;
                    const prev = scoreCache.get(key);
                    scoreCache.set(key, {
                        fc,
                        tb,
                        hasIntel: true,
                        cost,
                        time,
                        avgTokS: prev ? prev.avgTokS : undefined,
                    });
                } else {
                    const standaloneKey = `${modelName}|||__standalone__`;
                    const prevStandalone = scoreCache.get(standaloneKey);
                    const standaloneEntry = {
                        fc,
                        tb,
                        hasIntel: true,
                        cost,
                        time,
                        avgTokS: prevStandalone ? prevStandalone.avgTokS : undefined,
                    };
                    scoreCache.set(standaloneKey, standaloneEntry);
                    scoreCache.set(`${modelName}|||${modelName}`, standaloneEntry);
                }
                if (orig.modelCreatorName) reactCreatorByModel.set(modelName, cleanText(orig.modelCreatorName));
                discoveredModels.add(modelName);
            }

            // 2. Populate variantSnapshotCache & discoveredVariants for all grouped rows
            for (const gRow of groupedRows) {
                const subRows = Array.isArray(gRow.subRows) ? gRow.subRows : [];
                const repOrig = gRow.original || (subRows[0] && subRows[0].original);
                if (!repOrig) continue;
                const modelName = cleanText((repOrig.release && repOrig.release.name) || repOrig.shortName || repOrig.name || '');
                if (!modelName) continue;

                if (subRows.length <= 1) {
                    const orig = (subRows[0] && subRows[0].original) || repOrig;
                    const suffix = orig.suffix ? cleanText(orig.suffix) : '';
                    if (suffix) {
                        getVariantCategories(suffix, false).forEach((c) => discoveredVariants.add(c));
                    } else {
                        discoveredVariants.add('No Variant (Standalone)');
                    }
                    continue;
                }

                // Multi-variant parent release: pick representative default score fallback too
                const leafScores = subRows.map((sr) => {
                    const o = sr.original || {};
                    const vName = cleanText(o.suffix || modelName);
                    return { vName, idx: typeof o.intelligenceIndex === 'number' ? o.intelligenceIndex : -Infinity };
                });
                leafScores.sort((a, b) => b.idx - a.idx);
                if (leafScores[0]) {
                    const defEntry = scoreCache.get(`${modelName}|||${leafScores[0].vName}`);
                    if (defEntry && !scoreCache.has(`${modelName}|||__default__`)) {
                        scoreCache.set(`${modelName}|||__default__`, defEntry);
                    }
                }

                if (!populateSnapshots) continue;
                const existingSnap = variantSnapshotCache.get(modelName);
                if (existingSnap && existingSnap.colSig === colSig && existingSnap.fromDom) continue;

                const variants = [];
                for (const sr of subRows) {
                    const orig = sr.original || {};
                    const variantName = cleanText(orig.suffix || (orig.release && orig.release.name) || modelName);
                    const cats = getVariantCategories(variantName, false);
                    cats.forEach((c) => discoveredVariants.add(c));

                    const byColName = new Map();
                    for (let i = 1; i < colMetaForHeaders.length; i++) {
                        const meta = colMetaForHeaders[i];
                        if (!meta || !meta.colId || SAME_FOR_GROUP_COLS.has(meta.colId)) continue;
                        const val = typeof sr.getValue === 'function' ? sr.getValue(meta.colId) : undefined;
                        byColName.set(meta.colName, formatReactCellHtml(meta.colId, val));
                    }

                    variants.push({ variantName, cats, byColName });
                }

                variantSnapshotCache.set(modelName, { colSig, variants, fromDom: false });
            }
            return true;
        } catch (err) {
            console.warn('[AA Helper] harvestFromReactTable failed, falling back to DOM:', err);
            return false;
        }
    }

    async function ensureScoresCached(table) {
        if (IS_EXPORTED_SNAPSHOT && snapshotInitialized) return;
        if (harvestFromReactTable(table, { populateSnapshots: false }) && !hasMissingCacheForVisibleRows(table)) return;
        if (harvestScoresFromVisibleDom(table)) return;
        if (!hasMissingCacheForVisibleRows(table)) return;

        // Fallback if React Fiber wasn't available: briefly toggle Intelligence super-header
        const { superRow } = getHeaderRows(table);
        if (!superRow) return;
        const intelSuperTh = getIntelSuperTh(superRow);
        const intelBtn = intelSuperTh && intelSuperTh.querySelector('button');
        if (!intelBtn) return;

        isSyncing = true;
        try {
            restoreMovedFrontGroups(table);
            intelBtn.click();
            const expandedOk = await waitForCondition(() => {
                const { fcIdx, tbIdx } = findMetricIndicesInDom(table);
                return fcIdx !== -1 && tbIdx !== -1;
            }, 15000, 50);

            if (expandedOk) {
                await waitFrames(1);
                harvestScoresFromVisibleDom(table);
                intelBtn.click();
                await waitForCondition(() => {
                    const { fcIdx } = findMetricIndicesInDom(table);
                    return fcIdx === -1;
                }, 15000, 50);
                await waitFrames(1);
            }
        } finally {
            if (tableObserver) tableObserver.takeRecords();
            isSyncing = false;
        }
    }

    function waitFrames(count = 1) {
        return new Promise((resolve) => {
            const step = (n) => {
                if (n <= 0) return resolve();
                requestAnimationFrame(() => step(n - 1));
            };
            step(count);
        });
    }

    // -------------------------------------------------------------------------
    // Coding Agent Index Column Injection & Sorting
    // -------------------------------------------------------------------------

    function restoreMovedCellsInRow(tr, cellSelector) {
        const movedEls = Array.from(tr.querySelectorAll(`[${MOVED_COL_ATTR}]`));
        if (movedEls.length === 0) return;

        // Sort descending or ascending by original native index and re-insert
        movedEls.sort((a, b) => {
            const ai = parseInt(a.getAttribute(ORIG_NATIVE_IDX_ATTR) || '0', 10);
            const bi = parseInt(b.getAttribute(ORIG_NATIVE_IDX_ATTR) || '0', 10);
            return ai - bi;
        });

        for (const el of movedEls) {
            const origIdx = parseInt(el.getAttribute(ORIG_NATIVE_IDX_ATTR) || '-1', 10);
            el.removeAttribute(MOVED_COL_ATTR);
            el.removeAttribute(ORIG_NATIVE_IDX_ATTR);
            if (origIdx < 0) continue;

            const unmoved = Array.from(tr.querySelectorAll(`${cellSelector}:not([${CUSTOM_COL_ATTR}]):not([${MOVED_COL_ATTR}])`));
            const ref = unmoved[origIdx] || null;
            tr.insertBefore(el, ref);
        }
    }

    function removeCustomColsByTypes(table, colTypes) {
        if (!table) return;
        const selector = colTypes.map((t) => `[${CUSTOM_COL_ATTR}="${t}"]`).join(', ');
        if (selector) table.querySelectorAll(selector).forEach((el) => el.remove());
    }

    function removeCodingAgentColumn(table) {
        if (document.body) document.body.classList.remove('aa-helper-cai-on');
        if (!table) return;
        runWithoutObserving(() => {
            const { superRow, metricRow } = getHeaderRows(table);
            if (superRow) {
                const intelTh = getIntelSuperTh(superRow);
                if (intelTh && intelTh.dataset.aaOrigColspan) {
                    intelTh.setAttribute('colspan', intelTh.dataset.aaOrigColspan);
                    delete intelTh.dataset.aaOrigColspan;
                    delete intelTh.dataset.aaAddedCols;
                }
            }
            removeCustomColsByTypes(table, [
                CUSTOM_COL_VALUE,
                CUSTOM_COL_CAI_COST,
                CUSTOM_COL_COST_TIME,
                CUSTOM_COL_FC,
                CUSTOM_COL_TB,
                CUSTOM_COL_SWE_ATLAS,
            ]);

            if (metricRow) {
                restoreMovedCellsInRow(metricRow, 'th');
                delete metricRow.dataset.aaFcDelta;
                delete metricRow.dataset.aaTbDelta;
            }
            const tbody = table.querySelector('tbody');
            if (tbody) {
                Array.from(tbody.querySelectorAll(`tr:not([${SUB_ROW_ATTR}])`)).forEach((tr) => {
                    restoreMovedCellsInRow(tr, 'td');
                    tr.querySelectorAll(`[${INTEL_ANCHOR_ATTR}]`).forEach((td) => td.removeAttribute(INTEL_ANCHOR_ATTR));
                });
            }
        });
    }

    function removeAllCustomColumns(table) {
        removeCodingAgentColumn(table);
        if (!table) return;
        runWithoutObserving(() => {
            const { superRow } = getHeaderRows(table);
            if (superRow) {
                const speedTh = findSuperThByPrefix(superRow, 'Speed');
                if (speedTh && speedTh.dataset.aaOrigColspan) {
                    speedTh.setAttribute('colspan', speedTh.dataset.aaOrigColspan);
                    delete speedTh.dataset.aaOrigColspan;
                    delete speedTh.dataset.aaAddedCols;
                }
            }
            table.querySelectorAll(`[${CUSTOM_COL_ATTR}]`).forEach((el) => el.remove());
        });
    }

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
        const colKey = th.getAttribute(CUSTOM_COL_ATTR);
        const dirForThisCol = customSortCol === colKey ? customSortDir : null;
        const sortKey = String(dirForThisCol);
        if (th.dataset.aaSortDir === sortKey) return;
        th.dataset.aaSortDir = sortKey;

        const btn = th.querySelector('button');
        if (!btn) return;
        const oldSvg = btn.querySelector('svg');
        if (oldSvg) {
            const tpl = document.createElement('template');
            tpl.innerHTML = createSortIconSvg(dirForThisCol);
            oldSvg.replaceWith(tpl.content.firstElementChild);
        }
    }

    function updateAllCustomSortButtons(table) {
        const { metricRow } = getHeaderRows(table);
        if (!metricRow) return;
        metricRow.querySelectorAll(`th[${CUSTOM_COL_ATTR}]`).forEach((th) => updateHeaderSortButton(th));
    }

    function createSortableCustomTh(table, colAttrVal, label, title, minWidth = '135px', subLabel = '') {
        const th = document.createElement('th');
        th.setAttribute(CUSTOM_COL_ATTR, colAttrVal);
        const dirForThisCol = customSortCol === colAttrVal ? customSortDir : null;
        th.dataset.aaSortDir = String(dirForThisCol);
        th.className = 'text-left align-middle font-medium [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] text-black h-9 p-0 bg-brand-blue-light';
        th.setAttribute('colspan', '1');
        th.style.cssText = `position: sticky; top: 36px; z-index: 20; min-width: ${minWidth}; max-width: 9.0072e+15px;`;
        const subHtml = subLabel ? `<span class="text-[10px] text-muted-foreground font-normal">${subLabel}</span>` : '';
        th.innerHTML = `
            <button type="button" title="${title}" class="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring leading-none hover:underline px-1.5 md:px-2 py-1 rounded-none h-full w-full">
                <span class="flex flex-col gap-0.5 min-w-0 text-[11px] leading-tight">
                    <span style="text-wrap:balance">${label}</span>${subHtml}
                </span>
                ${createSortIconSvg(dirForThisCol)}
            </button>
        `;
        th.querySelector('button').addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            cycleCustomSort(table, colAttrVal);
        });
        return th;
    }

    function upsertSyntheticCell(tr, colAttrVal, insertBeforeEl, isChild, isExpParent, textValue, numericValue, minWidth = '135px') {
        let td = tr.querySelector(`td[${CUSTOM_COL_ATTR}="${colAttrVal}"]`);
        if (!td) {
            td = document.createElement('td');
            td.setAttribute(CUSTOM_COL_ATTR, colAttrVal);
            td.style.cssText = `position: relative; z-index: 0; min-width: ${minWidth}; max-width: 9.0072e+15px;`;
            tr.insertBefore(td, insertBeforeEl);
        } else if (td !== insertBeforeEl && td.nextElementSibling !== insertBeforeEl) {
            tr.insertBefore(td, insertBeforeEl);
        }

        const baseClass = 'align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] p-1.5 md:p-2';
        const desiredClass = isChild ? baseClass : `${baseClass} border-t`;
        if (td.className !== desiredClass) td.className = desiredClass;

        if (!isChild && isExpParent) {
            if (td.innerHTML !== '') td.innerHTML = '';
            td.removeAttribute('data-aa-score');
        } else {
            if (td.textContent !== textValue) {
                td.innerHTML = `<div class="text-center">${textValue}</div>`;
            }
            if (numericValue !== null && Number.isFinite(numericValue)) {
                td.setAttribute('data-aa-score', String(numericValue));
            } else {
                td.removeAttribute('data-aa-score');
            }
        }
        return td;
    }

    function upsertMetricThBefore(table, metricRow, attrVal, beforeEl, labelText, tooltipText, minWidth = '135px', subLabel = '') {
        let th = metricRow.querySelector(`th[${CUSTOM_COL_ATTR}="${attrVal}"]`);
        if (!th) {
            th = createSortableCustomTh(table, attrVal, labelText, tooltipText, minWidth, subLabel);
            metricRow.insertBefore(th, beforeEl);
        } else {
            updateHeaderSortButton(th);
            if (th !== beforeEl && th.nextElementSibling !== beforeEl) {
                metricRow.insertBefore(th, beforeEl);
            }
        }
        return th;
    }

    function upsertMetricThAfter(table, metricRow, attrVal, afterEl, labelText, tooltipText, minWidth = '115px', subLabel = '') {
        let th = metricRow.querySelector(`th[${CUSTOM_COL_ATTR}="${attrVal}"]`);
        const nextRef = afterEl ? afterEl.nextElementSibling : null;
        if (!th) {
            th = createSortableCustomTh(table, attrVal, labelText, tooltipText, minWidth, subLabel);
            metricRow.insertBefore(th, nextRef);
        } else {
            updateHeaderSortButton(th);
            if (afterEl && afterEl.nextElementSibling !== th) {
                metricRow.insertBefore(th, nextRef);
            }
        }
        return th;
    }

    function upsertSyntheticCellAfter(tr, colAttrVal, afterEl, isChild, isExpParent, textValue, numericValue, minWidth = '115px') {
        const td = tr.querySelector(`td[${CUSTOM_COL_ATTR}="${colAttrVal}"]`);
        const insertBeforeEl =
            td && afterEl && afterEl.nextElementSibling === td
                ? td.nextElementSibling
                : afterEl
                  ? afterEl.nextElementSibling
                  : null;
        return upsertSyntheticCell(tr, colAttrVal, insertBeforeEl, isChild, isExpParent, textValue, numericValue, minWidth);
    }

    function updateSuperThColspan(superTh, alreadyInjected, addedColCount) {
        if (!superTh) return;
        const currentColspan = parseInt(superTh.getAttribute('colspan') || '1', 10);
        if (!alreadyInjected) {
            superTh.dataset.aaOrigColspan = String(currentColspan);
            superTh.setAttribute('colspan', String(currentColspan + addedColCount));
        } else if (superTh.dataset.aaOrigColspan) {
            const prevAdded = parseInt(superTh.dataset.aaAddedCols || String(addedColCount), 10);
            const expected = parseInt(superTh.dataset.aaOrigColspan, 10) + prevAdded;
            if (currentColspan !== expected) {
                superTh.dataset.aaOrigColspan = String(currentColspan);
                superTh.setAttribute('colspan', String(currentColspan + addedColCount));
            } else if (prevAdded !== addedColCount) {
                const orig = parseInt(superTh.dataset.aaOrigColspan, 10);
                superTh.setAttribute('colspan', String(orig + addedColCount));
            }
        }
        superTh.dataset.aaAddedCols = String(addedColCount);
    }

    function injectOrUpdateSpeedColumns(table) {
        if (!table) return;
        ensureHelperStyles();
        runWithoutObserving(() => {
            const { superRow, metricRow } = getHeaderRows(table);
            const tbody = table.querySelector('tbody');
            if (!superRow || !metricRow || !tbody) return;

            const nativeHeaders = getNativeMetricHeaders(table);
            const nativeAvgTh = nativeHeaders.find((th) => {
                const t = cleanText(th.textContent);
                return t.startsWith('Average') && t.toLowerCase().includes('tok/s');
            });
            const speedSuperTh = findSuperThByPrefix(superRow, 'Speed');

            // Collapsed Speed: keep default (only Time per Task); reveal Average tok/min & Total Token Output when Speed is expanded
            if (!nativeAvgTh) {
                if (speedSuperTh && speedSuperTh.dataset.aaOrigColspan) {
                    speedSuperTh.setAttribute('colspan', speedSuperTh.dataset.aaOrigColspan);
                    delete speedSuperTh.dataset.aaOrigColspan;
                    delete speedSuperTh.dataset.aaAddedCols;
                }
                removeCustomColsByTypes(table, [CUSTOM_COL_AVG_TOK_MIN, CUSTOM_COL_TOTAL_TOK_OUT]);
                return;
            }

            const alreadyInjected = Boolean(metricRow.querySelector(`th[${CUSTOM_COL_ATTR}="${CUSTOM_COL_AVG_TOK_MIN}"]`));
            updateSuperThColspan(speedSuperTh, alreadyInjected, 2);

            const avgTokMinTh = upsertMetricThAfter(
                table,
                metricRow,
                CUSTOM_COL_AVG_TOK_MIN,
                nativeAvgTh,
                'Average',
                'Average output speed (tokens/minute = tok/s × 60)',
                '115px',
                'tok/min'
            );
            upsertMetricThAfter(
                table,
                metricRow,
                CUSTOM_COL_TOTAL_TOK_OUT,
                avgTokMinTh,
                'Total Token Output',
                'Total output tokens (Time per Task × Average tok/s × 60)',
                '135px',
                'tokens'
            );

            const { timeCurIdx, avgTokSIdx } = findMetricIndicesInDom(table);
            let currentParentName = '';
            for (const tr of getRealBodyRows(tbody)) {
                const info = getRowModelAndVariant(tr, currentParentName);
                if (!info.isChild) currentParentName = info.modelName;
                const expParent = !info.isChild && isExpandedParentRow(tr);

                const nativeTds = Array.from(tr.querySelectorAll(`td:not([${CUSTOM_COL_ATTR}])`));
                const timeTd = timeCurIdx !== -1 ? nativeTds[timeCurIdx] : null;
                const avgTd = avgTokSIdx !== -1 ? nativeTds[avgTokSIdx] : null;
                if (!avgTd) continue;

                const cached = scoreCache.get(`${info.modelName}|||${info.variantName}`);
                const liveTimeVal = timeTd ? parseMinutesValue(timeTd.textContent) : null;
                const effectiveTime = liveTimeVal !== null ? liveTimeVal : cached ? cached.time : null;
                if (cached && liveTimeVal !== null) cached.time = liveTimeVal;

                const liveAvgVal = parseNumberValue(avgTd.textContent);
                const effectiveAvg =
                    liveAvgVal !== null
                        ? liveAvgVal
                        : cached && cached.avgTokS !== undefined
                          ? cached.avgTokS
                          : null;
                if (cached && liveAvgVal !== null) cached.avgTokS = liveAvgVal;

                const avgTokMinVal = computeAvgTokMin(effectiveAvg);
                const avgTokMinTd = upsertSyntheticCellAfter(
                    tr,
                    CUSTOM_COL_AVG_TOK_MIN,
                    avgTd,
                    info.isChild,
                    expParent,
                    formatWholeNumber(avgTokMinVal),
                    avgTokMinVal,
                    '115px'
                );

                const totalTokOutVal = computeTotalTokOut(effectiveTime, effectiveAvg);
                upsertSyntheticCellAfter(
                    tr,
                    CUSTOM_COL_TOTAL_TOK_OUT,
                    avgTokMinTd,
                    info.isChild,
                    expParent,
                    formatWholeNumber(totalTokOutVal),
                    totalTokOutVal,
                    '135px'
                );
            }
        });
    }

    function injectOrUpdateCodingAgentColumn(table) {
        if (!table) return;
        if (!showCodingAgentIndex) {
            removeCodingAgentColumn(table);
            return;
        }

        ensureHelperStyles();
        if (document.body) document.body.classList.add('aa-helper-cai-on');

        runWithoutObserving(() => {
            const { superRow, metricRow } = getHeaderRows(table);
            const tbody = table.querySelector('tbody');
            if (!superRow || !metricRow || !tbody) return;

            const nativeHeaders = getNativeMetricHeaders(table);
            const modelTh = nativeHeaders[0];
            const intelColTh = nativeHeaders.find((th) => cleanText(th.textContent).startsWith('Artificial Analysis Intelligence Index'));
            if (!modelTh || !intelColTh) return;

            const nativeFcTh = nativeHeaders.find((th) => cleanText(th.textContent).startsWith('FrontierCode-AA 2.0'));
            const nativeTbTh = nativeHeaders.find((th) => cleanText(th.textContent).startsWith('Terminal-Bench 4.0'));
            const hasNativePair = Boolean(nativeFcTh && nativeTbTh);
            // Expanded adds Coding Agent Index + SWE-Atlas-QnA-AA + 2 ratio cols (4); Collapsed also adds synthetic FC & TB (6)
            const addedColCount = hasNativePair ? 4 : 6;

            // 1. Update Intelligence super-header colspan to cover custom cols placed to the left of Intelligence Index
            const superIntelTh = getIntelSuperTh(superRow);
            if (superIntelTh) {
                const currentColspan = parseInt(superIntelTh.getAttribute('colspan') || '1', 10);
                const hasCustomTh = Boolean(metricRow.querySelector(`th[${CUSTOM_COL_ATTR}="${CUSTOM_COL_VALUE}"]`));
                if (!hasCustomTh) {
                    superIntelTh.dataset.aaOrigColspan = String(currentColspan);
                    superIntelTh.setAttribute('colspan', String(currentColspan + addedColCount));
                } else if (superIntelTh.dataset.aaOrigColspan) {
                    const prevAdded = parseInt(superIntelTh.dataset.aaAddedCols || String(addedColCount), 10);
                    const expected = parseInt(superIntelTh.dataset.aaOrigColspan, 10) + prevAdded;
                    if (currentColspan !== expected) {
                        superIntelTh.dataset.aaOrigColspan = String(currentColspan);
                        superIntelTh.setAttribute('colspan', String(currentColspan + addedColCount));
                    } else if (prevAdded !== addedColCount) {
                        const orig = parseInt(superIntelTh.dataset.aaOrigColspan, 10);
                        superIntelTh.setAttribute('colspan', String(orig + addedColCount));
                    }
                }
                superIntelTh.dataset.aaAddedCols = String(addedColCount);
            }

            // 2. Ensure ratio columns exist immediately to the left of Artificial Analysis Intelligence Index
            const costTimeTh = upsertMetricThBefore(
                table,
                metricRow,
                CUSTOM_COL_COST_TIME,
                intelColTh,
                'Cost per Task / Time per Task',
                'Cost per Task (USD) divided by Time per Task (Minutes)',
                '145px'
            );
            const caiCostTh = upsertMetricThBefore(
                table,
                metricRow,
                CUSTOM_COL_CAI_COST,
                costTimeTh,
                'Coding Agent Index / Cost per Task',
                'Coding Agent Index divided by Cost per Task (USD)',
                '155px'
            );

            // 3. Ensure Coding Agent Index, FC, TB, and SWE-Atlas-QnA-AA columns sit right before the ratio columns
            // Final order: Model -> Coding Agent Index -> FC -> TB -> SWE-Atlas-QnA-AA -> CAI/Cost -> Cost/Time -> Intelligence Index
            const sweAtlasTh = upsertMetricThBefore(
                table,
                metricRow,
                CUSTOM_COL_SWE_ATLAS,
                caiCostTh,
                'SWE-Atlas-QnA-AA',
                'SWE-Atlas-QnA-AA from Coding Agents leaderboard (highest score across tested agents)',
                '145px'
            );

            let customTh = metricRow.querySelector(`th[${CUSTOM_COL_ATTR}="${CUSTOM_COL_VALUE}"]`);
            if (!customTh) {
                customTh = createSortableCustomTh(
                    table,
                    CUSTOM_COL_VALUE,
                    'Coding Agent Index',
                    '60% FrontierCode-AA 2.0 + 40% Terminal-Bench 4.0',
                    '145px'
                );
                metricRow.insertBefore(customTh, sweAtlasTh);
            } else {
                updateHeaderSortButton(customTh);
            }

            const intelHeaderPos = nativeHeaders.indexOf(intelColTh);
            const intelUnmovedIdx = nativeHeaders
                .slice(0, intelHeaderPos)
                .filter((th) => !th.hasAttribute(MOVED_COL_ATTR)).length;
            let origFcIdx = -1;
            let origTbIdx = -1;

            if (hasNativePair) {
                // Remove synthetic FC/TB columns if switching from collapsed -> expanded
                table.querySelectorAll(`[${CUSTOM_COL_ATTR}="${CUSTOM_COL_FC}"], [${CUSTOM_COL_ATTR}="${CUSTOM_COL_TB}"]`).forEach((el) => el.remove());

                let fcDelta;
                let tbDelta;
                if (!nativeFcTh.hasAttribute(MOVED_COL_ATTR)) {
                    fcDelta = nativeHeaders.indexOf(nativeFcTh) - intelUnmovedIdx;
                    tbDelta = nativeHeaders.indexOf(nativeTbTh) - intelUnmovedIdx;
                    metricRow.dataset.aaFcDelta = String(fcDelta);
                    metricRow.dataset.aaTbDelta = String(tbDelta);

                    nativeFcTh.setAttribute(MOVED_COL_ATTR, CUSTOM_COL_FC);
                    nativeTbTh.setAttribute(MOVED_COL_ATTR, CUSTOM_COL_TB);
                } else {
                    fcDelta = parseInt(metricRow.dataset.aaFcDelta || '0', 10);
                    tbDelta = parseInt(metricRow.dataset.aaTbDelta || '0', 10);
                }
                origFcIdx = intelUnmovedIdx + fcDelta;
                origTbIdx = intelUnmovedIdx + tbDelta;
                nativeFcTh.setAttribute(ORIG_NATIVE_IDX_ATTR, String(origFcIdx));
                nativeTbTh.setAttribute(ORIG_NATIVE_IDX_ATTR, String(origTbIdx));

                if (nativeTbTh.nextElementSibling !== sweAtlasTh) metricRow.insertBefore(nativeTbTh, sweAtlasTh);
                if (nativeFcTh.nextElementSibling !== nativeTbTh) metricRow.insertBefore(nativeFcTh, nativeTbTh);
                if (customTh.nextElementSibling !== nativeFcTh) metricRow.insertBefore(customTh, nativeFcTh);
            } else {
                // Collapsed mode: inject synthetic FC & TB headers right after customTh (before sweAtlasTh)
                delete metricRow.dataset.aaFcDelta;
                delete metricRow.dataset.aaTbDelta;

                const synTbTh = upsertMetricThBefore(
                    table,
                    metricRow,
                    CUSTOM_COL_TB,
                    sweAtlasTh,
                    'Terminal-Bench 4.0',
                    'Agentic coding & terminal use'
                );
                const synFcTh = upsertMetricThBefore(
                    table,
                    metricRow,
                    CUSTOM_COL_FC,
                    synTbTh,
                    'FrontierCode-AA 2.0',
                    'Agentic software engineering in open-source repositories'
                );
                if (customTh.nextElementSibling !== synFcTh) metricRow.insertBefore(customTh, synFcTh);
            }

            // 4. Sync body rows
            const { costCurIdx, timeCurIdx } = findMetricIndicesInDom(table);
            let currentParentName = '';
            const rows = getRealBodyRows(tbody);
            for (const tr of rows) {
                const info = getRowModelAndVariant(tr, currentParentName);
                if (!info.isChild) currentParentName = info.modelName;
                const expParent = !info.isChild && isExpandedParentRow(tr);

                const nativeTds = Array.from(tr.querySelectorAll(`td:not([${CUSTOM_COL_ATTR}])`));
                const firstTd = nativeTds[0];
                let intelTd = tr.querySelector(`td[${INTEL_ANCHOR_ATTR}="1"]`);
                if (!intelTd) {
                    intelTd = nativeTds[intelUnmovedIdx];
                    if (intelTd) intelTd.setAttribute(INTEL_ANCHOR_ATTR, '1');
                }
                if (!firstTd || !intelTd) continue;

                const cached = scoreCache.get(`${info.modelName}|||${info.variantName}`);
                const liveCostVal =
                    costCurIdx !== -1 && nativeTds[costCurIdx]
                        ? parseCurrencyValue(nativeTds[costCurIdx].textContent)
                        : null;
                const effectiveCost = liveCostVal !== null ? liveCostVal : cached ? cached.cost : null;
                if (cached && liveCostVal !== null) cached.cost = liveCostVal;

                const liveTimeVal =
                    timeCurIdx !== -1 && nativeTds[timeCurIdx]
                        ? parseMinutesValue(nativeTds[timeCurIdx].textContent)
                        : null;
                const effectiveTime = liveTimeVal !== null ? liveTimeVal : cached ? cached.time : null;
                if (cached && liveTimeVal !== null) cached.time = liveTimeVal;

                // Upsert ratio cells immediately to the left of intelTd: caiCostTd -> costTimeTd -> intelTd
                const costPerTimeVal = computeCostPerTime(effectiveCost, effectiveTime);
                const costTimeTd = upsertSyntheticCell(
                    tr,
                    CUSTOM_COL_COST_TIME,
                    intelTd,
                    info.isChild,
                    expParent,
                    formatCostPerTimeScore(costPerTimeVal),
                    costPerTimeVal,
                    '145px'
                );

                const ratioVal = cached ? computeCaiPerCost(cached.fc, cached.tb, effectiveCost) : null;
                const caiCostTd = upsertSyntheticCell(
                    tr,
                    CUSTOM_COL_CAI_COST,
                    costTimeTd,
                    info.isChild,
                    expParent,
                    formatRatioScore(ratioVal),
                    ratioVal,
                    '155px'
                );

                // Upsert SWE-Atlas-QnA-AA cell immediately before caiCostTd (to the right of Terminal-Bench)
                const sweEntry = !expParent ? lookupSweAtlasEntry(info.modelName, info.variantName) : null;
                const sweVal = sweEntry ? sweEntry.score : null;
                const sweAtlasTd = upsertSyntheticCell(
                    tr,
                    CUSTOM_COL_SWE_ATLAS,
                    caiCostTd,
                    info.isChild,
                    expParent,
                    formatPercentScore(sweVal),
                    sweVal,
                    '145px'
                );
                if (sweEntry) sweAtlasTd.title = formatSweAtlasTooltip(sweEntry);
                else sweAtlasTd.removeAttribute('title');

                // Upsert Coding Agent Index cell before sweAtlasTd
                let customTd = tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_VALUE}"]`);
                if (!customTd) {
                    customTd = document.createElement('td');
                    customTd.setAttribute(CUSTOM_COL_ATTR, CUSTOM_COL_VALUE);
                    customTd.style.cssText = 'position: relative; z-index: 0; min-width: 145px; max-width: 9.0072e+15px;';
                    tr.insertBefore(customTd, sweAtlasTd);
                }

                const baseClass = 'align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px] p-1.5 md:p-2';
                const desiredClass = info.isChild ? baseClass : `${baseClass} border-t`;
                if (customTd.className !== desiredClass) customTd.className = desiredClass;

                if (expParent) {
                    if (customTd.innerHTML !== '') customTd.innerHTML = '';
                    customTd.removeAttribute('data-aa-score');
                } else {
                    const score = cached ? computeCodingAgentIndex(cached.fc, cached.tb) : null;
                    const formatted = formatIndexScore(score);
                    if (customTd.textContent !== formatted) {
                        customTd.innerHTML = `<div class="text-center font-medium">${formatted}</div>`;
                    }
                    if (score !== null) customTd.setAttribute('data-aa-score', String(score));
                    else customTd.removeAttribute('data-aa-score');
                }

                // Place FrontierCode-AA 2.0 & Terminal-Bench 4.0 right after customTd (before sweAtlasTd)
                if (hasNativePair) {
                    let fcTd = tr.querySelector(`td[${MOVED_COL_ATTR}="${CUSTOM_COL_FC}"]`);
                    let tbTd = tr.querySelector(`td[${MOVED_COL_ATTR}="${CUSTOM_COL_TB}"]`);
                    if (!fcTd && origFcIdx >= 0 && nativeTds[origFcIdx]) {
                        fcTd = nativeTds[origFcIdx];
                        fcTd.setAttribute(MOVED_COL_ATTR, CUSTOM_COL_FC);
                    }
                    if (fcTd) fcTd.setAttribute(ORIG_NATIVE_IDX_ATTR, String(origFcIdx));
                    if (!tbTd && origTbIdx >= 0 && nativeTds[origTbIdx]) {
                        tbTd = nativeTds[origTbIdx];
                        tbTd.setAttribute(MOVED_COL_ATTR, CUSTOM_COL_TB);
                    }
                    if (tbTd) tbTd.setAttribute(ORIG_NATIVE_IDX_ATTR, String(origTbIdx));
                    if (tbTd && tbTd.nextElementSibling !== sweAtlasTd) tr.insertBefore(tbTd, sweAtlasTd);
                    if (fcTd && fcTd.nextElementSibling !== (tbTd || sweAtlasTd)) tr.insertBefore(fcTd, tbTd || sweAtlasTd);
                    if (customTd.nextElementSibling !== (fcTd || tbTd || sweAtlasTd)) tr.insertBefore(customTd, fcTd || tbTd || sweAtlasTd);
                } else {
                    const fcVal = cached ? cached.fc : null;
                    const tbVal = cached ? cached.tb : null;
                    const fcText = formatPercentScore(fcVal);
                    const tbText = formatPercentScore(tbVal);
                    const synTbTd = upsertSyntheticCell(tr, CUSTOM_COL_TB, sweAtlasTd, info.isChild, expParent, tbText, tbVal);
                    const synFcTd = upsertSyntheticCell(tr, CUSTOM_COL_FC, synTbTd, info.isChild, expParent, fcText, fcVal);
                    if (customTd.nextElementSibling !== synFcTd) tr.insertBefore(customTd, synFcTd);
                }
            }
        });
    }

    function getRowScore(tr, colKey) {
        const td = tr.querySelector(`td[${CUSTOM_COL_ATTR}="${colKey}"]`);
        if (!td) return null;
        const val = td.getAttribute('data-aa-score');
        if (val === null || val === '') return null;
        const num = parseFloat(val);
        return Number.isFinite(num) ? num : null;
    }

    function buildRowGroups(tbody) {
        const rows = getRealBodyRows(tbody);
        const groups = [];
        let currentGroup = null;

        for (const tr of rows) {
            if (!isChildRow(tr)) {
                const prev = tr.previousElementSibling;
                const subTr = prev && prev.hasAttribute(SUB_ROW_ATTR) ? prev : null;
                currentGroup = {
                    parentTr: tr,
                    subTr,
                    childTrs: [],
                    origIdx: parseInt(tr.getAttribute(ORIG_INDEX_ATTR) || '0', 10),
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
        getRealBodyRows(tbody).forEach((tr, idx) => {
            tr.setAttribute(ORIG_INDEX_ATTR, String(idx));
        });
    }

    function restoreOriginalDomOrder(table) {
        const tbody = table && table.querySelector('tbody');
        if (!tbody) return;

        // Group children under their current parent first, then sort groups by parent's origIdx
        // and children by their own origIdx so un-stamped child rows never drift to the bottom.
        const groups = buildRowGroups(tbody);
        groups.sort((a, b) => a.origIdx - b.origIdx);
        groups.forEach((g) => {
            g.childTrs.sort((a, b) => {
                const ai = parseInt(a.getAttribute(ORIG_INDEX_ATTR) || '0', 10);
                const bi = parseInt(b.getAttribute(ORIG_INDEX_ATTR) || '0', 10);
                return ai - bi;
            });
        });

        runWithoutObserving(() => {
            const frag = document.createDocumentFragment();
            groups.forEach((g) => {
                if (g.subTr) frag.appendChild(g.subTr);
                g.parentTr.classList.remove('animate-in', 'fade-in-0');
                frag.appendChild(g.parentTr);
                if (g.childTrs.length > 0) {
                    g.childTrs.forEach((c) => {
                        c.classList.remove('animate-in', 'fade-in-0');
                        frag.appendChild(c);
                    });
                } else if (IS_EXPORTED_SNAPSHOT && snapshotRowChildrenMap.has(g.parentTr)) {
                    snapshotRowChildrenMap.get(g.parentTr).forEach((c) => frag.appendChild(c));
                }
            });
            tbody.appendChild(frag);
        });
    }

    function cycleCustomSort(table, colKey) {
        if (IS_EXPORTED_SNAPSHOT && (nativeSortOrigColIdx !== null || nativeSortDir !== null)) {
            nativeSortOrigColIdx = null;
            nativeSortDir = null;
            updateAllNativeSortButtons(table);
        }

        if (customSortCol !== colKey) {
            if (customSortCol === null) {
                stampOriginalOrder(table);
            }
            customSortCol = colKey;
            customSortDir = 'desc';
        } else if (customSortDir === 'desc') {
            customSortDir = 'asc';
        } else {
            customSortCol = null;
            customSortDir = null;
        }

        applyCustomSort(table);
        updateAllCustomSortButtons(table);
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
        const colKey = customSortCol;

        const cmp = (aVal, bVal) => {
            if (aVal === null && bVal === null) return 0;
            if (aVal === null) return 1; // "--" always at bottom
            if (bVal === null) return -1;
            return customSortDir === 'desc' ? bVal - aVal : aVal - bVal;
        };

        groups.forEach((g) => {
            if (g.childTrs.length > 0) {
                g.childTrs.sort((a, b) => cmp(getRowScore(a, colKey), getRowScore(b, colKey)));
                const numericScores = g.childTrs.map((c) => getRowScore(c, colKey)).filter((v) => v !== null);
                if (numericScores.length > 0) {
                    g.sortScore = customSortDir === 'desc' ? Math.max(...numericScores) : Math.min(...numericScores);
                } else {
                    g.sortScore = null;
                }
            } else {
                g.sortScore = getRowScore(g.subTr || g.parentTr, colKey);
            }
        });

        groups.sort((a, b) => {
            const diff = cmp(a.sortScore, b.sortScore);
            return diff !== 0 ? diff : a.origIdx - b.origIdx;
        });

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

    // -------------------------------------------------------------------------
    // Expand / Collapse All
    // -------------------------------------------------------------------------

    function getExpandButtons(table) {
        if (!table) return [];
        return Array.from(table.querySelectorAll(`tbody tr:not([${SUB_ROW_ATTR}]) td:first-child button[aria-expanded]`));
    }

    function getExpandState(table) {
        const btns = getExpandButtons(table);
        const collapsed = btns.filter((b) => b.getAttribute('aria-expanded') === 'false');
        const expanded = btns.filter((b) => b.getAttribute('aria-expanded') === 'true');
        return { total: btns.length, collapsed, expanded };
    }

    async function toggleExpandAll(forceExpand = null) {
        const table = getTable();
        if (!table) return;
        removeAllSubstituteRows(table);
        const state = getExpandState(table);
        const shouldExpand = forceExpand !== null ? forceExpand : state.collapsed.length > 0;
        const targets = shouldExpand ? state.collapsed : state.expanded;
        if (targets.length === 0) return;

        if (customSortDir !== null || (IS_EXPORTED_SNAPSHOT && nativeSortDir !== null)) {
            restoreOriginalDomOrder(table);
        }

        const prevBusy = isBusy;
        isBusy = true;
        isSyncing = true;
        try {
            if (IS_EXPORTED_SNAPSHOT) {
                removeCodingAgentColumn(table);
                targets.forEach((btn) => {
                    const tr = btn.closest('tr');
                    if (tr) setSnapshotRowExpanded(table, tr, shouldExpand, true);
                });
                stampOriginalOrder(table);
            } else {
                const CHUNK = 30;
                const targetExpandedAttr = shouldExpand ? 'true' : 'false';
                for (let i = 0; i < targets.length; i += CHUNK) {
                    const slice = targets.slice(i, i + CHUNK);
                    slice.forEach((btn) => btn.click());
                    updateFloatingUI(`Processing ${Math.min(i + CHUNK, targets.length)}/${targets.length}...`);
                    await waitForCondition(
                        () => slice.every((btn) => btn.getAttribute('aria-expanded') === targetExpandedAttr),
                        3000,
                        25
                    );
                    await waitFrames(1);
                }
                // Refresh original order indices while DOM is in exact React order
                stampOriginalOrder(table);
            }
        } finally {
            if (tableObserver) tableObserver.takeRecords();
            isSyncing = false;
            isBusy = prevBusy;
        }

        if (!prevBusy) {
            await fullSync();
        }
    }

    // -------------------------------------------------------------------------
    // Custom Filter Engine (Creator, Variant, Manual Name List)
    // -------------------------------------------------------------------------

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
                    const cats = getVariantCategories(info.variantName, isStandalone);
                    cats.forEach((c) => discoveredVariants.add(c));
                }
            } else {
                const info = getRowModelAndVariant(tr, currentParentName);
                const cats = getVariantCategories(info.variantName, false);
                cats.forEach((c) => discoveredVariants.add(c));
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

    function isCreatorSelected(creator) {
        if (filterState.creators.mode === 'all') return true;
        return filterState.creators.selected.includes(creator);
    }

    function isVariantCategorySelected(cat) {
        if (filterState.variants.mode === 'all') return true;
        return filterState.variants.selected.includes(cat);
    }

    function matchesModelNeedle(modelName, needleRaw, knownLowerSet) {
        const needle = (needleRaw || '').trim().toLowerCase();
        if (!needle) return false;
        const modelLower = (modelName || '').toLowerCase();
        if (knownLowerSet.has(needle)) {
            return modelLower === needle;
        }
        return modelLower.includes(needle);
    }

    function matchesManualNameList(modelName, knownLowerSet) {
        const enabledNames = filterState.manual.items.filter((it) => it.enabled).map((it) => it.name);
        if (enabledNames.length === 0) return null; // inactive

        for (const needle of enabledNames) {
            if (matchesModelNeedle(modelName, needle, knownLowerSet)) return true;
        }
        return false;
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
            if (varLower && varLower.includes(ruleVarLower)) return true;
        }
        return false;
    }

    function evaluateRowFilter(creator, variantCats, modelName, knownLowerSet, variantName = '') {
        // Special Cases always override Creator, Variant, Manual, and AND/OR rules
        if (matchesSpecialCase(modelName, variantCats, variantName, knownLowerSet)) {
            return true;
        }

        const creatorActive = filterState.creators.mode === 'custom';
        const variantActive = filterState.variants.mode === 'custom';
        const manualHit = matchesManualNameList(modelName, knownLowerSet);
        const manualActive = manualHit !== null;

        if (!creatorActive && !variantActive && !manualActive) return true;

        const creatorPass = isCreatorSelected(creator);
        const variantPass = variantCats.some((c) => isVariantCategorySelected(c));
        const manualPass = manualActive ? (filterState.manual.includeMode === 'include' ? manualHit : !manualHit) : true;

        // 1. Creator and 2. Variant / Effort always intersect cleanly (AND)
        const facetPass = (!creatorActive || creatorPass) && (!variantActive || variantPass);
        if (!manualActive) {
            return facetPass;
        }

        // Manual Exclude always excludes matching models from Creator+Variant results
        if (filterState.manual.includeMode === 'exclude') {
            return facetPass && manualPass;
        }

        // Manual Include: combinator controls whether manual list narrows (AND) or adds to (OR) Creator+Variant
        if (filterState.manual.combinator === 'and') {
            return facetPass && manualPass;
        }

        return creatorActive || variantActive ? facetPass || manualPass : manualPass;
    }

    function hasActiveCustomFilters() {
        if (filterState.creators.mode === 'custom') return true;
        if (filterState.variants.mode === 'custom') return true;
        if (filterState.manual.items.some((it) => it.enabled)) return true;
        if (filterState.specialCases.some((it) => it.enabled)) return true;
        return false;
    }

    function countActiveFilterSections() {
        let count = 0;
        if (filterState.creators.mode === 'custom') count++;
        if (filterState.variants.mode === 'custom') count++;
        if (filterState.manual.items.some((it) => it.enabled)) count++;
        if (filterState.specialCases.some((it) => it.enabled)) count++;
        return count;
    }

    // -------------------------------------------------------------------------
    // Variant Snapshots & Collapsed-Parent Fallback Substitution
    // -------------------------------------------------------------------------

    function getNativeColNames(table) {
        return getNativeMetricHeaders(table).map((th) => cleanText(th.textContent));
    }

    function harvestVariantSnapshotsFromVisibleDom(table) {
        const tbody = table && table.querySelector('tbody');
        if (!tbody) return;

        const nativeColNames = getNativeColNames(table);
        const colSig = nativeColNames.length;
        const groups = buildRowGroups(tbody);

        for (const g of groups) {
            if (g.childTrs.length === 0) continue;
            const parentInfo = getRowModelAndVariant(g.parentTr);
            if (!parentInfo.modelName) continue;
            if (IS_EXPORTED_SNAPSHOT && variantSnapshotCache.has(parentInfo.modelName)) continue;

            const variants = [];
            for (const c of g.childTrs) {
                const cInfo = getRowModelAndVariant(c, parentInfo.modelName);
                const nativeTds = Array.from(c.querySelectorAll(`td:not([${CUSTOM_COL_ATTR}])`));
                const byColName = new Map();
                for (let i = 1; i < nativeTds.length && i < nativeColNames.length; i++) {
                    byColName.set(nativeColNames[i], nativeTds[i].innerHTML);
                }
                variants.push({
                    variantName: cInfo.variantName,
                    cats: getVariantCategories(cInfo.variantName, false),
                    byColName,
                });
            }
            variantSnapshotCache.set(parentInfo.modelName, { colSig, variants, fromDom: true });
        }
    }

    async function ensureVariantSnapshots(table) {
        if (IS_EXPORTED_SNAPSHOT) return;
        harvestFromReactTable(table, { populateSnapshots: true });
        harvestVariantSnapshotsFromVisibleDom(table);
        const colSig = getNativeMetricHeaders(table).length;
        const tbody = table && table.querySelector('tbody');
        if (!tbody) return;

        // Only expand collapsed parent rows that do not yet have a snapshot for current colSig
        const missingExpandBtns = [];
        for (const tr of getRealBodyRows(tbody)) {
            if (isChildRow(tr)) continue;
            const btn = getExpandButton(tr);
            if (!btn || btn.getAttribute('aria-expanded') !== 'false') continue;
            const info = getRowModelAndVariant(tr);
            const snap = variantSnapshotCache.get(info.modelName);
            if (!snap || snap.colSig !== colSig) {
                missingExpandBtns.push(btn);
            }
        }

        if (missingExpandBtns.length === 0) return;

        const prevOrderSorted = customSortCol !== null && customSortDir !== null;
        if (prevOrderSorted) restoreOriginalDomOrder(table);

        isSyncing = true;
        try {
            restoreMovedFrontGroups(table);
            const CHUNK = 30;
            for (let i = 0; i < missingExpandBtns.length; i += CHUNK) {
                const slice = missingExpandBtns.slice(i, i + CHUNK);
                slice.forEach((b) => b.click());
                await waitForCondition(
                    () =>
                        slice.every((b) => {
                            if (b.getAttribute('aria-expanded') !== 'true') return false;
                            const tr = b.closest('tr');
                            return Boolean(tr && tr.nextElementSibling && isChildRow(tr.nextElementSibling));
                        }),
                    4000,
                    25
                );
                await waitFrames(1);
            }

            // Harvest scores & Speed tok/s while all children are visible!
            harvestScoresFromVisibleDom(table);
            if (showCodingAgentIndex && hasMissingCacheForVisibleRows(table) && findMetricIndicesInDom(table).fcIdx === -1) {
                const { superRow } = getHeaderRows(table);
                const intelSuperTh = getIntelSuperTh(superRow);
                const intelBtn = intelSuperTh && intelSuperTh.querySelector('button');
                if (intelBtn) {
                    intelBtn.click();
                    const ok = await waitForCondition(() => {
                        const { fcIdx, tbIdx } = findMetricIndicesInDom(table);
                        return fcIdx !== -1 && tbIdx !== -1;
                    }, 15000, 50);
                    if (ok) {
                        await waitFrames(1);
                        harvestScoresFromVisibleDom(table);
                        intelBtn.click();
                        await waitForCondition(() => findMetricIndicesInDom(table).fcIdx === -1, 15000, 50);
                        await waitFrames(1);
                    }
                }
            }

            harvestVariantSnapshotsFromVisibleDom(table);

            // Collapse those temporary rows back
            for (let i = 0; i < missingExpandBtns.length; i += CHUNK) {
                const slice = missingExpandBtns.slice(i, i + CHUNK);
                slice.forEach((b) => b.click());
                await waitForCondition(
                    () => slice.every((b) => b.getAttribute('aria-expanded') === 'false'),
                    4000,
                    25
                );
                await waitFrames(1);
            }
        } finally {
            if (tableObserver) tableObserver.takeRecords();
            isSyncing = false;
        }
    }

    function updateCustomTdContent(td, formattedText, numericVal, bold = false) {
        if (!td) return;
        if (td.textContent !== formattedText) {
            td.innerHTML = bold
                ? `<div class="text-center font-medium">${formattedText}</div>`
                : `<div class="text-center">${formattedText}</div>`;
        }
        if (numericVal !== null && Number.isFinite(numericVal)) {
            td.setAttribute('data-aa-score', String(numericVal));
        } else {
            td.removeAttribute('data-aa-score');
        }
    }

    function updateRowCustomCellsForVariant(tr, modelName, variantName) {
        const cached = scoreCache.get(`${modelName}|||${variantName}`);
        const ratioVal = cached ? computeCaiPerCost(cached.fc, cached.tb, cached.cost) : null;
        updateCustomTdContent(
            tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_CAI_COST}"]`),
            formatRatioScore(ratioVal),
            ratioVal
        );

        const costPerTimeVal = cached ? computeCostPerTime(cached.cost, cached.time) : null;
        updateCustomTdContent(
            tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_COST_TIME}"]`),
            formatCostPerTimeScore(costPerTimeVal),
            costPerTimeVal
        );

        const score = cached ? computeCodingAgentIndex(cached.fc, cached.tb) : null;
        updateCustomTdContent(
            tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_VALUE}"]`),
            formatIndexScore(score),
            score,
            true
        );

        const fcVal = cached ? cached.fc : null;
        updateCustomTdContent(
            tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_FC}"]`),
            formatPercentScore(fcVal),
            fcVal
        );

        const tbVal = cached ? cached.tb : null;
        updateCustomTdContent(
            tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_TB}"]`),
            formatPercentScore(tbVal),
            tbVal
        );

        const avgTokSVal = cached && cached.avgTokS !== undefined ? cached.avgTokS : null;
        const avgTokMinVal = computeAvgTokMin(avgTokSVal);
        updateCustomTdContent(
            tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_AVG_TOK_MIN}"]`),
            formatWholeNumber(avgTokMinVal),
            avgTokMinVal
        );

        const totalTokOutVal = cached ? computeTotalTokOut(cached.time, avgTokSVal) : null;
        updateCustomTdContent(
            tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_TOTAL_TOK_OUT}"]`),
            formatWholeNumber(totalTokOutVal),
            totalTokOutVal
        );

        const sweEntry = lookupSweAtlasEntry(modelName, variantName);
        const sweVal = sweEntry ? sweEntry.score : null;
        const sweTd = tr.querySelector(`td[${CUSTOM_COL_ATTR}="${CUSTOM_COL_SWE_ATLAS}"]`);
        updateCustomTdContent(sweTd, formatPercentScore(sweVal), sweVal);
        if (sweTd) {
            if (sweEntry) sweTd.title = formatSweAtlasTooltip(sweEntry);
            else sweTd.removeAttribute('title');
        }
    }

    function removeSubstituteRow(parentTr) {
        if (!parentTr) return;
        runWithoutObserving(() => {
            let removed = false;
            let prev = parentTr.previousElementSibling;
            while (prev && prev.hasAttribute(SUB_ROW_ATTR)) {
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
            table.querySelectorAll(`tbody tr[${SUB_ROW_ATTR}]`).forEach((subTr) => {
                const next = subTr.nextElementSibling;
                subTr.remove();
                if (next && !next.hasAttribute(SUB_ROW_ATTR) && !isChildRow(next) && next.style.display === 'none') {
                    next.style.display = '';
                }
            });
        });
    }

    function upsertSubstituteRow(table, parentTr, modelName, variantEntry) {
        const nativeColNames = getNativeColNames(table);

        runWithoutObserving(() => {
            // Remove any existing substitute row before cloning fresh from untouched React parentTr
            let prev = parentTr.previousElementSibling;
            while (prev && prev.hasAttribute(SUB_ROW_ATTR)) {
                const toRemove = prev;
                prev = prev.previousElementSibling;
                toRemove.remove();
            }

            const subTr = parentTr.cloneNode(true);
            subTr.setAttribute(SUB_ROW_ATTR, '1');
            subTr.setAttribute('data-aa-sub-variant', variantEntry.variantName);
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

            const nativeTds = Array.from(subTr.querySelectorAll(`td:not([${CUSTOM_COL_ATTR}])`));
            for (let i = 1; i < nativeTds.length && i < nativeColNames.length; i++) {
                const colName = nativeColNames[i];
                if (variantEntry.byColName.has(colName)) {
                    nativeTds[i].innerHTML = variantEntry.byColName.get(colName);
                }
            }

            updateRowCustomCellsForVariant(subTr, modelName, variantEntry.variantName);

            // Delegate expand clicks on the clone row to the untouched React parent row
            const subBtn = subTr.querySelector('td:first-child button[aria-expanded]');
            if (subBtn) {
                subBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    removeAllSubstituteRows(table);
                    if (customSortCol !== null && customSortDir !== null) {
                        restoreOriginalDomOrder(table);
                        queueMicrotask(() => stampOriginalOrder(table));
                    }
                    const realBtn = getExpandButton(parentTr);
                    if (realBtn) realBtn.click();
                });
            }

            if (parentTr.style.display !== 'none') {
                parentTr.style.display = 'none';
            }
            if (parentTr.parentNode) {
                parentTr.parentNode.insertBefore(subTr, parentTr);
            }
        });
    }

    function applyCustomFilters(table) {
        const tbody = table && table.querySelector('tbody');
        if (!tbody) return;

        scanTableFilterMetadata(table);
        const knownLowerSet = new Set(Array.from(discoveredModels).map((m) => m.toLowerCase()));
        const colSig = getNativeMetricHeaders(table).length;
        const groups = buildRowGroups(tbody);

        let visibleDataRows = 0;
        let totalDataRows = 0;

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
                    const isStandalone = !parentInfo.variantName || parentInfo.variantName === '__standalone__' || parentInfo.variantName === '__default__';
                    const cats = getVariantCategories(parentInfo.variantName, isStandalone);
                    const pass = evaluateRowFilter(creator, cats, modelName, knownLowerSet, parentInfo.variantName);
                    const desiredDisplay = pass ? '' : 'none';
                    if (g.parentTr.style.display !== desiredDisplay) g.parentTr.style.display = desiredDisplay;
                    if (pass) visibleDataRows++;
                } else {
                    // Collapsed parent row: check original default variant first;
                    // if filtered out, substitute a React-safe clone row for a matching Special Case
                    // or the highest remaining matching variant!
                    const origCats = getVariantCategories(parentInfo.variantName, false);
                    const origPass = evaluateRowFilter(creator, origCats, modelName, knownLowerSet, parentInfo.variantName);

                    if (origPass) {
                        removeSubstituteRow(g.parentTr);
                        if (g.parentTr.style.display !== '') g.parentTr.style.display = '';
                        visibleDataRows++;
                    } else {
                        const snap = variantSnapshotCache.get(modelName);
                        let matchVariant = null;
                        if (snap && (IS_EXPORTED_SNAPSHOT || snap.colSig === colSig)) {
                            matchVariant =
                                snap.variants.find((v) =>
                                    matchesSpecialCase(modelName, v.cats, v.variantName, knownLowerSet)
                                ) ||
                                snap.variants.find((v) =>
                                    evaluateRowFilter(creator, v.cats, modelName, knownLowerSet, v.variantName)
                                );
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

    // -------------------------------------------------------------------------
    // XLSX Export
    // -------------------------------------------------------------------------

    function buildExcelCell(rawText) {
        const txt = cleanText(rawText);
        if (!txt || txt === '--') {
            return { t: 's', v: txt || '--' };
        }

        // Currency: e.g. $26.54, $0.15, $1,234.50, $0.005
        if (/^\$-?[\d,]+(\.\d+)?$/.test(txt)) {
            const numStr = txt.replace(/[$,]/g, '');
            const num = parseFloat(numStr);
            if (Number.isFinite(num)) {
                const decMatch = numStr.split('.')[1];
                const decimals = decMatch ? decMatch.length : 0;
                const fmt = decimals > 0 ? `$#,##0.${'0'.repeat(decimals)}` : '$#,##0';
                return { t: 'n', v: num, z: fmt };
            }
        }

        // Percentage: e.g. 48.8%, 65%
        if (/^-?[\d,]+(\.\d+)?%$/.test(txt)) {
            const numStr = txt.replace(/[,%]/g, '');
            const num = parseFloat(numStr);
            if (Number.isFinite(num)) {
                const decMatch = numStr.split('.')[1];
                const decimals = decMatch ? decMatch.length : 0;
                const fmt = decimals > 0 ? `0.${'0'.repeat(decimals)}%` : '0%';
                return { t: 'n', v: num / 100, z: fmt };
            }
        }

        // Plain integer or decimal number: e.g. 65, 53.1, 45.3, 1,234.56
        if (/^-?[\d,]+(\.\d+)?$/.test(txt)) {
            const numStr = txt.replace(/,/g, '');
            const num = parseFloat(numStr);
            if (Number.isFinite(num)) {
                const decMatch = numStr.split('.')[1];
                const decimals = decMatch ? decMatch.length : 0;
                const hasComma = txt.includes(',');
                const intPart = hasComma ? '#,##0' : '0';
                const fmt = decimals > 0 ? `${intPart}.${'0'.repeat(decimals)}` : intPart;
                return { t: 'n', v: num, z: fmt };
            }
        }

        return { t: 's', v: txt };
    }

    function extractFurtherAnalysisUrls(td) {
        if (!td) return { modelUrl: '', providersUrl: '' };
        const links = Array.from(td.querySelectorAll('a[href]'));
        let modelUrl = '';
        let providersUrl = '';
        for (const a of links) {
            const href = a.getAttribute('href') || '';
            const fullUrl = href.startsWith('http') ? href : `${location.origin}${href}`;
            const label = cleanText(a.textContent).toLowerCase();
            if (label.includes('provider') || fullUrl.includes('/providers')) {
                providersUrl = fullUrl;
            } else {
                modelUrl = fullUrl;
            }
        }
        return { modelUrl, providersUrl };
    }

    function buildUrlCell(url) {
        if (!url) return { t: 's', v: '' };
        return {
            t: 's',
            v: url,
            l: { Target: url, Tooltip: url },
        };
    }

    function formatExportTimestamp(date = new Date()) {
        const pad = (n) => String(n).padStart(2, '0');
        const datePart = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
        const hh = pad(date.getHours());
        const mm = pad(date.getMinutes());
        const ss = pad(date.getSeconds());
        return {
            fileStamp: `${datePart}_${hh}-${mm}-${ss}`,
            displayStamp: `${datePart} ${hh}:${mm}:${ss}`,
        };
    }

    function buildCellForExport(td) {
        if (!td) return buildExcelCell('');
        const customCol = td.getAttribute(CUSTOM_COL_ATTR);
        if (
            customCol === CUSTOM_COL_CAI_COST ||
            customCol === CUSTOM_COL_COST_TIME ||
            customCol === CUSTOM_COL_AVG_TOK_MIN ||
            customCol === CUSTOM_COL_TOTAL_TOK_OUT
        ) {
            const rawScore = td.getAttribute('data-aa-score');
            if (rawScore !== null && rawScore !== '') {
                const num = parseFloat(rawScore);
                if (Number.isFinite(num)) {
                    let fmt = '#,##0';
                    if (customCol === CUSTOM_COL_CAI_COST) fmt = '0.0" / $"';
                    else if (customCol === CUSTOM_COL_COST_TIME) fmt = '$#,##0.0" / min"';
                    return { t: 'n', v: num, z: fmt };
                }
            }
            return { t: 's', v: cleanText(td.textContent) || '--' };
        }
        return buildExcelCell(td.textContent);
    }

    async function exportToXlsx() {
        if (typeof XLSX === 'undefined') {
            alert('SheetJS (XLSX) belum termuat. Silakan refresh halaman.');
            return;
        }

        const table = getTable();
        if (!table) return;

        isBusy = true;
        try {
            // Auto-expand collapsed rows so export always includes all variants cleanly
            const expandState = getExpandState(table);
            if (expandState.collapsed.length > 0) {
                updateFloatingUI('Expanding all rows...');
                await toggleExpandAll(true);
            }

            if (showCodingAgentIndex) {
                updateFloatingUI('Calculating scores...');
                await Promise.all([ensureScoresCached(table), ensureSweAtlasScores()]);
            }
            moveFrontGroupsAfterModel(table);
            injectOrUpdateSpeedColumns(table);
            if (showCodingAgentIndex) {
                injectOrUpdateCodingAgentColumn(table);
            }
            if (customSortCol && customSortDir) applyCustomSort(table);
            applyCustomFilters(table);

            updateFloatingUI('Generating .xlsx...');

            const { metricRow } = getHeaderRows(table);
            const allThs = Array.from(metricRow.querySelectorAll('th'));
            const headerNames = allThs.map((th) => cleanText(th.textContent));
            const totalTableCols = headerNames.length;
            const analysisIdx = headerNames.findIndex((h) => h.toLowerCase() === 'further analysis');

            // Build final Excel headers:
            // Col 0 ("Model") -> ["Model", "Variant", "Creator"]
            // "Further Analysis" -> ["Model URL", "Providers URL"]
            const excelHeaders = [];
            headerNames.forEach((h, idx) => {
                if (idx === 0) {
                    excelHeaders.push('Model', 'Variant', 'Creator');
                } else if (idx === analysisIdx) {
                    excelHeaders.push('Model URL', 'Providers URL');
                } else {
                    excelHeaders.push(h);
                }
            });

            const tbody = table.querySelector('tbody');
            const trs = getRealBodyRows(tbody);
            const sheetRows = [];

            let currentParent = null;

            for (const tr of trs) {
                const isHidden = tr.style.display === 'none';
                const tds = Array.from(tr.querySelectorAll('td'));
                const childMode = isChildRow(tr);

                if (!childMode) {
                    const info = getRowModelAndVariant(tr);
                    const creator = getRowCreator(tr);
                    const expandedParent = isExpandedParentRow(tr);

                    if (expandedParent) {
                        // Store parent info & skip parent row itself
                        currentParent = {
                            modelName: info.modelName,
                            creator,
                            tds,
                        };
                        continue;
                    }

                    currentParent = null;
                    if (isHidden) continue;

                    // Standalone model (or collapsed parent without children)
                    const rowCells = [];
                    const variantText =
                        info.variantName && info.variantName !== '__standalone__' && info.variantName !== '__default__'
                            ? info.variantName
                            : '';

                    for (let c = 0; c < totalTableCols; c++) {
                        if (c === 0) {
                            rowCells.push(
                                { t: 's', v: info.modelName },
                                { t: 's', v: variantText },
                                { t: 's', v: creator }
                            );
                        } else if (c === analysisIdx) {
                            const urls = extractFurtherAnalysisUrls(tds[c]);
                            rowCells.push(buildUrlCell(urls.modelUrl), buildUrlCell(urls.providersUrl));
                        } else {
                            rowCells.push(buildCellForExport(tds[c]));
                        }
                    }
                    sheetRows.push(rowCells);
                } else {
                    if (isHidden) continue;

                    // Child/variant row: inherit Creator & trailing model-level columns (Context Window, License, Further Analysis)
                    const info = getRowModelAndVariant(tr, currentParent ? currentParent.modelName : '');
                    const parentTds = currentParent ? currentParent.tds : [];
                    const modelName = currentParent ? currentParent.modelName : '';
                    const creator = currentParent ? currentParent.creator : '';

                    const childLen = tds.length;
                    const rowCells = [];

                    for (let c = 0; c < totalTableCols; c++) {
                        const sourceTd =
                            c < childLen && !tds[c].hasAttribute('data-aa-child-pad') ? tds[c] : parentTds[c];
                        if (c === 0) {
                            rowCells.push(
                                { t: 's', v: modelName },
                                { t: 's', v: info.variantName },
                                { t: 's', v: creator }
                            );
                        } else if (c === analysisIdx) {
                            const urls = extractFurtherAnalysisUrls(sourceTd);
                            rowCells.push(buildUrlCell(urls.modelUrl), buildUrlCell(urls.providersUrl));
                        } else {
                            rowCells.push(buildCellForExport(sourceTd));
                        }
                    }
                    sheetRows.push(rowCells);
                }
            }

            // Build worksheet using AOA of cell objects
            const aoa = [
                excelHeaders.map((h) => ({ t: 's', v: h })),
                ...sheetRows,
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);

            // Enable AutoFilter on single header row
            ws['!autofilter'] = {
                ref: XLSX.utils.encode_range({
                    s: { r: 0, c: 0 },
                    e: { r: sheetRows.length, c: excelHeaders.length - 1 },
                }),
            };

            // Auto-fit column widths reasonably
            ws['!cols'] = excelHeaders.map((h, colIdx) => {
                if (colIdx === 0) return { wch: 32 };
                if (h === 'Variant') return { wch: 24 };
                if (h === 'Creator') return { wch: 18 };
                if (h === 'Model URL' || h === 'Providers URL') return { wch: 48 };
                let maxLen = h.length;
                for (let r = 0; r < Math.min(sheetRows.length, 50); r++) {
                    const cell = sheetRows[r][colIdx];
                    if (cell && cell.v !== undefined) {
                        maxLen = Math.max(maxLen, String(cell.v).length + 2);
                    }
                }
                return { wch: Math.min(Math.max(maxLen, 12), 34) };
            });

            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Models Leaderboard');

            const { fileStamp } = formatExportTimestamp();
            XLSX.writeFile(wb, `artificialanalysis-models-${fileStamp}.xlsx`);
        } finally {
            isBusy = false;
            updateFloatingUI();
        }
    }

    // -------------------------------------------------------------------------
    // Exported Snapshot Interactive Engine (Row/Col Toggle + Native Sort)
    // -------------------------------------------------------------------------

    function setSnapshotRowExpanded(table, parentTr, expand, skipSync = false) {
        if (!table || !parentTr) return;
        const btn = getExpandButton(parentTr);
        if (!btn) return;
        const info = getRowModelAndVariant(parentTr);
        const collapsedMap = cfg.collapsedParentsMap || {};
        const meta = collapsedMap[info.modelName] || null;
        const children = snapshotRowChildrenMap.get(parentTr) || [];

        if (!skipSync) {
            removeAllSubstituteRows(table);
            removeCodingAgentColumn(table);
        }

        const applyNativeCellHtml = (origIdx, html) => {
            const attached = parentTr.querySelector(`td[${ORIG_COL_IDX_ATTR}="${origIdx}"]`);
            if (attached) {
                attached.innerHTML = html;
                return;
            }
            const detachedMap = snapshotDetachedTds.get(parentTr);
            if (detachedMap && detachedMap.has(origIdx)) {
                detachedMap.get(origIdx).innerHTML = html;
            }
        };

        const totalOrigCols = (cfg.totalOrigCols || 0);
        if (expand) {
            btn.setAttribute('aria-expanded', 'true');
            if (meta && meta.expandedBtnHtml) {
                btn.innerHTML = meta.expandedBtnHtml;
            } else {
                const span = btn.querySelector('span.text-neutral-500');
                if (span) span.remove();
            }
            for (let c = 1; c < totalOrigCols; c++) {
                applyNativeCellHtml(c, '');
            }
            children.forEach((cTr) => {
                cTr.removeAttribute(SNAP_COLLAPSED_ATTR);
                cTr.style.display = '';
            });
        } else {
            btn.setAttribute('aria-expanded', 'false');
            if (meta && meta.collapsedBtnHtml) {
                btn.innerHTML = meta.collapsedBtnHtml;
            }
            if (meta && Array.isArray(meta.tdHtmls)) {
                for (let c = 1; c < totalOrigCols; c++) {
                    const html = meta.tdHtmls[c - 1];
                    if (html !== undefined) applyNativeCellHtml(c, html);
                }
            }
            children.forEach((cTr) => {
                cTr.setAttribute(SNAP_COLLAPSED_ATTR, '1');
                cTr.style.display = 'none';
            });
        }

        if (!skipSync) {
            stampOriginalOrder(table);
            fullSync();
        }
    }

    function insertElByOrigColIdx(parentEl, el, selector, origColIdx) {
        const siblings = Array.from(parentEl.querySelectorAll(`${selector}[${ORIG_COL_IDX_ATTR}]`));
        let ref = null;
        for (const sib of siblings) {
            const idx = parseInt(sib.getAttribute(ORIG_COL_IDX_ATTR) || '-1', 10);
            if (idx > origColIdx) {
                ref = sib;
                break;
            }
        }
        parentEl.insertBefore(el, ref);
    }

    function toggleSnapshotColGroup(table, gIdx) {
        const grp = snapshotColGroups.find((g) => g.gIdx === gIdx);
        if (!grp || !grp.hasToggle) return;
        const { metricRow } = getHeaderRows(table);
        const tbody = table.querySelector('tbody');
        if (!metricRow || !tbody) return;

        removeAllSubstituteRows(table);
        removeAllCustomColumns(table);
        restoreMovedFrontGroups(table);

        grp.expanded = !grp.expanded;
        const allBodyRows = Array.from(tbody.querySelectorAll(`tr:not([${SUB_ROW_ATTR}])`));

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
                const th = metricRow.querySelector(`th[${ORIG_COL_IDX_ATTR}="${origColIdx}"]`);
                if (th) {
                    snapshotDetachedThs.set(origColIdx, th);
                    th.remove();
                }
                for (const tr of allBodyRows) {
                    const td = tr.querySelector(`td[${ORIG_COL_IDX_ATTR}="${origColIdx}"]`);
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

        // If native sort was on a column we just detached, reset native sort
        if (!grp.expanded && nativeSortOrigColIdx !== null) {
            if (!metricRow.querySelector(`th[${ORIG_COL_IDX_ATTR}="${nativeSortOrigColIdx}"]`)) {
                nativeSortOrigColIdx = null;
                nativeSortDir = null;
                restoreOriginalDomOrder(table);
            }
        }

        fullSync();
    }

    function parseNativeCellSortValue(rawText, isTextCol = false) {
        const txt = cleanText(rawText).replace(/\u2212/g, '-');
        if (!txt || txt === '--' || txt === '-' || txt === 'N/A') return null;
        if (isTextCol) return txt.toLowerCase();

        const numMatch = txt.match(/^\$?\s*(-?[\d,]+(?:\.\d+)?)\s*([kKmMbB])?(?:%|s|x|\/s|\s*tokens\/s)?$/);
        if (numMatch) {
            const base = parseFloat(numMatch[1].replace(/,/g, ''));
            if (Number.isFinite(base)) {
                const suffix = (numMatch[2] || '').toLowerCase();
                if (suffix === 'k') return base * 1e3;
                if (suffix === 'm') return base * 1e6;
                if (suffix === 'b') return base * 1e9;
                return base;
            }
        }

        const leadNum = txt.match(/^\$?\s*(-?[\d,]+(?:\.\d+)?)/);
        if (leadNum && /^[\$\-\d]/.test(txt)) {
            const v = parseFloat(leadNum[1].replace(/,/g, ''));
            if (Number.isFinite(v)) return v;
        }

        return txt.toLowerCase();
    }

    function updateAllNativeSortButtons(table) {
        const { metricRow } = getHeaderRows(table);
        if (!metricRow) return;
        metricRow.querySelectorAll(`th:not([${CUSTOM_COL_ATTR}])`).forEach((th) => {
            const origIdx = parseInt(th.getAttribute(ORIG_COL_IDX_ATTR) || '-1', 10);
            const btn = th.querySelector('button');
            if (!btn) return;
            const dir = origIdx === nativeSortOrigColIdx ? nativeSortDir : null;
            const svgs = btn.querySelectorAll('svg');
            const arrowSvg =
                Array.from(svgs).find((s) => /arrow-(up|down)/i.test(s.getAttribute('class') || '')) ||
                svgs[svgs.length - 1];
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
        updateAllCustomSortButtons(table);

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
                const info = getRowModelAndVariant(tr);
                return info.modelName ? info.modelName.toLowerCase() : null;
            }
            const td =
                tr.querySelector(`td[${ORIG_COL_IDX_ATTR}="${colIdx}"]`) ||
                (fallbackParentTr && fallbackParentTr.querySelector(`td[${ORIG_COL_IDX_ATTR}="${colIdx}"]`));
            return parseNativeCellSortValue(td ? td.textContent : '', false);
        };

        const cmp = (aVal, bVal) => {
            if (aVal === null && bVal === null) return 0;
            if (aVal === null) return 1;
            if (bVal === null) return -1;
            if (typeof aVal === 'number' && typeof bVal === 'number') {
                return dir === 'desc' ? bVal - aVal : aVal - bVal;
            }
            const sa = String(aVal);
            const sb = String(bVal);
            return dir === 'desc' ? sb.localeCompare(sa) : sa.localeCompare(sb);
        };

        groups.forEach((g) => {
            if (g.childTrs.length > 0) {
                g.childTrs.sort((a, b) => cmp(readCellSortVal(a, g.parentTr), readCellSortVal(b, g.parentTr)));
                const vals = g.childTrs.map((c) => readCellSortVal(c, g.parentTr)).filter((v) => v !== null);
                if (vals.length === 0) {
                    g.sortVal = null;
                } else if (vals.every((v) => typeof v === 'number')) {
                    g.sortVal = dir === 'desc' ? Math.max(...vals) : Math.min(...vals);
                } else {
                    g.sortVal = vals[0];
                }
            } else {
                g.sortVal = readCellSortVal(g.subTr || g.parentTr, null);
            }
        });

        groups.sort((a, b) => {
            const diff = cmp(a.sortVal, b.sortVal);
            return diff !== 0 ? diff : a.origIdx - b.origIdx;
        });

        runWithoutObserving(() => {
            const frag = document.createDocumentFragment();
            for (const g of groups) {
                if (g.subTr) frag.appendChild(g.subTr);
                frag.appendChild(g.parentTr);
                if (g.childTrs.length > 0) {
                    g.childTrs.forEach((c) => frag.appendChild(c));
                } else if (snapshotRowChildrenMap.has(g.parentTr)) {
                    snapshotRowChildrenMap.get(g.parentTr).forEach((c) => frag.appendChild(c));
                }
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

        // 1. Harvest full scores & variant snapshots before collapsing anything
        harvestScoresFromVisibleDom(table);
        harvestVariantSnapshotsFromVisibleDom(table);

        // 2. Index parent -> children rows
        let currentParent = null;
        for (const tr of Array.from(tbody.querySelectorAll('tr'))) {
            if (!isChildRow(tr)) {
                currentParent = tr;
                if (getExpandButton(tr)) {
                    snapshotRowChildrenMap.set(tr, []);
                }
            } else if (currentParent && snapshotRowChildrenMap.has(currentParent)) {
                snapshotRowChildrenMap.get(currentParent).push(tr);
            }
        }

        // 3. Stamp ORIG_COL_IDX_ATTR on all ths and tds
        const metricThs = Array.from(metricRow.querySelectorAll('th'));
        metricThs.forEach((th, idx) => th.setAttribute(ORIG_COL_IDX_ATTR, String(idx)));
        for (const tr of Array.from(tbody.querySelectorAll('tr'))) {
            Array.from(tr.querySelectorAll('td')).forEach((td, idx) => {
                td.setAttribute(ORIG_COL_IDX_ATTR, String(idx));
            });
        }

        // 4. Build super-header column group map
        const superThs = Array.from(superRow.querySelectorAll('th'));
        const metaList = Array.isArray(cfg.superGroupsMeta) ? cfg.superGroupsMeta : [];
        let cursor = 0;
        superThs.forEach((superTh, gIdx) => {
            const meta = metaList[gIdx];
            const span = meta ? meta.expandedCount : parseInt(superTh.getAttribute('colspan') || '1', 10);
            const startCol = cursor;
            const endCol = startCol + span;
            cursor = endCol;

            snapshotColGroups.push({
                gIdx,
                superTh,
                hasToggle: Boolean(meta && meta.hasToggle),
                expanded: true,
                startCol,
                endCol,
                keepIndices: new Set(meta && Array.isArray(meta.keepIndices) ? meta.keepIndices : [startCol]),
                collapsedButtonHtml: meta ? meta.collapsedButtonHtml : '',
                expandedButtonHtml: meta ? meta.expandedButtonHtml : '',
            });
        });

        // 5. Stamp original DOM order & collapse rows that were not expanded on export
        stampOriginalOrder(table);
        const expandedSet = new Set(Array.isArray(cfg.initialExpandedModels) ? cfg.initialExpandedModels : []);
        for (const parentTr of snapshotRowChildrenMap.keys()) {
            const info = getRowModelAndVariant(parentTr);
            if (!expandedSet.has(info.modelName)) {
                setSnapshotRowExpanded(table, parentTr, false, true);
            }
        }
    }

    // -------------------------------------------------------------------------
    // Export Interactive Web Page (.html)
    // -------------------------------------------------------------------------

    function absolutizeUrl(raw, originBase = location.origin) {
        if (!raw) return raw;
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('#') || /^https?:\/\//i.test(trimmed)) {
            return raw;
        }
        try {
            return new URL(trimmed, originBase).href;
        } catch {
            return raw;
        }
    }

    function absolutizeElementTreeUrls(root) {
        const originBase = location.origin;
        root.querySelectorAll('a[href]').forEach((a) => {
            const abs = absolutizeUrl(a.getAttribute('href'), originBase);
            if (abs) a.setAttribute('href', abs);
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
        });
        root.querySelectorAll('img').forEach((img) => {
            const rawSrc = img.getAttribute('src') || img.src;
            const abs = absolutizeUrl(rawSrc, originBase);
            if (abs) img.setAttribute('src', abs);
            img.removeAttribute('srcset');
            img.removeAttribute('loading');
        });
    }

    function absolutizeHtmlFragment(html) {
        if (!html) return '';
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        absolutizeElementTreeUrls(tpl.content);
        return tpl.innerHTML;
    }

    function collectPageStylesHtml() {
        const styleBlocks = [];
        const fallbackLinks = [];
        const originBase = location.origin;

        for (const sheet of Array.from(document.styleSheets)) {
            try {
                const rules = Array.from(sheet.cssRules || [])
                    .map((r) => r.cssText)
                    .join('\n');
                if (rules) {
                    const fixedRules = rules.replace(
                        /url\(\s*(['"]?)\/(?!\/)/g,
                        `url($1${originBase}/`
                    );
                    styleBlocks.push(fixedRules);
                }
            } catch {
                if (sheet.href) {
                    fallbackLinks.push(`<link rel="stylesheet" href="${escapeHtml(sheet.href)}">`);
                }
            }
        }

        const customExportCss = `
            body { margin: 0; padding: 16px 20px 88px 20px; }
            .aa-export-banner {
                max-width: 100%;
                margin: 0 auto 14px auto;
                padding: 10px 14px;
                border-radius: 10px;
                background: #111827;
                color: #f9fafb;
                font-family: system-ui, -apple-system, sans-serif;
                font-size: 12px;
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                box-shadow: 0 4px 12px rgba(0,0,0,0.12);
            }
            .aa-export-banner a { color: #60a5fa; text-decoration: underline; }
            .aa-export-table-wrap {
                overflow: auto;
                max-height: calc(100vh - 96px);
                border-radius: 10px;
                border: 1px solid rgba(0, 0, 0, 0.1);
                background: #ffffff;
                color: #111827;
            }
            .aa-export-table-wrap table {
                width: 100%;
                border-collapse: separate !important;
                border-spacing: 0 !important;
            }
        `;

        return [
            ...fallbackLinks,
            `<style id="aa-exported-styles">\n${styleBlocks.join('\n').replace(/<\/style/gi, '<\\/style')}\n${customExportCss}\n</style>`,
        ].join('\n');
    }

    async function exportToWebHtml() {
        const table = getTable();
        if (!table) return;

        const prevShowCai = showCodingAgentIndex;
        const prevCustomSortCol = customSortCol;
        const prevCustomSortDir = customSortDir;
        const origExpandedModels = getExpandState(table).expanded.map((b) => {
            const tr = b.closest('tr');
            return tr ? getRowModelAndVariant(tr).modelName : '';
        }).filter(Boolean);

        const superGroupsMeta = [];

        isBusy = true;
        isSyncing = true;
        try {
            updateFloatingUI('Preparing Web...');
            if (prevShowCai) {
                await ensureSweAtlasScores();
            }
            removeAllSubstituteRows(table);
            if (prevCustomSortCol !== null) restoreOriginalDomOrder(table);
            removeAllCustomColumns(table);
            restoreMovedFrontGroups(table);
            await waitFrames(1);

            // 1. Probe super-header groups & ensure ALL column groups are EXPANDED
            const { superRow, metricRow } = getHeaderRows(table);
            if (superRow && metricRow) {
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
                    for (let k = 0; k < gIdx; k++) {
                        startCol += parseInt(currentSuperThs[k].getAttribute('colspan') || '1', 10);
                    }

                    const beforeHeaders = getNativeMetricHeaders(table).map((th) => cleanText(th.textContent));
                    const beforeSpan = parseInt(sth.getAttribute('colspan') || '1', 10);
                    const beforeSlice = beforeHeaders.slice(startCol, startCol + beforeSpan);
                    const beforeBtnHtml = absolutizeHtmlFragment(btn.innerHTML);

                    btn.click();
                    await waitForCondition(
                        () => getNativeMetricHeaders(table).length !== beforeHeaders.length,
                        15000,
                        50
                    );
                    await waitFrames(1);

                    const afterSuperTh = superRow.querySelectorAll('th')[gIdx];
                    const afterBtn = afterSuperTh && afterSuperTh.querySelector('button');
                    const afterHeaders = getNativeMetricHeaders(table).map((th) => cleanText(th.textContent));
                    const afterSpan = afterSuperTh ? parseInt(afterSuperTh.getAttribute('colspan') || '1', 10) : beforeSpan;
                    const afterSlice = afterHeaders.slice(startCol, startCol + afterSpan);
                    const afterBtnHtml = afterBtn ? absolutizeHtmlFragment(afterBtn.innerHTML) : beforeBtnHtml;

                    if (afterHeaders.length > beforeHeaders.length) {
                        // Was collapsed -> now expanded (leave expanded for capture!)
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
                        // Was expanded -> click again to restore expanded for capture
                        const restoreBtn = afterSuperTh && afterSuperTh.querySelector('button');
                        if (restoreBtn) {
                            restoreBtn.click();
                            await waitForCondition(
                                () => getNativeMetricHeaders(table).length === beforeHeaders.length,
                                1500,
                                25
                            );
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

            // Compute exact keepIndices for each group in final expanded header layout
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

            // 2. Collapse any currently expanded rows temporarily to capture collapsed defaults across ALL 52 cols
            updateFloatingUI('Snapshotting rows...');
            const initiallyExpandedBtns = getExpandState(table).expanded;
            if (initiallyExpandedBtns.length > 0) {
                const CHUNK = 45;
                for (let i = 0; i < initiallyExpandedBtns.length; i += CHUNK) {
                    initiallyExpandedBtns.slice(i, i + CHUNK).forEach((b) => b.click());
                    await waitFrames(1);
                }
                await waitForCondition(
                    () =>
                        initiallyExpandedBtns.every((b) => {
                            if (b.getAttribute('aria-expanded') !== 'false') return false;
                            const tr = b.closest('tr');
                            const td = tr && tr.children[1];
                            return Boolean(td && cleanText(td.textContent) !== '');
                        }),
                    3500,
                    25
                );
                await waitFrames(2);
            }

            const collapsedParentsMap = {};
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

            // 3. Expand ALL collapsed rows so every variant row is captured in table DOM
            if (allCollapsedBtns.length > 0) {
                const CHUNK = 45;
                for (let i = 0; i < allCollapsedBtns.length; i += CHUNK) {
                    allCollapsedBtns.slice(i, i + CHUNK).forEach((b) => b.click());
                    updateFloatingUI(`Capturing ${Math.min(i + CHUNK, allCollapsedBtns.length)}/${allCollapsedBtns.length}...`);
                    await waitFrames(1);
                }
                await waitForCondition(
                    () =>
                        allCollapsedBtns.every((b) => {
                            if (b.getAttribute('aria-expanded') !== 'true') return false;
                            const tr = b.closest('tr');
                            return Boolean(tr && tr.nextElementSibling && isChildRow(tr.nextElementSibling));
                        }),
                    3500,
                    25
                );
                await waitFrames(2);
            }

            // Capture expanded button HTML for each parent row
            for (const btn of getExpandButtons(table)) {
                const tr = btn.closest('tr');
                if (!tr) continue;
                const info = getRowModelAndVariant(tr);
                if (info.modelName && collapsedParentsMap[info.modelName]) {
                    collapsedParentsMap[info.modelName].expandedBtnHtml = absolutizeHtmlFragment(btn.innerHTML);
                }
            }

            // 4. Clone full expanded table, pad child rows to match full column count, and sanitize attributes/URLs
            updateFloatingUI('Building HTML...');
            const tableClone = table.cloneNode(true);
            delete tableClone.dataset.aaHelperAttached;
            const fullColCount = finalNativeHeaders.length;
            tableClone.querySelectorAll('tr').forEach((tr) => {
                tr.style.display = '';
                tr.removeAttribute(ORIG_INDEX_ATTR);
                tr.removeAttribute(SUB_ROW_ATTR);
                tr.classList.remove('animate-in', 'fade-in-0');
            });
            const cloneTbody = tableClone.querySelector('tbody');
            if (cloneTbody) {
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
            tableClone.querySelectorAll(`[${CUSTOM_COL_ATTR}], [${MOVED_COL_ATTR}], [${MOVED_GROUP_ATTR}], [${ORIG_NATIVE_IDX_ATTR}], [${INTEL_ANCHOR_ATTR}]`).forEach((el) => {
                el.removeAttribute(CUSTOM_COL_ATTR);
                el.removeAttribute(MOVED_COL_ATTR);
                el.removeAttribute(MOVED_GROUP_ATTR);
                el.removeAttribute(ORIG_NATIVE_IDX_ATTR);
                el.removeAttribute(INTEL_ANCHOR_ATTR);
            });
            absolutizeElementTreeUrls(tableClone);

            // 5. Build standalone HTML document
            const now = new Date();
            const { fileStamp, displayStamp } = formatExportTimestamp(now);
            const timeStr = now.toLocaleString();
            const snapshotId = String(Date.now());
            const exportConfig = {
                isExportedSnapshot: true,
                snapshotId,
                totalOrigCols: finalNativeHeaders.length,
                superGroupsMeta,
                collapsedParentsMap,
                initialExpandedModels: origExpandedModels,
                initialShowCai: prevShowCai,
                initialGroupOrder: [...groupOrder],
                initialFullWidth: fullWidthMode,
                initialSweAtlasScores: serializeSweAtlasScores(),
                initialFilterState: normalizeFilterState(filterState),
                initialPresets: loadPresets(),
                initialActivePreset: activePresetName,
            };

            const safeRuntimeFn = runLeaderboardHelper.toString().replace(/<\/script/gi, '<\\/script');
            const safeConfigJson = JSON.stringify(exportConfig).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
            const htmlClass = escapeHtml(document.documentElement.className || '');
            const bodyClass = escapeHtml(document.body.className || '');
            const stylesHtml = collectPageStylesHtml();

            const fullHtml = `<!DOCTYPE html>
<html class="${htmlClass}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Artificial Analysis Models Leaderboard Snapshot (${displayStamp})</title>
${stylesHtml}
<script src="https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js">${'<'}/script>
</head>
<body class="${bodyClass}">
<div class="aa-export-banner">
    <div>
        <strong>Artificial Analysis — Interactive Model Leaderboard Snapshot</strong>
        <span style="opacity:0.8;margin-left:8px;">Exported: ${escapeHtml(timeStr)}</span>
    </div>
    <div style="opacity:0.9;">
        Source: <a href="${escapeHtml(location.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(location.href)}</a>
        &nbsp;•&nbsp; Controls &amp; Filters bottom-right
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
        document.addEventListener('DOMContentLoaded', function () {
            runLeaderboardHelper(EXPORT_CONFIG);
        });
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
            a.download = `artificialanalysis-leaderboard-${fileStamp}.html`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
        } catch (err) {
            console.error('[AA Helper] exportToWebHtml error:', err);
            alert(`Gagal export web HTML: ${err && err.message ? err.message : err}`);
        } finally {
            // 6. Restore live page rows & column group states cleanly
            try {
                const restoreCollapseBtns = getExpandButtons(table).filter((btn) => {
                    const tr = btn.closest('tr');
                    const model = tr ? getRowModelAndVariant(tr).modelName : '';
                    return btn.getAttribute('aria-expanded') === 'true' && !origExpandedModels.includes(model);
                });
                const CHUNK = 45;
                for (let i = 0; i < restoreCollapseBtns.length; i += CHUNK) {
                    restoreCollapseBtns.slice(i, i + CHUNK).forEach((b) => b.click());
                    await waitFrames(1);
                }
                if (restoreCollapseBtns.length > 0) {
                    await waitForCondition(
                        () => restoreCollapseBtns.every((b) => b.getAttribute('aria-expanded') === 'false'),
                        3000,
                        25
                    );
                }
                await waitFrames(2);

                const { superRow } = getHeaderRows(table);
                if (superRow) {
                    for (const gMeta of superGroupsMeta) {
                        if (gMeta.hasToggle && !gMeta.initiallyExpanded) {
                            const sth = superRow.querySelectorAll('th')[gMeta.gIdx];
                            const btn = sth && sth.querySelector('button');
                            if (btn) {
                                const beforeLen = getNativeMetricHeaders(table).length;
                                btn.click();
                                await waitForCondition(
                                    () => getNativeMetricHeaders(table).length !== beforeLen,
                                    15000,
                                    50
                                );
                                await waitFrames(1);
                            }
                        }
                    }
                }
            } catch (restoreErr) {
                console.error('[AA Helper] restore after web export error:', restoreErr);
            }

            if (tableObserver) tableObserver.takeRecords();
            isSyncing = false;
            isBusy = false;
            customSortCol = prevCustomSortCol;
            customSortDir = prevCustomSortDir;
            await fullSync();
        }
    }

    // -------------------------------------------------------------------------
    // Floating UI Bar & Filter Preset Panel
    // -------------------------------------------------------------------------

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    async function applyFilterChangeAndRefresh() {
        saveFilterState();
        await fullSync();
    }

    function ensureFilterPanelElement() {
        let panel = document.getElementById('aa-helper-filter-panel');
        if (panel) return panel;

        panel = document.createElement('div');
        panel.id = 'aa-helper-filter-panel';
        panel.style.cssText = [
            'position: fixed',
            'right: 16px',
            'bottom: 68px',
            'z-index: 9999',
            'width: 580px',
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

    function renderFilterPanel() {
        const panel = ensureFilterPanelElement();
        panel.style.display = filterPanelOpen ? 'flex' : 'none';
        if (!filterPanelOpen) return;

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
        const manualEnabledCount = filterState.manual.items.filter((i) => i.enabled).length;
        const specialEnabledCount = filterState.specialCases.filter((i) => i.enabled).length;

        const miniBtn =
            'cursor:pointer;padding:3px 8px;border-radius:5px;border:1px solid rgba(255,255,255,0.2);background:#1f2937;color:#e5e7eb;font-size:11px;font-weight:600;';
        const inputCss =
            'background:#111827;color:#f9fafb;border:1px solid rgba(255,255,255,0.2);border-radius:6px;padding:4px 8px;font-size:12px;outline:none;';

        const prevScrollBody = panel.querySelector('.aa-fp-scroll-body');
        const prevBodyTop = prevScrollBody ? prevScrollBody.scrollTop : 0;
        const prevCreatorList = panel.querySelector('.aa-fp-creator-list');
        const prevCreatorTop = prevCreatorList ? prevCreatorList.scrollTop : 0;

        panel.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.12);background:rgba(31,41,55,0.7);">
                <div style="display:flex;align-items:center;gap:10px;">
                    <span style="font-weight:700;font-size:13px;">Custom Filters & Presets</span>
                    <span style="font-size:11px;color:#93c5fd;background:rgba(59,130,246,0.18);padding:2px 8px;border-radius:999px;">
                        Showing ${filterCounts.visible} / ${filterCounts.total} rows
                    </span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                    <button type="button" id="aa-fp-reset-all" style="${miniBtn};background:#7f1d1d;border-color:#ef4444;">Reset All</button>
                    <button type="button" id="aa-fp-close" style="${miniBtn};padding:3px 9px;">✕</button>
                </div>
            </div>

            <div class="aa-fp-scroll-body" style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:14px;">
                <!-- Presets -->
                <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                    <div style="font-weight:700;margin-bottom:6px;color:#e5e7eb;">Presets</div>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                        <select id="aa-fp-preset-select" style="${inputCss};flex:1;min-width:140px;">
                            <option value="">-- Select Preset --</option>
                            ${presetNames
                                .map(
                                    (name) =>
                                        `<option value="${escapeHtml(name)}" ${
                                            activePresetName === name ? 'selected' : ''
                                        }>${escapeHtml(name)}</option>`
                                )
                                .join('')}
                        </select>
                        <input id="aa-fp-preset-name" type="text" placeholder="Preset name..." value="${escapeHtml(
                            activePresetName
                        )}" style="${inputCss};width:150px;" />
                        <button type="button" id="aa-fp-preset-save" style="${miniBtn};background:#2563eb;border-color:#3b82f6;">Save</button>
                        <button type="button" id="aa-fp-preset-delete" style="${miniBtn};background:#991b1b;border-color:#dc2626;" ${
                            activePresetName && presets[activePresetName] ? '' : 'disabled'
                        }>Delete</button>
                    </div>
                </div>

                <!-- 1. Creators -->
                <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                        <span style="font-weight:700;">1. Creator (${selectedCreatorsCount}/${allCreators.length})</span>
                        <div style="display:flex;align-items:center;gap:6px;">
                            <input id="aa-fp-creator-search" type="text" placeholder="Search creator..." value="${escapeHtml(
                                creatorSearchTerm
                            )}" style="${inputCss};width:130px;padding:2px 7px;font-size:11px;" />
                            <button type="button" id="aa-fp-creator-all" style="${miniBtn}">Select All</button>
                            <button type="button" id="aa-fp-creator-none" style="${miniBtn}">Unselect All</button>
                        </div>
                    </div>
                    <div class="aa-fp-creator-list" style="max-height:135px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:4px 8px;">
                        ${filteredCreators
                            .map((c) => {
                                const checked = isCreatorSelected(c);
                                return `<label style="display:flex;align-items:center;gap:5px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                    <input type="checkbox" class="aa-fp-creator-cb" value="${escapeHtml(c)}" ${
                                    checked ? 'checked' : ''
                                } />
                                    <span style="overflow:hidden;text-overflow:ellipsis;" title="${escapeHtml(c)}">${escapeHtml(
                                    c
                                )}</span>
                                </label>`;
                            })
                            .join('')}
                    </div>
                </div>

                <!-- 2. Variants -->
                <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                        <span style="font-weight:700;">2. Variant / Effort (${selectedVariantsCount}/${allVariants.length})</span>
                        <div style="display:flex;align-items:center;gap:6px;">
                            <button type="button" id="aa-fp-variant-all" style="${miniBtn}">Select All</button>
                            <button type="button" id="aa-fp-variant-none" style="${miniBtn}">Unselect All</button>
                        </div>
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,1fr));gap:4px 8px;">
                        ${allVariants
                            .map((v) => {
                                const checked = isVariantCategorySelected(v);
                                return `<label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                                    <input type="checkbox" class="aa-fp-variant-cb" value="${escapeHtml(v)}" ${
                                    checked ? 'checked' : ''
                                } />
                                    <span>${escapeHtml(v)}</span>
                                </label>`;
                            })
                            .join('')}
                    </div>
                </div>

                <!-- 3. Manual Model Name List -->
                <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:10px;">
                    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
                        <span style="font-weight:700;">3. Manual Model Name (${manualEnabledCount}/${
            filterState.manual.items.length
        })</span>
                        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                            <button type="button" id="aa-fp-manual-mode" style="${miniBtn};background:${
            filterState.manual.includeMode === 'include' ? '#065f46' : '#9a3412'
        };">${filterState.manual.includeMode === 'include' ? 'Mode: Include' : 'Mode: Exclude'}</button>
                            <button type="button" id="aa-fp-manual-comb" style="${miniBtn};background:#1d4ed8;" title="Cara gabung Manual Name (Include) dengan filter Creator & Variant: OR = tambah ke hasil; AND = wajib cocok semua">Manual Link: ${filterState.manual.combinator.toUpperCase()}</button>
                            <button type="button" id="aa-fp-manual-all" style="${miniBtn}">Select All</button>
                            <button type="button" id="aa-fp-manual-none" style="${miniBtn}">Unselect All</button>
                            <button type="button" id="aa-fp-manual-clear" style="${miniBtn};background:#7f1d1d;">Clear</button>
                        </div>
                    </div>
                    <div style="display:flex;gap:6px;margin-bottom:8px;">
                        <input id="aa-fp-manual-input" list="aa-fp-model-datalist" type="text" placeholder="Type/paste model name (comma-separated supported)..." style="${inputCss};flex:1;" />
                        <datalist id="aa-fp-model-datalist">
                            ${allModels.map((m) => `<option value="${escapeHtml(m)}"></option>`).join('')}
                        </datalist>
                        <button type="button" id="aa-fp-manual-add" style="${miniBtn};background:#059669;border-color:#10b981;padding:4px 12px;">Add</button>
                    </div>
                    <div style="max-height:110px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:6px;">
                        ${
                            filterState.manual.items.length === 0
                                ? '<span style="color:#9ca3af;font-size:11px;">No manual model names added (inactive).</span>'
                                : filterState.manual.items
                                      .map(
                                          (it, idx) => `
                                    <span style="display:inline-flex;align-items:center;gap:5px;background:#111827;border:1px solid rgba(255,255,255,0.18);border-radius:999px;padding:2px 8px;">
                                        <input type="checkbox" class="aa-fp-manual-cb" data-idx="${idx}" ${
                                              it.enabled ? 'checked' : ''
                                          } />
                                        <span>${escapeHtml(it.name)}</span>
                                        <button type="button" class="aa-fp-manual-del" data-idx="${idx}" style="cursor:pointer;background:none;border:none;color:#f87171;font-weight:700;padding:0 2px;">×</button>
                                    </span>`
                                      )
                                      .join('')
                        }
                    </div>
                </div>

                <!-- 4. Special Cases (Always Include Exception) -->
                <div style="background:rgba(31,41,55,0.55);border:1px solid rgba(245,158,11,0.35);border-radius:8px;padding:10px;">
                    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
                        <span style="font-weight:700;color:#fcd34d;">4. Special Cases — Always Show (${specialEnabledCount}/${
            filterState.specialCases.length
        })</span>
                        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                            <button type="button" id="aa-fp-special-all" style="${miniBtn}">Select All</button>
                            <button type="button" id="aa-fp-special-none" style="${miniBtn}">Unselect All</button>
                            <button type="button" id="aa-fp-special-clear" style="${miniBtn};background:#7f1d1d;">Clear</button>
                        </div>
                    </div>
                    <div style="font-size:11px;color:#9ca3af;margin-bottom:8px;">
                        Exception override: selected Model + Variant will still appear even if unchecked in Creator/Variant/AND filters.
                    </div>
                    <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">
                        <input id="aa-fp-special-model" list="aa-fp-model-datalist" type="text" placeholder="Model name (e.g. Qwen3.8 27B)..." style="${inputCss};flex:1;min-width:170px;" />
                        <select id="aa-fp-special-variant" style="${inputCss};min-width:140px;">
                            <option value="__any__">Any Variant</option>
                            ${allVariants
                                .map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`)
                                .join('')}
                        </select>
                        <button type="button" id="aa-fp-special-add" style="${miniBtn};background:#d97706;border-color:#f59e0b;color:#fff;padding:4px 12px;">Add</button>
                    </div>
                    <div style="max-height:110px;overflow-y:auto;display:flex;flex-wrap:wrap;gap:6px;">
                        ${
                            filterState.specialCases.length === 0
                                ? '<span style="color:#9ca3af;font-size:11px;">No special cases added.</span>'
                                : filterState.specialCases
                                      .map((it, idx) => {
                                          const vLabel = it.variant === '__any__' ? 'Any Variant' : it.variant;
                                          return `
                                    <span style="display:inline-flex;align-items:center;gap:5px;background:#111827;border:1px solid rgba(245,158,11,0.45);border-radius:999px;padding:2px 8px;">
                                        <input type="checkbox" class="aa-fp-special-cb" data-idx="${idx}" ${
                                              it.enabled ? 'checked' : ''
                                          } />
                                        <span>${escapeHtml(it.model)}</span>
                                        <span style="font-size:10px;background:rgba(245,158,11,0.22);color:#fcd34d;padding:1px 6px;border-radius:999px;">${escapeHtml(
                                            vLabel
                                        )}</span>
                                        <button type="button" class="aa-fp-special-del" data-idx="${idx}" style="cursor:pointer;background:none;border:none;color:#f87171;font-weight:700;padding:0 2px;">×</button>
                                    </span>`;
                                      })
                                      .join('')
                        }
                    </div>
                </div>
            </div>
        `;

        const nextScrollBody = panel.querySelector('.aa-fp-scroll-body');
        if (nextScrollBody && prevBodyTop > 0) nextScrollBody.scrollTop = prevBodyTop;
        const nextCreatorList = panel.querySelector('.aa-fp-creator-list');
        if (nextCreatorList && prevCreatorTop > 0) nextCreatorList.scrollTop = prevCreatorTop;

        // Wire Panel Events
        panel.querySelector('#aa-fp-close').addEventListener('click', () => {
            filterPanelOpen = false;
            renderFilterPanel();
            updateFloatingUI();
        });

        panel.querySelector('#aa-fp-reset-all').addEventListener('click', () => {
            filterState = createDefaultFilterState();
            saveActivePresetName('');
            applyFilterChangeAndRefresh();
        });

        // Presets
        panel.querySelector('#aa-fp-preset-select').addEventListener('change', (e) => {
            const name = e.target.value;
            if (!name) {
                saveActivePresetName('');
                renderFilterPanel();
                return;
            }
            const loaded = loadPresets();
            if (loaded[name]) {
                filterState = normalizeFilterState(loaded[name]);
                saveActivePresetName(name);
                applyFilterChangeAndRefresh();
            }
        });

        panel.querySelector('#aa-fp-preset-save').addEventListener('click', () => {
            const nameInput = panel.querySelector('#aa-fp-preset-name');
            const name = cleanText(nameInput ? nameInput.value : '');
            if (!name) {
                alert('Masukkan nama preset terlebih dahulu.');
                return;
            }
            const allPresets = loadPresets();
            allPresets[name] = normalizeFilterState(filterState);
            savePresets(allPresets);
            saveActivePresetName(name);
            renderFilterPanel();
        });

        panel.querySelector('#aa-fp-preset-delete').addEventListener('click', () => {
            if (!activePresetName) return;
            const allPresets = loadPresets();
            if (!allPresets[activePresetName]) return;
            delete allPresets[activePresetName];
            savePresets(allPresets);
            saveActivePresetName('');
            renderFilterPanel();
        });

        // Creators
        const creatorSearchEl = panel.querySelector('#aa-fp-creator-search');
        creatorSearchEl.addEventListener('input', (e) => {
            const pos = e.target.selectionStart;
            creatorSearchTerm = e.target.value;
            renderFilterPanel();
            const newInput = document.getElementById('aa-fp-creator-search');
            if (newInput) {
                newInput.focus();
                if (pos !== null) newInput.setSelectionRange(pos, pos);
            }
        });

        panel.querySelector('#aa-fp-creator-all').addEventListener('click', () => {
            filterState.creators = { mode: 'all', selected: [] };
            applyFilterChangeAndRefresh();
        });

        panel.querySelector('#aa-fp-creator-none').addEventListener('click', () => {
            filterState.creators = { mode: 'custom', selected: [] };
            applyFilterChangeAndRefresh();
        });

        panel.querySelectorAll('.aa-fp-creator-cb').forEach((cb) => {
            cb.addEventListener('change', () => {
                const currentSet =
                    filterState.creators.mode === 'all'
                        ? new Set(getSortedCreators())
                        : new Set(filterState.creators.selected);
                if (cb.checked) currentSet.add(cb.value);
                else currentSet.delete(cb.value);

                const allList = getSortedCreators();
                if (allList.length > 0 && allList.every((c) => currentSet.has(c))) {
                    filterState.creators = { mode: 'all', selected: [] };
                } else {
                    filterState.creators = { mode: 'custom', selected: Array.from(currentSet) };
                }
                applyFilterChangeAndRefresh();
            });
        });

        // Variants
        panel.querySelector('#aa-fp-variant-all').addEventListener('click', () => {
            filterState.variants = { mode: 'all', selected: [] };
            applyFilterChangeAndRefresh();
        });

        panel.querySelector('#aa-fp-variant-none').addEventListener('click', () => {
            filterState.variants = { mode: 'custom', selected: [] };
            applyFilterChangeAndRefresh();
        });

        panel.querySelectorAll('.aa-fp-variant-cb').forEach((cb) => {
            cb.addEventListener('change', () => {
                const currentSet =
                    filterState.variants.mode === 'all'
                        ? new Set(getSortedVariants())
                        : new Set(filterState.variants.selected);
                if (cb.checked) currentSet.add(cb.value);
                else currentSet.delete(cb.value);

                const allList = getSortedVariants();
                if (allList.length > 0 && allList.every((v) => currentSet.has(v))) {
                    filterState.variants = { mode: 'all', selected: [] };
                } else {
                    filterState.variants = { mode: 'custom', selected: Array.from(currentSet) };
                }
                applyFilterChangeAndRefresh();
            });
        });

        // Manual Model Name List
        panel.querySelector('#aa-fp-manual-mode').addEventListener('click', () => {
            filterState.manual.includeMode = filterState.manual.includeMode === 'include' ? 'exclude' : 'include';
            applyFilterChangeAndRefresh();
        });

        panel.querySelector('#aa-fp-manual-comb').addEventListener('click', () => {
            filterState.manual.combinator = filterState.manual.combinator === 'or' ? 'and' : 'or';
            applyFilterChangeAndRefresh();
        });

        panel.querySelector('#aa-fp-manual-all').addEventListener('click', () => {
            filterState.manual.items.forEach((it) => {
                it.enabled = true;
            });
            applyFilterChangeAndRefresh();
        });

        panel.querySelector('#aa-fp-manual-none').addEventListener('click', () => {
            filterState.manual.items.forEach((it) => {
                it.enabled = false;
            });
            applyFilterChangeAndRefresh();
        });

        panel.querySelector('#aa-fp-manual-clear').addEventListener('click', () => {
            filterState.manual.items = [];
            applyFilterChangeAndRefresh();
        });

        const addManualNames = () => {
            const input = panel.querySelector('#aa-fp-manual-input');
            const raw = input ? input.value : '';
            const parts = raw
                .split(/[\n,]+/)
                .map((s) => cleanText(s))
                .filter(Boolean);
            if (parts.length === 0) return;

            const existingLower = new Set(filterState.manual.items.map((it) => it.name.toLowerCase()));
            for (const p of parts) {
                if (!existingLower.has(p.toLowerCase())) {
                    filterState.manual.items.push({ name: p, enabled: true });
                    existingLower.add(p.toLowerCase());
                }
            }
            applyFilterChangeAndRefresh();
        };

        panel.querySelector('#aa-fp-manual-add').addEventListener('click', addManualNames);
        panel.querySelector('#aa-fp-manual-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                addManualNames();
            }
        });

        panel.querySelectorAll('.aa-fp-manual-cb').forEach((cb) => {
            cb.addEventListener('change', () => {
                const idx = parseInt(cb.dataset.idx, 10);
                if (filterState.manual.items[idx]) {
                    filterState.manual.items[idx].enabled = cb.checked;
                    applyFilterChangeAndRefresh();
                }
            });
        });

        panel.querySelectorAll('.aa-fp-manual-del').forEach((btn) => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.idx, 10);
                if (!Number.isNaN(idx)) {
                    filterState.manual.items.splice(idx, 1);
                    applyFilterChangeAndRefresh();
                }
            });
        });

        // Special Cases (Always Include)
        panel.querySelector('#aa-fp-special-all').addEventListener('click', () => {
            filterState.specialCases.forEach((it) => {
                it.enabled = true;
            });
            applyFilterChangeAndRefresh();
        });

        panel.querySelector('#aa-fp-special-none').addEventListener('click', () => {
            filterState.specialCases.forEach((it) => {
                it.enabled = false;
            });
            applyFilterChangeAndRefresh();
        });

        panel.querySelector('#aa-fp-special-clear').addEventListener('click', () => {
            filterState.specialCases = [];
            applyFilterChangeAndRefresh();
        });

        const addSpecialCase = () => {
            const modelInput = panel.querySelector('#aa-fp-special-model');
            const variantSelect = panel.querySelector('#aa-fp-special-variant');
            const model = cleanText(modelInput ? modelInput.value : '');
            const variant = (variantSelect ? variantSelect.value : '__any__') || '__any__';
            if (!model) return;

            const exists = filterState.specialCases.some(
                (it) =>
                    it.model.toLowerCase() === model.toLowerCase() &&
                    it.variant.toLowerCase() === variant.toLowerCase()
            );
            if (!exists) {
                filterState.specialCases.push({ model, variant, enabled: true });
            }
            applyFilterChangeAndRefresh();
        };

        panel.querySelector('#aa-fp-special-add').addEventListener('click', addSpecialCase);
        panel.querySelector('#aa-fp-special-model').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                addSpecialCase();
            }
        });

        panel.querySelectorAll('.aa-fp-special-cb').forEach((cb) => {
            cb.addEventListener('change', () => {
                const idx = parseInt(cb.dataset.idx, 10);
                if (filterState.specialCases[idx]) {
                    filterState.specialCases[idx].enabled = cb.checked;
                    applyFilterChangeAndRefresh();
                }
            });
        });

        panel.querySelectorAll('.aa-fp-special-del').forEach((btn) => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.idx, 10);
                if (!Number.isNaN(idx)) {
                    filterState.specialCases.splice(idx, 1);
                    applyFilterChangeAndRefresh();
                }
            });
        });
    }

    function createFloatingUI() {
        if (document.getElementById('aa-helper-bar')) return;

        const bar = document.createElement('div');
        bar.id = 'aa-helper-bar';
        bar.style.cssText = [
            'position: fixed',
            'right: 16px',
            'bottom: 16px',
            'z-index: 9999',
            'display: flex',
            'align-items: center',
            'gap: 8px',
            'padding: 8px 10px',
            'border-radius: 10px',
            'background: rgba(17, 24, 39, 0.94)',
            'color: #ffffff',
            'box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25)',
            'border: 1px solid rgba(255, 255, 255, 0.12)',
            'font-family: system-ui, -apple-system, sans-serif',
            'font-size: 12px',
            'backdrop-filter: blur(8px)',
        ].join(';');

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

        const expandBtn = document.createElement('button');
        expandBtn.id = 'aa-helper-expand-btn';
        expandBtn.type = 'button';
        expandBtn.style.cssText = btnStyle;
        expandBtn.addEventListener('click', () => {
            if (!isBusy) toggleExpandAll();
        });

        const caiBtn = document.createElement('button');
        caiBtn.id = 'aa-helper-cai-btn';
        caiBtn.type = 'button';
        caiBtn.style.cssText = btnStyle;
        caiBtn.title = 'Toggle Coding Agent Index (60% FrontierCode-AA 2.0 + 40% Terminal-Bench 4.0) & SWE-Atlas-QnA-AA';
        caiBtn.addEventListener('click', async () => {
            if (isBusy) return;
            showCodingAgentIndex = !showCodingAgentIndex;
            safeSetStorage(STORAGE_KEY_SHOW_CAI, String(showCodingAgentIndex));
            if (!showCodingAgentIndex) {
                const caiSortCols = [
                    CUSTOM_COL_VALUE,
                    CUSTOM_COL_CAI_COST,
                    CUSTOM_COL_COST_TIME,
                    CUSTOM_COL_FC,
                    CUSTOM_COL_TB,
                    CUSTOM_COL_SWE_ATLAS,
                ];
                if (customSortCol !== null && caiSortCols.includes(customSortCol)) {
                    customSortCol = null;
                    customSortDir = null;
                    const table = getTable();
                    if (table) restoreOriginalDomOrder(table);
                }
            }
            await fullSync();
        });

        const filterBtn = document.createElement('button');
        filterBtn.id = 'aa-helper-filter-btn';
        filterBtn.type = 'button';
        filterBtn.style.cssText = btnStyle;
        filterBtn.addEventListener('click', () => {
            filterPanelOpen = !filterPanelOpen;
            if (filterPanelOpen) {
                const table = getTable();
                if (table) scanTableFilterMetadata(table);
            }
            renderFilterPanel();
            updateFloatingUI();
        });

        const exportBtn = document.createElement('button');
        exportBtn.id = 'aa-helper-export-btn';
        exportBtn.type = 'button';
        exportBtn.style.cssText = `${btnStyle}; background: #059669; border-color: #10b981;`;
        exportBtn.textContent = 'Export .xlsx';
        exportBtn.addEventListener('click', () => {
            if (!isBusy) exportToXlsx();
        });

        const widthBtn = document.createElement('button');
        widthBtn.id = 'aa-helper-width-btn';
        widthBtn.type = 'button';
        widthBtn.style.cssText = btnStyle;
        widthBtn.title = 'Toggle lebar tabel penuh (Full Width)';
        widthBtn.addEventListener('click', () => {
            fullWidthMode = !fullWidthMode;
            safeSetStorage(STORAGE_KEY_FULL_WIDTH, String(fullWidthMode));
            applyFullWidthState(getTable());
            updateFloatingUI();
        });

        const resetOrderBtn = document.createElement('button');
        resetOrderBtn.id = 'aa-helper-reset-order-btn';
        resetOrderBtn.type = 'button';
        resetOrderBtn.style.cssText = `${btnStyle}; background: #4b5563; display: none;`;
        resetOrderBtn.title = 'Reset urutan grup header ke default (Price, Speed, Intelligence, Latency, Features)';
        resetOrderBtn.textContent = 'Reset Order';
        resetOrderBtn.addEventListener('click', () => {
            groupOrder = [...DEFAULT_GROUP_ORDER];
            safeSetStorage(STORAGE_KEY_GROUP_ORDER, JSON.stringify(groupOrder));
            fullSync();
        });

        if (!IS_EXPORTED_SNAPSHOT) {
            const exportWebBtn = document.createElement('button');
            exportWebBtn.id = 'aa-helper-export-web-btn';
            exportWebBtn.type = 'button';
            exportWebBtn.style.cssText = `${btnStyle}; background: #0284c7; border-color: #38bdf8;`;
            exportWebBtn.title = 'Export interactive single-file HTML snapshot with all columns, filters, presets, and sorting';
            exportWebBtn.textContent = 'Export Web (.html)';
            exportWebBtn.addEventListener('click', () => {
                if (!isBusy) exportToWebHtml();
            });
            bar.append(expandBtn, caiBtn, widthBtn, resetOrderBtn, filterBtn, exportBtn, exportWebBtn);
        } else {
            bar.append(expandBtn, caiBtn, widthBtn, resetOrderBtn, filterBtn, exportBtn);
        }

        document.body.appendChild(bar);
        ensureFilterPanelElement();
        updateFloatingUI();
    }

    function updateFloatingUI(statusText = null) {
        const expandBtn = document.getElementById('aa-helper-expand-btn');
        const caiBtn = document.getElementById('aa-helper-cai-btn');
        const widthBtn = document.getElementById('aa-helper-width-btn');
        const resetOrderBtn = document.getElementById('aa-helper-reset-order-btn');
        const filterBtn = document.getElementById('aa-helper-filter-btn');
        const exportBtn = document.getElementById('aa-helper-export-btn');
        const exportWebBtn = document.getElementById('aa-helper-export-web-btn');
        if (!expandBtn || !caiBtn || !filterBtn || !exportBtn) return;

        const table = getTable();
        const state = getExpandState(table);

        if (statusText) {
            expandBtn.disabled = true;
            caiBtn.disabled = true;
            if (widthBtn) widthBtn.disabled = true;
            if (resetOrderBtn) resetOrderBtn.disabled = true;
            filterBtn.disabled = true;
            exportBtn.disabled = true;
            if (exportWebBtn) exportWebBtn.disabled = true;
            exportBtn.textContent = statusText;
            return;
        }

        expandBtn.disabled = state.total === 0;
        caiBtn.disabled = false;
        if (widthBtn) {
            widthBtn.disabled = false;
            widthBtn.textContent = fullWidthMode ? 'Full Width: ON' : 'Full Width: OFF';
            widthBtn.style.background = fullWidthMode ? '#0f766e' : '#374151';
            widthBtn.style.borderColor = fullWidthMode ? '#14b8a6' : 'rgba(255,255,255,0.18)';
        }
        if (resetOrderBtn) {
            resetOrderBtn.disabled = false;
            const isDefaultOrder = groupOrder.join('|') === DEFAULT_GROUP_ORDER.join('|');
            resetOrderBtn.style.display = isDefaultOrder ? 'none' : '';
        }
        filterBtn.disabled = false;
        exportBtn.disabled = state.total === 0 && !table;
        if (exportWebBtn) exportWebBtn.disabled = state.total === 0 && !table;

        if (state.collapsed.length > 0) {
            expandBtn.textContent = `Expand All (${state.collapsed.length})`;
        } else if (state.expanded.length > 0) {
            expandBtn.textContent = `Collapse All (${state.expanded.length})`;
        } else {
            expandBtn.textContent = 'Expand All (0)';
        }

        caiBtn.textContent = showCodingAgentIndex ? 'Coding Index: ON' : 'Coding Index: OFF';
        caiBtn.style.background = showCodingAgentIndex ? '#2563eb' : '#374151';
        caiBtn.style.borderColor = showCodingAgentIndex ? '#3b82f6' : 'rgba(255,255,255,0.18)';

        const activeCount = countActiveFilterSections();
        filterBtn.textContent = activeCount > 0 ? `Filters (${activeCount})` : 'Filters';
        filterBtn.style.background = filterPanelOpen || activeCount > 0 ? '#7c3aed' : '#374151';
        filterBtn.style.borderColor = filterPanelOpen || activeCount > 0 ? '#8b5cf6' : 'rgba(255,255,255,0.18)';

        exportBtn.textContent = 'Export .xlsx';
        if (exportWebBtn) exportWebBtn.textContent = 'Export Web (.html)';
    }

    // -------------------------------------------------------------------------
    // Sync & Mutation Observer
    // -------------------------------------------------------------------------

    let isFullSyncRunning = false;
    let pendingFullSync = false;

    async function fullSync() {
        if (isFullSyncRunning) {
            pendingFullSync = true;
            return;
        }
        const table = getTable();
        if (!table || !isReactHydrated(table)) return;

        isFullSyncRunning = true;
        try {
            removeAllSubstituteRows(table);

            if (!customSortCol || !customSortDir) {
                stampOriginalOrder(table);
            }

            if (showCodingAgentIndex) {
                await Promise.all([ensureScoresCached(table), ensureSweAtlasScores()]);
            }

            if (filterState.variants.mode === 'custom' || filterState.specialCases.some((it) => it.enabled)) {
                await ensureVariantSnapshots(table);
            } else {
                harvestFromReactTable(table, { populateSnapshots: false });
                harvestVariantSnapshotsFromVisibleDom(table);
            }

            moveFrontGroupsAfterModel(table);
            injectOrUpdateSpeedColumns(table);
            attachTableHorizontalScroll(table);

            if (showCodingAgentIndex) {
                injectOrUpdateCodingAgentColumn(table);
            } else {
                removeCodingAgentColumn(table);
            }

            applyCustomFilters(table);

            if (customSortCol && customSortDir) {
                applyCustomSort(table);
            } else if (IS_EXPORTED_SNAPSHOT && nativeSortOrigColIdx !== null && nativeSortDir !== null) {
                applyNativeSort(table);
            }

            if (filterPanelOpen) {
                const panel = document.getElementById('aa-helper-filter-panel');
                const activeEl = document.activeElement;
                const isTypingInPanel =
                    panel &&
                    panel.contains(activeEl) &&
                    activeEl.tagName === 'INPUT' &&
                    !['checkbox', 'radio', 'button'].includes((activeEl.type || '').toLowerCase());
                if (!isTypingInPanel) {
                    renderFilterPanel();
                }
            }
            updateFloatingUI();
        } catch (err) {
            console.error('[AA Helper] fullSync error:', err);
        } finally {
            isFullSyncRunning = false;
            if (pendingFullSync) {
                pendingFullSync = false;
                fullSync();
            }
        }
    }

    function scheduleSync() {
        if (isSyncing) return;
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => {
            fullSync();
        }, 120);
    }

    function attachListeners() {
        const table = getTable();
        if (!table || table.dataset.aaHelperAttached) return;
        table.dataset.aaHelperAttached = 'true';

        // Reset custom sort if user clicks any native column sort button,
        // and restore React DOM order & remove substitute rows before native React clicks.
        // In IS_EXPORTED_SNAPSHOT mode, handle native sort, row expand/collapse, and super-header toggles directly!
        table.addEventListener('click', (e) => {
            const th = e.target.closest('thead tr:nth-child(2) th');
            if (th && !th.hasAttribute(CUSTOM_COL_ATTR) && e.target.closest('button')) {
                removeAllSubstituteRows(table);
                if (IS_EXPORTED_SNAPSHOT) {
                    e.preventDefault();
                    e.stopPropagation();
                    const origColIdx = parseInt(th.getAttribute(ORIG_COL_IDX_ATTR) || '-1', 10);
                    if (origColIdx >= 0) cycleNativeSort(table, origColIdx);
                    return;
                }
                if (customSortCol !== null || customSortDir !== null) {
                    customSortCol = null;
                    customSortDir = null;
                    restoreOriginalDomOrder(table);
                    updateAllCustomSortButtons(table);
                }
                return;
            }

            const rowExpandBtn = e.target.closest('tbody tr td:first-child button[aria-expanded]');
            const groupToggleBtn = e.target.closest('thead tr:nth-child(1) th button');
            if (rowExpandBtn) {
                const parentTr = rowExpandBtn.closest('tr');
                if (parentTr && parentTr.hasAttribute(SUB_ROW_ATTR)) {
                    // Handled by the clone button's own listener
                    return;
                }
                if (IS_EXPORTED_SNAPSHOT && parentTr) {
                    e.preventDefault();
                    e.stopPropagation();
                    const isCurrentlyExpanded = rowExpandBtn.getAttribute('aria-expanded') === 'true';
                    setSnapshotRowExpanded(table, parentTr, !isCurrentlyExpanded);
                    return;
                }
                if (customSortCol !== null && customSortDir !== null) {
                    restoreOriginalDomOrder(table);
                    queueMicrotask(() => stampOriginalOrder(table));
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
                if (customSortCol !== null && customSortDir !== null) {
                    restoreOriginalDomOrder(table);
                }
                restoreMovedFrontGroups(table);
                setTimeout(() => {
                    if (!isSyncing) scheduleSync();
                }, 50);
            }
        }, true);

        if (!IS_EXPORTED_SNAPSHOT) {
            if (tableObserver) tableObserver.disconnect();
            tableObserver = new MutationObserver(() => {
                if (!isSyncing) scheduleSync();
            });
            tableObserver.observe(table, { childList: true, subtree: true });
        }
    }

    function init() {
        createFloatingUI();
        if (IS_EXPORTED_SNAPSHOT) {
            const table = getTable();
            if (table) {
                initSnapshotModel(table);
                attachListeners();
                fullSync();
            }
            return;
        }

        const bootInterval = setInterval(() => {
            const table = getTable();
            if (table && table.querySelector('tbody tr') && isReactHydrated(table)) {
                clearInterval(bootInterval);
                attachListeners();
                setTimeout(() => fullSync(), 150);
            }
        }, 300);

        // Watch for Next.js client-side navigation replacing the table
        const bodyObserver = new MutationObserver(() => {
            createFloatingUI();
            const table = getTable();
            if (table && !table.dataset.aaHelperAttached && table.querySelector('tbody tr') && isReactHydrated(table)) {
                attachListeners();
                scheduleSync();
            }
        });
        bodyObserver.observe(document.body, { childList: true, subtree: true });
    }

    init();
    }

    runLeaderboardHelper({ isExportedSnapshot: false });
})();
