const $ = s => document.querySelector(s), view = $('#view');
const C = { ink: '#0E1A2B', amber: '#FF9F1C', low: '#169C93', mid: '#EDAA14', high: '#E5484D', blue: '#4F7CAC', mute: '#5B6B7D' };
Chart.defaults.font.family = "'IBM Plex Sans',sans-serif"; Chart.defaults.color = C.mute; Chart.defaults.borderColor = '#E1E7EC';
let charts = [];
const mk = (id, cfg) => { cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false }, cfg.options); charts.push(new Chart(document.getElementById(id), cfg)); };
async function api(u, o) { const r = await fetch(u, o); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; }
const post = (u, b) => api(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) });
const pct = x => (x * 100).toFixed(1) + '%', f3 = x => (+x).toFixed(3), nice = s => s.replace(/_/g, ' ');
const head = (t, p) => `<div class="head"><h1>${t}</h1><p>${p}</p></div>`;
function toast(m, bad) { const t = $('#toast'); t.textContent = m; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 3200); }
function heat(p) { const m = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)), L = [22, 156, 147], M = [237, 170, 20], H = [229, 72, 77]; const c = p < .5 ? m(L, M, p / .5) : m(M, H, (p - .5) / .5); return `rgb(${c})`; }
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const risk = p => p >= .65 ? 'high' : p >= .35 ? 'medium' : 'low';
const pill = r => `<span class="pill ${r}">${r}</span>`;
const trainNote = `<div class="note">No model is trained yet. <a href="#/training">Train the four algorithms</a> to unlock risk scores.</div>`;

const I = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
const pages = {
  dashboard: ['Dashboard', I('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'), pDash],
  dataset: ['Dataset Management', I('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'), pData],
  predict: ['Bug Prediction', I('<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="2"/>'), pPredict],
  eda: ['Data Analysis (EDA)', I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'), pEda],
  training: ['Model Training', I('<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8 7.5l3 8M16 7.5l-3 8M8.5 6h7"/>'), pTrain],
  performance: ['Model Performance', I('<path d="M4 17a8 8 0 1116 0"/><path d="M12 17l4-5"/>'), pPerf],
  history: ['Prediction History', I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), pHist],
  batch: ['Batch Prediction', I('<path d="M4 6h16M4 12h16M4 18h10"/><path d="M18 15v6M15 18h6"/>'), pBatch],
  experiments: ['Experiments', I('<path d="M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3"/>'), pExp],
  threshold: ['Threshold Lab', I('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'), pThresh],
  about: ['About', I('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>'), pAbout],
};
const order = ['dashboard','dataset','predict','batch','eda','training','experiments','performance','threshold','history','about'];
$('#nav').innerHTML = order.map(k => [k, pages[k]]).map(([k, v]) => `<a href="#/${k}" data-k="${k}">${v[1]}${v[0]}</a>`).join('');

async function route() {
  const k = (location.hash.slice(2).split('?')[0] || 'dashboard'); const pg = pages[k] || pages.dashboard;
  charts.forEach(c => c.destroy()); charts = [];
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.k === k));
  document.title = pg[0] + ' · DefectIQ';
  try { await pg[2](); } catch (e) { view.innerHTML = `<div class="err"><b>Something went wrong.</b> ${esc(e.message)}</div>`; }
  sideFoot();
}
async function sideFoot() {
  const s = await api('/api/schema').catch(() => ({}));
  $('#sidefoot').innerHTML = s.trained ? `<b>${s.best}</b>Best model · F1 ${f3(s.best_f1)}` : `<b>No model yet</b>Train models to begin`;
}
addEventListener('hashchange', route); route();

