'use strict';
// Regression harness: actual production source is instrumented only in memory.
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

async function runRegressionSuite(source, env = {}) {
    const passed = [], skipped = [];
    function check(name, condition) { if (!condition) throw new Error('FAIL: ' + name); passed.push(name); }
    const near = (a,b) => Number.isFinite(a) && Math.abs(a-b) < 1e-8;
    new Function(source);
    check('userscript compiles', true);
    check('no literal control characters', !/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(source));
    const marker = '        init();';
    check('one test instrumentation anchor', source.split(marker).length === 2);
    const hooks = [
        'comparePriorityRanks','compareSortVals','compareSortKeys','formatReactValue','resolveDomNumeric',
        'parseMinutesValue','parseGenericSortNum','formatCostPerTimeScore','computeFronTerIndex','computeFronTerPerCost',
        'computeBinaryFormula','normalizeAnalysisPrefs','aggregateAgentScore','getAgentCount','createAgentScoreStore',
        'addAgentScoreEntry','collectCodingAgentCandidateKeys','lookupAgentScoreEntry','hydrateAgentScoreStore',
        'serializeAgentScoreStore','normalizeZakkiFieldsConfig','normalizeNumericRules','normalizeFilterState',
        'matchesSpecialCase','evaluateRowFilter','matchesNumericRules','rowDataCache','buildCellForExport',
        'normalizeLicenseStatus','getModelLicenseStatus','normalizeLicenseFilter','groupStaticNativeCache','getManualModelChoices','setManualModelSelection','countActiveFilterSections','readLicenseDomCell',
        'runWithoutObserving','computeParetoFrontier','ensureCodingAgentsData','codingAgentIndexStore','sweAtlasScoreStore',
        'extractNextRscText','extractJsonArraysByKey','fullSync','drainSyncQueue','absolutizeUrl','loadPresets','importUserConfigObject',
        'rememberReactParameters','getParameterSlug','parameterStore','parseParameterDetails','ensureOpenSourceParameterData','ensureParameterData','resolveSameOriginPath','resolveFieldCell','getFieldMeta',
        'isLowerBetterField','findBestCompareIndices','formatParameterChipSummary',
        'getVariantCategories','BASE_VARIANT_ORDER','formatParameterBillions','isShowingAllModelStatuses','buildShowAllStatusesUrl',
        'getMissingSavedModelsInCurrentStatus','getIntelligenceIndexV51FieldIds','registerDiscoveredNativeField',
        'rewardHackingStore','safetyRefusalStore','requiresAgentData',
        'getStorageSyncInfo','safeGetStorage','safeSetStorage','safeRemoveStorage','reloadStateFromStorage','unwrapDomNode','KEYS',
        'detectIntelligenceIndexVersion','getActiveFilterSummaryLines','renderManualActiveRulesList','exportUserConfigObject',
        'summarizePresetState','isPresetModified','getSplitManualItems',
        'normalizeGitHubSyncConfig','encodeRepoPath','utf8ToBase64','base64ToUtf8','compareSemver','parseUserscriptVersion',
        'encodeDevicePairingCode','decodeDevicePairingCode',
        'setGitHubSyncConfig: (v) => { githubSyncConfig = normalizeGitHubSyncConfig(v); }',
        'pullConfigFromGitHub','pushConfigToGitHub','checkScriptUpdateFromGitHub',
        'getCompactHeaderLabel','splitHeaderWords','getEffectiveFieldMinWidth','renderZakkiHeaderLabelHtml',
        'getCompactHeaders: () => compactHeaders',
        'setCompactHeaders: (v) => { compactHeaders = Boolean(v); }',
        'getPriorityModels: () => priorityModels','getHideNative: () => hideNative',
        'setFilter: (v) => { filterState = normalizeFilterState(v); }',
        'setSyncing: (v) => { isSyncing = v; }','getSyncing: () => isSyncing',
        'setBusy: (v) => { isBusy = v; }','overrideSync: (fn) => { syncOnce = fn; }',
        'agentState: () => ({loaded:codingAgentsLoaded,status:codingAgentsStatus,index:codingAgentIndexStore.exact.size,swe:sweAtlasScoreStore.exact.size})'
    ];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');
    let api, html = '';
    const mockRoutes = new Map();
    const storage = new Map();
    const localStorage = {getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
    class FakeAbortController { constructor(){ this.signal = {}; } abort(){} }
    const mockFetch = async (url) => {
        if (mockRoutes.has(url)) return mockRoutes.get(url)();
        return { ok: true, status: 200, text: async () => html, json: async () => JSON.parse(html) };
    };
    const load = new Function('expose','fetch','AbortController','setTimeout','clearTimeout','URL','console','localStorage','crypto','DecompressionStream','Response',instrumented);
    load((v)=>{api=v;},mockFetch,env.AbortController||FakeAbortController,(fn)=>{if(typeof fn==='function')fn();return 1;},()=>{},env.URL,{warn(){},error(){},log(){}},localStorage,env.crypto,env.DecompressionStream,env.Response);
    check('priority Infinity tie',api.comparePriorityRanks(Infinity,Infinity)===0);
    check('pinned row precedes unpinned',api.comparePriorityRanks(0,Infinity)===-1);
    check('descending without priorities',[45,85,65].sort((a,b)=>api.comparePriorityRanks(Infinity,Infinity)||api.compareSortVals(a,b,'desc')).join()==='85,65,45');
    check('ascending without priorities',[45,85,65].sort((a,b)=>api.comparePriorityRanks(Infinity,Infinity)||api.compareSortVals(a,b,'asc')).join()==='45,65,85');
    check('missing and NaN sort last',api.compareSortVals(null,1,'desc')===1&&api.compareSortVals(NaN,1,'asc')===1);
    check('lexicographic secondary sort',api.compareSortKeys([70,1],[70,2],[{dir:'desc'},{dir:'asc'}])===-1);
    check('unknown numeric field stays numeric',api.formatReactValue('unknown-latency',2.5,{}).num===2.5);
    check('known fraction becomes percent',api.formatReactValue('frontiercode-2-0',.85,{}).num===85);
    api.rowDataCache.set('Hidden|||High',{nativeCells:new Map([['fixture-percent',{num:.6,text:'0.6'}]])});
    check('percent inferred only from visible evidence',near(api.resolveDomNumeric('85.5%','fixture-percent',{num:.854567,text:'0.854567'},true),85.4567));
    check('inferred scaling applies to cached hidden variants',api.rowDataCache.get('Hidden|||High').nativeCells.get('fixture-percent').num===60);
    check('minutes not millions',api.parseGenericSortNum('5m','timePerTask')===5);
    check('90 seconds = 1.5 minutes',api.parseMinutesValue('90s')===1.5);
    check('milliseconds to seconds',api.parseGenericSortNum('500ms','timeToFirstToken')===.5);
    check('context window millions',api.parseGenericSortNum('1.5M','contextWindowTokens')===1500000);
    check('invalid duration unavailable',api.parseMinutesValue('unknown')===null);
    check('small nonzero cost visible',api.formatCostPerTimeScore(.04)==='$0.0400 / min');
    check('default weights unchanged',api.computeFronTerIndex(80,60)===70);
    check('weighted composite',api.computeFronTerIndex(80,60,.75)===75);
    check('missing composite metric',api.computeFronTerIndex(null,60)===null);
    check('zero cost ratio unavailable',api.computeFronTerPerCost(80,60,0)===null);
    check('binary formula arithmetic',api.computeBinaryFormula(10,2,'*')===20);
    check('binary formula division by zero',api.computeBinaryFormula(10,0,'/')===null);
    check('formula recursion rejected',api.normalizeAnalysisPrefs({formula:{left:'custom:formula'}}).formula.left==='custom:cai');
    const st=api.createAgentScoreStore();
    api.addAgentScoreEntry(st,'Demo (High)','Agent A',80);
    api.addAgentScoreEntry(st,'demo (high)','Agent B',40);
    check('case-insensitive best aggregation',api.lookupAgentScoreEntry(st,'DEMO','HIGH').score===80);
    check('unknown variant not attributed',api.lookupAgentScoreEntry(st,'Demo','Medium')===null);
    check('variant-specific record does not create base alias',!api.collectCodingAgentCandidateKeys({display:{model:'Demo (High)'},model:{name:'Demo'}}).has('Demo'));
    const hydrated=api.createAgentScoreStore();
    api.hydrateAgentScoreStore(hydrated,{Demo:{score:80,bestAgents:['A']},demo:{score:40,bestAgents:['B']}});
    check('hydration merges case aliases',api.lookupAgentScoreEntry(hydrated,'DEMO','__standalone__').score===80);
    const entry={score:90,entries:[{agent:'A',score:90},{agent:'A',score:80},{agent:'B',score:60},{agent:'C',score:30}]};
    check('best agent',api.aggregateAgentScore(entry,'best')===90);
    check('mean per-agent best',api.aggregateAgentScore(entry,'mean')===60);
    check('median per-agent best',api.aggregateAgentScore(entry,'median')===60);
    check('specific agent case-insensitive',api.aggregateAgentScore(entry,'specific','b')===60);
    check('untested specific agent unavailable',api.aggregateAgentScore(entry,'specific','missing')===null);
    check('distinct agent count',api.getAgentCount(entry)===3);
    check('duplicate field config removed',api.normalizeZakkiFieldsConfig({order:['custom:cai','custom:cai'],enabled:['custom:cai']}).order.filter(x=>x==='custom:cai').length===1);
    check('reversed range rejected',api.normalizeNumericRules([{fieldId:'custom:cai',min:80,max:60}]).length===0);
    check('malformed bound rejected',api.normalizeNumericRules([{fieldId:'custom:cai',min:'bad',max:60}]).length===0);
    check('zero bound retained',api.normalizeNumericRules([{fieldId:'custom:cai',min:0}])[0].min===0);
    api.rowDataCache.set('Demo|||High',{fc:80,tb41:60,nativeCells:new Map()});
    check('numeric range accepts valid variant',api.matchesNumericRules('Demo','High',api.normalizeNumericRules([{fieldId:'custom:cai',min:65,max:75}])));
    check('numeric filter excludes missing by default',!api.matchesNumericRules('Demo','Low',api.normalizeNumericRules([{fieldId:'custom:cai',min:65}])));
    check('numeric filter may include missing',api.matchesNumericRules('Demo','Low',api.normalizeNumericRules([{fieldId:'custom:cai',min:65,includeMissing:true}])));
    api.setFilter({specialCases:[{model:'Demo',variant:'High'}]});
    check('High does not match Xhigh',!api.matchesSpecialCase('Demo',['Xhigh'],'Xhigh',new Set(['demo'])));
    api.setFilter({specialCases:[{model:'Demo',variant:'Reasoning'}]});
    check('Reasoning does not match Non-reasoning',!api.matchesSpecialCase('Demo',['Non-reasoning'],'Non-reasoning',new Set(['demo'])));
    api.setFilter({creators:{mode:'custom',selected:['X']},variants:{mode:'custom',selected:['High']},manual:{items:[{name:'Demo'}],combinator:'or'}});
    check('manual OR is union',api.evaluateRowFilter('Y',['Low'],'Demo',new Set(['demo']),'Low'));
    api.setFilter({creators:{mode:'custom',selected:['X']},variants:{mode:'custom',selected:['High']},manual:{items:[{name:'Demo'}],combinator:'and'}});
    check('manual AND requires facets',!api.evaluateRowFilter('Y',['Low'],'Demo',new Set(['demo']),'Low'));
    api.setFilter({specialCases:[{model:'Demo',variant:'High'}],numericRules:[{fieldId:'custom:cai',min:90}]});
    check('special case does not bypass numeric constraints',!api.evaluateRowFilter('X',['High'],'Demo',new Set(['demo']),'High'));
    storage.set('aa_helper_v2_filter_presets','{"__proto__":{"creators":{"mode":"all"}}}');
    const presets=api.loadPresets();
    check('preset names cannot modify prototype',Object.getPrototypeOf(presets)===null&&Object.prototype.hasOwnProperty.call(presets,'__proto__'));
    let rejected=false;
    try{api.importUserConfigObject({schema:'aa-leaderboard-helper-config',version:999});}catch{rejected=true;}
    check('future config version rejected before mutation',rejected);
    const td=(id,num,txt)=>({textContent:txt,getAttribute:k=>k==='data-aa-zakki-col'?id:k==='data-aa-sort-val'&&num!==null?String(num):null});
    check('XLSX raw index precision',api.buildCellForExport(td('custom:cai',85.4567,'85.5')).v===85.4567);
    check('XLSX raw percent precision',near(api.buildCellForExport(td('custom:swe-atlas',85.4567,'85.5%')).v,.854567));
    check('XLSX native context numeric',api.buildCellForExport(td(null,null,'1.5M'),{num:1500000},'contextWindowTokens').v===1500000);
    api.setSyncing(true);api.runWithoutObserving(()=>{api.runWithoutObserving(()=>{});});
    check('nested synchronization preserves lock',api.getSyncing()===true);api.setSyncing(false);

    // License and checkbox filtering regressions.
    check('legacy config defaults to inactive License AND', api.normalizeFilterState({manual:{items:[]}}).license.mode==='all' && api.normalizeFilterState({}).license.combinator==='and');
    check('open boolean', api.normalizeLicenseStatus(true)==='open');
    check('closed boolean', api.normalizeLicenseStatus(false)==='proprietary');
    check('string false is not truthy Open', api.formatReactValue('isOpenWeights','false',{}).text==='Proprietary');
    check('string proprietary is not truthy Open', api.formatReactValue('isOpenWeights','Proprietary',{}).num===0);
    check('open weights label recognized', api.normalizeLicenseStatus('Open Weights')==='open');
    check('non-open label recognized', api.normalizeLicenseStatus('Non-open')==='proprietary');
    check('unknown is not proprietary', api.normalizeLicenseStatus(null)==='unknown' && api.normalizeLicenseStatus('OpenAI')==='unknown' && api.formatReactValue('isOpenWeights','N/A',{}).num===null);
    const licenseMock = (text, title=null) => ({textContent:text,getAttribute:k=>k==='title'?title:null,querySelectorAll:()=>[]});
    check('DOM license title fallback', api.readLicenseDomCell(licenseMock('', 'Open Weights')).num===1);
    check('DOM conflicting license rejected', api.readLicenseDomCell(licenseMock('Open', 'Proprietary'))===null);
    const makeLicense = (value) => ({nativeCells:new Map([['isOpenWeights',api.formatReactValue('isOpenWeights',value,{})]])});
    api.rowDataCache.set('Open Model|||High',makeLicense(true));
    api.rowDataCache.set('Closed Model|||High',makeLicense(false));
    api.rowDataCache.set('Unknown Model|||High',makeLicense(null));
    api.groupStaticNativeCache.set('Shared Model',makeLicense(true).nativeCells);
    check('group license fallback',api.getModelLicenseStatus('Shared Model','Low')==='open');
    api.rowDataCache.set('Shared Model|||Low',makeLicense(false));
    check('exact variant license wins',api.getModelLicenseStatus('Shared Model','Low')==='proprietary');
    const knownLic = new Set(['open model','closed model','unknown model','shared model']);
    const passes = (name,creator='Y',variant='High') => api.evaluateRowFilter(creator,[variant],name,knownLic,variant);
    api.setFilter({license:{mode:'open',combinator:'and'}});
    check('Open only',passes('Open Model')&&!passes('Closed Model')&&!passes('Unknown Model'));
    api.setFilter({license:{mode:'proprietary',combinator:'or'}});
    check('license alone with OR does not match everything',!passes('Open Model')&&passes('Closed Model')&&!passes('Unknown Model'));
    api.setFilter({license:{mode:'unknown'}});
    check('Unknown only',passes('Unknown Model')&&!passes('Open Model')&&!passes('Closed Model'));
    api.setFilter({creators:{mode:'custom',selected:['X']},license:{mode:'open',combinator:'and'}});
    check('creator AND Open',passes('Open Model','X')&&!passes('Open Model','Y')&&!passes('Closed Model','X'));
    api.setFilter({creators:{mode:'custom',selected:['X']},license:{mode:'open',combinator:'or'}});
    check('creator OR Open',passes('Open Model','Y')&&passes('Closed Model','X')&&!passes('Closed Model','Y'));
    api.setFilter({manual:{items:[{name:'Closed Model'}],combinator:'or'},license:{mode:'open',combinator:'or'}});
    check('manual Include OR Open',passes('Open Model')&&passes('Closed Model')&&!passes('Unknown Model'));
    api.setFilter({manual:{items:[{name:'Open Model'}],includeMode:'exclude'},license:{mode:'open',combinator:'or'}});
    check('manual exclusion not bypassed by license OR',!passes('Open Model')&&!passes('Closed Model'));
    api.setFilter({license:{mode:'open',combinator:'or'},numericRules:[{fieldId:'custom:cai',min:90}]});
    check('numeric rule remains hard constraint',!passes('Open Model'));
    api.setFilter({license:{mode:'open'},specialCases:[{model:'Closed Model',variant:'__any__'}]});
    check('existing Special Cases always-show behavior',passes('Closed Model'));
    check('license counts as active filter',api.countActiveFilterSections()===2);
    api.setFilter({license:{mode:'all'}});
    check('All leaves models unrestricted',passes('Open Model')&&passes('Closed Model')&&passes('Unknown Model'));
    let items=[{name:'Legacy keyword',enabled:true},{name:'alpha',enabled:false}];
    const models=['Alpha','Alpha Large','Beta','Gemma'];
    let choices=api.getManualModelChoices(models,items,'alpha');
    check('checkbox search finds matching models',choices.map(x=>x.name).join()==='Alpha,Alpha Large');
    items=api.setManualModelSelection(items,choices,true);
    check('bulk selection checks all search results without duplicates',items.filter(x=>x.name.toLowerCase()==='alpha').length===1&&items.some(x=>x.name==='Alpha Large'&&x.enabled)&&items.find(x=>x.name==='alpha').matchMode==='exact');
    check('bulk selection leaves saved keyword enabled',items.some(x=>x.name==='Legacy keyword'&&x.enabled));
    items=api.setManualModelSelection(items,api.getManualModelChoices(models,items,'alpha'),false);
    check('unselect results leaves outside selections intact',items.find(x=>x.name==='Legacy keyword').enabled&&!items.find(x=>x.name==='alpha').enabled&&!items.find(x=>x.name==='Alpha Large').enabled);
    check('selected-only view',api.getManualModelChoices(models,items,'',true).map(x=>x.name).join()==='Legacy keyword');
    api.setFilter({manual:{items:[{name:'Alpha',enabled:true,matchMode:'exact'}]}});
    check('checkbox selection exact even when catalog changes',api.evaluateRowFilter('X',[],'Alpha',new Set(),'High')&&!api.evaluateRowFilter('X',[],'Alpha Large',new Set(),'High'));
    check('legacy substring match remains available',api.normalizeFilterState({manual:{items:[{name:'keyword'}]}}).manual.items[0].matchMode===undefined);
    check('license config roundtrip',api.normalizeFilterState(JSON.parse(JSON.stringify({license:{mode:'open',combinator:'or'}}))).license.combinator==='or');

    // All-filter AND/OR combinator regressions.
    api.setFilter({creators:{mode:'custom',selected:['X'],combinator:'or'},variants:{mode:'custom',selected:['High'],combinator:'and'}});
    check('creator OR variant',passes('Open Model','X','Low')&&passes('Open Model','Y','High')&&!passes('Open Model','Y','Low'));
    api.setFilter({creators:{mode:'custom',selected:['X'],combinator:'and'},variants:{mode:'custom',selected:['High'],combinator:'or'}});
    check('variant OR creator',passes('Open Model','X','Low')&&passes('Open Model','Y','High')&&!passes('Open Model','Y','Low'));
    api.setFilter({variants:{mode:'custom',selected:['Reasoning','High'],matchMode:'and'}});
    check('variant matchMode AND requires all selected tags',api.evaluateRowFilter('X',['Reasoning','High'],'Open Model',knownLic,'Reasoning, High')&&!api.evaluateRowFilter('X',['Reasoning','Low'],'Open Model',knownLic,'Reasoning, Low'));
    api.setFilter({variants:{mode:'custom',selected:['Reasoning','High'],matchMode:'or'}});
    check('variant matchMode OR matches any selected tag',api.evaluateRowFilter('X',['Reasoning','Low'],'Open Model',knownLic,'Reasoning, Low'));
    api.rememberReactParameters({name:'MoE Model',release:{slug:'moe-model',name:'MoE Model'},parameters:35,inferenceParametersActiveBillions:3,isOpenWeights:true});
    api.rowDataCache.set('MoE Model|||High',{fc:80,tb41:60,nativeCells:new Map([['isOpenWeights',api.formatReactValue('isOpenWeights',true,{})]])});
    check('rememberReactParameters reads AA parameters and inferenceParametersActiveBillions',api.parameterStore.get('moe-model')?.total===35&&api.parameterStore.get('moe-model')?.active===3);
    check('getParameterSlug resolves from React slug map without actions HTML',api.getParameterSlug('MoE Model','High')==='moe-model');
    api.setFilter({numericRules:[{fieldId:'custom:total-parameters',max:10},{fieldId:'custom:active-parameters',max:10}],parameterCombinator:'and'});
    check('parameterCombinator AND rejects 35B total / 3B active MoE',!api.evaluateRowFilter('X',['High'],'MoE Model',new Set(['moe model']),'High'));
    api.setFilter({numericRules:[{fieldId:'custom:total-parameters',max:10},{fieldId:'custom:active-parameters',max:10}],parameterCombinator:'or'});
    check('parameterCombinator OR accepts 35B total / 3B active MoE',api.evaluateRowFilter('X',['High'],'MoE Model',new Set(['moe model']),'High'));
    api.setFilter({creators:{mode:'custom',selected:['Z']},numericRules:[{fieldId:'custom:total-parameters',max:40}],parameterLink:'or'});
    check('parameterLink OR includes parameter match without creator match',api.evaluateRowFilter('X',['High'],'MoE Model',new Set(['moe model']),'High'));
    api.setFilter({numericRules:[{fieldId:'custom:total-parameters',max:10}],parameterLink:'or'});
    check('parameterLink OR alone does not match everything',!api.evaluateRowFilter('X',['High'],'MoE Model',new Set(['moe model']),'High'));
    api.setFilter({numericRules:[{fieldId:'custom:cai',min:90},{fieldId:'custom:cai',max:75}],numericCombinator:'or'});
    check('numericCombinator OR applies to non-parameter numeric rules',api.evaluateRowFilter('X',['High'],'MoE Model',new Set(['moe model']),'High'));
    api.setFilter({numericRules:[{fieldId:'custom:cai',min:90},{fieldId:'custom:cai',max:75}],numericCombinator:'and'});
    check('numericCombinator AND requires all non-parameter numeric rules',!api.evaluateRowFilter('X',['High'],'MoE Model',new Set(['moe model']),'High'));
    api.setFilter({creators:{mode:'custom',selected:['Z']},numericRules:[{fieldId:'custom:cai',min:65}],numericLink:'or'});
    check('numericLink OR includes numeric match without creator match',api.evaluateRowFilter('X',['High'],'MoE Model',new Set(['moe model']),'High'));
    api.setFilter({numericRules:[{fieldId:'custom:cai',min:90}],numericLink:'or'});
    check('numericLink OR alone does not match everything',!api.evaluateRowFilter('X',['High'],'MoE Model',new Set(['moe model']),'High'));
    check('normalizeFilterState defaults and roundtrips new combinators',api.normalizeFilterState({}).creators.combinator==='and'&&api.normalizeFilterState({creators:{combinator:'or'},variants:{combinator:'or',matchMode:'and'},parameterCombinator:'or',parameterLink:'or',numericCombinator:'or',numericLink:'or'}).variants.matchMode==='and');

    // /models/open-source manifest & /models/<slug> RSC parameter ingestion regressions.
    api.rememberReactParameters({name:'LB MoE Only Total',release:{slug:'lb-moe',name:'LB MoE Only Total'},parameters:685,isOpenWeights:true});
    check('leaderboard metadata does not guess dense active=total before open-source fetch',api.parameterStore.get('lb-moe')?.total===685&&api.parameterStore.get('lb-moe')?.active===null);
    const osRscHtml='self.__next_f.push('+JSON.stringify([1,JSON.stringify({initialModels:[{slug:'os-init',name:'OS Init',release:{slug:'os-init',name:'OS Init'},parameters:120,inferenceParametersActiveBillions:12}],manifest:{path:'/data/mock-os.json'}})])+')';
    mockRoutes.set('/models/open-source',()=>({ok:true,status:200,text:async()=>osRscHtml}));
    mockRoutes.set('/data/mock-os.json',()=>({ok:true,status:200,json:async()=>({models:[{slug:'dense-open',name:'Dense Open 27B',release:{slug:'dense-open',name:'Dense Open 27B'},parameters:27,inferenceParametersActiveBillions:null},{slug:'lb-moe',name:'LB MoE Only Total',release:{slug:'lb-moe',name:'LB MoE Only Total'},parameters:685,inferenceParametersActiveBillions:37}]})}));
    const ingestedCount = await api.ensureOpenSourceParameterData(true);
    check('/models/open-source ingests initialModels and manifest models',ingestedCount===3&&api.parameterStore.get('os-init')?.active===12&&api.parameterStore.get('lb-moe')?.active===37);
    check('open-source dense model sets active equal to total',api.parameterStore.get('dense-open')?.total===27&&api.parameterStore.get('dense-open')?.active===27);
    check('open-source name-to-slug fallback resolves parameter cell',api.resolveFieldCell(api.getFieldMeta('custom:active-parameters'),'Dense Open 27B','High').num===27);
    check('cross-origin manifest URL rejected',api.resolveSameOriginPath('https://evil.example/manifest.json')===null);
    const slugRsc='self.__next_f.push('+JSON.stringify([1,JSON.stringify({other:{slug:'other-model',parameters:999,inferenceParametersActiveBillions:99},target:{slug:'prop-moe',release:{slug:'prop-moe'},isOpenWeights:false,parameters:600,inferenceParametersActiveBillions:27},dense:{slug:'prop-dense-unknown',release:{slug:'prop-dense-unknown'},isOpenWeights:false,parameters:35,inferenceParametersActiveBillions:null}})])+')';
    const propRes = api.parseParameterDetails(slugRsc,'prop-moe',false);
    check('model page RSC ignores unrelated comparison models and parses target slug',propRes.total===600&&propRes.active===27);
    const propUnknown = api.parseParameterDetails(slugRsc,'prop-dense-unknown',false);
    check('proprietary model without active count keeps active null',propUnknown.total===35&&propUnknown.active===null);
    api.rememberReactParameters({name:'Prop MoE',release:{slug:'prop-moe',name:'Prop MoE'},parameters:600,isOpenWeights:false});
    api.rowDataCache.set('Prop MoE|||__standalone__',{fc:70,tb41:50,nativeCells:new Map([['isOpenWeights',api.formatReactValue('isOpenWeights',false,{})]])});
    mockRoutes.set('/models/prop-moe',()=>({ok:true,status:200,text:async()=>slugRsc}));
    await api.ensureParameterData();
    check('fallback enriches proprietary model active parameters when total is known',api.parameterStore.get('prop-moe')?.active===27);
    if (env.crypto?.subtle && env.CompressionStream && env.DecompressionStream && env.Response) {
        const keyHex = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
        const keyBytes = new Uint8Array(keyHex.length / 2);
        for (let i = 0; i < keyHex.length; i += 2) keyBytes[i / 2] = parseInt(keyHex.slice(i, i + 2), 16);
        const iv = new Uint8Array(await env.crypto.subtle.digest('SHA-256', keyBytes.buffer)).slice(0, 12);
        const aesKey = await env.crypto.subtle.importKey('raw', keyBytes.buffer, { name: 'AES-GCM' }, false, ['encrypt']);
        const cs = new env.CompressionStream('gzip');
        const cw = cs.writable.getWriter();
        cw.write(new TextEncoder().encode(JSON.stringify({ models: [{ slug: 'enc-dense', name: 'Encrypted Dense 8B', release: { slug: 'enc-dense', name: 'Encrypted Dense 8B' }, parameters: 8, inferenceParametersActiveBillions: null }] })));
        cw.close();
        const gzBuf = await new env.Response(cs.readable).arrayBuffer();
        const encBuf = await env.crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, aesKey, gzBuf);
        const encHtml = 'self.__next_f.push(' + JSON.stringify([1, JSON.stringify({ manifest: { path: '/data/mock-os.txt', key: keyHex } })]) + ')';
        mockRoutes.set('/models/open-source', () => ({ ok: true, status: 200, text: async () => encHtml }));
        mockRoutes.set('/data/mock-os.txt', () => ({ ok: true, status: 200, arrayBuffer: async () => encBuf }));
        const encIngested = await api.ensureOpenSourceParameterData(true);
        check('AES-GCM + gzip /models/open-source manifest decodes and ingests', encIngested === 1 && api.parameterStore.get('enc-dense')?.total === 8 && api.parameterStore.get('enc-dense')?.active === 8);
    } else skipped.push('1 AES-GCM + gzip manifest check (WebCrypto/CompressionStream unavailable in isolate)');

    const frontier=api.computeParetoFrontier([{key:'A',quality:70,cost:1},{key:'B',quality:65,cost:1},{key:'C',quality:80,cost:2},{key:'D',quality:75,cost:3},{key:'E',quality:80,cost:2},{key:'F',quality:null,cost:0}]);
    check('Pareto excludes dominated and incomplete rows, preserves ties',frontier.map(r=>r.key).join()==='A,C,E');
    const payload=rows=>'self.__next_f.push('+JSON.stringify([1,JSON.stringify({rows})])+')';
    const fixture={display:{model:'Demo (High)'},model:{name:'Demo'},indexScore:.8,agentName:'Agent A',evals:[{datasetIndexName:'swe-atlas-qna',mean:{reward:.7}}]};
    html=payload([]);
    await api.ensureCodingAgentsData(true);
    check('empty RSC response is error',api.agentState().status==='error'&&!api.agentState().loaded);
    html=payload([{...fixture,evals:[]}]);
    await api.ensureCodingAgentsData(true);
    check('partial benchmark payload is partial',api.agentState().status==='partial'&&!api.agentState().loaded);
    html=payload([fixture]);
    await api.ensureCodingAgentsData(true);
    check('forced retry succeeds',api.agentState().status==='ready'&&api.agentState().loaded);
    check('RSC fixture CAI score',api.lookupAgentScoreEntry(api.codingAgentIndexStore,'Demo','High').score===80);
    check('RSC fixture SWE score',near(api.lookupAgentScoreEntry(api.sweAtlasScoreStore,'Demo','High').score,70));
    html=payload([]);
    await api.ensureCodingAgentsData(true);
    check('failed refresh keeps previous data marked stale',api.agentState().status==='stale'&&api.agentState().index>0);
    check('snapshot agent store scope',Object.keys(api.serializeAgentScoreStore(api.codingAgentIndexStore,new Set(['Unrelated']))).length===0);
    let release, calls=0;
    const gate=new Promise(resolve=>{release=resolve;});
    api.overrideSync(async()=>{calls++;if(calls===1)await gate;});
    const p1=api.fullSync();
    await Promise.resolve();
    const p2=api.fullSync();
    let p2Done=false;p2.then(()=>{p2Done=true;});
    await Promise.resolve();
    check('queued sync waits for actual completion',!p2Done&&calls===1);
    release();await Promise.all([p1,p2]);
    check('queued sync processed',calls===2);
    api.setBusy(true);
    const p3=api.fullSync();await Promise.resolve();
    check('busy export prevents new sync',calls===2);
    api.setBusy(false);api.drainSyncQueue();await p3;
    check('queued sync resumes after export',calls===3);
    if(env.URL){
        check('reject executable URL',api.absolutizeUrl('javascript:alert(1)','https://artificialanalysis.ai')==='');
        check('relative URL resolves',api.absolutizeUrl('/models/test','https://artificialanalysis.ai')==='https://artificialanalysis.ai/models/test');
        check('data HTML URL rejected',api.absolutizeUrl('data:text/html,hi','https://artificialanalysis.ai')==='');
    }else skipped.push('3 WHATWG URL checks (Node/browser URL constructor unavailable in this isolate)');
    check('isLowerBetterField identifies cost/time fields', api.isLowerBetterField('native:price') && api.isLowerBetterField('native:timePerTask') && api.isLowerBetterField('custom:cost-per-time'));
    check('isLowerBetterField keeps ratio and score fields higher-is-better', !api.isLowerBetterField('custom:cai-per-cost') && !api.isLowerBetterField('custom:aa-cai') && !api.isLowerBetterField('native:outputSpeed'));
    check('findBestCompareIndices highlights highest score', [...api.findBestCompareIndices([60, 85, 85, null], false)].join(',') === '1,2');
    check('findBestCompareIndices highlights lowest cost', [...api.findBestCompareIndices([12.5, 4.2, 8.0], true)].join(',') === '1');
    check('findBestCompareIndices skips all-equal or single valid value', api.findBestCompareIndices([10, 10], false).size === 0 && api.findBestCompareIndices([10, null], false).size === 0);
    check('formatParameterChipSummary formats single and multiple parameter rules', api.formatParameterChipSummary([{ fieldId: 'custom:total-params', min: 7, max: 70, enabled: true }]) === 'Params (Total): 7–70B' && api.formatParameterChipSummary([{ fieldId: 'custom:total-params', min: 7, max: null, enabled: true }, { fieldId: 'custom:active-params', min: null, max: 10, enabled: true }]) === 'Params: 2 rules');

    // v2.5.0 regression checks: Persistent variant, compound variant normalization, II v5.1, T-scale params, Status: Current, Reward Hacking & Safety Refusals
    check('BASE_VARIANT_ORDER includes Persistent', api.BASE_VARIANT_ORDER.includes('Persistent'));
    check('getVariantCategories recognizes Persistent', api.getVariantCategories('Persistent').join(',') === 'Persistent');
    check('getVariantCategories normalizes Full Max and Based on suffixes', api.getVariantCategories('Full Max').join(',') === 'Max' && api.getVariantCategories('Quasar 1.2 358B Max, Based on GLM-5.3').join(',') === 'Max' && api.getVariantCategories('HyperNova 60B 2605 High, Based on gpt-oss-120b').join(',') === 'High');
    check('getVariantCategories normalizes Daybreak Blue, max and Default Fallback', api.getVariantCategories('Daybreak Blue, max').join(',') === 'Max' && api.getVariantCategories('Max, Default Fallback').join(',') === 'Max');
    check('getVariantCategories keeps Xhigh and Non-reasoning isolated', api.getVariantCategories('Xhigh').join(',') === 'Xhigh' && api.getVariantCategories('Non-reasoning').join(',') === 'Non-reasoning');
    check('II v5.1 percent benchmarks scale from fraction', api.formatReactValue('automationbench-aa', 0.725, {}).text === '72.5%' && api.formatReactValue('hle-diamond', 0.452, {}).text === '45.2%' && api.formatReactValue('terminalbench-science-0-1', 0.51, {}).text === '51.0%');
    check('II v5.1 Elo and versioned Omniscience format cleanly', api.formatReactValue('aa-briefcase-v1-1', 1736, {}).text === '1736' && api.formatReactValue('aa-omniscience-v1-1-accuracy', 0.6623, {}).text === '66.23%');
    api.registerDiscoveredNativeField('automationbench-aa', 'AutomationBench-AA', 'Intelligence', 5);
    api.registerDiscoveredNativeField('hle-diamond', 'HLE-Diamond', 'Intelligence', 9);
    const v51Ids = api.getIntelligenceIndexV51FieldIds();
    check('getIntelligenceIndexV51FieldIds finds registered II v5.1 evals', v51Ids.includes('native:intelligenceIndex') && v51Ids.includes('native:automationbench-aa') && v51Ids.includes('native:hle-diamond'));
    check('formatParameterBillions formats trillion-scale cleanly', api.formatParameterBillions(2800) === '2.8 T' && api.formatParameterBillions(1000) === '1 T' && api.formatParameterBillions(70) === '70 B');
    check('isShowingAllModelStatuses detects status=all', api.isShowingAllModelStatuses('?status=all') === true && api.isShowingAllModelStatuses('') === false && api.isShowingAllModelStatuses('?status=current') === false);
    if (env.URL) {
        const allUrl = api.buildShowAllStatusesUrl('https://artificialanalysis.ai/leaderboards/models?foo=1');
        check('buildShowAllStatusesUrl preserves existing query params', allUrl.includes('foo=1') && allUrl.includes('status=all'));
    }
    api.setFilter({ manual: { includeMode: 'include', combinator: 'or', items: [{ name: 'Old Deprecated Model', enabled: true, exact: true }, { name: 'GPT-6.3 Astra', enabled: true, exact: true }] } });
    check('getMissingSavedModelsInCurrentStatus reports hidden saved models', api.getMissingSavedModelsInCurrentStatus(new Set(['GPT-6.3 Astra'])).join(',') === 'Old Deprecated Model');
    api.setFilter({ variants: { mode: 'custom', selected: ['Persistent'], combinator: 'and', matchMode: 'or' } });
    check('Persistent variant filter matches GPT-6.3 Astra Persistent with partial metrics', api.evaluateRowFilter('OpenAI', api.getVariantCategories('Persistent'), 'GPT-6.3 Astra', new Set(), 'Persistent') === true && api.evaluateRowFilter('OpenAI', api.getVariantCategories('Max'), 'GPT-6.3 Astra', new Set(), 'Max') === false);
    api.setFilter({});

    const safetyFixture = {
        display: { model: 'GPT-6.3 Astra (Max)' },
        model: { name: 'GPT-6.3 Astra' },
        indexScore: 0.78,
        agentName: 'Codex',
        rewardHackingRate: 0.045,
        safetyRefusalRate: 0.12,
        evals: [{ datasetIndexName: 'swe-atlas-qna', mean: { reward: 0.65 } }],
    };
    const safetyFixture2 = {
        display: { model: 'GPT-6.3 Astra (Max)' },
        model: { name: 'GPT-6.3 Astra' },
        indexScore: 0.74,
        agentName: 'Antigravity CLI',
        rewardHackingRate: 0.02,
        safetyRefusalRate: 0.05,
        evals: [{ datasetIndexName: 'swe-atlas-qna', mean: { reward: 0.62 } }],
    };
    html = payload([safetyFixture, safetyFixture2]);
    await api.ensureCodingAgentsData(true);
    check('Coding Agents RSC extracts reward hacking & safety refusal rates', api.rewardHackingStore.exact.size > 0 && api.safetyRefusalStore.exact.size > 0);
    const hackCell = api.resolveFieldCell(api.getFieldMeta('custom:reward-hacking'), 'GPT-6.3 Astra', 'Max');
    const refCell = api.resolveFieldCell(api.getFieldMeta('custom:safety-refusal'), 'GPT-6.3 Astra', 'Max');
    const caiCell = api.resolveFieldCell(api.getFieldMeta('custom:aa-cai'), 'GPT-6.3 Astra', 'Max');
    check('Reward Hacking & Safety Refusal aggregate lowest (best) rate', near(hackCell.num, 2) && hackCell.text === '2.0%' && near(refCell.num, 5) && refCell.text === '5.0%');
    check('Coding Agent Index tooltip includes Reward Hacking & Safety Refusal', caiCell.title.includes('Reward Hacking: 2.0%') && caiCell.title.includes('Safety Refusal: 5.0%'));
    check('isLowerBetterField marks reward-hacking & refusal lower-is-better but keeps non-hallucination higher-is-better', api.isLowerBetterField('custom:reward-hacking') && api.isLowerBetterField('custom:safety-refusal') && !api.isLowerBetterField('native:omniscience-non-hallucination'));
    check('requiresAgentData includes reward-hacking and safety-refusal', api.requiresAgentData('custom:reward-hacking') && api.requiresAgentData('custom:safety-refusal'));
    check('localStorage fallback reported when GM APIs absent', api.getStorageSyncInfo().backend === 'localStorage' && api.getStorageSyncInfo().cloudSyncReady === false);
    const wrappedInner = { __reactFiber$test: true };
    check('unwrapDomNode unwraps wrappedJSObject and passes plain nodes through', api.unwrapDomNode({ wrappedJSObject: wrappedInner }) === wrappedInner && api.unwrapDomNode(wrappedInner) === wrappedInner);

    // v2.6.1 checks: Index version detection, Active Model Name Rules list, Active Filter Summary, and Active Parameters chip bug fix
    const fakeDoc = { body: { textContent: 'Artificial Analysis Intelligence Index v5.1 incorporates 9 evaluations' }, querySelectorAll: () => [{ textContent: 'Intelligence Index v5.1' }] };
    check('detectIntelligenceIndexVersion parses version from page DOM', api.detectIntelligenceIndexVersion(fakeDoc) === 'v5.1');
    check('exportUserConfigObject includes intelligenceIndexVersion', typeof api.exportUserConfigObject().intelligenceIndexVersion === 'string');
    check('formatParameterChipSummary labels custom:active-parameters as Active', api.formatParameterChipSummary([{ fieldId: 'custom:active-parameters', min: 3, max: 30, enabled: true }]) === 'Params (Active): 3–30B');
    api.setFilter({ manual: { includeMode: 'include', combinator: 'and', items: [{ name: 'GPT-6.3 Astra', enabled: true, matchMode: 'exact' }] } });
    const manualHtmlInc = api.renderManualActiveRulesList();
    check('renderManualActiveRulesList shows selected model and INC • AND badge', manualHtmlInc.includes('GPT-6.3 Astra') && manualHtmlInc.includes('1 INC • AND'));
    api.setFilter({ manual: { includeMode: 'exclude', combinator: 'or', items: [{ name: 'Old Model', enabled: true, matchMode: 'exact' }] } });
    const manualHtmlExc = api.renderManualActiveRulesList();
    check('renderManualActiveRulesList shows EXC badge in exclude mode', manualHtmlExc.includes('Old Model') && manualHtmlExc.includes('1 EXC'));
    const summaryLines = api.getActiveFilterSummaryLines();
    check('getActiveFilterSummaryLines summarizes active manual exclude rule', summaryLines.some((l) => l.includes('1 EXCLUDE')));

    // v2.7.0 checks: Mixed per-model Include + Exclude rules & Preset summary/modified
    api.setFilter({
        creators: { mode: 'custom', selected: ['OpenAI'], combinator: 'and' },
        manual: {
            includeMode: 'include',
            combinator: 'or',
            items: [
                { name: 'Claude Fable 5.2', enabled: true, matchMode: 'exact', mode: 'include' },
                { name: 'GPT-6 Luna', enabled: true, matchMode: 'exact', mode: 'exclude' },
            ],
        },
    });
    const knownModelsSet = new Set(['claude fable 5.2', 'gpt-6 luna', 'gpt-6.3 astra']);
    check('Mixed per-model Include + Exclude includes non-OpenAI included model', api.evaluateRowFilter('Anthropic', ['Max'], 'Claude Fable 5.2', knownModelsSet, 'Max') === true);
    check('Mixed per-model Include + Exclude excludes OpenAI excluded model', api.evaluateRowFilter('OpenAI', ['Max'], 'GPT-6 Luna', knownModelsSet, 'Max') === false);
    check('Mixed per-model Include + Exclude keeps other OpenAI models', api.evaluateRowFilter('OpenAI', ['Max'], 'GPT-6.3 Astra', knownModelsSet, 'Max') === true);
    const mixedHtml = api.renderManualActiveRulesList();
    check('renderManualActiveRulesList renders both INC and EXC toggle badges simultaneously', mixedHtml.includes('1 INC • OR') && mixedHtml.includes('1 EXC') && mixedHtml.includes('aa-fp-manual-chip-toggle'));
    const samplePreset = {
        creators: { mode: 'custom', selected: ['OpenAI', 'Anthropic'], combinator: 'and' },
        variants: { mode: 'custom', selected: ['Max', 'Persistent'], combinator: 'and', matchMode: 'or' },
        manual: { includeMode: 'include', combinator: 'or', items: [{ name: 'Claude Fable 5.2', enabled: true, mode: 'include' }, { name: 'GPT-6 Luna', enabled: true, mode: 'exclude' }] },
    };
    const presetSummary = api.summarizePresetState(samplePreset);
    check('summarizePresetState formats creators, variants, and mixed models', presetSummary.includes('Creators: OpenAI, Anthropic') && presetSummary.includes('Variants: Max, Persistent') && presetSummary.includes('Models: 1 INC, 1 EXC'));
    api.setFilter(samplePreset);
    check('isPresetModified returns false when state matches preset', api.isPresetModified(samplePreset) === false);
    api.setFilter({ ...samplePreset, license: { mode: 'open', combinator: 'and' } });
    check('isPresetModified returns true when state differs from preset', api.isPresetModified(samplePreset) === true);
    api.setFilter({});

    // v2.8.0 checks: Direct In-Page GitHub Sync (Config Push/Pull, Script Update Check, Token Privacy)
    check('normalizeGitHubSyncConfig strips full GitHub URL and .git suffix', api.normalizeGitHubSyncConfig({ repo: 'https://github.com/ahmadfauzanm/z-tm.git', configPath: '/Artificial Analysis/cfg.json' }).repo === 'ahmadfauzanm/z-tm' && api.normalizeGitHubSyncConfig({ configPath: '/Artificial Analysis/cfg.json' }).configPath === 'Artificial Analysis/cfg.json');
    check('encodeRepoPath encodes spaces without encoding slashes', api.encodeRepoPath('Artificial Analysis/aa-helper-config.json') === 'Artificial%20Analysis/aa-helper-config.json');
    check('utf8ToBase64 and base64ToUtf8 roundtrip Unicode cleanly', api.base64ToUtf8(api.utf8ToBase64('𝜏²-Bench • GPT-6.3 Astra — ✓')) === '𝜏²-Bench • GPT-6.3 Astra — ✓');
    check('compareSemver orders versions numerically', api.compareSemver('2.10.0', '2.8.0') === 1 && api.compareSemver('2.8.0', '2.8.0') === 0 && api.compareSemver('2.7.9', '2.8.0') === -1);
    check('parseUserscriptVersion extracts @version from header', api.parseUserscriptVersion('// ==UserScript==\n// @version      2.9.1\n// ==/UserScript==') === '2.9.1');
    api.setGitHubSyncConfig({ repo: 'ahmadfauzanm/z-tm', branch: 'main', configPath: 'Artificial Analysis/aa-helper-config.json', scriptPath: 'Artificial Analysis/aa-leaderboard-helper.user.js', token: 'github_pat_SUPER_SECRET_123' });
    check('exportUserConfigObject never leaks GitHub PAT', !JSON.stringify(api.exportUserConfigObject()).includes('github_pat_SUPER_SECRET_123'));

    // Mock GitHub Contents API for Pull & Script Update check
    const remoteCfg = { schema: 'aa-leaderboard-helper-config', version: 2, priorityModels: ['GPT-6.3 Astra', 'Claude Fable 5.2'] };
    mockRoutes.set('https://api.github.com/repos/ahmadfauzanm/z-tm/contents/Artificial%20Analysis/aa-helper-config.json?ref=main', () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ sha: 'abc123', content: api.utf8ToBase64(JSON.stringify(remoteCfg)) }),
    }));
    const pulled = await api.pullConfigFromGitHub({ silent: true });
    check('pullConfigFromGitHub imports remote config via Contents API', pulled === true && api.getPriorityModels().join(',') === 'GPT-6.3 Astra,Claude Fable 5.2');
    mockRoutes.set('https://api.github.com/repos/ahmadfauzanm/z-tm/contents/Artificial%20Analysis/aa-leaderboard-helper.user.js?ref=main', () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ content: api.utf8ToBase64('// ==UserScript==\n// @version 9.9.0\n// ==/UserScript==') }),
    }));
    const upd = await api.checkScriptUpdateFromGitHub({ silent: true });
    check('checkScriptUpdateFromGitHub detects newer remote version', upd && upd.remoteVersion === '9.9.0' && upd.hasUpdate === true);

    return {passed,skipped};
}

