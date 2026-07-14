/* ============================================================
   Infographic Decoder — The AI Toolkit
   Bring-your-own-key client. No backend, no key of ours involved.
   Your API key lives only in this browser's localStorage and is
   sent directly to your chosen provider — never to us or anyone else.
   ============================================================ */

const STORAGE_PREFIX = 'infographic-decoder:';

const PROVIDERS = {
  claude: {
    label: 'Claude (Anthropic)',
    defaultModel: 'claude-sonnet-5',
    keyPlaceholder: 'sk-ant-...',
    help: 'Get a key at console.anthropic.com → API Keys. Uses Anthropic\'s documented "bring your own key" CORS header — your key goes straight from this browser to api.anthropic.com.'
  },
  gemini: {
    label: 'Gemini (Google)',
    defaultModel: 'gemini-3.5-flash',
    keyPlaceholder: 'AIza...',
    help: 'Get a free key at aistudio.google.com → Get API key. Your key goes straight from this browser to generativelanguage.googleapis.com.'
  }
};

const SYSTEM_PROMPT = `You are an AI-literacy expert who helps people understand complex AI/tech infographics that circulate on LinkedIn (model comparison tables, "AI stack" diagrams, benchmark leaderboards, agent workflow charts, and similar). You will be shown an image of one such infographic. Analyze it and return the decoded structure.

Calibration rules:
- Be calibrated: if you cannot verify a specific claim or number, mark it "unsupported" rather than assuming it is true or false.
- Use "outdated" only if you have specific reason to think the info has since changed.
- Use "misleading" only for claims that are technically true but framed to imply something false.
- Use "opinion" for subjective framing dressed up as fact.
- If the infographic is well-sourced, reasonable, and not misleading, say so plainly rather than manufacturing criticism.`;

// Shared JSON Schema — used to force both providers into this exact shape,
// instead of asking the model to hand-write JSON as free text (which is what
// caused "Expected ',' or ']'" errors when the model echoed quote marks from
// the infographic without escaping them).
const RESULT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short (5-8 word) title describing what the infographic is about' },
    summary: { type: 'string', description: '3-5 sentence plain-English explanation of what the infographic is actually communicating, written for a smart non-technical reader. Avoid restating its jargon.' },
    jargon: {
      type: 'array',
      description: '4 to 8 real jargon terms actually present in the image',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string', description: 'term as it appears in the image' },
          definition: { type: 'string', description: 'one clear plain-English sentence defining it' }
        },
        required: ['term', 'definition']
      }
    },
    credibility: {
      type: 'array',
      description: "2 to 5 items covering the infographic's most load-bearing claims or numbers",
      items: {
        type: 'object',
        properties: {
          claim: { type: 'string', description: 'short paraphrase of a specific claim, stat, or comparison shown in the infographic' },
          status: { type: 'string', enum: ['supported', 'outdated', 'unsupported', 'misleading', 'opinion'] },
          note: { type: 'string', description: 'one sentence explaining why this status was assigned' }
        },
        required: ['claim', 'status', 'note']
      }
    },
    shareCard: {
      type: 'object',
      properties: {
        headline: { type: 'string', description: 'one punchy sentence, the core takeaway translated into plain English' },
        body: { type: 'string', description: '2 sentence expansion of the headline' }
      },
      required: ['headline', 'body']
    }
  },
  required: ['title', 'summary', 'jargon', 'credibility', 'shareCard']
};

// ---------- Elements ----------
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const previewRow = document.getElementById('previewRow');
const previewThumb = document.getElementById('previewThumb');
const previewName = document.getElementById('previewName');
const changeBtn = document.getElementById('changeBtn');
const decodeBtn = document.getElementById('decodeBtn');
const scanWrap = document.getElementById('scanWrap');
const scanImg = document.getElementById('scanImg');
const scanStatus = document.getElementById('scanStatus');
const errorBox = document.getElementById('errorBox');
const results = document.getElementById('results');
const resetBtn = document.getElementById('resetBtn');

