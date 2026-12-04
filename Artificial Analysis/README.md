# Artificial Analysis Leaderboard Helper — 2.3.1

This branch is a stability and analytics update of 2.2.5. The installable artifact remains `aa-leaderboard-helper.user.js`; no additional runtime framework is required.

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

Node.js 20+ (no npm dependencies):

```sh
node --test "Artificial Analysis/tests/aa-leaderboard-helper.test.cjs"
```

The test harness loads the actual userscript source and instruments its private functions in memory; it does not modify the production file. At preparation time 66 checks passed in the isolated JavaScript runtime, and 3 WHATWG URL checks were run separately against the extracted production function with Node 22.16.0. The complete Node test command has not yet been run locally because this environment cannot fetch GitHub Raw. RSC payloads in the suite are synthetic, not captures of live upstream responses.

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
- [ ] Verify narrow viewport, dark mode, keyboard access, and performance on a large table.

## Remaining architectural work / known limitations

The current branch intentionally retains the one-file runtime and the existing native table integration to avoid breaking self-serialization of interactive HTML snapshots. Stable upstream model/variant ID migration, a completely userscript-owned table renderer, full dependency-based dirty flags, a modular source/build pipeline, and browser automation with captured real fixtures are not complete. DOM row/column spans, upstream React internals, and model display-name collisions still need browser verification. The constrained formula supports two operands and four arithmetic operators, not arbitrary expressions. Historical comparison stores a single manually captured baseline, not a continuous history. Offline mode prioritizes functionality and privacy over exact appearance. No live website integration or performance profiling is claimed.

The branch should be reviewed and browser-tested before replacing the production `main` script.