test('AA Leaderboard Helper regression suite', async (t) => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const report = await runRegressionSuite(source, { URL, AbortController, crypto: globalThis.crypto, CompressionStream: globalThis.CompressionStream, DecompressionStream: globalThis.DecompressionStream, Response: globalThis.Response });
    for (const name of report.passed) t.diagnostic('PASS: ' + name);
    assert.equal(report.skipped.length, 0, report.skipped.join('; '));
    t.diagnostic(report.passed.length + ' checks passed');
});

test('GM Storage Cloud Sync & localStorage migration', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    assert.match(source, /\/\/ @grant\s+GM_getValue/);
    assert.match(source, /\/\/ @grant\s+GM_setValue/);
    assert.match(source, /\/\/ @grant\s+GM_deleteValue/);
    assert.match(source, /\/\/ @grant\s+unsafeWindow/);

    const marker = '        init();';
    const hooks = [
        'getStorageSyncInfo', 'safeGetStorage', 'safeSetStorage', 'safeRemoveStorage',
        'reloadStateFromStorage', 'KEYS',
        'getPriorityModels: () => priorityModels',
        'getHideNative: () => hideNative',
    ];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');
    const gmStore = new Map([
        ['aa_helper_v2_priority_models', JSON.stringify(['GPT-6.3 Astra'])], // already synced from another device
    ]);
    const localStore = new Map([
        ['aa_helper_v2_priority_models', JSON.stringify(['Old Local Model'])], // stale local value must NOT overwrite GM
        ['aa_helper_v2_hide_native', 'true'], // should migrate to GM because GM doesn't have it yet
    ]);
    const localStorage = {
        getItem: (k) => (localStore.has(k) ? localStore.get(k) : null),
        setItem: (k, v) => localStore.set(k, String(v)),
        removeItem: (k) => localStore.delete(k),
    };
    const GM_getValue = (k, def = null) => (gmStore.has(k) ? gmStore.get(k) : def);
    const GM_setValue = (k, v) => gmStore.set(k, String(v));
    const GM_deleteValue = (k) => gmStore.delete(k);
    const GM_listValues = () => Array.from(gmStore.keys());

    let api;
    const load = new Function(
        'expose', 'localStorage', 'GM_getValue', 'GM_setValue', 'GM_deleteValue', 'GM_listValues', 'console',
        instrumented
    );
    load((v) => { api = v; }, localStorage, GM_getValue, GM_setValue, GM_deleteValue, GM_listValues, { warn() {}, error() {}, log() {} });

    const info = api.getStorageSyncInfo();
    assert.equal(info.backend, 'gm');
    assert.equal(info.cloudSyncReady, true);
    assert.equal(info.migratedCount, 1);
    // GM value wins over stale localStorage
    assert.deepEqual(api.getPriorityModels(), ['GPT-6.3 Astra']);
    // Missing GM key migrated from localStorage
    assert.equal(api.getHideNative(), true);
    assert.equal(gmStore.get('aa_helper_v2_hide_native'), 'true');

    // Simulate background Tampermonkey Cloud Sync updating GM storage
    gmStore.set('aa_helper_v2_priority_models', JSON.stringify(['Claude Fable 5.2', 'Gemini 4 Neon']));
    gmStore.set('aa_helper_v2_hide_native', 'false');
    api.reloadStateFromStorage();
    assert.deepEqual(api.getPriorityModels(), ['Claude Fable 5.2', 'Gemini 4 Neon']);
    assert.equal(api.getHideNative(), false);

    // Removing a key clears both GM and localStorage so it won't re-migrate
    api.safeRemoveStorage(api.KEYS.hideNative);
    assert.equal(gmStore.has(api.KEYS.hideNative), false);
    assert.equal(localStore.has(api.KEYS.hideNative), false);
});

