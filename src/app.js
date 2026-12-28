import snapshot from './snapshot.js';
import {
  SOURCES, TIMELINE, PEOPLE, PROJECTS, ODDITIES, EXAMPLES, TAGS, DIVISIONS, PMC_YEARS, APIS, CADENCES, SOURCE_TITLES, SOURCE_GROUPS,
} from './facts.js';
import {
  exact, compact, pct, identify, searchUrl, matches, filterTimeline, sortRows, labelize, liveOddities,
  LENSES, readLens, inLens, lensSearch, REFSEQ_PREFIXES, wordy, yearOf, longDate, dataDates, ordinal, dbHome, doublingMonths, medianBand,
} from './lib.js';
import { TYPE_SERIES, ACCESS, EXTREMES } from './queries.js';
import { US_TILES } from './tiles.js';
import { findings, classicCounts } from './findings.js';
import {
  columns, dotplot, stackedArea, miniArea, waffle, treemap, lines, timeline, tip, tipLines, tileMap, dumbbell,
} from './charts.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const h = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid !== null && kid !== undefined && kid !== false) node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
};

const ext = (href, text, props = {}) => h('a', { href, target: '_blank', rel: 'noopener', ...props }, text);
const cite = (key) => ext(SOURCES[key], 'Source', { class: 'src', title: SOURCES[key] });
const citeRow = (key) => ext(SOURCES[key], 'Source', { class: 'src rowlink', title: SOURCES[key] });
const rowLink = (href, text) => ext(href, text, { class: 'rowlink' });
const fill = (sel, ...nodes) => $(sel).replaceChildren(...nodes.filter(Boolean));
const usd = (n) => `$${compact(n)}`;
const CAT = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];

const F = findings(snapshot);
const NOW = new Date(snapshot.generated).getUTCFullYear();
const db = (name) => snapshot.entrez.find((d) => d.db === name);
const ct = snapshot.clinicaltrials;
const fund = snapshot.funding;
const SPONSOR_CLASS = {
  INDUSTRY: 'Industry', NIH: 'NIH', FED: 'Other U.S. federal', OTHER_GOV: 'Other government', NETWORK: 'Network', INDIV: 'Individual', OTHER: 'Other', UNKNOWN: 'Unknown', AMBIG: 'Ambiguous',
};
const ctLabel = (piece, value) => {
  const legacy = ct.labels?.[piece]?.[value];
  if (legacy && legacy !== value) return legacy;
  return /SponsorClass|CollaboratorClass/.test(piece) ? SPONSOR_CLASS[value] ?? labelize(value) : legacy ?? labelize(value);
};

const state = {
  query: '', tags: new Set(), lens: 'all', entrezSort: 'count', facet: null, ctField: 'OverallStatus', fundTab: 'activity', geo: 'nih',
};

const renderHead = () => {
  $('#stamp').textContent = dataDates(snapshot);
  for (const node of $$('[data-finding]')) node.textContent = `${F[node.dataset.finding]}.`;
  $('[data-finding-caption="design"]').textContent = `${F.design}, among studies that state masking. Each square is 1%.`;
};

const renderLede = () => {
  const totals = { trials: exact(ct.total), awards: `${usd(fund.detail.dollars)} in FY${fund.detailFy}` };
  for (const node of $$('[data-stat]')) node.textContent = totals[node.dataset.stat] ?? exact(db(node.dataset.stat).count);
};

const ENTREZ_SORT = { count: ['count', 'desc'], name: ['name', 'asc'], updated: ['updated', 'desc'] };
let entrezPlot;