/* ---------- Dashboard ---------- */
async function pDash() {
  const d = await api('/api/dashboard');
  const cells = d.cells.map(([n, p, y], i) => `<div class="cell ${y ? 'd' : ''}" style="background:${p == null ? (y ? C.high : '#9FD3CF') : heat(p)};animation-delay:${Math.min(i * 1.6, 700)}ms" title="${esc(n)}${p == null ? '' : ' · risk ' + pct(p)} · ${y ? 'known defect' : 'no known defect'}"></div>`).join('');
  view.innerHTML = head('Dashboard', 'Defect risk across every module in the current dataset.') + (d.trained ? '' : trainNote) + `
  <section class="band"><div><b>${d.total.toLocaleString()}</b><span>Modules analysed</span></div><div><b>${d.defective.toLocaleString()}</b><span>Defective</span></div>
  <div><b>${d.clean.toLocaleString()}</b><span>Non-defective</span></div><div class="hot"><b>${d.trained ? d.high_risk.toLocaleString() : '–'}</b><span>High-risk modules</span></div></section>
  <div class="g2"><div class="panel"><h3>Module map</h3><p class="sub">Each square is one module${d.cells.length < d.total ? ' (a ' + d.cells.length + '-module sample)' : ''}. Colour shows predicted risk; a dot marks a known defect.</p>
  <div class="map">${cells}</div><div class="legend"><span>Low<span class="ramp"></span>High</span><span><i style="background:${C.ink};border-radius:50%"></i>Known defect</span></div></div>
  <div><div class="panel"><h3>Defect distribution</h3><div class="chart" style="height:220px"><canvas id="c1"></canvas></div><p class="sub" style="margin:10px 0 0">${pct(d.defect_pct)} of modules are defective.</p></div>
  <div class="panel"><h3>Predicted risk levels</h3><div class="chart" style="height:200px"><canvas id="c2"></canvas></div></div></div></div>
  <div class="panel"><h3>Highest-risk modules</h3><p class="sub">${d.trained ? 'Scored by ' + d.best + '. Scores on training data run optimistic, so use the Prediction page for new modules.' : 'Train a model to see this list.'}</p>
  ${d.trained ? `<table><tr><th>Module</th><th>Risk score</th><th>Level</th><th>Known defect</th></tr>${d.top.map(t => `<tr><td>${esc(t.name)}</td><td>${pct(t.p)}</td><td>${pill(risk(t.p))}</td><td>${t.y ? 'Yes' : 'No'}</td></tr>`).join('')}</table>` : ''}</div>`;
  mk('c1', { type: 'doughnut', data: { labels: ['Non-defective', 'Defective'], datasets: [{ data: [d.clean, d.defective], backgroundColor: [C.low, C.high], borderWidth: 0 }] }, options: { cutout: '62%', plugins: { legend: { position: 'right' } } } });
  if (d.trained) mk('c2', { type: 'bar', data: { labels: ['Low', 'Medium', 'High'], datasets: [{ data: [d.risk_counts.low, d.risk_counts.medium, d.risk_counts.high], backgroundColor: [C.low, C.mid, C.high] }] }, options: { plugins: { legend: { display: false } } } });
}

