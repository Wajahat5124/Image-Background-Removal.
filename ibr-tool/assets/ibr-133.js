/* IBR Tool — runs 100% in the visitor's browser.
   Background removal engine: @imgly/background-removal v1.7.0 (ISNet) by IMG.LY, AGPL-3.0,
   self-hosted in this plugin. No image is ever uploaded to any server. */
const $ = (id) => document.getElementById(id);
/* v1.3.0: resilient loader for engine resource chunks — shared hosts and flaky
   connections can reset bursts of parallel fetches ("Failed to fetch").
   Throttle chunk downloads to 4 at a time and retry each up to 3 times. */
(function installFetchGuard() {
  const origFetch = window.fetch.bind(window);
  let active = 0;
  const waiters = [];
  const acquire = () => new Promise((res) => {
    if (active < 4) { active++; res(); } else waiters.push(res);
  });
  const release = () => {
    const next = waiters.shift();
    if (next) next(); else active--;
  };
  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    if (!url.includes("/ibr-tool/assets/resources/") && !url.includes("staticimgly.com")) return origFetch(input, init);
    await acquire();
    try {
      let lastErr;
      for (let attempt = 0; attempt < 3; attempt++) {
        try { return await origFetch(input, init); }
        catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 600 * (attempt + 1))); }
      }
      window.__ibrLastFail = url;
      throw lastErr;
    } finally { release(); }
  };
})();

const drop = $('ibrDrop'), fileInput = $('ibrFile'), itemsEl = $('ibrItems'),
      errEl = $('ibrErr'), progEl = $('ibrProg'), fillEl = $('ibrFill'),
      pTextEl = $('ibrPText'), counterEl = $('ibrCounter'), clearBtn = $('ibrClear'),
      modelSel = $('ibrModel');

const MAX_BYTES = 12 * 1024 * 1024, MAX_PIXELS = 25 * 1000 * 1000, DAILY = 10;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const LS_KEY = 'ibr_usage_v1';