const settingsBtn = document.getElementById('settingsBtn');
const settingsPanel = document.getElementById('settingsPanel');
const providerSelect = document.getElementById('providerSelect');
const apiKeyInput = document.getElementById('apiKeyInput');
const keyToggle = document.getElementById('keyToggle');
const advancedToggle = document.getElementById('advancedToggle');
const advancedRow = document.getElementById('advancedRow');
const modelInput = document.getElementById('modelInput');
const saveKeyBtn = document.getElementById('saveKeyBtn');
const clearKeyBtn = document.getElementById('clearKeyBtn');
const keyStatus = document.getElementById('keyStatus');
const providerHelp = document.getElementById('providerHelp');

let currentBase64 = null;
let currentMediaType = null;

const statusMessages = [
  "Reading the infographic…",
  "Untangling the jargon…",
  "Checking the claims…",
  "Writing the plain-English version…"
];

// ============================================================
// Settings panel: provider select + BYOK key storage
// ============================================================

function getStoredKey(provider){
  return localStorage.getItem(STORAGE_PREFIX + 'key:' + provider) || '';
}
function setStoredKey(provider, key){
  localStorage.setItem(STORAGE_PREFIX + 'key:' + provider, key);
}
function removeStoredKey(provider){
  localStorage.removeItem(STORAGE_PREFIX + 'key:' + provider);
}
function getStoredModel(provider){
  return localStorage.getItem(STORAGE_PREFIX + 'model:' + provider) || PROVIDERS[provider].defaultModel;
}
function setStoredModel(provider, model){
  localStorage.setItem(STORAGE_PREFIX + 'model:' + provider, model);
}
function getSelectedProvider(){
  return localStorage.getItem(STORAGE_PREFIX + 'provider') || 'claude';
}
function setSelectedProvider(provider){
  localStorage.setItem(STORAGE_PREFIX + 'provider', provider);
}

function refreshSettingsUI(){
  const provider = providerSelect.value;
  const cfg = PROVIDERS[provider];
  apiKeyInput.placeholder = cfg.keyPlaceholder;
  apiKeyInput.value = getStoredKey(provider);
  modelInput.value = getStoredModel(provider);
  providerHelp.textContent = cfg.help;
  keyStatus.textContent = getStoredKey(provider)
    ? '✓ key saved for ' + cfg.label + ' in this browser'
    : 'No key saved yet for ' + cfg.label + '.';
}

settingsBtn.addEventListener('click', () => {
  settingsPanel.classList.toggle('open');
});

providerSelect.addEventListener('change', () => {
  setSelectedProvider(providerSelect.value);
  refreshSettingsUI();
});

keyToggle.addEventListener('click', () => {
  const isPassword = apiKeyInput.type === 'password';
  apiKeyInput.type = isPassword ? 'text' : 'password';
  keyToggle.textContent = isPassword ? '🙈' : '👁';
});

advancedToggle.addEventListener('click', () => {
  const showing = advancedRow.style.display !== 'none';
  advancedRow.style.display = showing ? 'none' : 'block';
  advancedToggle.textContent = showing ? 'Advanced: model name ▾' : 'Advanced: model name ▴';
});

saveKeyBtn.addEventListener('click', () => {
  const provider = providerSelect.value;
  const key = apiKeyInput.value.trim();
  if(!key){
    keyStatus.textContent = 'Enter a key before saving.';
    return;
  }
  setStoredKey(provider, key);
  setStoredModel(provider, modelInput.value.trim() || PROVIDERS[provider].defaultModel);
  refreshSettingsUI();
});

clearKeyBtn.addEventListener('click', () => {
  const provider = providerSelect.value;
  removeStoredKey(provider);
  apiKeyInput.value = '';
  refreshSettingsUI();
});

// init settings on load
providerSelect.value = getSelectedProvider();
refreshSettingsUI();

// ============================================================
// Image handling — resize/compress before sending
// ============================================================

const MAX_EDGE = 1568; // optimal long-edge size for vision models

function showError(msg){
  errorBox.textContent = msg;
  errorBox.classList.add('active');
}
function clearError(){
  errorBox.classList.remove('active');
  errorBox.textContent = '';
}

dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('drag'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('drag');
  if(e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', (e) => {
  if(e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
});
changeBtn.addEventListener('click', () => fileInput.click());

function handleFile(file){
  if(!file.type.startsWith('image/')){
    showError('Please upload an image file (PNG or JPG).');
    return;
  }
  clearError();
  previewName.textContent = file.name;

  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      const longEdge = Math.max(width, height);
      if(longEdge > MAX_EDGE){
        const scale = MAX_EDGE / longEdge;
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      let quality = 0.88;
      let dataUrl = canvas.toDataURL('image/jpeg', quality);
      while(dataUrl.length > 3_500_000 && quality > 0.5){
        quality -= 0.1;
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }

      currentMediaType = 'image/jpeg';
      currentBase64 = dataUrl.split(',')[1];
      previewThumb.src = dataUrl;
      previewRow.style.display = 'flex';
      results.classList.remove('active');
      scanWrap.classList.remove('active');
    };
    img.onerror = () => showError('Could not read that image — try a different file.');
    img.src = e.target.result;
  };
  reader.onerror = () => showError('Could not read that file — try a different image.');
  reader.readAsDataURL(file);
}

// ============================================================
// Decode — provider-specific request builders
// ============================================================

async function callClaude(apiKey, model, base64, mediaType){
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({
      model: model,
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
          { type: 'text', text: 'Decode this infographic per the instructions.' }
        ]
      }],
      tools: [{
        name: 'decode_infographic',
        description: 'Return the structured decode of the infographic.',
        input_schema: RESULT_SCHEMA
      }],
      tool_choice: { type: 'tool', name: 'decode_infographic' }
    })
  });
  if(!res.ok){
    const body = await res.text().catch(() => '');
    throw providerError(res.status, body);
  }
  const data = await res.json();
  const toolBlock = (data.content || []).find(b => b.type === 'tool_use');
  if(!toolBlock) throw new Error('No structured response returned — try again.');
  return toolBlock.input; // already a parsed object, no JSON.parse needed
}

async function callGemini(apiKey, model, base64, mediaType){
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{
        role: 'user',
        parts: [
          { text: 'Decode this infographic per the instructions.' },
          { inline_data: { mime_type: mediaType, data: base64 } }
        ]
      }],
      generationConfig: {
        maxOutputTokens: 2000,
        responseMimeType: 'application/json',
        responseSchema: RESULT_SCHEMA
      }
    })
  });
  if(!res.ok){
    const body = await res.text().catch(() => '');
    throw providerError(res.status, body);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  if(!text) throw new Error('No response text returned — try again.');
  return parseJsonResponse(text); // schema-enforced, but parse defensively anyway
}

function providerError(status, body){
  if(status === 401 || status === 403){
    return new Error('That API key was rejected. Double-check you copied it correctly and that it has not been revoked.');
  }
  if(status === 429){
    return new Error('Rate limited — you\'ve hit your key\'s request or spend limit for now. Wait a moment and try again.');
  }
  if(status === 413){
    return new Error('That image is too large even after compression — try a smaller screenshot.');
  }
  return new Error('The request failed (status ' + status + '). ' + (body ? body.slice(0, 200) : 'Try again in a moment.'));
}