/* ---------- Dataset ---------- */
async function pData() {
  const d = await api('/api/dataset');
  view.innerHTML = head('Dataset Management', 'Upload a software-metrics CSV, check its quality and choose the defect column.') + `
  <div class="panel"><label class="drop" id="drop" for="file"><b>Drop a CSV here or click to choose one</b><br><span class="sub">NASA/PROMISE files such as CM1, KC1, PC1 and JM1 work as they are.</span></label><input type="file" id="file" accept=".csv" hidden>
  <div class="row" style="margin-top:14px"><button class="ghost" id="sample">Use sample dataset</button><span class="sub" style="margin:0">Current source: ${esc(d.source)}</span></div></div>
  <div class="g2e"><div class="panel"><h3>Dataset information</h3>
    <div class="stat"><b>${d.rows.toLocaleString()} × ${d.cols}</b><span>Rows × columns · ${d.memory_kb} KB</span></div>
    <div class="stat"><b>${d.duplicates}</b><span>Duplicate rows</span></div><div class="stat"><b>${d.missing_total}</b><span>Missing values</span></div>
    <div class="stat"><label for="tgt">Defect column</label><select id="tgt">${d.columns_all.map(c => `<option ${c === d.target ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select><span>${d.defective} defective · ${d.clean} non-defective</span></div>
    <div class="row" style="margin-top:10px"><button id="clean">Remove duplicates and fill gaps</button><a class="btn ghost" href="/api/dataset/download">Download cleaned CSV</a></div></div>
  <div class="panel"><h3>Columns and missing values</h3><div class="scroll"><table><tr><th>Column</th><th>Type</th><th>Missing</th><th></th></tr>
  ${d.columns.map(c => `<tr><td>${esc(c.name)}</td><td>${c.dtype}</td><td>${c.missing}</td><td><div class="bar"><i style="width:${c.missing_pct * 100}%"></i></div></td></tr>`).join('')}</table></div></div></div>
  <div class="panel"><h3>Preview</h3><p class="sub">First 15 rows.</p><div class="scroll"><table><tr>${d.columns_all.map(c => `<th>${esc(c)}</th>`).join('')}</tr>
  ${d.preview.map(r => `<tr>${d.columns_all.map(c => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</table></div></div>`;
  const up = async f => { const fd = new FormData(); fd.append('file', f); try { await api('/api/dataset/upload', { method: 'POST', body: fd }); toast('Dataset uploaded. Train the models again.'); pData(); } catch (e) { toast(e.message, 1); } };
  $('#file').onchange = e => e.target.files[0] && up(e.target.files[0]);
  const dr = $('#drop'); dr.ondragover = e => { e.preventDefault(); dr.classList.add('over'); }; dr.ondragleave = () => dr.classList.remove('over');
  dr.ondrop = e => { e.preventDefault(); dr.classList.remove('over'); e.dataTransfer.files[0] && up(e.dataTransfer.files[0]); };
  $('#sample').onclick = async () => { await post('/api/dataset/sample'); toast('Sample dataset loaded.'); pData(); };
  $('#tgt').onchange = async e => { await post('/api/dataset/target', { target: e.target.value }); toast('Defect column updated. Train again.'); pData(); };
  $('#clean').onclick = async () => { const r = await post('/api/dataset/clean'); toast(`Removed ${r.removed} duplicate rows and filled missing values.`); pData(); };
}

/* ---------- Prediction ---------- */
async function pPredict() {
  const s = await api('/api/schema');
  view.innerHTML = head('Bug Prediction', 'Enter a module’s metrics to estimate how likely it is to contain a defect.') + (s.trained ? `
  <div class="panel"><div class="g2e" style="grid-template-columns:2fr 1fr"><div><label for="mname">Module name</label><input id="mname" placeholder="e.g. Payment processing"></div>
  <div><label for="mdl">Model</label><select id="mdl">${s.models.map(m => `<option ${m === s.best ? 'selected' : ''} value="${m}">${m}${m === s.best ? ' (best)' : ''}</option>`).join('')}</select></div></div>
  <div class="form">${s.features.map(f => `<div><label for="f_${f}">${esc(nice(f))}</label><input type="number" step="any" id="f_${f}" data-f="${f}" value="${+(+s.medians[f]).toFixed(3)}"></div>`).join('')}</div>
  <button id="go">Predict bug risk</button> <span class="sub">Fields start at the dataset median.</span></div><div id="out"></div>` : trainNote);
  if (!s.trained) return;
  $('#go').onclick = async () => {
    const inputs = {}; document.querySelectorAll('[data-f]').forEach(i => inputs[i.dataset.f] = i.value);
    try {
      const r = await post('/api/predict', { module_name: $('#mname').value, model: $('#mdl').value, inputs });
      $('#out').innerHTML = `<div class="panel result ${r.risk}"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><div class="big">${(r.probability * 100).toFixed(0)}%</div><p class="sub">Predicted defect probability · ${r.model}</p></div>
      <div style="text-align:right"><h3>${r.label ? 'Likely defective' : 'Likely non-defective'}</h3>${pill(r.risk)}</div></div>
      <div class="ruler"><i style="left:${r.probability * 100}%"></i></div><div class="ticks"><span>Low</span><span>Medium</span><span>High</span></div>
      <p><b>Testing recommendation.</b> ${r.advice}</p>
      <h3 style="font-size:16px;margin-top:8px">Why this score</h3><p class="sub">Change in risk if each metric were set to the dataset median. Red bars push risk up.</p>
      <div class="chart" style="height:${40 + r.drivers.length * 30}px"><canvas id="drv"></canvas></div>
      <p class="sub" style="margin:8px 0 0">Decision threshold for this model: ${r.threshold.toFixed(2)} (tuned for recall).</p></div>`;
      charts.forEach(c => c.destroy()); charts = [];
      mk('drv', { type: 'bar', data: { labels: r.drivers.map(d => `${nice(d.feature)} (${d.value ?? '–'} vs median ${+(+d.median).toFixed(2)})`), datasets: [{ data: r.drivers.map(d => d.effect * 100), backgroundColor: r.drivers.map(d => d.effect >= 0 ? C.high : C.low) }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: 'Change in risk (percentage points)' } } } } });
      sideFoot();
    } catch (e) { toast(e.message, 1); }
  };
}

/* ---------- EDA ---------- */
async function pEda() {
  const feat = new URLSearchParams(location.hash.split('?')[1] || '').get('f') || '';
  const d = await api('/api/eda?feature=' + encodeURIComponent(feat));
  const col = v => { const a = Math.abs(v); return v >= 0 ? `rgba(229,72,77,${a})` : `rgba(79,124,172,${a})`; };
  view.innerHTML = head('Data Analysis (EDA)', 'See which metrics separate defective modules from healthy ones.') + `
  <div class="g2e"><div class="panel"><h3>Defect distribution</h3><div class="chart"><canvas id="e1"></canvas></div></div>
  <div class="panel"><h3>Average metric: defective vs non-defective</h3><div class="chart"><canvas id="e2"></canvas></div></div></div>
  <div class="panel"><div class="row" style="justify-content:space-between"><div><h3>Feature distribution</h3><p class="sub">Values above the 99th percentile are grouped in the last bar.</p></div>
  <div style="min-width:240px"><label for="fs">Metric</label><select id="fs">${d.features.map(f => `<option ${f === d.feature ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></div></div>
  <div class="g2e"><div class="chart"><canvas id="e3"></canvas></div><div><h3 style="font-size:15px">Defect rate by ${esc(nice(d.feature))} (lowest to highest fifth)</h3><div class="chart" style="height:250px"><canvas id="e4"></canvas></div></div></div></div>
  <div class="g2e"><div class="panel"><h3>Correlation heatmap</h3><p class="sub">Ten metrics most linked to defects. Red is positive, blue is negative.</p><div class="scroll"><table class="heat"><tr><th></th>${d.corr.labels.map(l => `<th title="${esc(l)}">${esc(l)}</th>`).join('')}</tr>
  ${d.corr.matrix.map((r, i) => `<tr><th style="text-align:right">${esc(d.corr.labels[i])}</th>${r.map(v => `<td style="background:${col(v)};color:${Math.abs(v) > .55 ? '#fff' : C.ink}">${v.toFixed(2)}</td>`).join('')}</tr>`).join('')}</table></div></div>
  <div class="panel"><h3>Outlier detection</h3><p class="sub">Share of values outside 1.5 × the interquartile range.</p><div class="chart" style="height:340px"><canvas id="e5"></canvas></div></div></div>`;
  $('#fs').onchange = e => { location.hash = '#/eda?f=' + encodeURIComponent(e.target.value); };
  mk('e1', { type: 'doughnut', data: { labels: ['Non-defective', 'Defective'], datasets: [{ data: d.counts, backgroundColor: [C.low, C.high], borderWidth: 0 }] }, options: { cutout: '60%', plugins: { legend: { position: 'right' } } } });
  mk('e2', { type: 'bar', data: { labels: d.means.labels.map(nice), datasets: [{ label: 'Non-defective', data: d.means.clean, backgroundColor: C.low }, { label: 'Defective', data: d.means.defective, backgroundColor: C.high }] }, options: { scales: { y: { type: 'logarithmic' } } } });
  const lab = d.hist.edges.slice(0, -1).map(e => +e.toPrecision(3));
  mk('e3', { type: 'bar', data: { labels: lab, datasets: [{ label: 'Non-defective', data: d.hist.clean, backgroundColor: C.low }, { label: 'Defective', data: d.hist.defective, backgroundColor: C.high }] }, options: { scales: { x: { stacked: true, ticks: { maxTicksLimit: 8 } }, y: { stacked: true } } } });
  mk('e4', { type: 'bar', data: { labels: d.rate.map(r => r.range), datasets: [{ data: d.rate.map(r => r.rate * 100), backgroundColor: C.amber }] }, options: { plugins: { legend: { display: false } }, scales: { y: { title: { display: true, text: '% defective' } } } } });
  mk('e5', { type: 'bar', data: { labels: d.outliers.map(o => nice(o.feature)), datasets: [{ data: d.outliers.map(o => o.pct * 100), backgroundColor: C.blue }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: '% outliers' } } } } });
}

/* ---------- Training ---------- */
async function pTrain() {
  const m = await api('/api/models');
  view.innerHTML = head('Model Training & Comparison', 'Train four algorithms on the same split, with the class-imbalance strategy and tuning you choose.') + `
  <div class="panel"><div class="row" style="align-items:flex-end"><div style="width:190px"><label for="ts">Test split</label><select id="ts"><option value="0.2">80% train / 20% test</option><option value="0.25">75% / 25%</option><option value="0.3">70% / 30%</option></select></div>
  <div style="width:230px"><label for="im">Class imbalance</label><select id="im"><option value="class_weight">Class weights</option><option value="oversample">Random oversampling</option><option value="none">No handling</option></select></div>
  <label style="display:flex;gap:8px;align-items:center;margin:0 0 10px"><input type="checkbox" id="tn" style="width:auto"> Tune hyperparameters</label>
  <button id="tr">Train and compare models</button></div>
  <p class="sub" id="trs" style="margin:12px 0 0">Preprocessing (median imputation, scaling) is fitted on training data only. Oversampling happens inside each cross-validation fold. Tuning runs a randomised search and can take a few minutes on large datasets.</p></div><div id="res"></div>`;
  const show = m => {
    if (!m.results) return;
    const R = m.results, names = Object.keys(R);
    $('#res').innerHTML = `<div class="panel"><h3>Results on the held-out test set</h3><p class="sub">${m.n_train} training and ${m.n_test} test modules · ${m.positives} of ${m.total} defective · imbalance: ${m.imbalance.replace('_', ' ')} · tuning: ${m.tuned ? 'on' : 'off'} · run ${m.run_id}</p>
    <div class="scroll"><table><tr><th>Model</th><th>Accuracy</th><th>Precision</th><th>Recall</th><th>F1</th><th>ROC AUC</th><th>CV F1 (mean ± sd)</th><th>Tuned threshold</th><th>Recall at threshold</th><th>Time</th></tr>
    ${names.map(n => { const r = R[n]; return `<tr><td><b>${n}</b>${n === m.best ? '<span class="best">Best F1</span>' : ''}</td><td>${f3(r.accuracy)}</td><td>${f3(r.precision)}</td><td>${f3(r.recall)}</td><td>${f3(r.f1)}</td><td>${f3(r.roc_auc)}</td><td>${f3(r.cv_f1_mean)} ± ${f3(r.cv_f1_std)}</td><td>${r.threshold.toFixed(2)}</td><td>${f3(r.tuned.recall)}</td><td>${r.seconds}s</td></tr>`; }).join('')}</table></div>
    <p class="sub" style="margin-top:12px">Precision, recall and F1 describe the defective class at the default 0.5 threshold. The tuned threshold maximises F2, which weighs recall twice as much as precision.</p></div>
    ${m.tuned ? `<div class="panel"><h3>Best hyperparameters found</h3><table><tr><th>Model</th><th>Parameters</th></tr>${names.map(n => `<tr><td>${n}</td><td>${Object.entries(R[n].params).map(([k, v]) => k.replace('clf__', '') + ' = ' + (typeof v === 'number' ? +v.toPrecision(3) : v)).join(', ')}</td></tr>`).join('')}</table></div>` : ''}
    <div class="panel"><h3>Metric comparison</h3><div class="chart"><canvas id="t1"></canvas></div></div>`;
    mk('t1', { type: 'bar', data: { labels: names, datasets: [['accuracy', C.ink], ['precision', C.blue], ['recall', C.amber], ['f1', C.low]].map(([k, c]) => ({ label: k === 'f1' ? 'F1' : k[0].toUpperCase() + k.slice(1), data: names.map(n => R[n][k]), backgroundColor: c })) }, options: { scales: { y: { min: 0, max: 1 } } } });
  };
  show(m);
  $('#tr').onclick = async e => {
    e.target.disabled = true; $('#trs').textContent = 'Training… please wait.';
    try { const r = await post('/api/train', { test_size: $('#ts').value, imbalance: $('#im').value, tune: $('#tn').checked }); charts.forEach(c => c.destroy()); charts = []; show(r); toast('Training complete. Best model: ' + r.best); sideFoot(); $('#trs').textContent = 'Done. Compare this run with earlier ones on the Experiments page.'; }
    catch (er) { toast(er.message, 1); $('#trs').textContent = 'Training failed.'; }
    e.target.disabled = false;
  };
}

/* ---------- Performance ---------- */
async function pPerf() {
  const m = await api('/api/models');
  if (!m.results) { view.innerHTML = head('Model Performance', 'Evaluate how well each model predicts defects.') + trainNote; return; }
  const names = Object.keys(m.results); let cur = m.best;
  view.innerHTML = head('Model Performance', 'Evaluate prediction quality on data the models have never seen.') + `<div class="tabs" id="tabs">${names.map(n => `<button data-n="${n}">${n}</button>`).join('')}</div><div id="pf"></div>`;
  function draw() {
    charts.forEach(c => c.destroy()); charts = [];
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.n === cur));
    const r = m.results[cur], [[tn, fp], [fn, tp]] = r.cm, rp = r.report;
    $('#pf').innerHTML = `<section class="band"><div><b>${pct(r.accuracy)}</b><span>Accuracy</span></div><div><b>${pct(r.precision)}</b><span>Precision</span></div><div class="hot"><b>${pct(r.recall)}</b><span>Recall (defective)</span></div><div><b>${pct(r.f1)}</b><span>F1-score</span></div></section>
    <div class="g2e"><div class="panel"><h3>Confusion matrix</h3><p class="sub">Rows are the actual class, columns the prediction.</p><div class="cm"><div class="h"></div><div class="h">Predicted clean</div><div class="h">Predicted defective</div>
    <div class="h">Actual clean</div><div style="background:#CDEBE8">${tn}<small>correct</small></div><div style="background:#FBE0E1">${fp}<small>false alarm</small></div>
    <div class="h">Actual defective</div><div style="background:#FBE0E1">${fn}<small>missed defect</small></div><div style="background:#CDEBE8">${tp}<small>caught</small></div></div></div>
    <div class="panel"><h3>ROC curve</h3><p class="sub">${cur} · AUC ${f3(r.roc_auc)} (dashed line is random guessing)</p><div class="chart" style="height:260px"><canvas id="p1"></canvas></div></div></div>
    <div class="g2e"><div class="panel"><h3>Feature importance</h3><p class="sub">Top metrics driving ${cur}.</p><div class="chart" style="height:340px"><canvas id="p2"></canvas></div></div>
    <div class="panel"><h3>Classification report</h3><table><tr><th></th><th>Precision</th><th>Recall</th><th>F1</th><th>Support</th></tr>
    ${[['0', 'Non-defective'], ['1', 'Defective'], ['macro avg', 'Macro average'], ['weighted avg', 'Weighted average']].map(([k, l]) => `<tr><td>${l}</td><td>${f3(rp[k].precision)}</td><td>${f3(rp[k].recall)}</td><td>${f3(rp[k]['f1-score'])}</td><td>${rp[k].support}</td></tr>`).join('')}</table>
    <p class="sub" style="margin-top:10px">Overall accuracy: ${f3(rp.accuracy)}</p></div></div>`;
    const cs = { 'Logistic Regression': C.blue, 'Decision Tree': C.mid, 'Random Forest': C.low, 'Support Vector Machine': C.high };
    mk('p1', { type: 'scatter', data: { datasets: [...names.map(n => ({ label: n, showLine: true, pointRadius: 0, borderWidth: n === cur ? 3 : 1.2, borderColor: cs[n], data: m.results[n].roc.fpr.map((x, i) => ({ x, y: m.results[n].roc.tpr[i] })) })), { label: 'Random', showLine: true, pointRadius: 0, borderDash: [5, 5], borderColor: '#999', borderWidth: 1, data: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }] }, options: { scales: { x: { min: 0, max: 1, title: { display: true, text: 'False positive rate' } }, y: { min: 0, max: 1, title: { display: true, text: 'True positive rate' } } }, plugins: { legend: { labels: { boxWidth: 10 } } } } });
    mk('p2', { type: 'bar', data: { labels: r.importance.map(i => nice(i.feature)), datasets: [{ data: r.importance.map(i => i.value), backgroundColor: C.amber }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
  }
  $('#tabs').onclick = e => { if (e.target.dataset.n) { cur = e.target.dataset.n; draw(); } };
  draw();
}

/* ---------- History ---------- */
async function pHist() {
  view.innerHTML = head('Prediction History & Reports', 'Every prediction you make is saved in a local SQLite database.') + `
  <div class="panel"><div class="row"><div style="flex:1;min-width:200px"><label for="q">Search module</label><input id="q" placeholder="Module name"></div>
  <div style="width:170px"><label for="rk">Risk level</label><select id="rk"><option value="">All levels</option><option>low</option><option>medium</option><option>high</option></select></div>
  <a class="btn" id="csv" href="/api/history.csv" style="margin-top:18px">Download CSV report</a><button class="ghost" id="clr" style="margin-top:18px">Clear history</button></div></div>
  <div class="g2" style="grid-template-columns:2fr 1fr"><div class="panel"><div class="scroll" id="tbl"></div></div><div class="panel"><h3>Risk history</h3><div class="chart"><canvas id="h1"></canvas></div></div></div>`;
  const load = async () => {
    const qs = new URLSearchParams({ q: $('#q').value, risk: $('#rk').value }); $('#csv').href = '/api/history.csv?' + qs;
    const { rows } = await api('/api/history?' + qs);
    $('#tbl').innerHTML = rows.length ? `<table><tr><th>Module</th><th>Date</th><th>Model</th><th>Class</th><th>Probability</th><th>Risk</th></tr>${rows.map(r => `<tr><td>${esc(r.module_name)}</td><td>${r.created_at.replace('T', ' ')}</td><td>${r.model}</td><td>${r.label ? 'Defective' : 'Non-defective'}</td><td>${pct(r.probability)}</td><td>${pill(r.risk)}</td></tr>`).join('')}</table>` : `<p class="sub">No predictions yet. Run one from <a href="#/predict">Bug Prediction</a>.</p>`;
    charts.forEach(c => c.destroy()); charts = [];
    const cnt = ['low', 'medium', 'high'].map(k => rows.filter(r => r.risk === k).length);
    mk('h1', { type: 'bar', data: { labels: ['Low', 'Medium', 'High'], datasets: [{ data: cnt, backgroundColor: [C.low, C.mid, C.high] }] }, options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { precision: 0 } } } } });
  };
  $('#q').oninput = load; $('#rk').onchange = load;
  $('#clr').onclick = async () => { if (confirm('Delete all saved predictions?')) { await api('/api/history', { method: 'DELETE' }); load(); } };
  load();
}

/* ---------- About ---------- */
async function pAbout() {
  view.innerHTML = head('About DefectIQ', 'A machine-learning tool that ranks software modules by defect risk, so testing time goes where it matters most.') + `
  <div class="g2e"><div class="panel"><h3>Problem</h3><p>Large applications have thousands of modules, and testing all of them equally is slow and costly. Complex, frequently changed modules tend to hold more defects. DefectIQ learns that pattern from past modules and flags the risky ones before release.</p>
  <h3 style="margin-top:18px">What it does not do</h3><p>It estimates risk from metrics. It does not prove a bug exists or locate the faulty line of code.</p></div>
  <div class="panel"><h3>Technology stack</h3><p>Python, Flask, pandas, NumPy, scikit-learn, joblib, SQLite, Chart.js, and plain HTML, CSS and JavaScript.</p>
  <h3 style="margin-top:18px">Algorithms</h3><p>Logistic Regression, Decision Tree, Random Forest and Support Vector Machine, each inside a pipeline of median imputation and standard scaling. Imbalance is handled by class weights or fold-safe oversampling, hyperparameters by randomised search, and the decision threshold is tuned on a validation split for recall.</p></div>
  <div class="panel"><h3>Dataset</h3><p>Any CSV of numeric software metrics with a defect column. Built for the NASA MDP / PROMISE benchmarks (CM1, KC1, PC1, JM1). A synthetic sample dataset is included so the app runs immediately.</p></div>
  <div class="panel"><h3>Future enhancements</h3><p>SMOTE oversampling, SHAP explanations, cross-project validation, drift monitoring, and Git-history metric extraction.</p></div></div>`;
}

/* ---------- Batch prediction ---------- */
async function pBatch() {
  const sc = await api('/api/schema');
  view.innerHTML = head('Batch Prediction', 'Score a whole CSV of modules and get them ranked from highest to lowest risk.') + (sc.trained ? `
  <div class="panel"><label class="drop" for="bf"><b>Choose a CSV of modules to score</b><br><span class="sub">It needs the same metric columns as the training data (${sc.features.slice(0, 5).map(esc).join(', ')}…). The defect column is not needed.</span></label><input type="file" id="bf" accept=".csv" hidden>
  <div class="row" style="margin-top:14px"><div style="width:240px"><label for="bm">Model</label><select id="bm">${sc.models.map(m => `<option ${m === sc.best ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div></div><div id="bo"></div>` : trainNote);
  if (!sc.trained) return;
  $('#bf').onchange = async e => {
    const fd = new FormData(); fd.append('file', e.target.files[0]); fd.append('model', $('#bm').value);
    try {
      const r = await api('/api/batch', { method: 'POST', body: fd });
      $('#bo').innerHTML = `<section class="band"><div><b>${r.total.toLocaleString()}</b><span>Modules scored</span></div><div><b>${r.counts.low}</b><span>Low risk</span></div><div><b>${r.counts.medium}</b><span>Medium risk</span></div><div class="hot"><b>${r.counts.high}</b><span>High risk</span></div></section>
      ${r.missing.length ? `<div class="note">These trained columns were missing and filled with the training median: ${r.missing.map(esc).join(', ')}.</div>` : ''}
      <div class="panel"><div class="row" style="justify-content:space-between"><div><h3>Top 50 riskiest modules</h3><p class="sub">Test these first.</p></div><a class="btn" href="/api/batch/download">Download all scores (CSV)</a></div>
      <div class="scroll"><table><tr><th>Module</th><th>Risk score</th><th>Level</th><th>Predicted</th></tr>${r.rows.map(x => `<tr><td>${esc(x.name)}</td><td>${pct(x.p)}</td><td>${pill(x.risk)}</td><td>${x.label ? 'Defective' : 'Non-defective'}</td></tr>`).join('')}</table></div></div>`;
    } catch (er) { toast(er.message, 1); }
  };
}

/* ---------- Experiments / registry ---------- */
async function pExp() {
  const { runs, active } = await api('/api/registry');
  view.innerHTML = head('Experiments', 'Every training run is saved. Compare runs, then activate the one you want the app to use.') + (runs.length ? `
  <div class="panel"><div class="scroll"><table><tr><th>Run</th><th>Dataset</th><th>Imbalance</th><th>Tuned</th><th>Best model</th><th>Best F1</th><th>Recall</th><th>AUC</th><th></th></tr>
  ${runs.map(r => { const b = r.scores[r.best]; return `<tr><td>${r.trained_at.replace('T', ' ')}</td><td>${esc(r.source)}</td><td>${r.imbalance.replace('_', ' ')}</td><td>${r.tuned ? 'Yes' : 'No'}</td><td>${r.best}</td><td>${f3(b.f1)}</td><td>${f3(b.recall)}</td><td>${f3(b.roc_auc)}</td><td>${r.id === active ? '<span class="best">Active</span>' : `<button class="ghost" data-id="${r.id}" style="padding:4px 12px">Activate</button>`}</td></tr>`; }).join('')}</table></div></div>
  <div class="panel"><h3>F1 of the best model across runs</h3><div class="chart" style="height:260px"><canvas id="x1"></canvas></div></div>` : trainNote);
  if (!runs.length) return;
  const rr = [...runs].reverse();
  mk('x1', { type: 'line', data: { labels: rr.map(r => r.trained_at.slice(5).replace('T', ' ')), datasets: [{ label: 'F1', data: rr.map(r => r.scores[r.best].f1), borderColor: C.low, backgroundColor: C.low }, { label: 'Recall', data: rr.map(r => r.scores[r.best].recall), borderColor: C.amber, backgroundColor: C.amber }] }, options: { scales: { y: { min: 0, max: 1 } } } });
  view.onclick = async e => { const id = e.target.dataset && e.target.dataset.id; if (id) { await post('/api/registry/activate', { id }); toast('Run activated.'); pExp(); sideFoot(); } };
}

/* ---------- Threshold lab ---------- */
async function pThresh() {
  const m = await api('/api/models');
  if (!m.results) { view.innerHTML = head('Threshold Lab', 'Trade precision against recall.') + trainNote; return; }
  const names = Object.keys(m.results); let cur = m.best, ch = null;
  view.innerHTML = head('Threshold Lab', 'A model outputs a probability. The threshold decides what counts as defective. Lower it to catch more defects at the cost of more false alarms.') + `
  <div class="panel"><div class="row" style="align-items:flex-end"><div style="width:240px"><label for="tm">Model</label><select id="tm">${names.map(n => `<option ${n === cur ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
  <div style="flex:1;min-width:260px"><label for="tt">Decision threshold: <b id="tv"></b></label><input type="range" id="tt" min="0.05" max="0.95" step="0.01" style="padding:0"></div><button class="ghost" id="rc">Use recommended</button></div></div><div id="tb"></div>`;
  async function upd(reset) {
    const rec = m.results[cur].threshold; if (reset) $('#tt').value = rec;
    const t = +$('#tt').value; $('#tv').textContent = t.toFixed(2) + (Math.abs(t - rec) < .005 ? ' (recommended)' : '');
    const r = await api(`/api/threshold?model=${encodeURIComponent(cur)}&t=${t}`), a = r.at, [[tn, fp], [fn, tp]] = a.cm;
    $('#tb').innerHTML = `<section class="band"><div><b>${pct(a.accuracy)}</b><span>Accuracy</span></div><div><b>${pct(a.precision)}</b><span>Precision</span></div><div class="hot"><b>${pct(a.recall)}</b><span>Recall (defective)</span></div><div><b>${pct(a.f1)}</b><span>F1-score</span></div></section>
    <div class="g2e"><div class="panel"><h3>Confusion matrix</h3><p class="sub">${fn} defective modules missed, ${fp} false alarms.</p><div class="cm"><div class="h"></div><div class="h">Predicted clean</div><div class="h">Predicted defective</div>
    <div class="h">Actual clean</div><div style="background:#CDEBE8">${tn}<small>correct</small></div><div style="background:#FBE0E1">${fp}<small>false alarm</small></div>
    <div class="h">Actual defective</div><div style="background:#FBE0E1">${fn}<small>missed defect</small></div><div style="background:#CDEBE8">${tp}<small>caught</small></div></div></div>
    <div class="panel"><h3>Precision, recall and F1 by threshold</h3><div class="chart"><canvas id="th"></canvas></div></div></div>`;
    const sw = r.sweep, line = (l, k, c) => ({ label: l, showLine: true, pointRadius: 0, borderColor: c, data: sw.t.map((x, i) => ({ x, y: sw[k][i] })) });
    if (ch) { ch.destroy(); charts = charts.filter(c => c !== ch); }
    mk('th', { type: 'scatter', data: { datasets: [line('Precision', 'precision', C.blue), line('Recall', 'recall', C.amber), line('F1', 'f1', C.low), { label: 'Chosen threshold', showLine: true, pointRadius: 0, borderColor: C.ink, borderDash: [4, 4], data: [{ x: t, y: 0 }, { x: t, y: 1 }] }] }, options: { animation: false, scales: { x: { min: .05, max: .95, title: { display: true, text: 'Threshold' } }, y: { min: 0, max: 1 } } } });
    ch = charts[charts.length - 1];
  }
  $('#tm').onchange = e => { cur = e.target.value; upd(true); };
  $('#tt').oninput = () => upd(false); $('#rc').onclick = () => upd(true);
  upd(true);
}
