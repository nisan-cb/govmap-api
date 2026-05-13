import './style.css';

/**
 * Environment configuration.
 *
 * Each environment has its own GovMap host and API token. The GovMap script
 * bundle (govmap.api.js) bakes its backend host at build time, so to switch
 * environments we reload the script from the matching host.
 *
 * Tokens default to the placeholders below and can be overridden via .env:
 *   VITE_GOVMAP_TOKEN_DEV / VITE_GOVMAP_TOKEN_STAGE /
 *   VITE_GOVMAP_TOKEN_PROD / VITE_GOVMAP_TOKEN_LOCALHOST
 */
const ENVIRONMENTS = {
  dev: {
    label: 'Dev',
    host: 'https://dev.govmap.gov.il',
    token: import.meta.env.VITE_GOVMAP_TOKEN_DEV || 'PUT_DEV_TOKEN_HERE',
  },
  stage: {
    label: 'Stage',
    host: 'https://stage.govmap.gov.il',
    token: import.meta.env.VITE_GOVMAP_TOKEN_STAGE || 'PUT_STAGE_TOKEN_HERE',
  },
  prod: {
    label: 'Production',
    host: 'https://govmap.gov.il',
    token: import.meta.env.VITE_GOVMAP_TOKEN_PROD || 'PUT_PROD_TOKEN_HERE',
  },
  localhost: {
    label: 'Localhost',
    host: import.meta.env.VITE_GOVMAP_HOST_LOCALHOST || 'http://localhost:8080',
    token: import.meta.env.VITE_GOVMAP_TOKEN_LOCALHOST || 'PUT_LOCALHOST_TOKEN_HERE',
  },
};

const DEFAULT_ENV = import.meta.env.VITE_GOVMAP_DEFAULT_ENV || 'dev';

const envSelect = document.getElementById('env-select');
const tokenDisplay = document.getElementById('token-display');
const searchInput = document.getElementById('search-input');
const searchStatus = document.getElementById('search-status');
const resultsEl = document.getElementById('results');

let currentEnv = DEFAULT_ENV in ENVIRONMENTS ? DEFAULT_ENV : 'dev';
let scriptLoadPromise = null;
let currentScriptEl = null;
let searchSeq = 0; // ignore stale responses

for (const [key, cfg] of Object.entries(ENVIRONMENTS)) {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = cfg.label;
  if (key === currentEnv) opt.selected = true;
  envSelect.appendChild(opt);
}

envSelect.addEventListener('change', () => {
  currentEnv = envSelect.value;
  syncEnvDetails();
  resetUi();
  loadGovmapScript();
});

searchInput.addEventListener('input', onSearchInput);

function setStatus(msg, isError = false) {
  searchStatus.textContent = msg;
  searchStatus.classList.toggle('error', !!isError);
}

function resetUi() {
  resultsEl.innerHTML = '';
  setStatus('');
}

function syncEnvDetails() {
  tokenDisplay.value = ENVIRONMENTS[currentEnv].token;
}

/**
 * (Re)load the GovMap script bundle for the currently selected environment.
 * The script exposes a global `govmap` instance with `.search()` and
 * `.getSearchResultData()`.
 */
function loadGovmapScript() {
  const { host } = ENVIRONMENTS[currentEnv];
  const url = `${host}/govmap/api/govmap.api.js`;

  if (currentScriptEl) {
    currentScriptEl.remove();
    currentScriptEl = null;
  }
  try { delete window.govmap; } catch { window.govmap = undefined; }

  setStatus(`Loading GovMap API from ${host}…`);

  scriptLoadPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = url;
    s.async = false;
    s.onload = () => {
      if (!window.govmap) {
        reject(new Error('govmap global not found after script load'));
        return;
      }
      setStatus(`Ready (${ENVIRONMENTS[currentEnv].label})`);
      resolve(window.govmap);
    };
    s.onerror = () => reject(new Error(`Failed to load ${url}`));
    document.head.appendChild(s);
    currentScriptEl = s;
  });

  scriptLoadPromise.catch((err) => setStatus(err.message, true));
  return scriptLoadPromise;
}

async function onSearchInput() {
  const text = searchInput.value.trim();
  resultsEl.innerHTML = '';

  if (!text) {
    setStatus('');
    return;
  }

  const mySeq = ++searchSeq;
  setStatus('Searching…');

  try {
    const govmap = await scriptLoadPromise;
    const { token } = ENVIRONMENTS[currentEnv];
    // `govmap.search` is internally debounced (~300ms) by the lib.
    const res = await govmap.search({ searchText: text, apiKey: token });

    if (mySeq !== searchSeq) return; // stale

    const results = Array.isArray(res?.results) ? res.results : [];
    setStatus(`${results.length} result${results.length === 1 ? '' : 's'}`);
    renderResults(results);
  } catch (err) {
    if (mySeq !== searchSeq) return;
    setStatus(`Search failed: ${err?.message || err}`, true);
  }
}

function renderResults(results) {
  resultsEl.innerHTML = '';
  for (const item of results) {
    const card = document.createElement('div');
    card.className = 'result-card';

    const header = document.createElement('button');
    header.className = 'result-header';
    header.type = 'button';
    const label = item.text || item.originalText || item.id || '(no label)';
    const sub = [item.type, item.subTypeText].filter(Boolean).join(' • ');
    header.innerHTML =
      `<span class="result-label">${escapeHtml(label)}</span>` +
      (sub ? `<span class="result-sub">${escapeHtml(sub)}</span>` : '');

    const body = document.createElement('div');
    body.className = 'result-body';
    body.hidden = true;

    const summaryPre = document.createElement('pre');
    summaryPre.className = 'json';
    summaryPre.textContent = JSON.stringify(item, null, 2);

    const detailsTitle = document.createElement('div');
    detailsTitle.className = 'details-title';
    detailsTitle.textContent = 'getSearchResultData →';

    const detailsPre = document.createElement('pre');
    detailsPre.className = 'json details';
    detailsPre.textContent = '(expand to load)';

    body.append(summaryPre, detailsTitle, detailsPre);
    card.append(header, body);
    resultsEl.appendChild(card);

    let loaded = false;
    header.addEventListener('click', async () => {
      body.hidden = !body.hidden;
      if (body.hidden || loaded) return;
      loaded = true;
      detailsPre.textContent = 'Loading…';
      try {
        const govmap = await scriptLoadPromise;
        const { token } = ENVIRONMENTS[currentEnv];
        const data = await govmap.getSearchResultData(item, token);
        detailsPre.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        loaded = false;
        detailsPre.textContent = `Error: ${err?.message || err}`;
      }
    });
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

syncEnvDetails();
loadGovmapScript();