const renderEntrez = () => {
  const total = snapshot.entrez.reduce((n, d) => n + (d.count ?? 0), 0);
  const stale = snapshot.entrez.reduce((a, d) => (d.updated < a.updated ? d : a));
  $('#entrez-dek').textContent = `The ${snapshot.entrez.length} databases of the E-utilities hold ${wordy(total)} records in all. ${stale.name} has the oldest update, on ${longDate(stale.updated)}.`;
  const rows = sortRows(snapshot.entrez, ...ENTREZ_SORT[state.entrezSort]).map((d) => ({ key: d.db, label: d.name, value: d.count, hi: d.db === 'pubmed', d }));
  entrezPlot = dotplot({
    mount: $('#entrez-chart'),
    rows,
    attr: 'db',
    rowH: 22,
    aria: 'Records per Entrez database, log scale',
    href: (r) => dbHome(r.key),
    linkText: (r) => (dbHome(r.key).includes('einfo') ? `${r.label} in E-utilities (no web page)` : `Open ${r.label}`),
    describe: (r) => tipLines(exact(r.value), r.label, r.d.description, `Updated ${r.d.updated} · ${r.d.fields} search fields · ${r.d.links} link types`),
  });
  fill('#entrez-table',
    h('thead', {}, h('tr', {}, ['Database', 'Code', 'Contents', 'Records', 'Updated', 'Search fields', 'Link types'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, snapshot.entrez.map((d) => h('tr', { class: 'row', 'data-search': `${d.name} ${d.db} ${d.description}` },
      h('td', {}, rowLink(dbHome(d.db), d.name)), h('td', {}, h('code', {}, d.db)), h('td', {}, d.description || '—'),
      h('td', { class: 'n' }, exact(d.count)), h('td', { class: 'n' }, d.updated), h('td', { class: 'n' }, d.fields), h('td', { class: 'n' }, d.links)))));
};

const sortEntrez = (key) => {
  state.entrezSort = key;
  $$('#entrez-sort button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === key)));
  entrezPlot.order(sortRows(snapshot.entrez, ...ENTREZ_SORT[key]).map((d) => d.db));
};

const renderPubmed = () => {
  const years = snapshot.pubmed.years.map((y) => ({ ...y, partial: y.year === NOW }));
  const done = years.filter((y) => !y.partial);
  const peak = done.reduce((a, b) => (b.count > a.count ? b : a));
  const jumps = done.slice(1).map((y, i) => ({ year: y.year, delta: y.count - done[i].count }));
  const jump = jumps.reduce((a, b) => (b.delta > a.delta ? b : a));
  $('#pubmed-dek').textContent = `PubMed holds ${exact(db('pubmed').count)} records in all, and ${exact(years.at(-1).count)} of them are from ${NOW} so far. The largest increase was in ${jump.year}, with ${exact(jump.delta)} records more than the year before.`;
  const notes = [{ key: peak.year, text: `${peak.year}: ${wordy(peak.count)}` }];
  if (jump.year !== peak.year) notes.push({ key: jump.year, text: `${jump.year}: +${compact(jump.delta)}` });
  columns({
    mount: $('#pubmed-chart'),
    rows: years,
    key: (r) => r.year,
    value: (r) => r.count,
    highlight: (r) => r.year === peak.year,
    annotations: notes,
    aria: 'PubMed citations by publication year',
    describe: (r, prev) => tipLines(exact(r.count), `${r.year}${r.partial ? ' so far' : ''}`, prev ? `${r.count >= prev.count ? '+' : ''}${exact(r.count - prev.count)} on ${prev.year}` : null,
      { href: searchUrl('pubmed', `${r.year}[dp]`), text: 'Open in PubMed' }),
  });
  columns({
    mount: $('#eras-chart'),
    rows: snapshot.pubmed.eras,
    key: (r) => r.from,
    attr: 'era',
    label: (r) => (r.from === 1781 ? '1781–99' : r.from === 1940 ? '1940–44' : `${r.from}s`),
    value: (r) => r.count,
    height: 150,
    aria: 'PubMed citations before 1945 by decade',
    describe: (r) => tipLines(exact(r.count), `${r.from}–${r.to}`),
  });
};

const renderTypes = () => {
  const years = snapshot.types[0].years.map((y) => y.year);
  const valuesOf = (id) => snapshot.types.find((t) => t.id === id).years.map((y) => y.count);
  stackedArea({
    mount: $('#types-chart'),
    years,
    series: TYPE_SERIES.stacked.map((t, i) => ({ key: t.id, label: t.label, color: CAT[i], values: valuesOf(t.id) })),
    aria: 'Publication types per year, stacked',
  });
  fill('#types-multiples', ...TYPE_SERIES.multiples.map((t) => {
    const values = valuesOf(t.id);
    const first = years[values.findIndex((v) => v > 0)];
    const total = values.reduce((a, b) => a + b, 0);
    return h('div', { class: 'panel', 'data-search': t.label },
      h('h4', {}, ext(searchUrl('pubmed', t.term), t.label)),
      h('p', {}, `${exact(total)} since ${first}, ${exact(values.at(-1))} in ${years.at(-1)}`),
      miniArea({
        years,
        values,
        color: /retract/.test(t.id) ? 'var(--accent)' : 'var(--ink)',
        describe: (yr, v) => tipLines(exact(v), `${t.label}, ${yr}`),
      }));
  }));
};

const FACET_LABELS = {
  types: 'Publication type', languages: 'Language', organisms: 'Organism', subsets: 'Subsets', mesh: 'MeSH records', molecular: 'Genes and taxa', clinvar: 'ClinVar',
};

const facetGroups = () => snapshot.groups.filter((g) => !g.panel);

const groupPlot = (mount, group, labelShare = 0.34, scale = 'log') => {
  const total = db(group.items[0].db)?.count;
  const same = group.items.every((i) => i.db === group.items[0].db);
  return dotplot({
    mount,
    rows: sortRows(group.items, 'count', 'desc').map((i) => ({ key: i.id, label: i.label, value: i.count, term: i.term, db: i.db })),
    labelShare,
    scale,
    href: (r) => searchUrl(r.db, r.term),
    linkText: () => 'Run this query',
    aria: group.title,
    describe: (r) => tipLines(exact(r.value), r.label, same && total ? `${pct(r.value / total)} of ${db(r.db).name}` : null, r.term),
  });
};

const renderFacet = (id) => {
  state.facet = id;
  $$('#facet-tabs [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.group === id)));
  groupPlot($('#facet-panel'), snapshot.groups.find((g) => g.id === id));
};

const renderFacets = () => {
  fill('#facet-tabs', ...facetGroups().map((g) => h('button', {
    type: 'button', role: 'tab', 'data-group': g.id, 'aria-controls': 'facet-panel', 'aria-selected': 'false', onclick: () => renderFacet(g.id),
  }, FACET_LABELS[g.id] ?? g.title)));
  renderFacet(state.facet ?? facetGroups()[0].id);
};

const renderMethods = () => {
  const from = snapshot.methods[0].years[0].year;
  const to = snapshot.methods[0].years.at(-1).year;
  $('#methods-dek').textContent = `The counts are PubMed records with the MeSH heading or publication type of each method, ${from}–${to}. A line that starts late marks the first year of its heading.`;
  fill('#methods-list', ...sortRows(snapshot.methods, 'total', 'desc').map((m) => {
    const first = m.years.find((y) => y.count > 0)?.year;
    const peak = m.years.reduce((a, b) => (b.count > a.count ? b : a));
    return h('li', { 'data-search': `${m.label} ${m.term}` },
      h('h4', {}, ext(searchUrl('pubmed', m.term), m.label)),
      h('p', {}, `${exact(m.total)} records, ${first === from ? `before ${from + 1}` : `from ${first}`}, most in ${peak.year}`),
      miniArea({ years: m.years.map((y) => y.year), values: m.years.map((y) => y.count), describe: (yr, v) => tipLines(exact(v), `${m.label}, ${yr}`) }),
      h('code', {}, m.term));
  }));
};

const renderPapers = () => {
  dotplot({
    mount: $('#papers-chart'),
    rows: sortRows(snapshot.papers, 'citedBy', 'desc').map((p) => ({ key: p.pmid, label: `${p.topic} (${p.date.slice(0, 4)})`, value: p.citedBy, hi: p.topic === 'BLAST', p })),
    attr: 'pmid',
    href: (r) => `https://pubmed.ncbi.nlm.nih.gov/${r.key}/`,
    linkText: () => 'Open in PubMed',
    aria: 'Citing records per landmark paper',
    describe: (r) => tipLines(exact(r.value), r.p.title, `${r.p.journal} · ${r.p.date}`, `${r.p.authors.join(', ')}${r.p.authorCount > 3 ? ` +${r.p.authorCount - 3}` : ''}`),
  });
  columns({
    mount: $('#pmc-chart'),
    rows: PMC_YEARS,
    key: (r) => r.fy,
    attr: 'fy',
    label: (r) => `FY${String(r.fy).slice(2)}`,
    value: (r) => r.articles,
    height: 170,
    aria: 'PMC articles available by fiscal year',
    describe: (r) => tipLines(exact(r.articles), `FY${r.fy} articles`, `${compact(r.sessions)} sessions per weekday`),
  });
};

const CT_TABS = [
  ['OverallStatus', 'Status'], ['Phase', 'Phase'], ['StudyType', 'Study type'], ['InterventionType', 'Intervention'],
  ['LeadSponsorClass', 'Sponsor'], ['Sex', 'Sex'], ['LocationCountry', 'Countries'], ['Condition', 'Conditions'],
  ['DesignAllocation', 'Allocation'], ['DesignPrimaryPurpose', 'Purpose'], ['DesignInterventionModel', 'Model'],
];

const renderCtTab = (key) => {
  state.ctField = key;
  $$('#ct-tabs [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.field === key)));
  const free = key === 'LocationCountry' || key === 'Condition';
  const field = ct.fields[key];
  dotplot({
    mount: $('#ct-panel'),
    rows: field.top.map((v) => ({ key: v.value, label: free ? v.value : ctLabel(key, v.value), value: v.count })),
    scale: 'linear',
    href: free ? (r) => `https://clinicaltrials.gov/search?${key === 'Condition' ? 'cond' : 'country'}=${encodeURIComponent(r.key)}` : null,
    linkText: () => 'Search ClinicalTrials.gov',
    aria: `Studies by ${key}`,
    describe: (r) => tipLines(exact(r.value), r.label, `${pct(r.value / ct.total)} of all studies`, `${exact(field.unique)} distinct values`),
  });
};

const studyRow = (r, note) => h('li', { class: 'row' }, rowLink(`https://clinicaltrials.gov/study/${r.id}`, r.id), ` ${r.title} `, h('small', {}, note));

const renderTrials = () => {
  $('#ct-dek').textContent = `That is ${exact(ct.completedInterventionalWithResults)} of ${exact(ct.completedInterventional)} completed interventional studies. The registry had ${exact(ct.total)} studies on ${longDate(ct.dataTimestamp.slice(0, 10))}.`;
  waffle({
    mount: $('#results-waffle'),
    parts: [
      { label: 'Results posted', value: ct.completedInterventionalWithResults },
      { label: 'No results posted', value: ct.completedInterventional - ct.completedInterventionalWithResults },
    ],
    aria: F.trials,
  });
  waffle({
    mount: $('#masking-waffle'),
    parts: ['NONE', 'SINGLE', 'DOUBLE', 'TRIPLE', 'QUADRUPLE'].map((v) => ({ label: ctLabel('DesignMasking', v), value: ct.fields.DesignMasking.top.find((t) => t.value === v)?.count ?? 0 })),
    aria: F.design,
  });
  const timing = ct.timing.map((t) => ({ ...t, partial: t.year === NOW }));
  const firstResults = timing.find((t) => t.results > 0);
  columns({
    mount: $('#design-chart'),
    rows: timing,
    key: (r) => r.year,
    value: (r) => r.registered,
    overlay: (r) => r.results,
    annotations: firstResults ? [{ key: firstResults.year, text: `Results first posted: ${firstResults.year}` }] : [],
    aria: 'Studies and results first posted per year',
    describe: (r) => tipLines(exact(r.registered), `studies first posted in ${r.year}${r.partial ? ' so far' : ''}`, `${exact(r.results)} first posted results`),
  });
  const bandLabel = (b) => {
    if (b.to === 'MAX') return `${compact(b.from - 1)}+`;
    if (b.from === b.to) return String(b.from);
    return `${compact(b.from)}–${compact(b.to)}`;
  };
  columns({
    mount: $('#enrollment-chart'),
    rows: ct.enrollmentBands,
    key: (r) => r.from,
    attr: 'band',
    label: bandLabel,
    value: (r) => r.count,
    height: 170,
    aria: 'Studies by stated enrollment',
    describe: (r) => tipLines(exact(r.count), `studies enrolling ${bandLabel(r)}`),
  });
  const enr = ct.fields.EnrollmentCount;
  const mid = medianBand(ct.enrollmentBands);
  $('#enrollment-caption').textContent = `Studies by stated enrollment. The median study plans ${mid.from} to ${mid.to} participants. The mean is ${exact(Math.round(enr.mean))}, raised by the largest registries. The largest states ${exact(enr.max)} participants (${ct.biggestEnrollment.id}).`;
  fill('#ct-tabs', ...CT_TABS.map(([key, label]) => h('button', {
    type: 'button', role: 'tab', 'data-field': key, 'aria-controls': 'ct-panel', 'aria-selected': 'false', onclick: () => renderCtTab(key),
  }, label)));
  renderCtTab(state.ctField);
  fill('#ct-largest',
    studyRow(ct.first, `lowest NCT number, posted ${longDate(ct.first.posted)}`),
    studyRow(ct.biggestEnrollment, `largest enrollment, ${exact(ct.biggestEnrollment.count)} participants`),
    ...ct.largest.slice(0, 3).map((r, i) => studyRow(r, `${i ? `${ordinal(i + 1)} largest` : 'largest'} record, ${(r.bytes / 1e6).toFixed(2)} MB`)));
};

const FUND_TABS = [['activity', 'Activity code'], ['category', 'Spending category'], ['orgs', 'Recipients']];

const renderFundTab = (key) => {
  state.fundTab = key;
  $$('#funding-tabs [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === key)));
  const d = fund.detail;
  const byAwards = key === 'category';
  const list = key === 'activity' ? d.byActivity : key === 'category' ? sortRows(d.byCategory, 'projects', 'desc') : d.byOrg;
  dotplot({
    mount: $('#funding-panel'),
    rows: list.map((g) => ({ key: g.key, label: g.key, value: byAwards ? g.projects : g.dollars, g })),
    scale: byAwards ? 'linear' : 'log',
    format: byAwards ? exact : usd,
    labelShare: 0.42,
    aria: `NLM awards by ${key}`,
    describe: (r) => tipLines(byAwards ? `${exact(r.g.projects)} awards` : `$${exact(r.g.dollars)}`, r.label, byAwards ? usd(r.g.dollars) : `${exact(r.g.projects)} awards`),
  });
  $('#funding-caption').textContent = byAwards
    ? `NLM awards by NIH spending category, FY${fund.detailFy}. One award can carry more than one category.`
    : `NLM award dollars by ${key === 'activity' ? 'activity code' : 'recipient organization'}, FY${fund.detailFy}, log scale.`;
};

const renderFunding = () => {
  const d = fund.detail;
  const total = fund.ics.reduce((n, i) => n + i.dollars, 0);
  $('#funding-dek').textContent = `NLM administered ${exact(d.projects)} awards worth $${exact(d.dollars)} in FY${fund.detailFy}, and ${exact(d.newProjects)} of them were new. The median project lasts ${d.medianYears} years. ${F.ics}.`;
  treemap({
    mount: $('#ic-treemap'),
    items: fund.ics.map((i) => ({ key: i.ic, label: i.ic, value: i.dollars, sub: usd(i.dollars), hi: i.ic === 'NLM', i })),
    aria: 'NIH award dollars by institute',
    describe: (r) => tipLines(`$${exact(r.value)}`, r.label, `${exact(r.i.projects)} awards`, `${pct(r.value / total)} of ${usd(total)}`),
  });
  $('#ic-caption').textContent = `Award dollars by NIH institute or center, FY${fund.detailFy}, ${usd(total)} in all. NLM is in red. Source: NIH RePORTER API.`;
  columns({
    mount: $('#funding-chart'),
    rows: fund.years,
    key: (r) => r.fy,
    attr: 'fy',
    value: (r) => r.dollars,
    highlight: (r) => r.fy === fund.detailFy,
    yFormat: usd,
    annotations: [{ key: 2008, text: 'FY2008: first record for intramural services' }],
    aria: 'NLM award dollars per fiscal year',
    describe: (r) => tipLines(`$${exact(r.dollars)}`, `FY${r.fy}${r.partial ? ', incomplete' : ''}`, `${exact(r.projects)} awards`),
  });
  const mech = (name) => d.byMechanism.find((m) => m.key === name)?.dollars ?? 0;
  const intramural = mech('Intramural Research');
  const grants = mech('Non-SBIR/STTR');
  waffle({
    mount: $('#intramural-waffle'),
    parts: [
      { label: 'Intramural', value: intramural },
      { label: 'Research grants', value: grants },
      { label: 'Other', value: d.dollars - intramural - grants },
    ],
    format: (v) => `$${exact(v)}`,
    aria: F.funding,
  });
  fill('#funding-tabs', ...FUND_TABS.map(([key, label]) => h('button', {
    type: 'button', role: 'tab', 'data-tab': key, 'aria-controls': 'funding-panel', 'aria-selected': 'false', onclick: () => renderFundTab(key),
  }, label)));
  renderFundTab(state.fundTab);
  fill('#funding-largest', ...d.largest.map((a) => h('li', { class: 'row' },
    rowLink(`https://reporter.nih.gov/project-details/${a.appl}`, a.number), ` ${a.title} `,
    h('small', {}, [a.org, a.activity, `$${exact(a.dollars)}`].filter(Boolean).join(', ')))));
};

const renderSeq = () => {
  const gb = snapshot.genbank;
  const first = gb.firstRelease;
  $('#gb-dek').textContent = `GenBank release ${gb.release} (${longDate(gb.date)}) has ${exact(gb.traditional.sequences)} traditional records with ${wordy(gb.traditional.bases)} bases. The WGS, TSA and TLS sets have ${wordy(gb.sets.bases)} bases more. Traditional bases have doubled about every ${Math.round(doublingMonths(Date.parse(first.date), first.bases, Date.parse(gb.date), gb.traditional.bases))} months since ${first.date.slice(-4)}.`;
  const trad = gb.growth.traditional.map((r) => ({ x: r.year, y: r.bases, r }));
  const wgs = gb.growth.wgs.map((r) => ({ x: r.year, y: r.bases, r }));
  lines({
    mount: $('#genbank-chart'),
    series: [{ label: 'Traditional', rows: trad }, { label: 'WGS', rows: wgs, alt: true }],
    annotations: [{ x: 1982, text: `Release ${first.release}: ${exact(first.entries)} records` }],
    aria: 'GenBank bases per year, log scale',
    describe: (yr) => {
      const t = trad.find((p) => p.x === yr);
      const w = wgs.find((p) => p.x === yr);
      return tipLines(String(yr), t ? `Traditional ${wordy(t.y)} bases, release ${t.r.release}` : 'Traditional —', w ? `WGS ${wordy(w.y)} bases` : null);
    },
  });
  dotplot({
    mount: $('#organisms-chart'),
    rows: gb.organisms.map((o) => ({ key: o.species, label: o.common ?? o.species, value: o.bases, hi: o.species === 'Homo sapiens', o })),
    format: compact,
    labelShare: 0.42,
    aria: 'Most sequenced organisms by bases',
    describe: (r) => tipLines(`${wordy(r.value)} bases`, r.o.species, r.o.common, `${exact(r.o.entries)} records`),
  });
  dotplot({
    mount: $('#divisions-chart'),
    rows: gb.divisions.map((d) => ({ key: d.code, label: `${d.code} ${DIVISIONS[d.code]}`, value: d.bases, d })),
    format: compact,
    labelShare: 0.42,
    aria: 'Bases by GenBank division',
    describe: (r) => tipLines(`${wordy(r.value)} bases`, r.label, `${exact(r.d.entries)} records in ${exact(r.d.files)} files`),
  });
  const group = (id) => snapshot.groups.find((g) => g.id === id);
  groupPlot($('#sra-strategy-chart'), group('sra-strategy'), 0.42);
  groupPlot($('#sra-platform-chart'), group('sra-platform'), 0.42);
  groupPlot($('#assembly-chart'), group('assembly'), 0.42);
  const r = snapshot.refseq;
  $('#refseq-line').textContent = `RefSeq release ${r.release} (${longDate(r.date)}) holds ${exact(r.records)} records from ${exact(r.organisms)} organisms.`;
};

const renderGrowth = () => {
  const list = snapshot.growth;
  const first = list[0].years[0].year;
  const last = list[0].years.at(-1).year;
  $('#growth-dek').textContent = `The panels count the records of ${list.length} NCBI databases by year, ${first} to ${last}. Each database has its own date field. SRA uses publication, BioProject uses registration, and Assembly uses the sequence release.`;
  fill('#growth-multiples', ...list.map((d) => {
    const values = d.years.map((y) => y.count);
    const peak = d.years.reduce((a, b) => (b.count > a.count ? b : a));
    return h('div', { class: 'panel', 'data-search': `${d.label} ${d.what}` },
      h('h4', {}, ext(searchUrl(d.db), d.label)),
      h('p', {}, `${exact(values.at(-1))} in ${last}, most in ${peak.year}, ${d.what}`),
      miniArea({
        years: d.years.map((y) => y.year),
        values,
        describe: (yr, v) => tipLines(exact(v), `${d.label}, ${yr}`, d.what, { href: searchUrl(d.db, `${yr}/01/01:${yr}/12/31[${d.field}]`), text: `Open ${d.label} for ${yr}` }),
      }));
  }));
};

const renderAccess = () => {
  const totals = new Map(snapshot.pubmed.years.map((y) => [y.year, y.count]));
  const yearsOf = (id) => snapshot.access.find((a) => a.id === id).years;
  const share = (years) => years.map((y) => ({ x: y.year, y: (y.count / totals.get(y.year)) * 100, n: y.count }));
  const free = share(yearsOf('free'));
  const pmcLinked = share(yearsOf('pmc'));
  $('#access-dek').textContent = `In ${free[0].x} the share was ${free[0].y.toFixed(1)}%.`;
  lines({
    mount: $('#access-chart'),
    scale: 'linear',
    yFormat: (v) => `${v}%`,
    labelW: 112,
    height: 260,
    series: [{ label: 'Free full text', rows: free, alt: true }, { label: 'Linked to PMC', rows: pmcLinked }],
    aria: 'Share of PubMed records free to read by year',
    describe: (yr) => {
      const f = free.find((p) => p.x === yr);
      const m = pmcLinked.find((p) => p.x === yr);
      return tipLines(`${f.y.toFixed(1)}% free`, `${yr}, ${exact(totals.get(yr))} records`, `${exact(f.n)} free full text`,
        `${m.y.toFixed(1)}% linked to PMC (${exact(m.n)})`, { href: searchUrl('pubmed', `free full text[sb] AND ${yr}[dp]`), text: 'Open in PubMed' });
    },
  });
  const per10k = (years) => years.filter((y) => y.year >= ACCESS.from && totals.get(y.year)).map((y) => ({ x: y.year, y: (y.count / totals.get(y.year)) * 10000, n: y.count }));
  const typeYears = (id) => snapshot.types.find((t) => t.id === id).years;
  const series = [
    { label: 'Errata', rows: per10k(yearsOf('erratum')), cls: 'soft' },
    { label: 'Retracted', rows: per10k(typeYears('retracted')), alt: true },
    { label: 'Retraction notices', rows: per10k(typeYears('retraction')), cls: 'mid' },
    { label: 'Concerns', rows: per10k(yearsOf('concern')) },
  ];
  lines({
    mount: $('#integrity-chart'),
    scale: 'linear',
    yFormat: (v) => String(v),
    labelW: 112,
    height: 260,
    series,
    aria: 'Corrections and retractions per 10,000 PubMed records',
    describe: (yr) => tipLines(String(yr), 'per 10,000 records', ...series.map((ser) => {
      const p = ser.rows.find((r) => r.x === yr);
      return p ? `${ser.label} ${p.y.toFixed(1)} (${exact(p.n)})` : null;
    })),
  });
  const pre = snapshot.groups.find((g) => g.id === 'preprints');
  groupPlot($('#preprints-chart'), pre, 0.34, 'linear');
  $('#preprints-caption').textContent = `${exact(pre.items.reduce((n, i) => n + i.count, 0))} preprint records in PubMed, by server. Source: PubMed journal field.`;
};

const STATE_TABS = [['nih', 'All NIH'], ['nlm', 'NLM only']];

const renderStates = (scope) => {
  state.geo = scope;
  $$('#state-tabs [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.scope === scope)));
  const list = scope === 'nih' ? fund.nihStates : fund.detail.byState;
  const byKey = new Map(list.map((x) => [x.key, x]));
  const total = list.reduce((n, x) => n + x.dollars, 0);
  const values = Object.fromEntries(list.filter((x) => US_TILES[x.key]).map((x) => [x.key, x.dollars]));
  const who = scope === 'nih' ? 'NIH' : 'NLM';
  tileMap({
    mount: $('#state-map'),
    tiles: US_TILES,
    values,
    aria: `${who} award dollars by state`,
    describe: (code, v) => tipLines(v ? `$${exact(v)}` : 'No awards listed', US_TILES[code].name,
      byKey.get(code) ? `${exact(byKey.get(code).projects)} awards` : null,
      v ? `${pct(v / total)} of the ${who} total` : null),
  });
  const outside = byKey.get('Outside U.S.');
  const all = scope === 'nih' ? fund.ics.reduce((n, i) => n + i.dollars, 0) : fund.detail.dollars;
  const stateless = all - total;
  $('#state-caption').textContent = `${scope === 'nih' ? 'All NIH' : 'NLM'} award dollars by the recipient organization's state, FY${fund.detailFy}, log color scale.${outside ? ` ${usd(outside.dollars)} went to organizations outside the U.S.` : ''} Awards without a state, ${usd(stateless)} and mostly intramural, are left out. Source: NIH RePORTER API.`;
};

const renderGeography = () => {
  const nlmTop = fund.detail.byState.filter((x) => US_TILES[x.key])[0];
  const nlmStateless = fund.detail.dollars - fund.detail.byState.reduce((n, x) => n + x.dollars, 0);
  $('#geo-dek').textContent = `The state is that of the recipient organization in NIH RePORTER. Intramural awards lack a state, so ${usd(nlmStateless)} of NLM's ${usd(fund.detail.dollars)} is missing from the NLM map. Of the rest, ${US_TILES[nlmTop.key].name} receives the most, ${usd(nlmTop.dollars)}.`;
  fill('#state-tabs', ...STATE_TABS.map(([key, label]) => h('button', {
    type: 'button', role: 'tab', 'data-scope': key, 'aria-controls': 'state-map', 'aria-selected': 'false', onclick: () => renderStates(key),
  }, label)));
  renderStates(state.geo);
  const [y0, y1] = Object.keys(snapshot.countries[0].counts).map(Number);
  dumbbell({
    mount: $('#countries-chart'),
    rows: sortRows(snapshot.countries.map((c) => ({ key: c.name, label: c.name, a: c.counts[y0], b: c.counts[y1], term: c.term })), 'b', 'desc'),
    years: [y0, y1],
    aria: 'PubMed records by author country',
    describe: (r) => tipLines(exact(r.b), `${r.label}, ${y1}`, `${exact(r.a)} in ${y0}`, `${(r.b / r.a).toFixed(1)}× in ${y1 - y0} years`,
      { href: searchUrl('pubmed', `${r.term} AND ${y1}[dp]`), text: 'Run this query' }),
  });
};

const renderVariants = () => {
  const review = snapshot.groups.find((g) => g.id === 'cv-review');
  const count = (id) => review.items.find((i) => i.id === id).count;
  $('#variants-dek').textContent = `ClinVar holds ${exact(db('clinvar').count)} records. Practice guidelines support ${exact(count('rv-guideline'))} of them and expert panels support ${exact(count('rv-panel'))}. Another ${exact(count('rv-conflict'))} have conflicting classifications.`;
  groupPlot($('#review-chart'), review, 0.36);
  groupPlot($('#vtype-chart'), snapshot.groups.find((g) => g.id === 'cv-type'), 0.42);
  groupPlot($('#origin-chart'), snapshot.groups.find((g) => g.id === 'cv-origin'), 0.42);
  dotplot({
    mount: $('#genes-chart'),
    rows: sortRows(snapshot.genes, 'pubmed', 'desc').map((gn) => ({ key: gn.symbol, label: gn.symbol, value: gn.pubmed, gn })),
    labelShare: 0.18,
    href: (r) => `https://www.ncbi.nlm.nih.gov/gene/${r.gn.id}`,
    linkText: () => 'Open in Gene',
    aria: 'PubMed records linked to well-known genes',
    describe: (r) => tipLines(`${exact(r.value)} PubMed records`, `${r.gn.symbol}, ${r.gn.description}`, `Chromosome ${r.gn.chromosome}`, `${exact(r.gn.clinvar)} ClinVar records`),
  });
};

const table = (sel, caption, head, rows) => {
  for (const row of rows) {
    [...row.cells].forEach((cell, i) => {
      cell.dataset.th = head[i];
      if (/^—?$/.test(cell.textContent)) cell.dataset.empty = '';
    });
  }
  fill(sel,
    caption && h('caption', {}, caption),
    h('thead', {}, h('tr', {}, head.map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, rows));
};

const renderReference = () => {
  table('#api-table', 'Published rate limits', ['Service', 'Without a key', 'With a key', 'Notes', ''],
    APIS.map((a) => h('tr', { class: 'row', 'data-search': `${a.service} ${a.limit} ${a.note}` },
      h('td', {}, h('b', {}, a.service)), h('td', {}, a.limit), h('td', {}, a.keyed), h('td', { class: 'long' }, a.note), h('td', {}, citeRow(a.src)))));
  table('#cadence-table', 'Update schedules', ['Resource', 'Updates', ''],
    CADENCES.map((c) => h('tr', { class: 'row', 'data-search': `${c.resource} ${c.cadence}` },
      h('td', {}, h('b', {}, c.resource)), h('td', {}, c.cadence), h('td', {}, citeRow(c.src)))));
  table('#refseq-prefixes', 'RefSeq accession prefixes', ['Prefix', 'Molecule', 'Use'],
    REFSEQ_PREFIXES.map((p) => h('tr', { 'data-search': `${p.prefix} ${p.molecule} ${p.use}` },
      h('td', {}, h('code', {}, p.prefix)), h('td', {}, p.molecule), h('td', {}, p.use))));
};

let tl;

const showDetail = (type, i) => {
  if (type === 'event') {
    const e = TIMELINE[i];
    fill('#timeline-detail', h('time', {}, e.date), e.text, ' ', cite(e.src));
  } else if (type === 'person') {
    const p = PEOPLE[i];
    fill('#timeline-detail', h('time', {}, `${p.from}–${p.to ?? 'now'}`), `${p.name}, ${p.role}, ${p.org}. ${p.note}.`, ' ', cite(p.src));
  } else {
    const p = PROJECTS[i];
    fill('#timeline-detail', h('time', {}, String(p.since)), `${p.name} (${p.org}): ${p.facts.join('. ')}.`, ' ', cite(p.src));
  }
};

const LIMITS = [1815, NOW + 1];
const ERAS = [[1815, 1900], [1900, 1950], [1950, 2000], [2000, LIMITS[1]]];

const renderTimeline = () => {
  tl = timeline({
    mount: $('#timeline-svg'),
    events: TIMELINE,
    people: PEOPLE,
    projects: PROJECTS,
    limits: LIMITS,
    onSelect: showDetail,
    onRange: (d) => { $('#timeline-range').textContent = `${Math.round(d[0])}–${Math.round(d[1])}`; },
  });
  fill('#timeline-eras', ...ERAS.map(([from, to]) => h('button', { type: 'button', 'data-from': from, onclick: () => tl.set([from, to]) }, from === 1815 ? '1800s' : `${from}–${String(to).slice(2)}`)));
  const counts = Object.fromEntries(TAGS.map((t) => [t, TIMELINE.filter((e) => e.tag === t).length]));
  fill('#timeline-tags', ...TAGS.map((t) => h('button', { type: 'button', 'data-tag': t, 'aria-pressed': 'false' }, `${t} (${counts[t]})`)));
  fill('#timeline-list', ...TIMELINE.map((e, i) => h('li', { class: 'row', 'data-i': i },
    h('time', { datetime: e.date }, e.date),
    h('span', { class: 'org' }, e.org),
    h('span', {}, h('button', { type: 'button', class: 'rowlink' }, e.text)),
    cite(e.src))));
  $('#timeline-list').addEventListener('click', (event) => {
    const li = event.target.closest('li');
    if (!li || event.target.closest('a')) return;
    const i = Number(li.dataset.i);
    tl.focus(yearOf(TIMELINE[i].date), 'event', i);
    showDetail('event', i);
    $('#timeline-svg').scrollIntoView({ block: 'center' });
  });
};

const applyTimeline = () => {
  const keep = new Set(filterTimeline(TIMELINE, { tags: [...state.tags], query: state.query }));
  $$('#timeline-list li').forEach((li) => { li.hidden = !keep.has(TIMELINE[Number(li.dataset.i)]); });
};

const decode = () => {
  const value = $('#decoder-input').value;
  if (!value.trim()) {
    fill('#decoder-out', null);
    return;
  }
  const hit = identify(value);
  if (!hit) {
    fill('#decoder-out', h('p', { class: 'none' }, `No match for "${value.trim()}".`));
    return;
  }
  const known = EXAMPLES.find((e) => identify(e.id)?.id === hit.id && identify(e.id)?.type === hit.type);
  fill('#decoder-out', h('dl', {},
    h('dt', {}, 'Type'), h('dd', {}, h('span', { class: 'type' }, hit.type)),
    h('dt', {}, 'ID'), h('dd', {}, h('code', {}, hit.id)),
    h('dt', {}, 'Database'), h('dd', {}, hit.db),
    h('dt', {}, 'Format'), h('dd', {}, hit.note),
    known && h('dt', {}, 'Known as'), known && h('dd', {}, known.is),
    h('dt', {}, 'Open'), h('dd', {}, ext(hit.url, hit.url))));
};

const decodeAndJump = (id) => {
  $('#decoder-input').value = id;
  decode();
  $('#decoder').scrollIntoView();
};

const renderProjects = () => {
  const count = (p) => (p.name === 'ClinicalTrials.gov' ? ct.total : p.db ? db(p.db)?.count : null);
  table('#projects-table', null, ['Resource', 'Since', 'Part of', 'Records', 'Details', 'Example'],
    PROJECTS.map((p) => h('tr', { class: 'row', 'data-search': `${p.name} ${p.org} ${p.since} ${p.id ?? ''} ${p.facts.join(' ')}` },
      h('td', {}, rowLink(p.url, p.name)),
      h('td', { class: 'n' }, p.since),
      h('td', {}, p.org),
      h('td', { class: 'n' }, count(p) === null ? '—' : exact(count(p))),
      h('td', { class: 'long' }, p.facts.join('. '), '. ', cite(p.src)),
      h('td', {}, p.id ? h('button', { type: 'button', class: 'textbtn example', 'data-id': p.id, onclick: () => decodeAndJump(p.id) }, p.id) : ''))));
};

const renderOddities = () => fill('#oddities',
  ...ODDITIES.map((o) => h('li', { class: 'row', 'data-search': o.text }, h('span', {}, o.text), citeRow(o.src))),
  ...liveOddities(snapshot).map((o) => h('li', { class: 'row', 'data-search': o.text }, h('span', {}, o.text), ext(o.href, 'Source', { class: 'src rowlink' }))));

const renderDecoder = () => {
  fill('#examples', ...EXAMPLES.map((e) => h('button', { type: 'button', class: 'example', 'data-id': e.id, title: e.is }, e.id)));
  $('#examples').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-id]');
    if (!btn) return;
    $('#decoder-input').value = btn.dataset.id;
    decode();
  });
  $('#decoder-input').addEventListener('input', decode);
  decode();
};

const API_SOURCES = [
  ['E-utilities', 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/einfo.fcgi'],
  ['ClinicalTrials.gov API v2', 'https://clinicaltrials.gov/data-api/api'],
  ['NIH RePORTER API', 'https://api.reporter.nih.gov/'],
  ['GenBank release notes', 'https://ftp.ncbi.nlm.nih.gov/genbank/gbrel.txt'],
  ['RefSeq release notes', 'https://ftp.ncbi.nlm.nih.gov/refseq/release/release-notes/'],
];

const SITE = 'https://collide2954.github.io/nlm-stats/';
const REPO = 'https://github.com/collide2954/nlm-stats';

const renderSources = () => {
  const host = (url) => new URL(url).hostname.replace(/^www\./, '');
  const item = (title, url) => h('li', { class: 'row', 'data-search': `${title} ${url}` }, rowLink(url, title), ' ', h('small', {}, host(url)));
  const group = (title, items) => h('div', { class: 'srcgroup' }, h('h3', {}, title), h('ul', {}, items));
  const titled = (g) => Object.entries(SOURCES).filter(([key]) => SOURCE_TITLES[key]?.[0] === g).map(([key, url]) => item(SOURCE_TITLES[key][1], url));
  fill('#source-list',
    group('Data APIs', API_SOURCES.map(([name, url]) => item(name, url))),
    ...SOURCE_GROUPS.map((g) => [g, titled(g)]).filter(([, items]) => items.length).map(([g, items]) => group(g, items)));
  fill('#data-use',
    'The data of this page is in ', h('a', { href: 'snapshot.json', download: '' }, 'snapshot.json'),
    ', and the code is on ', ext(REPO, 'GitHub'),
    `. Cite as: NLM and NCBI in numbers, snapshot of ${longDate(snapshot.generated.slice(0, 10))}. ${SITE}`);
  fill('#foot',
    h('p', {}, 'Not an official NLM or NCBI site.'),
    h('p', { class: 'made' }, 'Made by a person, with help from AI tools. Every line, chart and figure was reviewed before publishing. The numbers update on their own every Sunday.'));
};

const SEARCHABLE = [
  '#projects-table tbody tr', '#oddities li', '#entrez-table tbody tr', '#source-list li', '#api-table tbody tr',
  '#cadence-table tbody tr', '#refseq-prefixes tbody tr', '#methods-list li', '#types-multiples .panel', '#growth-multiples .panel',
  '#animal-multiples .panel', '#outbreak-multiples .panel', '#records > div',
];

const applySections = () => {
  const filtered = state.query.trim() !== '';
  const hit = (sec) => [...SEARCHABLE, '#timeline-list li'].some((sel) => $$(sel, sec).some((n) => !n.hidden));
  $$('main > section').forEach((sec) => { sec.hidden = filtered ? !hit(sec) : !inLens(sec.dataset.lens, state.lens); });
  for (const ch of $$('main > .chapter')) {
    const members = [];
    for (let n = ch.nextElementSibling; n && !n.classList.contains('chapter'); n = n.nextElementSibling) members.push(n);
    ch.hidden = members.every((n) => n.hidden);
  }
  $$('#jump a').forEach((a) => { a.hidden = $(`#${a.dataset.for}`).hidden; });
  $('#none').hidden = !filtered || $$('main > section').some((sec) => !sec.hidden);
};

const applySearch = () => {
  for (const sel of SEARCHABLE) {
    for (const node of $$(sel)) node.hidden = !matches(node.dataset.search ?? node.textContent, state.query);
  }
  applyTimeline();
  applySections();
};

let searchTimer;
const onSearch = (event) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = event.target.value;
    applySearch();
  }, 120);
};

const yearMap = (years) => new Map(years.map((y) => [y.year, y.count]));
const per = (n, d, k = 1e4) => (d ? (n / d) * k : 0);
const BLAST_PMIDS = new Set(['2231712', '9254694']);

const renderMachine = () => {
  const v = snapshot.vocab;
  const totals = yearMap(v.totals);
  const rate = (w, yr) => per(yearMap(w.years).get(yr) ?? 0, totals.get(yr), 1e5);
  const series = [...v.words, v.control].map((w) => {
    const base = rate(w, v.base);
    return {
      w,
      label: w.label,
      rows: w.years.filter((y) => y.year < v.partial).map((y) => ({ x: y.year, y: base ? rate(w, y.year) / base : 0, n: y.count })),
    };
  });
  const ranked = series.slice(0, -1).sort((a, b) => Math.max(...b.rows.map((r) => r.y)) - Math.max(...a.rows.map((r) => r.y)));
  ranked.forEach((ser, i) => {
    if (i === 0) ser.alt = true;
    else if (i > 2) ser.cls = 'mid';
  });
  series.at(-1).cls = 'soft';
  const delve = v.words.find((w) => w.id === 'delve') ?? v.words[0];
  const done = v.partial - 1;
  const peak = delve.years.filter((y) => y.year < v.partial).reduce((a, b) => (rate(delve, b.year) > rate(delve, a.year) ? b : a));
  const control = series.at(-1).rows.find((r) => r.x === done);
  $('#machine-dek').textContent = `The word was in ${exact(yearMap(delve.years).get(v.base))} abstracts of ${v.base} and in ${exact(peak.count)} of ${peak.year}. The control word, '${v.control.label}', had ${control.y.toFixed(2)} times its ${v.base} rate in ${done}.`;
  fill('#vocab-caption', `Abstracts using each word per 100,000 PubMed records with an abstract, divided by the ${v.base} rate, complete years only. Kobak and colleagues measured this excess vocabulary across PubMed: `,
    ext('https://pubmed.ncbi.nlm.nih.gov/40601754/', 'Sci Adv 2025'), '.');
  lines({
    mount: $('#vocab-chart'),
    scale: 'linear',
    yFormat: (n) => `${n}×`,
    labelW: 104,
    height: 320,
    series,
    aria: `Words favored by language models in PubMed abstracts, relative to ${v.base}`,
    describe: (yr) => tipLines(String(yr), `times the ${v.base} rate`,
      ...series.map((ser) => ({ ser, p: ser.rows.find((r) => r.x === yr) })).filter((o) => o.p).sort((a, b) => b.p.y - a.p.y)
        .map((o) => `${o.ser.label} ${o.p.y.toFixed(1)}×, ${exact(o.p.n)} abstracts`),
      { href: searchUrl('pubmed', `${delve.term} AND ${yr}[dp]`), text: `'${delve.label}' papers from ${yr}` }),
  });
  dotplot({
    mount: $('#zombie-chart'),
    rows: sortRows(snapshot.zombies.map((z) => ({ ...z, rank: z.after ?? 0 })), 'rank', 'desc').map((z) => ({ key: z.pmid, label: z.label, value: z.after ?? 0, z })),
    scale: 'linear',
    labelShare: 0.4,
    href: (r) => `https://pubmed.ncbi.nlm.nih.gov/${r.z.pmid}/`,
    linkText: () => 'Open in PubMed',
    aria: 'Retracted papers and the citing records dated after their retraction',
    describe: (r) => tipLines(`${exact(r.value)} citing records after ${r.z.retracted}`, r.z.title, `Published ${r.z.date}, retracted ${r.z.retracted}`, `${exact(r.z.citedBy)} citing records in all`),
  });
};

const crossYear = (a, b) => {
  const other = yearMap(b);
  const passes = a.filter((y, i) => i > 0 && y.count > (other.get(y.year) ?? 0) && a[i - 1].count <= (other.get(a[i - 1].year) ?? 0));
  return passes.at(-1)?.year ?? null;
};

const renderSubjects = () => {
  const sub = snapshot.subjects;
  const med = yearMap(sub.medline);
  const rates = (years) => years.map((y) => ({ x: y.year, y: per(y.count, med.get(y.year)), n: y.count }));
  const animal = (id) => sub.animals.find((a) => a.id === id);
  const [mice, rats] = [animal('mice'), animal('rats')];
  const cross = crossYear(mice.years, rats.years);
  lines({
    mount: $('#mice-rats'),
    scale: 'linear',
    labelW: 56,
    height: 260,
    series: [{ label: 'Mice', alt: true, rows: mice.years.map((y) => ({ x: y.year, y: y.count })) }, { label: 'Rats', rows: rats.years.map((y) => ({ x: y.year, y: y.count })) }],
    annotations: cross ? [{ x: cross, text: `${cross}: mice pass rats` }] : [],
    aria: 'Mice and rats in MEDLINE by year',
    describe: (yr) => tipLines(String(yr), `Mice ${exact(yearMap(mice.years).get(yr))}`, `Rats ${exact(yearMap(rats.years).get(yr))}`,
      { href: searchUrl('pubmed', `mice[mh] AND ${yr}[dp]`), text: `Mice papers from ${yr}` }),
  });
  const sex = sub.sex.map((x) => ({ label: x.label, alt: x.id === 'women', rows: rates(x.years) }));
  lines({
    mount: $('#sex-chart'),
    scale: 'linear',
    yFormat: (n) => String(n),
    labelW: 86,
    height: 260,
    series: sex,
    aria: 'Women-only and men-only human studies per 10,000 MEDLINE records',
    describe: (yr) => tipLines(String(yr), 'per 10,000 MEDLINE records', ...sex.map((x) => {
      const p = x.rows.find((r) => r.x === yr);
      return p ? `${x.label} ${p.y.toFixed(0)} (${exact(p.n)})` : null;
    })),
  });
  const first = sub.medline[0].year;
  const last = sub.medline.at(-1).year;
  const ends = sub.animals.map((a) => {
    const r = rates(a.years);
    return { a, r, from: r[0].y, to: r.at(-1).y };
  });
  const fall = ends.filter((e) => e.to > 0).reduce((a, b) => (b.from / b.to > a.from / a.to ? b : a));
  const rise = ends.reduce((a, b) => (b.to / Math.max(b.from, 1) > a.to / Math.max(a.from, 1) ? b : a));
  fill('#mice-caption', 'MEDLINE records indexed with the MeSH headings Mice and Rats, by publication year. MEDLINE indexing became automated in April 2022 and changed algorithm in 2024, so recent years may not compare cleanly. ',
    ext('https://www.nlm.nih.gov/bsd/indexfaq.html', 'NLM indexing FAQ'), '.');
  $('#subjects-dek').textContent = `Per 10,000 MEDLINE records, ${fall.a.label.toLowerCase()} fell from ${fall.from.toFixed(0)} in ${first} to ${fall.to.toFixed(0)} in ${last}. ${rise.a.label} rose from ${rise.from.toFixed(0)} to ${rise.to.toFixed(0)}.`;
  fill('#animal-multiples', ...ends.map(({ a, r }) => {
    const peak = r.reduce((x, y) => (y.y > x.y ? y : x));
    return h('div', { class: 'panel', 'data-search': `${a.label} ${a.term}` },
      h('h4', {}, ext(searchUrl('pubmed', a.term), a.label)),
      h('p', {}, `${r.at(-1).y.toFixed(0)} per 10,000 in ${last}, most in ${peak.x}`),
      miniArea({
        years: r.map((p) => p.x),
        values: r.map((p) => p.y),
        describe: (yr, value) => tipLines(`${value.toFixed(1)} per 10,000`, `${a.label}, ${yr}`, `${exact(r.find((p) => p.x === yr).n)} records`,
          { href: searchUrl('pubmed', `${a.term} AND ${yr}[dp]`), text: 'Open in PubMed' }),
      }));
  }));
  const [y0, y1] = sub.ages.years;
  dumbbell({
    mount: $('#ages-chart'),
    years: sub.ages.years,
    format: exact,
    rows: sub.ages.list.map((x) => ({ key: x.id, label: x.label, a: per(x.counts[y0], med.get(y0)), b: per(x.counts[y1], med.get(y1)), x })),
    aria: 'MeSH age groups per 10,000 MEDLINE records',
    describe: (r) => tipLines(`${r.b.toFixed(0)} per 10,000 in ${y1}`, r.label, `${r.a.toFixed(0)} per 10,000 in ${y0}`, `${exact(r.x.counts[y1])} records in ${y1}`,
      { href: searchUrl('pubmed', `${r.x.term} AND ${y1}[dp]`), text: 'Open in PubMed' }),
  });
  $('#ages-caption').textContent = `MEDLINE records per 10,000 indexed with each MeSH age group, ${y0} and ${y1}, log scale. A record can carry more than one age group. Young adult entered MeSH in 2009.`;
  const totals = yearMap(snapshot.pubmed.years);
  fill('#outbreak-multiples', ...sub.outbreaks.map((o) => {
    const r = o.years.map((y) => ({ x: y.year, y: per(y.count, totals.get(y.year)), n: y.count }));
    const peak = r.reduce((x, y) => (y.y > x.y ? y : x));
    return h('div', { class: 'panel', 'data-search': `${o.label} ${o.term}` },
      h('h4', {}, ext(searchUrl('pubmed', o.term), o.label)),
      h('p', {}, `Most in ${peak.x}, ${peak.y.toFixed(peak.y >= 10 ? 0 : 1)} per 10,000 (${exact(peak.n)} records)`),
      miniArea({
        years: r.map((p) => p.x),
        values: r.map((p) => p.y),
        describe: (yr, value) => tipLines(`${value.toFixed(1)} per 10,000`, `${o.label}, ${yr}`, `${exact(r.find((p) => p.x === yr).n)} records`,
          { href: searchUrl('pubmed', `${o.term} AND ${yr}[dp]`), text: 'Open in PubMed' }),
      }));
  }));
};

const renderStops = () => {
  const tf = snapshot.trialfate;
  const st = tf.stops;
  const safety = st.reasons.find((r) => r.id === 'safety')?.count ?? 0;
  $('#stops-dek').textContent = `Of ${exact(tf.terminated)} terminated interventional trials on ClinicalTrials.gov, ${exact(st.total)} state a reason. Safety is the reason for ${exact(safety)} of them, and ${exact(st.notSafety)} state that safety was not the reason.`;
  $('#stop-caption').textContent = `Terminated interventional trials by stated reason, sorted by keyword from the free-text "why stopped" field. A study can name more than one reason, and ${exact(st.unclassified)} studies fit none of these.`;
  dotplot({
    mount: $('#stop-chart'),
    rows: st.reasons.map((r) => ({ key: r.id, label: r.label, value: r.count, r })),
    scale: 'linear',
    labelShare: 0.36,
    href: () => 'https://clinicaltrials.gov/search?aggFilters=status:ter',
    linkText: () => 'Terminated studies',
    aria: 'Terminated trials by stated reason',
    describe: (row) => tipLines(exact(row.value), row.label, `${pct(row.value / st.total)} of studies that state a reason`, `${pct(row.r.industry / row.value)} industry-sponsored`),
  });
  const lag = tf.lag;
  const cap = lag.months.length - 1;
  columns({
    mount: $('#lag-chart'),
    rows: lag.months.map((count, m) => ({ m, count })),
    key: (r) => r.m,
    attr: 'month',
    label: (r) => (r.m === cap ? `${cap}+` : r.m),
    value: (r) => r.count,
    yFormat: compact,
    highlight: (r) => r.m === lag.peak,
    annotations: [{ key: lag.peak, text: `${pct(lag.months[lag.peak] / lag.n)} arrive ${lag.peak} to ${lag.peak + 1} months after completion` }],
    aria: 'Months from primary completion to results submission',
    describe: (r) => tipLines(exact(r.count), r.m === cap ? `${cap} months or more` : `${r.m} to ${r.m + 1} months after completion`, `${pct(r.count / lag.n)} of results`),
  });
  $('#lag-caption').textContent = `Months from primary completion to first results submission, for ${exact(lag.n)} interventional studies completed ${lag.from} to ${lag.to}. The median is ${lag.median} months. The one-year deadline applies to applicable clinical trials, and a certification or an extension can move it. The ${exact(lag.negative)} studies with results before their stated completion date are left out.`;
  dotplot({
    mount: $('#sponsor-lag'),
    rows: sortRows(lag.byClass, 'within12', 'desc').map((c) => ({ key: c.cls, label: ctLabel('LeadSponsorClass', c.cls), value: c.within12 * 100, c })),
    scale: 'linear',
    format: (n) => `${n.toFixed(0)}%`,
    labelShare: 0.3,
    aria: 'Share of results submitted within 12 months by sponsor class',
    describe: (r) => tipLines(pct(r.c.within12), r.label, `${exact(r.c.n)} studies`, `median ${r.c.median} months`),
  });
};

const record = (label, big, what, href) => h('div', { class: 'row', 'data-search': `${label} ${what}` },
  h('dt', {}, rowLink(href, label)),
  h('dd', {}, h('span', { class: 'big' }, big), h('span', { class: 'what' }, what)));

const renderExtremes = () => {
  const ex = snapshot.extremes;
  const g = ex.genes;
  const gene = (x) => `https://www.ncbi.nlm.nih.gov/gene/${x.id}`;
  const aw = ex.awards;
  $('#extremes-dek').textContent = `NCBI Gene lists ${exact(g.genes)} human protein-coding genes, and ${exact(g.placed)} of them are on the reference chromosomes.`;
  fill('#records',
    record('Largest human protein', `${exact(ex.protein.length)} aa`, `${ex.protein.title.replace(' [Homo sapiens]', '')}, ${ex.protein.accession}`, `https://www.ncbi.nlm.nih.gov/protein/${ex.protein.accession}`),
    record('Longest human gene', `${(g.longest.span / 1e6).toFixed(2)} Mb`, `${g.longest.symbol}, chromosome ${g.longest.chr}, ${g.longest.description}`, gene(g.longest)),
    record('Most exons', exact(g.mostExons.exons), `${g.mostExons.symbol}, ${g.mostExons.description}`, gene(g.mostExons)),
    record('Shortest protein-coding gene', `${exact(g.shortest.span)} bp`, `${g.shortest.symbol}, ${g.shortest.description}`, gene(g.shortest)),
    record('Single-exon genes', exact(g.singleExon), `${pct(g.singleExon / g.placed)} of placed protein-coding genes`, searchUrl('gene', EXTREMES.genes)),
    record('Largest NIH award', usd(aw.largest.dollars), `${aw.largest.title}, ${aw.largest.ic} ${aw.largest.activity}, FY${aw.fy}${aw.largest.activity?.startsWith('Z') ? ', an intramural award without competition' : ''}`, `https://reporter.nih.gov/project-details/${aw.largest.appl}`));
  const top = g.byChromosome.reduce((a, b) => (b.genes > a.genes ? b : a));
  const y = g.byChromosome.find((c) => c.chr === 'Y');
  columns({
    mount: $('#chrom-chart'),
    rows: g.byChromosome,
    key: (r) => r.chr,
    attr: 'chr',
    value: (r) => r.genes,
    highlight: (r) => r === top,
    height: 200,
    aria: 'Human protein-coding genes per chromosome',
    describe: (r) => tipLines(`${exact(r.genes)} genes`, `Chromosome ${r.chr}`, `${pct(r.genes / g.placed)} of placed genes`,
      { href: searchUrl('gene', `${EXTREMES.genes} AND ${r.chr}[chr]`), text: 'Open in Gene' }),
  });
  $('#chrom-caption').textContent = `Human protein-coding genes per chromosome in NCBI Gene. Chromosome ${top.chr} has ${exact(top.genes)}${y ? `, and Y has ${exact(y.genes)}` : ''}.`;
  dotplot({
    mount: $('#classics-chart'),
    rows: sortRows(classicCounts(snapshot), 'citedBy', 'desc').map((c) => ({ key: c.pmid, label: c.label, value: c.citedBy, hi: BLAST_PMIDS.has(c.pmid), c })),
    scale: 'linear',
    labelShare: 0.42,
    href: (r) => `https://pubmed.ncbi.nlm.nih.gov/${r.c.pmid}/`,
    linkText: () => 'Open in PubMed',
    aria: 'Citing records for classic methods papers',
    describe: (r) => tipLines(`${exact(r.value)} citing records`, r.c.title, `${r.c.journal}, ${r.c.date}`),
  });
};

const drawCharts = () => {
  tip.hide();
  renderEntrez();
  renderGrowth();
  renderAccess();
  renderGeography();
  renderVariants();
  renderMachine();
  renderSubjects();
  renderStops();
  renderExtremes();
  renderPubmed();
  renderTypes();
  renderFacets();
  renderMethods();
  renderPapers();
  renderTrials();
  renderFunding();
  renderSeq();
  tl?.redraw();
  applySearch();
};

const applyLens = (lens, push) => {
  state.lens = lens;
  $$('#lenses button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lens === lens)));
  applySections();
  if (push) {
    history.replaceState(null, '', `${location.pathname}${lensSearch(location.search, lens)}${location.hash}`);
    drawCharts();
  }
};

const renderLenses = () => {
  fill('#lenses', ...LENSES.map((l) => h('button', { type: 'button', 'data-lens': l.id, 'aria-pressed': 'false' }, l.label)));
  fill('#jump', ...$$('main > .chapter, main > section[data-nav]').map((n) => (n.classList.contains('chapter')
    ? h('a', { href: `#${n.id}`, 'data-for': n.id, class: 'jump-ch' }, $('.chapter-title', n).textContent)
    : h('a', { href: `#${n.id}`, 'data-for': n.id }, n.dataset.nav))));
  $('#lenses').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-lens]');
    if (btn) applyLens(btn.dataset.lens, true);
  });
};

let resizeTimer;
let lastWidth = 0;
const onResize = () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    drawCharts();
  }, 160);
};

const init = () => {
  renderLenses();
  renderHead();
  renderLede();
  renderReference();
  renderTimeline();
  renderProjects();
  renderOddities();
  renderDecoder();
  renderSources();
  $('main').removeAttribute('aria-busy');
  drawCharts();
  applyLens(readLens(location.search), false);
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  lastWidth = window.innerWidth;
  window.addEventListener('resize', onResize);
  $('#entrez-sort').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-sort]');
    if (btn) sortEntrez(btn.dataset.sort);
  });
  $('#q').addEventListener('input', onSearch);
  $('#timeline-tags').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-tag]');
    if (!btn) return;
    const tag = btn.dataset.tag;
    if (state.tags.has(tag)) state.tags.delete(tag);
    else state.tags.add(tag);
    btn.setAttribute('aria-pressed', String(state.tags.has(tag)));
    applyTimeline();
  });
  $('#zoom-in').addEventListener('click', () => tl.zoom(0.6));
  $('#zoom-out').addEventListener('click', () => tl.zoom(1.6));
  $('#zoom-reset').addEventListener('click', () => tl.reset());
};

init();