test('Compact 1-word-per-line header helpers & persistence', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    assert.match(source, /th\[\$\{ATTRS\.zakkiCol\}\]\.zk-th-one-word[\s\S]*?height:\s*auto\s*!important;/);
    assert.match(source, /th\[\$\{ATTRS\.zakkiCol\}\]\.zk-th-one-word\s+\.zk-th-btn[\s\S]*?flex-direction:\s*column\s*!important;/);
    assert.match(source, /th\[\$\{ATTRS\.zakkiCol\}\]\.zk-th-one-word\s+\.zk-th-word\s*\{\s*display:\s*block;\s*white-space:\s*nowrap;\s*\}/);
    assert.match(source, /var\(--zk-model-width,\s*235px\)/);
    assert.match(source, /var\(--zk-model-width,\s*165px\)/);
    assert.match(source, /initialCompactHeaders:\s*includeConfig\s*\?\s*prevCompactHeaders\s*:\s*false/);
    assert.match(source, /id="aa-zf-model-width"/);
    assert.match(source, /id="aa-an-model-width"/);
    assert.match(source, /aa-zf-oneword/);

    const marker = '        init();';
    const hooks = [
        'getCompactHeaderLabel', 'splitHeaderWords', 'getEffectiveFieldMinWidth', 'renderZakkiHeaderLabelHtml',
        'isFieldOneWordHeader', 'normalizeAnalysisPrefs',
        'getFieldMeta', 'exportUserConfigObject', 'importUserConfigObject', 'reloadStateFromStorage',
        'KEYS', 'safeSetStorage',
        'getCompactHeaders: () => compactHeaders',
        'setCompactHeaders: (v) => { compactHeaders = Boolean(v); }',
        'setAnalysisWidth: (id, w) => { analysisPrefs.widths[id] = w; }',
        'setAnalysisPrefs: (v) => { analysisPrefs = normalizeAnalysisPrefs(v); }',
        'getAnalysisPrefs: () => analysisPrefs',
    ];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');
    const store = new Map();
    const localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    let api;
    new Function('expose', 'localStorage', 'console', instrumented)((v) => { api = v; }, localStorage, { warn() {}, error() {}, log() {} });

    // Default off
    assert.equal(api.getCompactHeaders(), false);
    // Word splitting rules
    assert.deepEqual(api.splitHeaderWords('AA Intelligence Index'), ['AA', 'Intelligence', 'Index']);
    assert.deepEqual(api.splitHeaderWords('F+T Index'), ['F+T', 'Index']);
    assert.deepEqual(api.splitHeaderWords('Terminal-Bench-Science'), ['Terminal-', 'Bench-', 'Science']);
    // Full label preserved (no shortening) + compact widths
    const intel = api.getFieldMeta('native:intelligenceIndex');
    assert.equal(api.getCompactHeaderLabel(intel), 'AA Intelligence Index');
    assert.equal(api.getEffectiveFieldMinWidth(intel, false), '150px');
    assert.equal(api.getEffectiveFieldMinWidth(intel, true), '60px');
    // Manual width override always wins
    api.setAnalysisWidth('native:intelligenceIndex', 110);
    assert.equal(api.getEffectiveFieldMinWidth(intel, true), '110px');
    // 1-word-per-line HTML rendering with full label + native-style (unit) word
    const html = api.renderZakkiHeaderLabelHtml(intel, true);
    assert.equal(html, '<span class="zk-th-label zk-th-label--compact"><span class="zk-th-word">AA</span><span class="zk-th-word">Intelligence</span><span class="zk-th-word">Index</span></span>');
    const tokMin = api.getFieldMeta('custom:avg-tok-min');
    const tokMinHtml = api.renderZakkiHeaderLabelHtml(tokMin, true);
    assert.equal(tokMinHtml, '<span class="zk-th-label zk-th-label--compact"><span class="zk-th-word">Average</span><span class="zk-th-word">(tok/min)</span></span>');
    const totalP = api.getFieldMeta('custom:total-parameters');
    const totalPHtml = api.renderZakkiHeaderLabelHtml(totalP, true);
    assert.equal(totalPHtml, '<span class="zk-th-label zk-th-label--compact"><span class="zk-th-word">Total</span><span class="zk-th-word">Parameters</span><span class="zk-th-word">(B)</span></span>');
    const totalPNormal = api.renderZakkiHeaderLabelHtml(totalP, false);
    assert.equal(totalPNormal.includes('Total Parameters (B)'), true);
    // Per-field 1W override + modelWidth validation
    api.setAnalysisPrefs({ modelWidth: 185, oneWordHeaders: { 'native:intelligenceIndex': true, 'custom:cai': false } });
    assert.equal(api.getAnalysisPrefs().modelWidth, 185);
    assert.equal(api.isFieldOneWordHeader('native:intelligenceIndex'), true);
    api.setCompactHeaders(true);
    assert.equal(api.isFieldOneWordHeader('custom:cai'), false); // explicit OFF overrides global ON
    assert.equal(api.isFieldOneWordHeader('custom:aa-cai'), true); // no override inherits global ON
    api.setAnalysisPrefs({ modelWidth: 10 }); // below 20px rejected
    assert.equal(api.getAnalysisPrefs().modelWidth, null);
    api.setAnalysisPrefs({ modelWidth: 20 }); // min bound accepted
    assert.equal(api.getAnalysisPrefs().modelWidth, 20);
    api.setAnalysisPrefs({ modelWidth: 200 }); // max bound accepted
    assert.equal(api.getAnalysisPrefs().modelWidth, 200);
    api.setAnalysisPrefs({ modelWidth: 250 }); // above 200px rejected
    assert.equal(api.getAnalysisPrefs().modelWidth, null);
    // Export / import / reload roundtrip
    api.setCompactHeaders(true);
    api.setAnalysisPrefs({ modelWidth: 180, oneWordHeaders: { 'native:intelligenceIndex': false } });
    const exported = api.exportUserConfigObject();
    assert.equal(exported.compactHeaders, true);
    assert.equal(exported.analysisPrefs.modelWidth, 180);
    assert.equal(exported.analysisPrefs.oneWordHeaders['native:intelligenceIndex'], false);
    api.setCompactHeaders(false);
    api.importUserConfigObject(exported);
    assert.equal(api.getCompactHeaders(), true);
    assert.equal(api.getAnalysisPrefs().modelWidth, 180);
    api.safeSetStorage(api.KEYS.compactHeaders, 'false');
    api.reloadStateFromStorage();
    assert.equal(api.getCompactHeaders(), false);
});

