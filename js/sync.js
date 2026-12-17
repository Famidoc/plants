/**
 * Google Drive [捻花惹草] 資料夾自動同步與 GAS API 介接模組
 */

const GAS_SYNC_URL_KEY = 'nian_hua_re_cao_gas_url';
const GAS_ADMIN_TOKEN_KEY = 'nian_hua_re_cao_gas_admin_token';
const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbyB5jyXL5gA-8AvGLsRHUEbU-J3gAQPsrjhaiKUy5I3xZ9PivboSfcjV1m1iOHu450/exec';

function getSavedGasAdminToken() {
  try {
    return (localStorage.getItem(GAS_ADMIN_TOKEN_KEY) || '').trim();
  } catch (e) {
    return '';
  }
}

function saveGasAdminToken(token) {
  try {
    const cleaned = String(token || '').trim();
    if (cleaned) {
      localStorage.setItem(GAS_ADMIN_TOKEN_KEY, cleaned);
    } else {
      localStorage.removeItem(GAS_ADMIN_TOKEN_KEY);
    }
  } catch (e) {
    console.error('儲存管理員 API_TOKEN 失敗:', e);
  }
}

function cleanGasUrl(raw) {
  if (!raw) return '';
  let str = String(raw).trim();
  
  // 清理 Line/iOS 貼上時帶有的隱形零寬字元 (\u200B) 與 Non-breaking space (\u00A0)
  str = str.replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '').trim();

  // 安全地清理所有首尾引號與符號 (確保 100% 跨平台不報錯)
  while (str.length > 0 && (str.startsWith("'") || str.startsWith('"') || str.startsWith('「') || str.startsWith('’') || str.startsWith('“') || str.startsWith('`'))) {
    str = str.substring(1).trim();
  }
  while (str.length > 0 && (str.endsWith("'") || str.endsWith('"') || str.endsWith('」') || str.endsWith('’') || str.endsWith('”') || str.endsWith('`'))) {
    str = str.substring(0, str.length - 1).trim();
  }

  if (str && !str.startsWith('http://') && !str.startsWith('https://')) {
    str = 'https://' + str;
  }
  return str;
}

const GAS_LAST_SYNC_TIME_KEY = 'nian_hua_re_cao_last_synced_time';

function getLastSyncedTime() {
  try {
    return localStorage.getItem(GAS_LAST_SYNC_TIME_KEY) || '';
  } catch (e) {
    return '';
  }
}

function saveLastSyncedTime(timeStr) {
  if (!timeStr) return;
  try {
    localStorage.setItem(GAS_LAST_SYNC_TIME_KEY, timeStr);
  } catch (e) {
    console.error('儲存同步時間失敗:', e);
  }
}

function clearLastSyncedTime() {
  try {
    localStorage.removeItem(GAS_LAST_SYNC_TIME_KEY);
  } catch (e) {}
}

function getSavedGasUrl() {
  try {
    let raw = localStorage.getItem(GAS_SYNC_URL_KEY) || '';
    if (!raw) {
      try { raw = sessionStorage.getItem(GAS_SYNC_URL_KEY) || ''; } catch(e) {}
    }
    const cleaned = cleanGasUrl(raw);
    return cleaned || DEFAULT_GAS_URL;
  } catch (e) {
    console.error('getSavedGasUrl LocalStorage 讀取例外:', e);
    return DEFAULT_GAS_URL;
  }
}

async function getSavedGasUrlAsync() {
  let url = getSavedGasUrl();
  if (url && url !== DEFAULT_GAS_URL) {
    return url;
  }
  if (typeof getFromIndexedDB === 'function') {
    try {
      const idbUrl = await getFromIndexedDB('gas_api_url');
      if (idbUrl && typeof idbUrl === 'string') {
        const cleaned = cleanGasUrl(idbUrl);
        if (cleaned) {
          try { localStorage.setItem(GAS_SYNC_URL_KEY, cleaned); } catch(e) {}
          try { sessionStorage.setItem(GAS_SYNC_URL_KEY, cleaned); } catch(e) {}
          return cleaned;
        }
      }
    } catch (e) {}
  }
  return url || DEFAULT_GAS_URL;
}