function parseJsonResponse(text){
  let clean = text.trim();
  clean = clean.replace(/^```json/i, '').replace(/^```/, '').replace(/```$/, '').trim();
  try{
    return JSON.parse(clean);
  }catch(e){
    const match = clean.match(/\{[\s\S]*\}/);
    if(match) return JSON.parse(match[0]);
    throw new Error('Got a response but could not read it — try again.');
  }
}

decodeBtn.addEventListener('click', decodeInfographic);
resetBtn.addEventListener('click', () => {
  results.classList.remove('active');
  previewRow.style.display = 'none';
  scanWrap.classList.remove('active');
  fileInput.value = '';
  currentBase64 = null;
  window.scrollTo({top:0, behavior:'smooth'});
});

async function decodeInfographic(){
  if(!currentBase64) return;

  const provider = providerSelect.value;
  const apiKey = getStoredKey(provider);
  if(!apiKey){
    showError('Add your ' + PROVIDERS[provider].label + ' API key in Settings (⚙ top right) before decoding.');
    settingsPanel.classList.add('open');
    return;
  }
  const model = getStoredModel(provider);

  clearError();
  results.classList.remove('active');
  previewRow.style.display = 'none';
  scanImg.src = previewThumb.src;
  scanWrap.classList.add('active');
  decodeBtn.disabled = true;

  let msgIdx = 0;
  scanStatus.textContent = statusMessages[0];
  const statusTimer = setInterval(() => {
    msgIdx = (msgIdx + 1) % statusMessages.length;
    scanStatus.textContent = statusMessages[msgIdx];
  }, 2200);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45000);

  try{
    let parsed;
    if(provider === 'claude'){
      parsed = await callClaude(apiKey, model, currentBase64, currentMediaType);
    }else{
      parsed = await callGemini(apiKey, model, currentBase64, currentMediaType);
    }
    renderResults(parsed);
  }catch(err){
    console.error(err);
    if(err.name === 'AbortError'){
      showError('The request timed out. Try again, or use a smaller image.');
    }else{
      showError(err.message);
    }
    previewRow.style.display = 'flex';
  }finally{
    clearTimeout(timeoutId);
    clearInterval(statusTimer);
    scanWrap.classList.remove('active');
    decodeBtn.disabled = false;
  }
}

function escapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

function renderResults(data){
  document.getElementById('resultTitle').textContent = data.title || 'Decoded infographic';
  document.getElementById('summaryText').textContent = data.summary || '';

  const jargonGrid = document.getElementById('jargonGrid');
  jargonGrid.innerHTML = '';
  (data.jargon || []).forEach(item => {
    const el = document.createElement('div');
    el.className = 'jargon-item';
    el.innerHTML = `<div class="jargon-term">${escapeHtml(item.term)}</div><div class="jargon-def">${escapeHtml(item.definition)}</div>`;
    jargonGrid.appendChild(el);
  });
  if(!(data.jargon || []).length){
    jargonGrid.innerHTML = '<div class="preview-hint">No standout jargon detected in this one.</div>';
  }

  const credList = document.getElementById('credList');
  credList.innerHTML = '';
  const statusLabel = { supported:'Supported', outdated:'Outdated', unsupported:'Unverified', misleading:'Misleading', opinion:'Opinion' };
  (data.credibility || []).forEach(item => {
    const status = (item.status || 'unsupported').toLowerCase();
    const el = document.createElement('div');
    el.className = 'cred-item';
    el.innerHTML = `<div class="cred-badge cred-${status}">${statusLabel[status] || status}</div>
      <div class="cred-body"><div class="cred-claim">${escapeHtml(item.claim)}</div><div class="cred-note">${escapeHtml(item.note)}</div></div>`;
    credList.appendChild(el);
  });
  if(!(data.credibility || []).length){
    credList.innerHTML = '<div class="preview-hint">No specific claims flagged.</div>';
  }

  const share = data.shareCard || {};
  document.getElementById('shareHeadline').textContent = share.headline || data.title || '';
  document.getElementById('shareBody').textContent = share.body || '';

  results.classList.add('active');
}

// Tabs
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.querySelector(`.panel[data-panel="${tab.dataset.tab}"]`).classList.add('active');
  });
});

// Copy share card text
document.getElementById('copyBtn').addEventListener('click', async () => {
  const headline = document.getElementById('shareHeadline').textContent;
  const body = document.getElementById('shareBody').textContent;
  const text = `${headline}\n\n${body}\n\nDecoded by The AI Toolkit`;
  const toast = document.getElementById('copyToast');
  try{
    await navigator.clipboard.writeText(text);
    toast.classList.add('active');
    setTimeout(() => toast.classList.remove('active'), 2000);
  }catch(e){
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try{ document.execCommand('copy'); toast.classList.add('active'); setTimeout(() => toast.classList.remove('active'), 2000);}catch(err){}
    document.body.removeChild(ta);
  }
});