test('Sync popover menu has full CSS parity with Export popover menu', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    assert.match(source, /#aa-helper-export-menu,\s*\r?\n\s*#aa-helper-sync-menu\s*\{/);
    assert.match(source, /#aa-helper-export-menu \*,\s*\r?\n\s*#aa-helper-sync-menu \*\s*\{/);
    assert.match(source, /#aa-helper-export-menu \[hidden\],\s*\r?\n\s*#aa-helper-sync-menu \[hidden\]\s*\{/);
    assert.match(source, /#aa-helper-export-menu button:focus-visible,\s*\r?\n\s*#aa-helper-sync-menu button:focus-visible\s*\{/);
    assert.match(source, /#aa-helper-export-menu\.zk-menu,\s*\r?\n\s*#aa-helper-sync-menu\.zk-menu\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?display:\s*none;/);
    assert.match(source, /#aa-helper-export-menu\.zk-menu\.is-open,\s*\r?\n\s*#aa-helper-sync-menu\.zk-menu\.is-open\s*\{\s*display:\s*flex;\s*\}/);
    assert.match(source, /syncMenuBtn\.classList\.toggle\('is-active',\s*syncMenuOpen\);/);
});

test('SPA navigation matches whole site and guards non-leaderboard routes', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    assert.match(source, /\/\/ @match\s+https:\/\/artificialanalysis\.ai\/\*/);
    assert.match(source, /function isLeaderboardModelsRoute\(\)/);
    assert.match(source, /hist\.__aaHelperHistoryHooked\s*=\s*true/);
    assert.match(source, /\['pushState',\s*'replaceState'\]/);
    assert.match(source, /const chipsBar = document\.getElementById\('aa-helper-chips-bar'\);\s*\r?\n\s*if \(chipsBar\) chipsBar\.style\.display = '';/);
    assert.match(source, /if \(chipsBar\) chipsBar\.style\.display = 'none';/);
});

test('Release Date custom field parsing, DD MMM YYYY formatting, sorting, and export', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const marker = '        init();';
    const hooks = [
        'parseReleaseDateToMs', 'formatReleaseDateDisplay', 'parseReleaseDatesFromHtml',
        'lookupReleaseDate', 'serializeReleaseDates', 'resolveFieldCell', 'getFieldMeta',
        'buildCellForExport', 'rememberReactParameters', 'normalizeAnalysisPrefs',
    ];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');
    const store = new Map();
    const localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    let api;
    new Function('expose', 'localStorage', 'console', instrumented)((v) => { api = v; }, localStorage, { warn() {}, error() {}, log() {} });

    // Date parsing & DD MMM YYYY formatting
    assert.equal(api.formatReleaseDateDisplay('2026-12-03'), '03 Dec 2026');
    assert.equal(api.formatReleaseDateDisplay('2025-01-09'), '09 Jan 2025');
    assert.equal(api.formatReleaseDateDisplay('invalid'), '--');
    assert.equal(api.parseReleaseDateToMs('2026-02-31'), null);
    assert.ok(api.parseReleaseDateToMs('2026-12-03') > api.parseReleaseDateToMs('2026-11-09'));

    // RSC / HTML parsing (escaped + unescaped patterns)
    const sampleHtml = [
        '{\\"slug\\":\\"claude-fable-5-2\\",\\"name\\":\\"Claude Fable 5.2\\",\\"releaseDate\\":\\"2026-11-09\\"}',
        '{"slug":"minimax-m4","name":"MiniMax-M4 (Max)","shortName":"MiniMax-M4","releaseDate":"2026-12-03"}',
    ].join('\n');
    const added = api.parseReleaseDatesFromHtml(sampleHtml);
    assert.equal(added, 2);

    // Lookup by slug and by model name fallback
    api.rememberReactParameters({ release: { slug: 'minimax-m4', name: 'MiniMax-M4' }, shortName: 'MiniMax-M4' });
    const field = api.getFieldMeta('custom:release-date');
    assert.equal(field.label, 'Release Date');
    const cell1 = api.resolveFieldCell(field, 'MiniMax-M4', 'Max');
    assert.equal(cell1.text, '03 Dec 2026');
    assert.equal(cell1.num, Date.UTC(2026, 11, 3));
    const cell2 = api.resolveFieldCell(field, 'Claude Fable 5.2', 'High');
    assert.equal(cell2.text, '09 Nov 2026');
    assert.ok(cell1.num > cell2.num);

    // XLSX export keeps display string (never raw epoch timestamp)
    const fakeTd = {
        textContent: '03 Dec 2026',
        getAttribute: (a) => (a === 'data-aa-zakki-col' ? 'custom:release-date' : a === 'data-aa-sort-val' ? String(cell1.num) : null),
    };
    const xlCell = api.buildCellForExport(fakeTd);
    assert.equal(xlCell.t, 's');
    assert.equal(xlCell.v, '03 Dec 2026');

    // Excluded from numeric analysis prefs
    const prefs = api.normalizeAnalysisPrefs({ qualityField: 'custom:release-date' });
    assert.notEqual(prefs.qualityField, 'custom:release-date');

    // Serialization for snapshot/cache
    const ser = api.serializeReleaseDates();
    assert.equal(ser.bySlug['minimax-m4'], '2026-12-03');
    assert.equal(ser.bySlug['claude-fable-5-2'], '2026-11-09');
});

test('v2.12.0 Smart Secret Gist Sync, conflict detection, mergePresets, and guided setup', async () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    assert.match(source, /\/\/ @grant\s+GM_addValueChangeListener/);
    assert.match(source, /https:\/\/github\.com\/settings\/tokens\/new\?scopes=gist&description=AA%20Leaderboard%20Helper%20Sync/);
    assert.match(source, /id="aa-gh-connect-setup"/);
    assert.match(source, /id="aa-gh-smart-sync"/);

    const marker = '        init();';
    const hooks = [
        'normalizeGistId', 'normalizeGitHubSyncConfig', 'computeConfigHash', 'summarizeConfigDiff',
        'exportUserConfigObject', 'importUserConfigObject', 'loadPresets', 'savePresets',
        'smartSyncConfig', 'resolveSyncConflict', 'pullConfigFromGitHub', 'pushConfigToGitHub',
        'getGitHubSyncConfig: () => githubSyncConfig',
        'setGitHubSyncConfig: (v) => { githubSyncConfig = normalizeGitHubSyncConfig(v); }',
        'getPendingSyncConflict: () => pendingSyncConflict',
        'getPriorityModels: () => priorityModels',
        'setPriorityModels: (v) => { priorityModels = [...v]; savePriorityModels(); }',
        'overrideSync: (fn) => { syncOnce = fn; }',
    ];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');

    const store = new Map();
    const localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };

    const gistsDb = new Map();
    let fetchLog = [];
    const mockFetch = async (url, opts = {}) => {
        const method = (opts.method || 'GET').toUpperCase();
        fetchLog.push(`${method} ${url}`);
        if (url === 'https://api.github.com/gists?per_page=100' && method === 'GET') {
            return { ok: true, status: 200, text: async () => JSON.stringify(Array.from(gistsDb.values())), headers: { get: () => '' } };
        }
        if (url === 'https://api.github.com/gists' && method === 'POST') {
            const body = JSON.parse(opts.body);
            const id = 'a1b2c3d4e5f60001';
            const gist = { id, description: body.description, public: false, updated_at: '2026-12-21T04:00:00Z', html_url: `https://gist.github.com/${id}`, files: {} };
            for (const [fn, fobj] of Object.entries(body.files)) gist.files[fn] = { filename: fn, content: fobj.content };
            gistsDb.set(id, gist);
            return { ok: true, status: 201, text: async () => JSON.stringify(gist), headers: { get: () => '"etag-1"' } };
        }
        const m = url.match(/^https:\/\/api\.github\.com\/gists\/([^/?]+)/);
        if (m) {
            const id = decodeURIComponent(m[1]);
            const gist = gistsDb.get(id);
            if (!gist) return { ok: false, status: 404, text: async () => JSON.stringify({ message: 'Not Found' }), headers: { get: () => '' } };
            if (method === 'GET') {
                return { ok: true, status: 200, text: async () => JSON.stringify(gist), headers: { get: () => '"etag-2"' } };
            }
            if (method === 'PATCH') {
                const body = JSON.parse(opts.body);
                for (const [fn, fobj] of Object.entries(body.files)) gist.files[fn] = { filename: fn, content: fobj.content };
                gist.updated_at = '2026-12-21T05:00:00Z';
                return { ok: true, status: 200, text: async () => JSON.stringify(gist), headers: { get: () => '"etag-3"' } };
            }
        }
        return { ok: false, status: 404, text: async () => '{}', headers: { get: () => '' } };
    };

    let api;
    new Function('expose', 'fetch', 'localStorage', 'setTimeout', 'clearTimeout', 'console', instrumented)(
        (v) => { api = v; },
        mockFetch,
        localStorage,
        () => 1,
        () => {},
        { warn() {}, error() {}, log() {} }
    );
    api.overrideSync(async () => {});

    // 1. Gist ID extraction & backward-compatible mode inference
    assert.equal(api.normalizeGistId('https://gist.github.com/ahmadfauzanm/a1b2c3d4e5f60001'), 'a1b2c3d4e5f60001');
    assert.equal(api.normalizeGitHubSyncConfig({}).mode, 'gist');
    assert.equal(api.normalizeGitHubSyncConfig({ repo: 'owner/repo' }).mode, 'repo');
    assert.equal(api.normalizeGitHubSyncConfig({ gistId: 'a1b2c3d4e5f60001' }).mode, 'gist');

    // 2. Canonical hash ignores volatile exportedAt
    const c1 = { ...api.exportUserConfigObject(), exportedAt: '2026-01-01T00:00:00Z', intelligenceIndexVersion: 'v5.0' };
    const c2 = { ...c1, exportedAt: '2026-12-21T12:00:00Z', intelligenceIndexVersion: 'v5.1' };
    assert.equal(api.computeConfigHash(c1), api.computeConfigHash(c2));

    // 3. First Smart Sync auto-creates Secret Gist and pushes local config
    api.setGitHubSyncConfig({ mode: 'gist', token: 'ghp_test_token_123' });
    api.setPriorityModels(['GPT-6.3 Astra']);
    const r1 = await api.smartSyncConfig({ silent: true });
    assert.equal(r1.status, 'created-and-pushed');
    assert.equal(api.getGitHubSyncConfig().gistId, 'a1b2c3d4e5f60001');

    // 4. Second Smart Sync with no changes is a clean no-op
    const r2 = await api.smartSyncConfig({ silent: true });
    assert.equal(r2.status, 'noop');

    // 5. Local edit only -> Smart Sync auto-pushes
    api.setPriorityModels(['GPT-6.3 Astra', 'Claude Fable 5.2']);
    const r3 = await api.smartSyncConfig({ silent: true });
    assert.equal(r3.status, 'pushed');
    const savedGistJson = JSON.parse(gistsDb.get('a1b2c3d4e5f60001').files['aa-leaderboard-helper-config.json'].content);
    assert.deepEqual(savedGistJson.priorityModels, ['GPT-6.3 Astra', 'Claude Fable 5.2']);

    // 6. Remote edit only -> Smart Sync auto-pulls
    savedGistJson.priorityModels = ['Gemini 4 Neon'];
    savedGistJson.filterPresets = { RemotePreset: { creators: { mode: 'custom', selected: ['Google'] } } };
    gistsDb.get('a1b2c3d4e5f60001').files['aa-leaderboard-helper-config.json'].content = JSON.stringify(savedGistJson);
    const r4 = await api.smartSyncConfig({ silent: true });
    assert.equal(r4.status, 'pulled');
    assert.deepEqual(api.getPriorityModels(), ['Gemini 4 Neon']);

    // 7. Simultaneous local + remote edit -> Conflict detected, resolved via Merge Presets
    api.savePresets({ LocalPreset: { creators: { mode: 'custom', selected: ['OpenAI'] } }, RemotePreset: { creators: { mode: 'custom', selected: ['Google'] } } });
    savedGistJson.filterPresets = { AnotherRemotePreset: { creators: { mode: 'custom', selected: ['Anthropic'] } } };
    savedGistJson.priorityModels = ['Claude Fable 5.2'];
    gistsDb.get('a1b2c3d4e5f60001').files['aa-leaderboard-helper-config.json'].content = JSON.stringify(savedGistJson);
    const r5 = await api.smartSyncConfig({ silent: true });
    assert.equal(r5.status, 'conflict');
    assert.ok(api.getPendingSyncConflict());

    await api.resolveSyncConflict('merge');
    const mergedPresets = api.loadPresets();
    assert.ok(mergedPresets.LocalPreset, 'local preset preserved during merge');
    assert.ok(mergedPresets.AnotherRemotePreset, 'remote preset merged');
    assert.equal(api.getPendingSyncConflict(), null);

    // 8. Configurable autoSyncDelaySec clamping (2-300s, default 6s)
    assert.match(source, /id="aa-gh-autosync-delay"/);
    assert.equal(api.normalizeGitHubSyncConfig({}).autoSyncDelaySec, 6);
    assert.equal(api.normalizeGitHubSyncConfig({ autoSyncDelaySec: 1 }).autoSyncDelaySec, 2);
    assert.equal(api.normalizeGitHubSyncConfig({ autoSyncDelaySec: 30 }).autoSyncDelaySec, 30);
    assert.equal(api.normalizeGitHubSyncConfig({ autoSyncDelaySec: 999 }).autoSyncDelaySec, 300);
});

test('v2.12.1 Time per Task converts raw React seconds (intelligenceIndexTimePerTask) to minutes', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const marker = '        init();';
    const hooks = ['normalizeTimePerTaskMinutes', 'formatReactValue', 'resolveDomNumeric'];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');
    const store = new Map();
    const localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    let api;
    new Function('expose', 'localStorage', 'console', instrumented)((v) => { api = v; }, localStorage, { warn() {}, error() {}, log() {} });

    // Raw seconds from AA RSC (3032.75s = 50.5458 min)
    const rawSec = 3032.7501448070675;
    const fmtAlias = api.formatReactValue('timePerTask', rawSec, { intelligenceIndexTimePerTask: rawSec });
    assert.equal(fmtAlias.text, '50.5');
    assert.ok(Math.abs(fmtAlias.num - 50.5458357) < 1e-4);

    // Direct intelligenceIndexTimePerTask column id
    const fmtDirect = api.formatReactValue('intelligenceIndexTimePerTask', 839.1959, {});
    assert.equal(fmtDirect.text, '14.0');

    // Already-converted minutes should NOT be double-divided
    const fmtAlreadyMin = api.formatReactValue('timePerTask', rawSec / 60, { intelligenceIndexTimePerTask: rawSec });
    assert.equal(fmtAlreadyMin.text, '50.5');

    // DOM calibration recovers exact minutes if cached value was raw seconds
    const domResolved = api.resolveDomNumeric('50.5', 'timePerTask', { num: rawSec, text: '3,032.8' }, true);
    assert.ok(Math.abs(domResolved - 50.5458357) < 1e-4);
});