function saveGasUrl(url) {
  if (!url || typeof url !== 'string') return;
  const cleaned = cleanGasUrl(url);
  // ⚡ 關鍵修復：僅當網址有效長度 > 10 (有效 URL) 時才寫入，絕不因為 blur 或空輸入框誤刪已存網址！
  if (cleaned && cleaned.length > 10 && cleaned.startsWith('http')) {
    try {
      localStorage.setItem(GAS_SYNC_URL_KEY, cleaned);
    } catch (e) {
      console.error('saveGasUrl LocalStorage 寫入失敗:', e);
    }
    if (typeof saveToIndexedDB === 'function') {
      saveToIndexedDB('gas_api_url', cleaned);
    }
    try { sessionStorage.setItem(GAS_SYNC_URL_KEY, cleaned); } catch(e) {}
  }
}

function forceRemoveGasUrl() {
  try {
    localStorage.removeItem(GAS_SYNC_URL_KEY);
  } catch(e) {}
  if (typeof saveToIndexedDB === 'function') {
    saveToIndexedDB('gas_api_url', null);
  }
  try { sessionStorage.removeItem(GAS_SYNC_URL_KEY); } catch(e) {}
}

/**
 * 從使用者設定的 Google Apps Script Web App API 同步最新 Google Doc 資料
 */
async function fetchLatestDataFromGAS() {
  const url = await getSavedGasUrlAsync();
  if (!url) {
    throw new Error('未設定 API 網址。請先貼入 Google Apps Script Web App 網址。');
  }

  // 取得本機的最後同步時間、植物總筆數與鑑別篇數
  const lastSynced = getLastSyncedTime();
  let plantCount = -1;
  let compCount = -1;
  if (typeof getStoredPlants === 'function') {
    try {
      const currentPlants = getStoredPlants() || [];
      plantCount = currentPlants.length;
    } catch (e) {}
  }
  if (typeof getStoredComparisons === 'function') {
    try {
      const currentComps = getStoredComparisons() || [];
      compCount = currentComps.length;
    } catch (e) {}
  }

  // 組裝 URL 參數，並加上隨機數以避免瀏覽器/PWA 快取 GET 請求
  let requestUrl = url;
  try {
    const parsedUrl = new URL(url);
    if (lastSynced) {
      parsedUrl.searchParams.set('last_synced', lastSynced);
    }
    if (plantCount !== -1) {
      parsedUrl.searchParams.set('plant_count', plantCount.toString());
    }
    if (compCount !== -1) {
      parsedUrl.searchParams.set('comp_count', compCount.toString());
    }
    parsedUrl.searchParams.set('t', Date.now().toString());
    requestUrl = parsedUrl.toString();
  } catch (urlErr) {
    // 備用簡單拼接方式
    const separator = url.indexOf('?') === -1 ? '?' : '&';
    requestUrl = url + separator + 't=' + Date.now();
    if (lastSynced) requestUrl += '&last_synced=' + encodeURIComponent(lastSynced);
    if (plantCount !== -1) requestUrl += '&plant_count=' + plantCount;
    if (compCount !== -1) requestUrl += '&comp_count=' + compCount;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000); // 5 分鐘超時 (300秒)

  let responseText = '';
  try {
    console.log('[GAS Fetch] 開始請求:', requestUrl.substring(0, 80) + '...');
    const response = await fetch(requestUrl, { 
      method: 'GET',
      redirect: 'follow',
      mode: 'cors',
      signal: controller.signal 
    });
    clearTimeout(timeoutId);
    console.log('[GAS Fetch] 收到回應, status:', response.status, 'type:', response.type);
    responseText = await response.text();

    // 如果回傳文字開頭是 HTML，說明 Google Apps Script 還沒完成「首次瀏覽器點擊授權」
    if (responseText.trim().startsWith('<') || responseText.includes('<!DOCTYPE html>')) {
      throw new Error('Google Apps Script 尚未通過初次存取授權。請在手機瀏覽器直接開啟該 API 網址，完成 Google 授權後再回來同步。');
    }

    const result = JSON.parse(responseText);
    
    if (result.error) {
      throw new Error(`GAS 傳回錯誤：${result.error}`);
    }

    if (result && (Array.isArray(result.plants) || Array.isArray(result.deletedPlants) || Array.isArray(result.comparisons))) {
      const plants = result.plants || [];
      const deletedPlants = result.deletedPlants || [];
      const comparisons = result.comparisons || [];
      const deletedComparisons = result.deletedComparisons || [];
      const syncMode = result.syncMode || 'FULL';
      const folderFound = result.folderFound || 'Google Drive';

      // 儲存本次成功同步的時間戳記
      if (result.updatedAt) {
        saveLastSyncedTime(result.updatedAt);
      }

      return {
        syncMode: syncMode,
        folderFound: folderFound,
        plants: plants,
        deletedPlants: deletedPlants,
        comparisons: comparisons,
        deletedComparisons: deletedComparisons,
        updatedAt: result.updatedAt || new Date().toISOString(),
        debugLog: result.debugLog || []
      };
    } else {
      throw new Error('傳回資料格式不符合預期 (缺少 plants 或 comparisons 陣列)');
    }
  } catch (err) {
    clearTimeout(timeoutId);
    console.error('[GAS Fetch] 失敗:', err.name, err.message);
    if (err.name === 'AbortError') {
      throw new Error('Google 雲端處理 48 筆檔案耗時較長 (超過 5 分鐘)。請確認網路連線後，點擊「⚡ 立即連線同步」重試。', { cause: err });
    }
    if (err.name === 'TypeError') {
      // 顯示真實錯誤訊息幫助診斷，不再一律歸咎 CORS
      throw new Error(`連線失敗 (${err.message})。可能原因：\n① 手機網路不穩或中斷\n② GAS 部署的「誰有存取權」需設為「所有人 (Anyone)」\n③ 請嘗試在手機瀏覽器直接開啟 API 網址確認可存取`, { cause: err });
    }
    throw err;
  }
}