function todayStr(){ const d = new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function getUsage(){ try{ const u = JSON.parse(localStorage.getItem(LS_KEY)); if(u && u.date === todayStr()) return u; }catch(e){} return {date: todayStr(), count: 0}; }
function setUsage(u){ try{ localStorage.setItem(LS_KEY, JSON.stringify(u)); }catch(e){} }
function leftToday(){ return Math.max(0, DAILY - getUsage().count); }
function renderCounter(){
  const left = leftToday();
  counterEl.textContent = left > 0 ? left + ' of ' + DAILY + ' free left today' : 'Daily limit reached — resets at midnight';
  drop.style.opacity = left > 0 ? '1' : '.5';
}
function showErr(msg){ errEl.textContent = msg; errEl.style.display = msg ? 'block' : 'none'; }
function fmtSize(b){ return b > 1048576 ? (b/1048576).toFixed(1)+' MB' : Math.max(1, Math.round(b/1024))+' KB'; }

let removeBackgroundFn = null, loadingEngine = null;
const ENGINE_URL = new URL('engine/imgly.js', document.currentScript ? document.currentScript.src : import.meta.url).href;
const RESOURCES_URL = new URL('resources/', new URL(ENGINE_URL).href.replace(/engine\/[^/]*$/, '')).href;
const CDN_RESOURCES_URL = 'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/';
async function ibrProbe() {
  const one = async (u) => { try { const r = await fetch(u, { method: 'GET' }); return r.status; } catch (e) { return 'unreachable'; } };
  const a = await one(RESOURCES_URL + 'resources.json');
  const b = await one(CDN_RESOURCES_URL + 'resources.json');
  return 'connection check — this site: ' + a + ' · backup server: ' + b;
}
async function loadEngine(){
  if(removeBackgroundFn) return removeBackgroundFn;
  if(!loadingEngine){
    loadingEngine = import(ENGINE_URL)
      .then(m => { removeBackgroundFn = m.removeBackground || m.default; if(typeof removeBackgroundFn !== 'function') throw new Error('Engine loaded but removeBackground is missing'); return removeBackgroundFn; })
      .catch(e => { loadingEngine = null; throw e; });
  }
  return loadingEngine;
}

const queue = [];
let processing = false, nextId = 1;

function addFiles(fileList){
  showErr('');
  const files = [...fileList];
  if(!files.length) return;
  const problems = [];
  for(const f of files){
    if(queue.filter(q => q.status === 'queued' || q.status === 'working').length + 1 > leftToday() && leftToday() === 0){
      problems.push('Daily limit reached — your 10 free images reset at midnight.'); break;
    }
    if(!TYPES.includes(f.type)){ problems.push(f.name + ': only JPG, PNG or WebP images are supported.'); continue; }
    if(f.size > MAX_BYTES){ problems.push(f.name + ': ' + fmtSize(f.size) + ' is over the 12 MB limit.'); continue; }
    const item = { id: nextId++, file: f, url: URL.createObjectURL(f), status: 'queued',
                   resultBlob: null, resultUrl: null, colourBlob: null, colour: 'transparent', el: null };
    queue.push(item); renderItem(item);
  }
  if(problems.length) showErr(problems.join(' '));
  clearBtn.disabled = queue.length === 0;
  processQueue();
}

function renderItem(item){
  const el = document.createElement('div'); el.className = 'ibr-item'; item.el = el;
  el.innerHTML =
    '<img class="ibr-thumb" alt="">' +
    '<div><h4></h4><div class="ibr-meta"></div><div class="ibr-status work">Waiting…</div></div>' +
    '<div class="ibr-result" style="display:none">' +
      '<div class="ibr-compare"><img class="ibr-orig" alt="Original"><div class="ibr-top ibr-checker"><img class="ibr-res" alt="Background removed"></div></div>' +
      '<input type="range" class="ibr-range" min="0" max="100" value="100" aria-label="Before and after slider">' +
      '<div class="ibr-swatches"><span style="font-weight:600;font-size:14.5px">Background:</span>' +
        '<button type="button" class="ibr-swatch trans" data-colour="transparent" aria-pressed="true" title="Transparent"></button>' +
        '<button type="button" class="ibr-swatch" data-colour="#ffffff" style="background:#ffffff" aria-pressed="false" title="White"></button>' +
        '<button type="button" class="ibr-swatch" data-colour="#000000" style="background:#000000" aria-pressed="false" title="Black"></button>' +
        '<input type="color" class="ibr-swatch" data-colour="custom" value="#0d9488" title="Custom colour" style="padding:2px">' +
        '<span class="ibr-meta">— applies to the download</span></div>' +
      '<div class="ibr-row"><button type="button" class="ibr-btn ibr-dl">Download PNG</button>' +
      '<button type="button" class="ibr-btn ibr-btn-ghost ibr-del">Delete</button></div>' +
    '</div>';
  el.querySelector('.ibr-thumb').src = item.url;
  el.querySelector('h4').textContent = item.file.name;
  el.querySelector('.ibr-meta').textContent = fmtSize(item.file.size) + ' · ' + item.file.type.replace('image/','').toUpperCase();
  itemsEl.prepend(el);
}

function setStatus(item, txt, cls){ const s = item.el.querySelector('.ibr-status'); s.textContent = txt; s.className = 'ibr-status ' + (cls || ''); }

async function processQueue(){
  if(processing) return;
  const item = queue.find(q => q.status === 'queued');
  if(!item) { renderCounter(); return; }
  if(leftToday() <= 0){ setStatus(item, 'Daily limit reached — resets at midnight.', 'fail'); item.status = 'blocked'; processQueue(); return; }
  processing = true; item.status = 'working';
  setStatus(item, 'Working…', 'work');
  progEl.style.display = 'block'; fillEl.style.width = '0%';
  pTextEl.textContent = 'Starting the AI engine… (first use downloads the model once)';
  const t0 = Date.now();
  try{
    const fn = await loadEngine();
    const runWith = (publicPath) => fn(item.file, {
      publicPath,
      model: modelSel.value,
      output: { format: 'image/png', quality: 1, type: 'foreground' },
      progress: (key, current, total) => {
        if(key.startsWith('fetch') && total > 0){
          const pct = Math.round(current / total * 100);
          fillEl.style.width = pct + '%';
          pTextEl.textContent = 'Downloading the AI model (one time only): ' + pct + '%';
        } else if(key.startsWith('compute')){
          fillEl.style.width = '100%';
          pTextEl.textContent = 'Removing the background on your device…';
        }
      }
    });
    let blob;
    try { blob = await runWith(RESOURCES_URL); }
    catch (e1) {
      if (!/fetch/i.test((e1 && e1.message) || '')) throw e1;
      pTextEl.textContent = 'The model could not be loaded from this site — retrying via the backup server…';
      blob = await runWith(CDN_RESOURCES_URL);
    }
    item.resultBlob = blob; item.resultUrl = URL.createObjectURL(blob);
    item.status = 'done';
    const u = getUsage(); u.count += 1; setUsage(u);
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    setStatus(item, 'Done in ' + secs + 's — full resolution, no watermark.', 'ok');
    showResult(item);
  }catch(e){
    item.status = 'failed';
    setStatus(item, 'Sorry — this image could not be processed on this device. Try Fast mode, a smaller image, or a newer browser.', 'fail');
    const det = document.createElement('div');
    det.className = 'ibr-meta'; det.style.color = '#b91c1c';
    det.textContent = 'Details: ' + (e && e.message ? e.message : String(e));
    item.el.appendChild(det);
    if (window.__ibrLastFail) det.textContent += ' · failed at: …' + String(window.__ibrLastFail).slice(-52);
    ibrProbe().then((t) => { det.textContent += ' · ' + t; }).catch(() => {});
    console.error(e);
  }
  progEl.style.display = 'none';
  processing = false; renderCounter(); processQueue();
}

function showResult(item){
  const res = item.el.querySelector('.ibr-result'); res.style.display = 'block';
  res.querySelector('.ibr-orig').src = item.url;
  const resImg = res.querySelector('.ibr-res'); resImg.src = item.resultUrl;
  const top = res.querySelector('.ibr-top');
  res.querySelector('.ibr-range').addEventListener('input', (e) => { top.style.clipPath = 'inset(0 ' + (100 - e.target.value) + '% 0 0)'; });
  res.querySelectorAll('.ibr-swatch').forEach(sw => {
    sw.addEventListener('click', () => { selectColour(item, sw.dataset.colour === 'custom' ? sw.value : sw.dataset.colour, sw); });
    if(sw.dataset.colour === 'custom') sw.addEventListener('input', () => selectColour(item, sw.value, sw));
  });
  res.querySelector('.ibr-dl').addEventListener('click', () => download(item));
  res.querySelector('.ibr-del').addEventListener('click', () => deleteItem(item));
}

function selectColour(item, colour, swEl){
  item.colour = colour; item.colourBlob = null;
  item.el.querySelectorAll('.ibr-swatch').forEach(s => s.setAttribute('aria-pressed', s === swEl ? 'true' : 'false'));
  const top = item.el.querySelector('.ibr-top');
  top.classList.toggle('ibr-checker', colour === 'transparent');
  top.style.background = colour === 'transparent' ? '' : colour;
}

async function download(item){
  let blob = item.resultBlob, name = item.file.name.replace(/\.[^.]+$/, '') + '-no-background.png';
  if(item.colour !== 'transparent'){
    if(!item.colourBlob){
      const img = new Image();
      await new Promise((res2, rej) => { img.onload = res2; img.onerror = rej; img.src = item.resultUrl; });
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d'); ctx.fillStyle = item.colour; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
      item.colourBlob = await new Promise(r => c.toBlob(r, 'image/png'));
    }
    blob = item.colourBlob;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function deleteItem(item){
  if(item.url) URL.revokeObjectURL(item.url);
  if(item.resultUrl) URL.revokeObjectURL(item.resultUrl);
  item.el.remove();
  const i = queue.indexOf(item); if(i >= 0) queue.splice(i, 1);
  clearBtn.disabled = queue.length === 0;
}

drop.addEventListener('click', () => fileInput.click());
drop.addEventListener('keydown', (e) => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); fileInput.click(); } });
$('ibrBrowse').addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
fileInput.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value = ''; });
['dragover','dragenter'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('ibr-over'); }));
['dragleave','drop'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('ibr-over'); }));
drop.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));
document.addEventListener('paste', (e) => { if(e.clipboardData && e.clipboardData.files.length) addFiles(e.clipboardData.files); });
clearBtn.addEventListener('click', () => { [...queue].forEach(deleteItem); showErr(''); progEl.style.display = 'none'; });
renderCounter();