test('v2.13.0 focused improvements: Release Date filter, Pareto prefs, History timeline/Gist, Radar & Markdown/CSV/JSON export', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const marker = '        init();';
    const hooks = [
        'normalizeReleaseDateFilter', 'isReleaseDateFilterActive', 'matchesReleaseDateFilter',
        'releaseDateByName',
        'normalizeAnalysisPrefs',
        'loadHistorySnapshots', 'saveHistorySnapshots', 'mergeHistorySnapshots', 'computeSnapshotDiff',
        'renderComparisonRadarSvg', 'scrollToRowByKey',
        'formatDatasetAsMarkdown', 'formatDatasetAsCsv', 'formatDatasetAsJson',
    ];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');
    const store = new Map();
    const localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    let api;
    new Function('expose', 'localStorage', 'console', instrumented)((v) => { api = v; }, localStorage, { warn() {}, error() {}, log() {} });

    // A: Release Date Filter
    assert.equal(api.isReleaseDateFilterActive(api.normalizeReleaseDateFilter({})), false);
    assert.equal(api.isReleaseDateFilterActive(api.normalizeReleaseDateFilter({ preset: '2026' })), true);
    api.releaseDateByName.set('recent-model', '2026-11-15');
    api.releaseDateByName.set('old-model', '2024-05-01');
    assert.equal(api.matchesReleaseDateFilter('recent-model', '', { preset: '2026', from: '', to: '', includeMissing: false }), true);
    assert.equal(api.matchesReleaseDateFilter('old-model', '', { preset: '2026', from: '', to: '', includeMissing: false }), false);
    assert.equal(api.matchesReleaseDateFilter('unknown-model', '', { preset: '2026', from: '', to: '', includeMissing: true }), true);
    assert.equal(api.matchesReleaseDateFilter('unknown-model', '', { preset: '2026', from: '', to: '', includeMissing: false }), false);

    // B: Interactive Pareto preferences
    const normAn = api.normalizeAnalysisPrefs({ paretoLogX: true, paretoLogY: true, paretoColorBy: 'creator' });
    assert.equal(normAn.paretoLogX, true);
    assert.equal(normAn.paretoLogY, true);
    assert.equal(normAn.paretoColorBy, 'creator');
    assert.equal(api.normalizeAnalysisPrefs({ paretoColorBy: 'invalid' }).paretoColorBy, 'frontier');
    assert.equal(typeof api.scrollToRowByKey, 'function');

    // C: Comparison Radar helper
    assert.equal(typeof api.renderComparisonRadarSvg, 'function');
    assert.equal(api.renderComparisonRadarSvg([], []), '');

    // D: Multi-Snapshot History Timeline, Diff & Gist Merge
    const snap1 = { id: 's1', label: 'Week 1', timestamp: '2026-12-01T00:00:00.000Z', rows: [{ key: '["A",""]', label: 'A', quality: 60, cost: 2.0 }, { key: '["Old",""]', label: 'Old', quality: 50, cost: 3.0 }] };
    const snap2 = { id: 's2', label: 'Week 2', timestamp: '2026-12-10T00:00:00.000Z', rows: [{ key: '["A",""]', label: 'A', quality: 65, cost: 1.5 }] };
    api.saveHistorySnapshots([snap1]);
    assert.equal(api.loadHistorySnapshots().length, 1);
    const merged = api.mergeHistorySnapshots([snap1], [snap1, snap2]);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, 's2');
    const diff = api.computeSnapshotDiff(snap1, [{ key: '["A",""]', label: 'A', quality: 66, cost: 1.5 }, { key: '["BrandNew",""]', label: 'BrandNew', quality: 72, cost: 1.0 }]);
    assert.equal(diff.added.length, 1);
    assert.equal(diff.added[0].label, 'BrandNew');
    assert.equal(diff.removed.length, 1);
    assert.equal(diff.changed.length, 1);
    assert.equal(diff.changed[0].dq, 6);
    assert.equal(diff.changed[0].dc, -0.5);

    // E: Markdown / CSV / JSON Clipboard Export formatters
    const ds = { headers: ['Model', 'Creator', 'Score'], rows: [{ cells: ['Alpha | Pro', 'Acme, Inc.', '92.5'], rawObj: { Model: 'Alpha | Pro', Creator: 'Acme, Inc.', Score: 92.5 } }] };
    assert.match(api.formatDatasetAsMarkdown(ds), /Alpha \\\| Pro/);
    assert.match(api.formatDatasetAsCsv(ds), /"Acme, Inc\."/);
    assert.equal(JSON.parse(api.formatDatasetAsJson(ds))[0].Score, 92.5);
});

test('v2.14.0 Creator Country custom field parsing, formatting, sorting, export, and snapshot serialization', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const marker = '        init();';
    const hooks = [
        'formatCountryName', 'parseCreatorCountriesFromHtml', 'parseReleaseDatesFromHtml',
        'lookupCreatorCountry', 'serializeCreatorCountries', 'resolveFieldCell', 'getFieldMeta',
        'buildCellForExport', 'normalizeAnalysisPrefs', 'compareSortVals',
        'reactCreatorByModel', 'creatorCountryByName', 'creatorCountryBySlug',
    ];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');
    const store = new Map();
    const localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    let api;
    new Function('expose', 'localStorage', 'console', instrumented)((v) => { api = v; }, localStorage, { warn() {}, error() {}, log() {} });

    // ISO country formatting
    assert.equal(api.formatCountryName('us'), 'United States');
    assert.equal(api.formatCountryName('CN'), 'China');
    assert.equal(api.formatCountryName('fr'), 'France');
    assert.equal(api.formatCountryName('ca'), 'Canada');
    assert.equal(api.formatCountryName('kr'), 'South Korea');
    assert.equal(api.formatCountryName('ae'), 'United Arab Emirates');
    assert.equal(api.formatCountryName(''), '--');
    assert.equal(api.formatCountryName('invalid'), '--');

    // RSC / HTML parsing (escaped + unescaped + null country)
    const sampleHtml = [
        '{\\"id\\":\\"1\\",\\"slug\\":\\"anthropic\\",\\"name\\":\\"Anthropic\\",\\"logo\\":\\"/img/logos/anthropic.svg\\",\\"color\\":\\"#cc785c\\",\\"country\\":\\"us\\"}',
        '{"id":"2","slug":"deepseek","name":"DeepSeek","logo":"/img/logos/deepseek.svg","color":"#4d6bfe","country":"cn"}',
        '{"id":"3","slug":"cohere","name":"Cohere","logo":"/img/logos/cohere.svg","color":"#D18EE2","country":"ca"}',
        '{"id":"4","slug":"mystery","name":"Mystery Lab","logo":"/img/logos/mystery.svg","color":"#000","country":null}',
    ].join('\n');
    const added = api.parseCreatorCountriesFromHtml(sampleHtml);
    assert.equal(added, 4);
    assert.equal(api.creatorCountryByName.get('anthropic'), 'US');
    assert.equal(api.creatorCountryByName.get('deepseek'), 'CN');
    assert.equal(api.creatorCountryByName.get('cohere'), 'CA');
    assert.equal(api.creatorCountryByName.get('mystery lab'), '');

    // Passive harvesting via parseReleaseDatesFromHtml
    api.parseReleaseDatesFromHtml('{\\"slug\\":\\"mistral\\",\\"name\\":\\"Mistral\\",\\"country\\":\\"fr\\"}');
    assert.equal(api.creatorCountryByName.get('mistral'), 'FR');

    // Field metadata & cell resolution
    const field = api.getFieldMeta('custom:creator-country');
    assert.equal(field.label, 'Creator Country');
    api.reactCreatorByModel.set('Claude Opus 5.6', 'Anthropic');
    api.reactCreatorByModel.set('DeepSeek V4', 'DeepSeek');
    api.reactCreatorByModel.set('Mystery 1', 'Mystery Lab');

    const cellUS = api.resolveFieldCell(field, 'Claude Opus 5.6', 'Max');
    assert.equal(cellUS.text, 'United States');
    assert.equal(cellUS.num, null);
    assert.match(cellUS.title, /Anthropic/);
    assert.match(cellUS.title, /United States \(US\)/);

    const cellCN = api.resolveFieldCell(field, 'DeepSeek V4', '__standalone__');
    assert.equal(cellCN.text, 'China');

    const cellNull = api.resolveFieldCell(field, 'Mystery 1', '__standalone__');
    assert.equal(cellNull.text, '--');

    // Alphabetical sorting (missing sorts last)
    assert.ok(api.compareSortVals('china', 'united states', 'asc') < 0);
    assert.ok(api.compareSortVals('china', 'united states', 'desc') > 0);
    assert.ok(api.compareSortVals(null, 'china', 'asc') > 0);

    // XLSX export keeps string display value
    const fakeTd = {
        textContent: 'United States',
        getAttribute: (a) => (a === 'data-aa-zakki-col' ? 'custom:creator-country' : null),
    };
    const xlCell = api.buildCellForExport(fakeTd);
    assert.equal(xlCell.t, 's');
    assert.equal(xlCell.v, 'United States');

    // Excluded from numeric analysis prefs
    const prefs = api.normalizeAnalysisPrefs({ qualityField: 'custom:creator-country' });
    assert.notEqual(prefs.qualityField, 'custom:creator-country');

    // Snapshot serialization (full + filtered)
    const serAll = api.serializeCreatorCountries();
    assert.equal(serAll.byName['anthropic'], 'US');
    assert.equal(serAll.bySlug['cohere'], 'CA');
    const serFiltered = api.serializeCreatorCountries(new Set(['DeepSeek V4']));
    assert.equal(serFiltered.byName['deepseek'], 'CN');
    assert.equal(serFiltered.byName['anthropic'], undefined);
});

function loadHelperV215({ fetchFn = null, stored = {} } = {}) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const hooks = [
        'SCRIPT_VERSION',
        'KEYS',
        'normalizeViewExtra',
        'normalizeViewExtras',
        'normalizeGitHubSyncConfig',
        'exportUserConfigObject',
        'importUserConfigObject',
        'reloadStateFromStorage',
        'getCanonicalConfigString',
        'isScriptCheckDue',
        'formatScriptUpdateError',
        'getAvailableUpdateVersion',
        'saveView',
        'applyView',
        'deleteView',
        'pullHistoryFromGist',
        'loadHistorySnapshots',
        'searchPaletteItems',
        'niceTicks',
        'logTicks',
        'makeChartScale',
        'setSync: (v) => { githubSyncConfig = normalizeGitHubSyncConfig(v); }',
        'getViewState: () => ({ showZakki, hideNative, compactHeaders, customSortCol, customSortDir, viewExtras })',
        'setViewState: (p) => { if ("showZakki" in p) showZakki = p.showZakki; if ("hideNative" in p) hideNative = p.hideNative; if ("compactHeaders" in p) compactHeaders = p.compactHeaders; if ("customSortCol" in p) customSortCol = p.customSortCol; if ("customSortDir" in p) customSortDir = p.customSortDir; }',
    ];
    const instrumented = source.replace('        init();', '        expose({' + hooks.join(',') + '});');
    const store = new Map(Object.entries(stored));
    const localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    let api;
    new Function('expose', 'localStorage', 'console', 'fetch', instrumented)(
        (v) => { api = v; },
        localStorage,
        { warn() {}, error() {}, log() {} },
        fetchFn
    );
    return { api, store, source };
}