/**
 * 📤 將本機目前完整資料庫（植物與鑑別）打包推送至 Google 雲端 Master 快照
 * 用於多裝置災難復原、或將手機完整的 319 筆資料備份修復回雲端
 */
async function uploadCurrentPlantsToGAS() {
  const url = await getSavedGasUrlAsync();
  if (!url) {
    throw new Error('未設定 API 網址，請先輸入並儲存 Google Apps Script 網址。');
  }

  const adminToken = getSavedGasAdminToken();
  if (!adminToken) {
    throw new Error('請先在上方輸入「雲端管理員密鑰 (API_TOKEN)」後再執行雲端備份。');
  }

  let plants = [];
  let comparisons = [];
  if (typeof loadStoredPlantsAsync === 'function') {
    plants = await loadStoredPlantsAsync();
  } else if (typeof getStoredPlants === 'function') {
    plants = getStoredPlants();
  }

  if (typeof loadStoredComparisonsAsync === 'function') {
    try { comparisons = await loadStoredComparisonsAsync(); } catch(e) {}
  } else if (typeof getStoredComparisons === 'function') {
    try { comparisons = getStoredComparisons(); } catch(e) {}
  }

  if (!plants || !Array.isArray(plants) || plants.length === 0) {
    throw new Error('本機無花草圖鑑資料可備份。');
  }

  console.log(`[GAS Upload] 準備上傳本機 ${plants.length} 筆植物與 ${comparisons ? comparisons.length : 0} 篇鑑別至雲端...`);

  const payload = {
    token: adminToken,
    plants: plants,
    comparisons: comparisons || [],
    updatedAt: new Date().toISOString()
  };

  const response = await fetch(url, {
    method: 'POST',
    mode: 'cors',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(payload)
  });

  const resText = await response.text();
  let resJson = null;
  try {
    resJson = JSON.parse(resText);
  } catch(e) {
    throw new Error('雲端回應格式錯誤: ' + resText.substring(0, 100));
  }

  if (resJson.status === 'error') {
    throw new Error(resJson.error || '上傳至雲端失敗');
  }

  return resJson;
}