test('v2.15.0 Views (viewExtras) preserve legacy config hashes and roundtrip layout + sort', () => {
    const { api, store } = loadHelperV215();
    const current = api.exportUserConfigObject();
    const legacy = JSON.parse(JSON.stringify(current));
    delete legacy.viewExtras;
    assert.equal(api.getCanonicalConfigString(legacy), api.getCanonicalConfigString(current));

    const extra = api.normalizeViewExtra({
        hideNative: true,
        compactHeaders: true,
        sort: [{ id: 'custom:cai', dir: 'desc' }, { id: 'x', dir: 'sideways' }, null],
    });
    assert.equal(extra.hideNative, true);
    assert.equal(extra.compactHeaders, true);
    assert.deepEqual(extra.sort, [{ id: 'custom:cai', dir: 'desc' }]);
    assert.deepEqual(Object.keys(api.normalizeViewExtras({ B: extra, A: extra, bad: 'x' })), ['A', 'B']);

    // Save full view vs filter-only preset
    api.setViewState({ hideNative: true, compactHeaders: true, customSortCol: 'custom:cai', customSortDir: 'desc' });
    api.saveView('Coding Focus', { includeLayout: true });
    api.saveView('Filters Only', { includeLayout: false });
    assert.ok(api.getViewState().viewExtras['Coding Focus']);
    assert.equal(api.getViewState().viewExtras['Filters Only'], undefined);

    // Apply full view restores layout + sort
    api.setViewState({ hideNative: false, compactHeaders: false, customSortCol: null, customSortDir: null });
    assert.equal(api.applyView('Coding Focus'), true);
    assert.equal(api.getViewState().hideNative, true);
    assert.equal(api.getViewState().compactHeaders, true);
    assert.equal(api.getViewState().customSortCol, 'custom:cai');
    assert.equal(api.getViewState().customSortDir, 'desc');

    // Export / import / reload roundtrip
    const exported = api.exportUserConfigObject();
    assert.equal(exported.viewExtras['Coding Focus'].hideNative, true);
    api.deleteView('Coding Focus');
    assert.equal(api.getViewState().viewExtras['Coding Focus'], undefined);
    api.importUserConfigObject(exported);
    assert.equal(api.getViewState().viewExtras['Coding Focus'].hideNative, true);
    assert.ok(store.get(api.KEYS.viewExtras).includes('Coding Focus'));
});

test('v2.15.0 private-repo script updates: separate token, 404 guidance, 6h check interval, and @version match', () => {
    const { api, source } = loadHelperV215();
    assert.match(source, new RegExp(`@version\\s+${api.SCRIPT_VERSION.replace(/\./g, '\\.')}\\r?\\n`));

    const cfg = api.normalizeGitHubSyncConfig({ token: 'sync-token', updateToken: '  update-token  ' });
    assert.equal(cfg.updateToken, 'update-token');
    assert.equal(cfg.token, 'sync-token');
    assert.equal(api.normalizeGitHubSyncConfig({}).updateToken, '');
    api.setSync(cfg);
    const exported = JSON.stringify(api.exportUserConfigObject());
    assert.ok(!exported.includes('update-token') && !exported.includes('sync-token'), 'tokens must never leak through config export');

    assert.match(api.formatScriptUpdateError(404, '', api.normalizeGitHubSyncConfig({})), /private|token/i);
    assert.match(api.formatScriptUpdateError(401, '', cfg), /expired|rejected/i);

    const now = Date.parse('2026-06-10T12:00:00Z');
    const due = (lastScriptCheckAt) => { api.setSync({ lastScriptCheckAt }); return api.isScriptCheckDue(now); };
    assert.equal(due(''), true);
    assert.equal(due('2026-06-10T11:00:00Z'), false);
    assert.equal(due('2026-06-10T05:00:00Z'), true);
    assert.equal(due('2026-07-01T00:00:00Z'), true, 'clock set back must not block update checks forever');

    api.setSync({ lastRemoteVersion: '2.99.0' });
    assert.equal(api.getAvailableUpdateVersion(), '2.99.0');
    api.setSync({ lastRemoteVersion: api.SCRIPT_VERSION });
    assert.equal(api.getAvailableUpdateVersion(), '');
});

test('v2.15.0 bug fixes: same-named React order, History Gist restore, async SheetJS, compact dock & Alt+Shift+K palette', async () => {
    const remoteHistory = {
        schema: 'aa-leaderboard-history',
        version: 1,
        snapshots: [{ id: 'snap-remote-1', label: 'Remote Snap', timestamp: '2026-06-01T00:00:00Z', method: 'm', rows: [{ key: 'k', label: 'Model A', quality: 80, cost: 2 }] }],
    };
    const mockFetch = async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify({
            files: {
                'aa-leaderboard-history.json': { content: JSON.stringify(remoteHistory) },
            },
        }),
    });
    const { api, source } = loadHelperV215({ fetchFn: mockFetch });

    // 1) History restore from Gist reads res.json (not res.data)
    api.setSync({ mode: 'gist', token: 'ghp_test', gistId: 'abcdef1234567890' });
    const pulled = await api.pullHistoryFromGist();
    assert.equal(pulled, true);
    const snaps = api.loadHistorySnapshots();
    assert.equal(snaps.length, 1);
    assert.equal(snaps[0].label, 'Remote Snap');

    // 2) Same-named leaderboard entries keep distinct group/single order positions
    const start = source.indexOf('        function getReactOrderMap(table) {');
    const body = source.slice(start, source.indexOf('\n        }', start) + 10);
    const row = (name, canExpand, depth = 0) => ({ depth, original: { release: { name } }, getCanExpand: () => canExpand });
    const rows = [row('Astra', true), row('Astra', false, 1), row('Other', false), row('Astra', false)];
    const map = new Function('getReactTableInstance', 'cleanText', `${body}\nreturn getReactOrderMap({});`)(
        () => ({ getRowModel: () => ({ rows }) }),
        (s) => String(s).trim()
    );
    assert.equal(map.get('astra|group'), 0);
    assert.equal(map.get('other'), 1);
    assert.equal(map.get('astra|single'), 2);

    // 3) Async SheetJS in exported HTML & compact dock / View popover / Alt+Shift+K palette (no Ctrl+K hijack)
    assert.match(source, /<script async src="https:\/\/cdn\.sheetjs\.com\/xlsx-0\.20\.3\/package\/dist\/xlsx\.full\.min\.js">/);
    assert.match(source, /#aa-helper-view-menu\.zk-menu,/);
    assert.match(source, /id = 'aa-helper-view-menu'/);
    assert.match(source, /id = 'aa-helper-cmdk'/);
    assert.ok(!source.includes("e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k'"), 'must not hijack site Ctrl+K');

    // 4) Command palette search ranking + Pareto axis ticks
    const items = [
        { group: 'Models', label: 'Claude Opus 4.6', hint: 'Anthropic' },
        { group: 'Models', label: 'Opus Mini', hint: 'Test' },
        { group: 'Actions', label: 'Open Filters & Views', hint: 'Alt+Shift+F' },
    ];
    const hits = api.searchPaletteItems(items, 'opus');
    assert.equal(hits[0].label, 'Opus Mini');
    assert.equal(hits[1].label, 'Claude Opus 4.6');
    assert.ok(api.niceTicks(0, 100, 5).length >= 3);
    assert.ok(api.logTicks(0.1, 100).length >= 3);
    const scale = api.makeChartScale([1, 10, 100], true, 0, 100);
    assert.ok(scale.pos(10) > scale.pos(1) && scale.pos(100) > scale.pos(10));
});

test('2.16.0: 1-Click Device Pairing Code encode/decode & cleaned Config UI', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const marker = '        init();';
    const hooks = ['encodeDevicePairingCode', 'decodeDevicePairingCode', 'normalizeGitHubSyncConfig'];
    const instrumented = source.replace(marker, '        expose({' + hooks.join(',') + '});');
    let api;
    const storage = new Map();
    const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
    const load = new Function('expose', 'fetch', 'AbortController', 'setTimeout', 'clearTimeout', 'URL', 'console', 'localStorage', 'crypto', 'DecompressionStream', 'Response', instrumented);
    load((v) => { api = v; }, async () => ({ ok: true, status: 200, text: async () => '', json: async () => ({}) }), class { constructor() { this.signal = {}; } abort() {} }, () => 1, () => {}, URL, { warn() {}, error() {}, log() {} }, localStorage, globalThis.crypto, globalThis.DecompressionStream, globalThis.Response);

    // Round-trip Secret Gist pairing code
    const code = api.encodeDevicePairingCode({
        mode: 'gist',
        token: 'ghp_exampletoken1234567890',
        gistId: 'https://gist.github.com/user/abcdef1234567890',
        autoSync: false,
        autoSyncDelaySec: 10,
    });
    assert.ok(code.startsWith('AA-PAIR-1:'));
    const decoded = api.decodeDevicePairingCode(`  \`${code}\` \n `);
    assert.equal(decoded.mode, 'gist');
    assert.equal(decoded.token, 'ghp_exampletoken1234567890');
    assert.equal(decoded.gistId, 'abcdef1234567890');
    assert.equal(decoded.autoSync, true);
    assert.equal(decoded.autoSyncDelaySec, 10);

    // Rejects missing token, bad prefix, and corrupted base64
    assert.throws(() => api.encodeDevicePairingCode({ mode: 'gist', token: '' }), /token/i);
    assert.throws(() => api.decodeDevicePairingCode(''), /Pairing Code/i);
    assert.throws(() => api.decodeDevicePairingCode('WRONG:abc'), /Invalid Pairing Code/i);
    assert.throws(() => api.decodeDevicePairingCode('AA-PAIR-1:!!!not-base64!!!'), /corrupted/i);

    // Config UI exposes pairing controls and collapses optional private-repo update token
    assert.match(source, /id="aa-gh-copy-pair"/);
    assert.match(source, /id="aa-gh-pair-input"/);
    assert.match(source, /id="aa-gh-apply-pair"/);
    assert.match(source, /Private repository token \(optional/);
});

// v2.17: run the real runtime with isolated storage and transports, without DOM startup.
function loadHelperV217({ stored = {}, fetchFn, gmRequest } = {}) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const store = new Map(Object.entries(stored));
    let failKey = null;
    const localStorage = {
        getItem: (key) => store.get(key) ?? null,
        setItem(key, value) {
            if (key === failKey) { failKey = null; throw new Error('simulated storage quota'); }
            store.set(key, String(value));
        },
        removeItem: (key) => store.delete(key),
    };
    let api;
    const hooks = [
        'KEYS', 'safeSetStorage', 'exportUserConfigObject', 'importUserConfigObject',
        'githubApiRequest', 'checkScriptUpdateFromGitHub', 'formatDatasetAsCsv',
        'setNotify: (fn) => { onLocalConfigChangedCallback = fn; }',
        'setSync: (config) => { githubSyncConfig = normalizeGitHubSyncConfig(config); }',
    ];
    new Function('expose', 'localStorage', 'console', 'fetch', 'GM_xmlhttpRequest',
        source.replace('        init();', '        expose({' + hooks.join(',') + '});'))(
        (value) => { api = value; }, localStorage, { warn() {}, error() {}, log() {} }, fetchFn, gmRequest
    );
    return { api, store, failNext: (key) => { failKey = key; } };
}

test('2.17: config validation, rollback on failed write, and one notification after success', () => {
    const { api, store, failNext } = loadHelperV217({
        stored: { aa_helper_v2_show_zakki: 'true', aa_helper_v2_hide_native: 'false' },
    });
    let notifications = 0;
    api.setNotify(() => notifications++);
    const before = api.exportUserConfigObject();
    const persisted = [...store];
    for (const invalid of [null, [], {}, { version: 99, showZakki: false }, { showZakki: 'false' }, { schema: 'wrong', hideNative: true }]) {
        assert.throws(() => api.importUserConfigObject(invalid), /config|JSON/i);
        assert.deepEqual([...store], persisted);
    }
    failNext(api.KEYS.hideNative);
    assert.throws(() => api.importUserConfigObject({ showZakki: false, hideNative: true }), /preserved/);
    assert.deepEqual([...store], persisted);
    assert.equal(api.exportUserConfigObject().showZakki, before.showZakki);
    assert.equal(api.exportUserConfigObject().hideNative, before.hideNative);
    assert.equal(notifications, 0);
    failNext(api.KEYS.showZakki);
    assert.equal(api.safeSetStorage(api.KEYS.showZakki, 'false'), false);
    assert.equal(notifications, 0);
    api.importUserConfigObject({ version: 1, showZakki: false, hideNative: true });
    assert.equal(store.get(api.KEYS.showZakki), 'false');
    assert.equal(store.get(api.KEYS.hideNative), 'true');
    assert.equal(api.exportUserConfigObject().showZakki, false);
    assert.equal(notifications, 1);
    api.importUserConfigObject({ showZakki: false, hideNative: true });
    assert.equal(notifications, 1);
});

const TEST_API_URL = 'https://api.github.com/repos/test/repo';
function mockGitHubResponse(status, body, headers = {}) {
    return { status, text: async () => JSON.stringify(body), headers: { get: (name) => headers[name] ?? null } };
}

test('2.17: fetch transport bounds requests, supports cancellation and rejects non-GitHub targets', async () => {
    let calls = 0, activeSignal;
    const { api } = loadHelperV217({ fetchFn: (_url, opts) => {
        calls++;
        activeSignal = opts.signal;
        return new Promise(() => {});
    } });
    await assert.rejects(api.githubApiRequest({ url: 'https://example.com', token: 'test' }), /destination/);
    assert.equal(calls, 0);
    await assert.rejects(api.githubApiRequest({ url: TEST_API_URL, timeoutMs: 15 }), /timed out/);
    assert.equal(activeSignal.aborted, true);
    const controller = new AbortController();
    const pending = api.githubApiRequest({ url: TEST_API_URL, signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, /cancelled/);
    await assert.rejects(api.githubApiRequest({ url: TEST_API_URL, signal: controller.signal }), /cancelled/);
    assert.equal(calls, 2);
});

test('2.17: GM transport aborts underlying request, suppresses late callbacks and respects rate limits', async () => {
    let request, aborted = 0, calls = 0;
    const { api } = loadHelperV217({ gmRequest: (opts) => {
        calls++;
        request = opts;
        return { abort() { aborted++; } };
    } });
    await assert.rejects(api.githubApiRequest({ url: TEST_API_URL, timeoutMs: 15 }), /timed out/);
    assert.equal(aborted, 1);
    request.onload({ status: 429, responseText: '{}' }); // late callback must not set cooldown
    const pending = api.githubApiRequest({ url: TEST_API_URL });
    request.onload({ status: 403, responseHeaders: 'X-RateLimit-Remaining: 0\r\nRetry-After: 120', responseText: '{}' });
    const limited = await pending;
    assert.match(limited.json.message, /rate limit/);
    assert.equal((await api.githubApiRequest({ url: TEST_API_URL, method: 'PATCH' })).status, 429);
    assert.equal(calls, 2); // no automatic write retry
});

test('2.17: fetch rate limit and ordinary permission failures remain distinct', async () => {
    let calls = 0;
    const { api } = loadHelperV217({ fetchFn: async () => {
        calls++;
        return calls === 1
            ? mockGitHubResponse(403, { message: 'Forbidden' }, { 'x-ratelimit-remaining': '10' })
            : mockGitHubResponse(429, {}, { 'retry-after': '120' });
    } });
    assert.equal((await api.githubApiRequest({ url: TEST_API_URL })).json.message, 'Forbidden');
    assert.match((await api.githubApiRequest({ url: TEST_API_URL })).json.message, /rate limit/);
    assert.equal((await api.githubApiRequest({ url: TEST_API_URL })).status, 429);
    assert.equal(calls, 2);
});

test('2.17: update check reuses ETag on 304 without losing version status', async () => {
    const requests = [];
    const content = Buffer.from('// @version 9.9.9\n', 'utf8').toString('base64');
    const { api } = loadHelperV217({ fetchFn: async (_url, opts) => {
        requests.push(opts);
        return requests.length === 1
            ? mockGitHubResponse(200, { content }, { etag: '"test-etag"' })
            : mockGitHubResponse(304, null);
    } });
    const first = await api.checkScriptUpdateFromGitHub({ silent: true });
    assert.equal(first?.remoteVersion, '9.9.9');
    assert.equal(first.hasUpdate, true);
    const cached = await api.checkScriptUpdateFromGitHub({ silent: true });
    assert.equal(requests[1].headers['If-None-Match'], '"test-etag"');
    assert.equal(cached.remoteVersion, first.remoteVersion);
    assert.equal(cached.hasUpdate, true);
});

test('2.17: CSV export neutralizes formula prefixes but keeps signed numeric data', () => {
    const { api } = loadHelperV217();
    const csv = api.formatDatasetAsCsv({ headers: ['Name', 'Score'], rows: [
        { cells: ['=HYPERLINK("https://example.test")', '-20.5'] },
        { cells: ['  +SUM(1,2)', '+42'] },
        { cells: ['@SUM(A1)', '0'] },
    ] });
    assert.match(csv, /"'=HYPERLINK/);
    assert.match(csv, /'  \+SUM/);
    assert.match(csv, /'@SUM\(A1\),0/);
    assert.match(csv, /,-20\.5\r\n/);
    assert.match(csv, /,\+42\r\n/);
});

test('2.18.0: Active (model + reasoning) normalization, ordering, config roundtrip & hash compatibility', () => {
    const anchor = '        init();';
    const exportSnippet = `
        globalThis.__v218Api = {
            normalizeActiveModels,
            getActiveModelKey,
            isActiveModel,
            toggleActiveModel,
            togglePriorityModel,
            moveActiveModelOrder,
            moveActiveModelByIndex,
            movePriorityModelByIndex,
            exportUserConfigObject,
            importUserConfigObject,
            validateConfigForImport,
            computeConfigHash,
            getState: () => ({ activeModels, activeEnabled, priorityModels, priorityEnabled }),
            setActiveEnabled: (v) => { activeEnabled = Boolean(v); },
        };
    `;
    const vmMod = require('node:vm');
    const scriptPath = path.join(__dirname, '..', 'aa-leaderboard-helper.user.js');
    const instrumented = fs.readFileSync(scriptPath, 'utf8').replace(anchor, exportSnippet);
    const store = new Map();
    const sandbox = {
        console, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob,
        setTimeout, clearTimeout,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        location: { origin: 'https://artificialanalysis.ai', pathname: '/leaderboards/models', search: '', href: 'https://artificialanalysis.ai/leaderboards/models' },
        window: {},
    };
    sandbox.globalThis = sandbox;
    vmMod.runInNewContext(instrumented, sandbox, { filename: 'aa-leaderboard-helper.user.js' });
    const api = sandbox.__v218Api;

    // Legacy hash compatibility when activeModels is empty and activeEnabled is true
    const baseCfg = api.exportUserConfigObject();
    const legacyCfg = { ...baseCfg };
    delete legacyCfg.activeModels;
    delete legacyCfg.activeEnabled;
    assert.equal(api.computeConfigHash(baseCfg), api.computeConfigHash(legacyCfg));

    // Distinct reasoning variants of the same model are preserved, case-insensitive duplicates collapsed
    const norm = api.normalizeActiveModels([
        { model: 'Claude 3.7 Sonnet', variant: 'High' },
        { model: 'claude 3.7 sonnet', variant: 'high' },
        { model: 'Claude 3.7 Sonnet', variant: 'Medium' },
        { model: 'GPT-5', variant: '' },
        { model: '', variant: 'High' },
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(norm)), [
        { model: 'Claude 3.7 Sonnet', variant: 'High' },
        { model: 'Claude 3.7 Sonnet', variant: 'Medium' },
        { model: 'GPT-5', variant: '__default__' },
    ]);

    // Toggle Active & Priority shortcuts and reorder
    assert.equal(api.toggleActiveModel('Claude 3.7 Sonnet', 'High'), true);
    assert.equal(api.toggleActiveModel('Claude 3.7 Sonnet', 'Medium'), true);
    assert.equal(api.toggleActiveModel('GPT-5', 'Xhigh'), true);
    assert.equal(api.isActiveModel('Claude 3.7 Sonnet', 'High'), true);
    assert.equal(api.isActiveModel('Claude 3.7 Sonnet', 'Low'), false);

    api.moveActiveModelByIndex(2, 0);
    assert.deepEqual(Array.from(api.getState().activeModels.map((x) => `${x.model}|${x.variant}`)), [
        'GPT-5|Xhigh',
        'Claude 3.7 Sonnet|High',
        'Claude 3.7 Sonnet|Medium',
    ]);

    api.moveActiveModelOrder(
        api.getActiveModelKey('Claude 3.7 Sonnet', 'Medium'),
        api.getActiveModelKey('Claude 3.7 Sonnet', 'High'),
        true
    );
    assert.deepEqual(Array.from(api.getState().activeModels.map((x) => `${x.model}|${x.variant}`)), [
        'GPT-5|Xhigh',
        'Claude 3.7 Sonnet|Medium',
        'Claude 3.7 Sonnet|High',
    ]);

    assert.equal(api.togglePriorityModel('GPT-5'), true);
    assert.equal(api.togglePriorityModel('Claude 3.7 Sonnet'), true);
    api.movePriorityModelByIndex(1, 0);
    assert.deepEqual(Array.from(api.getState().priorityModels), ['Claude 3.7 Sonnet', 'GPT-5']);

    // Config export/import roundtrip & validation
    api.setActiveEnabled(false);
    const exported = api.exportUserConfigObject();
    assert.equal(exported.activeEnabled, false);
    assert.equal(exported.activeModels.length, 3);
    assert.throws(() => api.validateConfigForImport({ activeModels: 'bad' }), /Invalid config field: activeModels/);
    assert.throws(() => api.validateConfigForImport({ activeEnabled: 'yes' }), /Invalid config field: activeEnabled/);

    api.importUserConfigObject({ ...exported, activeEnabled: true });
    assert.equal(api.getState().activeEnabled, true);
    assert.equal(api.getState().activeModels.length, 3);
});

test('2.19.0: Important column highlight (analysisPrefs.importantFields) toggle, roundtrip & legacy hash compatibility', () => {
    const anchor = '        init();';
    const exportSnippet = `
        globalThis.__v219Api = {
            isFieldImportant,
            toggleFieldImportant,
            normalizeAnalysisPrefs,
            exportUserConfigObject,
            importUserConfigObject,
            computeConfigHash,
        };
    `;
    const vmMod = require('node:vm');
    const scriptPath = path.join(__dirname, '..', 'aa-leaderboard-helper.user.js');
    const instrumented = fs.readFileSync(scriptPath, 'utf8').replace(anchor, exportSnippet);
    const store = new Map();
    const sandbox = {
        console, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob,
        setTimeout, clearTimeout,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        location: { origin: 'https://artificialanalysis.ai', pathname: '/leaderboards/models', search: '', href: 'https://artificialanalysis.ai/leaderboards/models' },
        window: {},
    };
    sandbox.globalThis = sandbox;
    vmMod.runInNewContext(instrumented, sandbox, { filename: 'aa-leaderboard-helper.user.js' });
    const api = sandbox.__v219Api;

    // Legacy hash unchanged when no fields are highlighted
    const baseCfg = api.exportUserConfigObject();
    const legacyCfg = JSON.parse(JSON.stringify(baseCfg));
    delete legacyCfg.analysisPrefs.importantFields;
    assert.equal(api.computeConfigHash(baseCfg), api.computeConfigHash(legacyCfg));

    // Toggle important on/off without altering unknown/invalid fields
    assert.equal(api.isFieldImportant('custom:cai'), false);
    assert.equal(api.toggleFieldImportant('custom:cai'), true);
    assert.equal(api.isFieldImportant('custom:cai'), true);
    assert.equal(api.toggleFieldImportant('custom:aa-cai'), true);

    const exported = api.exportUserConfigObject();
    assert.deepEqual(JSON.parse(JSON.stringify(exported.analysisPrefs.importantFields)), {
        'custom:cai': true,
        'custom:aa-cai': true,
    });

    // Normalization ignores unknown field IDs and non-true values
    const norm = api.normalizeAnalysisPrefs({
        importantFields: { 'custom:cai': true, 'custom:aa-cai': false, 'nonexistent:field': true },
    });
    assert.deepEqual(JSON.parse(JSON.stringify(norm.importantFields)), { 'custom:cai': true });

    // Roundtrip via importUserConfigObject
    assert.equal(api.toggleFieldImportant('custom:cai'), false);
    assert.equal(api.isFieldImportant('custom:cai'), false);
    api.importUserConfigObject(exported);
    assert.equal(api.isFieldImportant('custom:cai'), true);
    assert.equal(api.isFieldImportant('custom:aa-cai'), true);
});

test('2.20.0: Variant/Effort creator scope (variants.onlyCreators) filters only selected creators, handles AND/OR, roundtrips & preserves legacy hash', () => {
    const anchor = '        init();';
    const exportSnippet = `
        globalThis.__v220Api = {
            evaluateRowFilter,
            normalizeFilterState,
            getActiveFilterSummaryLines,
            summarizePresetState,
            exportUserConfigObject,
            importUserConfigObject,
            computeConfigHash,
            setFilterState: (fs) => { filterState = normalizeFilterState(fs); },
            getFilterState: () => filterState,
        };
    `;
    const vmMod = require('node:vm');
    const scriptPath = path.join(__dirname, '..', 'aa-leaderboard-helper.user.js');
    const instrumented = fs.readFileSync(scriptPath, 'utf8').replace(anchor, exportSnippet);
    const store = new Map();
    const sandbox = {
        console, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob,
        setTimeout, clearTimeout,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        location: { origin: 'https://artificialanalysis.ai', pathname: '/leaderboards/models', search: '', href: 'https://artificialanalysis.ai/leaderboards/models' },
        window: {},
    };
    sandbox.globalThis = sandbox;
    vmMod.runInNewContext(instrumented, sandbox, { filename: 'aa-leaderboard-helper.user.js' });
    const api = sandbox.__v220Api;

    // Legacy hash compatibility when onlyCreators is empty
    const baseCfg = api.exportUserConfigObject();
    const legacyCfg = JSON.parse(JSON.stringify(baseCfg));
    delete legacyCfg.filterState.variants.onlyCreators;
    assert.equal(api.computeConfigHash(baseCfg), api.computeConfigHash(legacyCfg));

    // Scope Variant/Effort = [High, Xhigh] ONLY to Google, Anthropic, OpenAI
    const known = new Set(['gpt-5', 'claude 3.7 sonnet', 'gemini 2.5 pro', 'deepseek v3']);
    api.setFilterState({
        creators: { mode: 'all', selected: [], combinator: 'and' },
        variants: { mode: 'custom', selected: ['High', 'Xhigh'], combinator: 'and', matchMode: 'or', onlyCreators: ['Google', 'Anthropic', 'OpenAI'] },
    });

    // Scoped creators MUST match High/Xhigh
    assert.equal(api.evaluateRowFilter('OpenAI', ['High'], 'GPT-5', known, 'High'), true);
    assert.equal(api.evaluateRowFilter('OpenAI', ['Low'], 'GPT-5', known, 'Low'), false);
    assert.equal(api.evaluateRowFilter('Anthropic', ['Medium'], 'Claude 3.7 Sonnet', known, 'Medium'), false);
    assert.equal(api.evaluateRowFilter('google', ['Xhigh'], 'Gemini 2.5 Pro', known, 'Xhigh'), true);

    // Non-scoped creators (e.g. DeepSeek) are NOT restricted by Variant/Effort
    assert.equal(api.evaluateRowFilter('DeepSeek', ['Non-reasoning'], 'DeepSeek V3', known, 'Non-reasoning'), true);
    assert.equal(api.evaluateRowFilter('DeepSeek', ['Low'], 'DeepSeek V3', known, 'Low'), true);

    // OR combinator between Creators and Scoped Variants does NOT leak unrelated creators
    api.setFilterState({
        creators: { mode: 'custom', selected: ['DeepSeek'], combinator: 'or' },
        variants: { mode: 'custom', selected: ['High'], combinator: 'or', matchMode: 'or', onlyCreators: ['OpenAI'] },
    });
    assert.equal(api.evaluateRowFilter('DeepSeek', ['Low'], 'DeepSeek V3', known, 'Low'), true);
    assert.equal(api.evaluateRowFilter('OpenAI', ['High'], 'GPT-5', known, 'High'), true);
    assert.equal(api.evaluateRowFilter('OpenAI', ['Low'], 'GPT-5', known, 'Low'), false);
    assert.equal(api.evaluateRowFilter('Meta', ['Low'], 'Llama 4', known, 'Low'), false);

    // Summary & config roundtrip
    const summaryLines = api.getActiveFilterSummaryLines();
    assert.ok(summaryLines.some((l) => l.includes('only for: OpenAI')));
    const presetSummary = api.summarizePresetState(api.getFilterState());
    assert.ok(presetSummary.includes('(OpenAI)'));

    const exported = api.exportUserConfigObject();
    api.setFilterState({});
    api.importUserConfigObject(exported);
    assert.deepEqual(Array.from(api.getFilterState().variants.onlyCreators), ['OpenAI']);
});

test('2.21.0: Active Models multi-query search (comma OR / space AND) & batch add deduplication', () => {
    const anchor = '        init();';
    const exportSnippet = `
        globalThis.__v221Api = {
            matchActiveSearchQuery,
            addActiveModelsBatch,
            getActiveModels: () => activeModels,
            getActiveEnabled: () => activeEnabled,
        };
    `;
    const vmMod = require('node:vm');
    const scriptPath = path.join(__dirname, '..', 'aa-leaderboard-helper.user.js');
    const instrumented = fs.readFileSync(scriptPath, 'utf8').replace(anchor, exportSnippet);
    const store = new Map();
    const sandbox = {
        console, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob,
        setTimeout, clearTimeout,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        location: { origin: 'https://artificialanalysis.ai', pathname: '/leaderboards/models', search: '', href: 'https://artificialanalysis.ai/leaderboards/models' },
        window: {},
    };
    sandbox.globalThis = sandbox;
    vmMod.runInNewContext(instrumented, sandbox, { filename: 'aa-leaderboard-helper.user.js' });
    const api = sandbox.__v221Api;

    // Comma-separated OR groups with space-separated AND words
    const q = 'opus 5.6, opus 5.5, sonnet 5.6';
    assert.equal(api.matchActiveSearchQuery('Claude Opus 5.6', 'Anthropic', q), true);
    assert.equal(api.matchActiveSearchQuery('Claude Opus 5.5', 'Anthropic', q), true);
    assert.equal(api.matchActiveSearchQuery('Claude Sonnet 5.6', 'Anthropic', q), true);
    assert.equal(api.matchActiveSearchQuery('Claude Sonnet 5.5', 'Anthropic', q), false);
    assert.equal(api.matchActiveSearchQuery('GPT-5', 'OpenAI', q), false);
    assert.equal(api.matchActiveSearchQuery('GPT-5', 'OpenAI', 'openai, anthropic'), true);

    // Batch add with case-insensitive deduplication
    const res1 = api.addActiveModelsBatch([
        { model: 'Claude Opus 5.6', variant: 'High' },
        { model: 'Claude Opus 5.5', variant: 'High' },
        { model: 'Claude Sonnet 5.6', variant: 'Medium' },
        { model: 'Claude Sonnet 5.6', variant: 'High' },
        { model: 'claude opus 5.6', variant: 'high' },
    ]);
    assert.equal(res1.addedCount, 4);
    assert.equal(res1.totalCount, 4);
    assert.equal(api.getActiveEnabled(), true);

    // Re-adding duplicates adds 0
    const res2 = api.addActiveModelsBatch([
        { model: 'Claude Sonnet 5.6', variant: 'Medium' },
        { model: 'Claude Sonnet 5.6', variant: 'Xhigh' },
    ]);
    assert.equal(res2.addedCount, 1);
    assert.equal(res2.totalCount, 5);
});

test('2.21.1: Safety Refusal & Reward Hacking live RSC parsing + Active variant resolution', () => {
    const anchor = '        init();';
    const exportSnippet = `
        globalThis.__v2211Api = {
            extractSafetyRefusalRate,
            extractRewardHackingRate,
            findCachedRowForActiveEntry,
            findVariantSnapshotForModel,
            rowDataCache,
            variantSnapshotCache,
        };
    `;
    const vmMod = require('node:vm');
    const scriptPath = path.join(__dirname, '..', 'aa-leaderboard-helper.user.js');
    const instrumented = fs.readFileSync(scriptPath, 'utf8').replace(anchor, exportSnippet);
    const store = new Map();
    const sandbox = {
        console, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob,
        setTimeout, clearTimeout,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        location: { origin: 'https://artificialanalysis.ai', pathname: '/leaderboards/models', search: '', href: 'https://artificialanalysis.ai/leaderboards/models' },
        window: {},
    };
    sandbox.globalThis = sandbox;
    vmMod.runInNewContext(instrumented, sandbox, { filename: 'aa-leaderboard-helper.user.js' });
    const api = sandbox.__v2211Api;

    // Live /agents/coding-agents RSC shape: row.safety.rate and fcEval.rewardHacking.rate
    const liveRow = {
        safety: { attemptCount: 966, refusedAttemptCount: 9, rate: 0.008064516129032258, refusals: [] },
        evals: [
            { datasetIndexName: 'frontiercode-v2.0', safety: { rate: 0 }, rewardHacking: { attemptCount: 396, flaggedAttemptCount: 2, rate: 0.00505 } },
            { datasetIndexName: 'swe-atlas-qna', safety: { rate: 0.024193548387096774 }, rewardHacking: null },
        ],
    };
    const safetyPct = api.extractSafetyRefusalRate(liveRow);
    assert.ok(Math.abs(safetyPct - 0.8064516129032258) < 1e-6);
    const hackPct = api.extractRewardHackingRate(liveRow);
    assert.ok(Math.abs(hackPct - 0.505) < 1e-6);

    // Fallback to equal-weight evals[*].safety.rate when top-level row.safety is absent
    const evalsOnlyRow = {
        evals: [
            { datasetIndexName: 'frontiercode-v2.0', safety: { rate: 0 } },
            { datasetIndexName: 'swe-atlas-qna', safety: { rate: 0.06 } },
        ],
    };
    assert.ok(Math.abs(api.extractSafetyRefusalRate(evalsOnlyRow) - 3) < 1e-6);

    // Active variant resolution skips empty __default__ shell and fuzzy-matches effort category cleanly
    api.rowDataCache.set('Claude Opus 4.6|||__default__', { fc: null, tb: null, hasIntel: false, nativeCells: new Map() });
    api.rowDataCache.set('Claude Opus 4.6|||Adaptive Reasoning, High', { fc: 75, tb: 80, hasIntel: true, nativeCells: new Map([['intelligenceIndex', { text: '78', html: '78', num: 78 }]]) });
    api.rowDataCache.set('Claude Opus 4.6|||Adaptive Reasoning, Xhigh', { fc: 79, tb: 82, hasIntel: true, nativeCells: new Map([['intelligenceIndex', { text: '81', html: '81', num: 81 }]]) });

    const highHit = api.findCachedRowForActiveEntry('Claude Opus 4.6', 'High');
    assert.equal(highHit?.keyVariant, 'Adaptive Reasoning, High');
    const xhighHit = api.findCachedRowForActiveEntry('Claude Opus 4.6', 'Xhigh');
    assert.equal(xhighHit?.keyVariant, 'Adaptive Reasoning, Xhigh');
    const defHit = api.findCachedRowForActiveEntry('Claude Opus 4.6', '__default__');
    assert.equal(defHit?.keyVariant, 'Adaptive Reasoning, High');
});

test('2.21.2: Drawer render-key deduplication avoids redundant re-renders and detects real state changes', () => {
    const anchor = '        init();';
    const exportSnippet = `
        globalThis.__v2212Api = {
            getActivePanelRenderKey,
            setActivePanel: (p) => { activePanel = p; },
            toggleFieldImportant,
            moveZakkiFieldOrder,
        };
    `;
    const vmMod = require('node:vm');
    const scriptPath = path.join(__dirname, '..', 'aa-leaderboard-helper.user.js');
    const instrumented = fs.readFileSync(scriptPath, 'utf8').replace(anchor, exportSnippet);
    const store = new Map();
    const sandbox = {
        console, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob,
        setTimeout, clearTimeout,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        location: { origin: 'https://artificialanalysis.ai', pathname: '/leaderboards/models', search: '', href: 'https://artificialanalysis.ai/leaderboards/models' },
        window: {},
    };
    sandbox.globalThis = sandbox;
    vmMod.runInNewContext(instrumented, sandbox, { filename: 'aa-leaderboard-helper.user.js' });
    const api = sandbox.__v2212Api;

    api.setActivePanel('fields');
    const k1 = api.getActivePanelRenderKey();
    const k2 = api.getActivePanelRenderKey();
    assert.equal(k1, k2);

    api.toggleFieldImportant('custom:cai');
    const k3 = api.getActivePanelRenderKey();
    assert.notEqual(k3, k1);
});

test('2.22.0: native sort helpers, heatmap scale and table color roles', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const instrumented = source.replace('        init();', `
        globalThis.__v2220Api = {
            getActiveLiveNativeSort, updateAllNativeSortButtons, createHeatScale, refreshActivePanelIfStale,
            setNativeSort: (idx, dir) => { nativeSortOrigColIdx = idx; nativeSortDir = dir; },
            markPanelStaleWhileScrolling: () => { activePanel = 'priority'; lastRenderedPanelKey = 'old'; lastPanelScrollAt = Date.now(); },
            hasPendingPanelRefresh: () => panelRefreshTimer !== null,
        };
    `);
    const store = new Map();
    const timers = [];
    const sandbox = {
        console, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob,
        setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: () => {},
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        location: { origin: 'https://artificialanalysis.ai', pathname: '/leaderboards/models', search: '', href: 'https://artificialanalysis.ai/leaderboards/models' },
        window: {},
        document: { createElement: () => ({ content: { firstElementChild: null }, set innerHTML(html) { this.content.firstElementChild = html; } }) },
    };
    sandbox.globalThis = sandbox;
    require('node:vm').runInNewContext(instrumented, sandbox, { filename: 'aa-leaderboard-helper.user.js' });
    const api = sandbox.__v2220Api;

    // Both helpers crashed with a ReferenceError (use before declaration) since 2.19.0.
    const makeTh = (label, svgClass, idx) => {
        const svg = { getAttribute: () => svgClass, replaced: null, replaceWith(next) { this.replaced = next; } };
        const btn = { querySelectorAll: () => [svg] };
        return { svg, textContent: label, getAttribute: () => String(idx), querySelector: (sel) => (sel === 'button' ? btn : null) };
    };
    const ths = [
        makeTh('Model', 'lucide lucide-arrow-up-down opacity-50', 0),
        makeTh('Some metric', 'lucide lucide-arrow-down opacity-100', 1),
    ];
    const metricRow = { querySelectorAll: () => ths };
    const table = { querySelector: (sel) => (sel === 'thead' ? { querySelectorAll: () => [{}, metricRow] } : null) };
    const live = api.getActiveLiveNativeSort(table);
    assert.equal(live.domIdx, 1);
    assert.equal(live.dir, 'desc');
    api.setNativeSort(1, 'asc');
    api.updateAllNativeSortButtons(table);
    assert.match(ths[0].svg.replaced, /lucide-arrow-up-down/);
    assert.match(ths[1].svg.replaced, /lucide-arrow-up /);

    // Heatmap scale: 0..1 where 1 is best; one outlier must not flatten the other values.
    assert.equal(api.createHeatScale([5]), null);
    assert.equal(api.createHeatScale([5, 5, 5]), null);
    const up = api.createHeatScale([0, 50, 100]);
    assert.deepEqual([up(0), up(50), up(100)], [0, 0.5, 1]);
    const down = api.createHeatScale([0, 50, 100], true);
    assert.deepEqual([down(0), down(100)], [1, 0]);
    const skewed = api.createHeatScale([...Array.from({ length: 40 }, (_, i) => i), 100000]);
    assert.ok(skewed(30) - skewed(10) > 0.4);
    assert.equal(skewed(100000), 1);

    // A refresh skipped while the user scrolls must be retried, otherwise the drawer stays stale.
    api.markPanelStaleWhileScrolling();
    api.refreshActivePanelIfStale();
    assert.equal(api.hasPendingPanelRefresh(), true);
    assert.equal(timers.at(-1).fn, api.refreshActivePanelIfStale);

    // Body-cell fills with !important would hide the inline heatmap color.
    const bodyFills = source.match(/table\[data-aa-helper-target\] tbody tr[^\r\n]*(?:zk-col-important|ATTRS\.activeRow\}="1"\] td) \{[^}]*\}/g) || [];
    assert.ok(bodyFills.length >= 3);
    for (const rule of bodyFills) assert.doesNotMatch(rule, /background[^;]*!important/);
});

function loadHelperApi(names, extra = '') {
    const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8');
    const store = new Map();
    const sandbox = {
        console: { ...console, error() {}, warn() {} }, URL, URLSearchParams, TextEncoder, TextDecoder, btoa, atob,
        setTimeout: () => 0, clearTimeout() {},
        localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
        location: { origin: 'https://artificialanalysis.ai', pathname: '/leaderboards/models', search: '', href: 'https://artificialanalysis.ai/leaderboards/models' },
        window: {},
    };
    sandbox.globalThis = sandbox;
    require('node:vm').runInNewContext(source.replace('        init();', `globalThis.__api = { ${names.join(', ')}, ${extra} };`), sandbox);
    return sandbox.__api;
}

test('2.23.0: heatmap toggle is persisted and neutral fields are skipped', () => {
    const api = loadHelperApi(['HEATMAP_NEUTRAL_FIELDS', 'setHeatmapEnabled'], 'heat: () => analysisPrefs.heatmap');
    api.setHeatmapEnabled(true);
    assert.equal(api.heat(), true);
    api.setHeatmapEnabled(false);
    assert.equal(api.heat(), false);
    assert.equal(api.HEATMAP_NEUTRAL_FIELDS.has('custom:total-parameters'), true);
    assert.equal(api.HEATMAP_NEUTRAL_FIELDS.has('custom:cai'), false);
});

test('2.24.0: a removed Active or Priority model can be restored at its old position', () => {
    const api = loadHelperApi(['removeActiveModel', 'removePriorityModel'], `
        set: (a, p) => { activeModels = a; priorityModels = p; },
        get: () => JSON.stringify([activeModels.map((it) => it.model), priorityModels]),
        captureUndo: () => { const out = []; showToast = (msg, type, ms, action) => out.push(action); return out; }`);
    const undo = api.captureUndo();
    api.set([{ model: 'A', variant: 'High' }, { model: 'B', variant: 'Max' }, { model: 'C', variant: 'Low' }], ['X', 'Y', 'Z']);
    assert.equal(api.removeActiveModel('b', 'max'), true);
    assert.equal(api.removePriorityModel('y'), true);
    assert.equal(api.removePriorityModel('missing'), false);
    assert.equal(api.get(), '[["A","C"],["X","Z"]]');
    undo.forEach((action) => action.onClick());
    undo.forEach((action) => action.onClick());
    assert.equal(api.get(), '[["A","B","C"],["X","Y","Z"]]');
});

test('2.25.0: sticky Active rows stop at half of the table and heat colors are opaque', () => {
    const api = loadHelperApi(['computeStickyTops', 'heatColor']);
    assert.deepEqual([...api.computeStickyTops(80, [60, 60, 60], 600)], [79, 138, 197]);
    assert.deepEqual([...api.computeStickyTops(80, [60, 60, 60, 60, 20], 520)], [79, 138, 197, null, null]);
    assert.deepEqual([...api.computeStickyTops(80, [0, 60], 600)], [null, null]);
    assert.match(api.heatColor(0), /^rgb\(/);
    assert.notEqual(api.heatColor(0), api.heatColor(1));
});

test('2.25.1: sticky Active rows default OFF, preserve legacy config hash, and disabled primary sort column drops out', () => {
    const api = loadHelperApi(
        ['setStickyActiveRows', 'computeConfigHash', 'exportUserConfigObject', 'getCustomSortFields'],
        `
        sticky: () => analysisPrefs.stickyActiveRows,
        setSortState: (col, dir, extras, enabledIds) => {
            customSortCol = col;
            customSortDir = dir;
            customSortExtras = extras;
            zakkiFieldsConfig = normalizeZakkiFieldsConfig({ order: enabledIds, enabled: enabledIds });
        }`
    );
    // Sticky Active rows must default to OFF so rows scroll normally unless opted in.
    assert.equal(api.sticky(), false);
    const legacyCfg = api.exportUserConfigObject();
    const withoutFlag = JSON.parse(JSON.stringify(legacyCfg));
    delete withoutFlag.analysisPrefs.stickyActiveRows;
    assert.equal(api.computeConfigHash(legacyCfg), api.computeConfigHash(withoutFlag));

    api.setStickyActiveRows(true);
    assert.equal(api.sticky(), true);
    assert.notEqual(api.computeConfigHash(api.exportUserConfigObject()), api.computeConfigHash(withoutFlag));
    api.setStickyActiveRows(false);
    assert.equal(api.sticky(), false);

    // Disabling the primary sorted Zakki column must drop it from active sorts (promoting enabled extras).
    api.setSortState('custom:cai', 'desc', [{ id: 'custom:release-date', dir: 'asc' }], ['custom:release-date']);
    assert.deepEqual(JSON.parse(JSON.stringify(api.getCustomSortFields())), [{ id: 'custom:release-date', dir: 'asc' }]);
    api.setSortState('custom:cai', 'desc', [], ['custom:release-date']);
    assert.deepEqual(JSON.parse(JSON.stringify(api.getCustomSortFields())), []);
});

test('2.26.0: Intelligence.ai and Arena.ai external fields, matching, host guard, and resolution', async () => {
    const api = loadHelperApi(
        [
            'getFieldMeta',
            'normalizeExternalText',
            'matchExternalModelRecord',
            'buildIntelApiUrl',
            'parseIntelModelRegistryFromHtml',
            'isLowerBetterField',
            'gmFetchText',
            'resolveFieldCell',
            'serializeExternalScoresForSnapshot',
        ],
        `
        seedIntel: (fid, rows) => { intelBoardStore.set(fid, { fetchedAt: Date.now(), lastUpdateTime: '', totalVotes: 100, rows }); },
        seedArena: (fid, rows) => { arenaBoardStore.set(fid, { syncedAt: Date.now(), boardSlug: 'code/webdev/frontend', subSlug: 'overall', rows }); },
        enableFields: (ids) => { showZakki = true; zakkiFieldsConfig = normalizeZakkiFieldsConfig({ order: ids, enabled: ids }); }`
    );

    // Catalog lookup & dynamic Arena field registration
    const hii = api.getFieldMeta('intel:hii');
    assert.equal(hii.kind, 'intel');
    assert.equal(api.buildIntelApiUrl(hii), 'https://intelligence.ai/api/leaderboard?arenaType=models&category=human-intelligence-index');
    const dynArena = api.getFieldMeta('arena:custom-board:coding');
    assert.equal(dynArena.kind, 'arena');
    assert.equal(dynArena.dynamic, true);
    assert.equal(api.isLowerBetterField('intel:website'), false);
    assert.equal(api.isLowerBetterField('arena:code/webdev/frontend:overall'), false);

    // Model registry HTML parsing
    const parsedCount = api.parseIntelModelRegistryFromHtml('{"id":"claude-opus-4-6-high","displayName":"Claude Opus 4.6 (High)"}');
    assert.equal(parsedCount, 1);

    // External model matching: exact, effort conflict rejection, reasoning vs non-reasoning rejection, date stripping
    const board = {
        fetchedAt: 1,
        rows: [
            { id: 'claude-opus-4-6-high', name: 'Claude Opus 4.6 (High)', score: 1420, rank: 1 },
            { id: 'gpt-5-2-20251214', name: 'GPT-5.2 20251214', score: 1380, rank: 2 },
            { id: 'deepseek-r1-thinking', name: 'DeepSeek R1 Thinking', score: 1310, rank: 3 },
        ],
    };
    assert.equal(api.matchExternalModelRecord('intel', 'intel:website', board, 'Claude Opus 4.6', 'High')?.row.score, 1420);
    assert.equal(api.matchExternalModelRecord('intel', 'intel:website', board, 'Claude Opus 4.6', 'Low'), null);
    assert.equal(api.matchExternalModelRecord('intel', 'intel:website', board, 'GPT-5.2', '__default__')?.row.score, 1380);
    assert.equal(api.matchExternalModelRecord('intel', 'intel:website', board, 'DeepSeek R1', 'Non-reasoning'), null);

    // Host allowlist guard in gmFetchText
    await assert.rejects(() => api.gmFetchText('https://example.com/api/leaderboard'), /Disallowed external host/);
    await assert.rejects(() => api.gmFetchText('http://intelligence.ai/api/leaderboard'), /Disallowed external host/);

    // Cell resolution & snapshot serialization
    api.seedIntel('intel:website', board.rows);
    api.seedArena('arena:code/webdev/frontend:overall', [{ id: 'gpt-5-2', name: 'GPT-5.2', score: 1455, rank: 1, ci: '±8', votes: 1200 }]);
    assert.equal(api.resolveFieldCell(api.getFieldMeta('intel:website'), 'Claude Opus 4.6', 'High').text, '1420');
    assert.equal(api.resolveFieldCell(api.getFieldMeta('arena:code/webdev/frontend:overall'), 'GPT-5.2', '__default__').text, '1455');

    api.enableFields(['intel:website']);
    const snap = api.serializeExternalScoresForSnapshot();
    assert.ok(snap.intelBoards['intel:website']);
    assert.equal(snap.arenaBoards['arena:code/webdev/frontend:overall'], undefined);
});
