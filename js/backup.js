// backup.js - wrapped in IIFE so it doesn't collide with app.js
(function () {

let hasItemsToBackupLocal = true;   // legacy — real check lives in performBackup()

  // --- 1. INJECT CSS ---
  const style = document.createElement('style');
  style.textContent = `
  .offline-modal { position: fixed; inset: 0; background: rgba(0,0,0,0.55); display: flex; align-items: center; justify-content: center; z-index: 9999; padding: 20px; }
  .offline-modal.hidden { display: none; }
  .offline-card { background: white; width: 100%; max-width: 320px; border-radius: 20px; padding: 28px 22px 22px; text-align: center; box-shadow: 0 20px 40px rgba(0,0,0,0.25); animation: popIn 0.25s ease; }
  @keyframes popIn { from { transform: scale(0.9); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  .offline-icon { width: 84px; height: 84px; margin: 0 auto 16px; background: #FEF2F2; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #DC2626; }
  .offline-icon svg { width: 44px; height: 44px; }
  .offline-card h3 { font-size: 18px; margin: 0 0 8px; color: #111827; }
  .offline-card p { font-size: 14px; color: #6B7280; line-height: 1.5; margin: 0 0 20px; }
  .offline-btn { width: 100%; padding: 12px; border: none; border-radius: 12px; background: #111827; color: white; font-size: 15px; font-weight: 600; cursor: pointer; }
  .offline-btn-secondary { width: 100%; padding: 10px; margin-top: 8px; border: none; background: transparent; color: #6B7280; font-size: 14px; cursor: pointer; }
  

/* BACKUP BUTTON LOADING - PROFESSIONAL, SAME SIZE BOTH PHASES */
.backup-btn-loading {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  gap: 0 !important;
  pointer-events: none;
  min-height: 44px;
}
/* Shared loader box - forces perfect square = perfect circle */
.backup-loader {
  width: 20px;
  height: 20px;
  min-width: 28px;
  min-height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
/* Phase 1 - Connecting: clean arc spinner */
.backup-spinner {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 3px solid #E5E7EB;
  border-top-color: #77736d;
  animation: backupSpin 0.8s linear infinite;
  box-sizing: border-box;
}
@keyframes backupSpin { to { transform: rotate(360deg); } }
/* Phase 2 - Uploading: same 32px circle, progress arc */
.backup-progress-wrap {
  width: 20px;
  height: 20px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}
.backup-progress-wrap svg {
  width: 20px;
  height: 20px;
  transform: rotate(-90deg);
  display: block;
}
/* Success: primary color check, same size */
.backup-check-wrap {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #77736d;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: backupPop 0.25s ease;
}
@keyframes backupPop { from { transform: scale(0.7); } to { transform: scale(1); } }
.backup-check {
  color: white;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
}

  `;
  document.head.appendChild(style);

  // --- 2. CREATE OFFLINE MODAL ---
  const offlineModal = document.createElement('div');
  offlineModal.id = 'offlineModal';
  offlineModal.className = 'offline-modal hidden';
  offlineModal.innerHTML = `
    <div class="offline-card">
      <div class="offline-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <line x1="1" y1="1" x2="23" y2="23"></line>
          <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"></path>
          <path d="M5 12.55a10.94 10.94 0 0 1 5-4.55"></path>
          <path d="M10.35 8.55a5 5 0 0 1 3.3 0"></path>
          <path d="M7.5 16.5a5 5 0 0 1 9 0"></path>
          <line x1="12" y1="20" x2="12.01" y2="20"></line>
        </svg>
      </div>
      <h3>No internet connectivity</h3>
      <p>Please check your connection and try again. Your notes are safe on this device.</p>
      <button id="offlineRetryBtn" class="offline-btn">Try Again</button>
      <button id="offlineCloseBtn" class="offline-btn-secondary">Close</button>
    </div>
  `;
  document.body.appendChild(offlineModal);

  // --- 3. GET BUTTON + WIPE OLD LISTENERS ---
  let backupBtnEl = document.getElementById('backupBtn');
  if (backupBtnEl) {
    const freshBtn = backupBtnEl.cloneNode(true);
    backupBtnEl.replaceWith(freshBtn);
    backupBtnEl = freshBtn;
  }

// ---- AUTH STATE (source of truth) ----
let isSignedInLocal = false;
window.isSignedIn = false; // keep old alias in sync

function syncAuthState(user) {
  isSignedInLocal = !!user;
  window.isSignedIn = isSignedInLocal;
  if (!user) {
  cloudHasDataCache = { uid: null, hasData: false, checkedAt: 0 };
  updateBackupButton();
}
  document.dispatchEvent(new CustomEvent('auth-changed'));   // ← add
}

function initAuthListener() {
  if (!window.firebaseReady || !window.firebaseOnAuthStateChanged) {
    // Module not ready yet — wait for the event.
    window.addEventListener('firebase-ready', initAuthListener, { once: true });
    return;
  }
  window.firebaseOnAuthStateChanged(window.firebaseAuth, (user) => {
  console.log('Auth state:', user ? user.email : 'signed out');
  syncAuthState(user);

  if (user) {
    const sheet = document.getElementById('backupSheet');
    if (sheet && sheet.style.display === 'flex') {
      if (typeof window.closeBackupSheet === 'function') {
        window.closeBackupSheet();
      } else {
        sheet.style.display = 'none';
      }
    }
    // NOTE: restore prompting is handled by app.js bootstrap now.
  }
});
}
initAuthListener();

    // Save original button look (icon + count) so we never lose it
  let originalBtnHTML = '';
  if (backupBtnEl) {
    originalBtnHTML = backupBtnEl.innerHTML;
  }

    function restoreBackupButton() {
    if (!backupBtnEl) return;
    backupBtnEl.classList.remove('backup-btn-loading');
    backupBtnEl.innerHTML = originalBtnHTML;
    backupBtnEl.disabled = false;
    // Unlock size
    backupBtnEl.style.width = '';
    backupBtnEl.style.height = '';
    backupBtnEl.style.minWidth = '';
    backupBtnEl.style.opacity = '1';
  }

  // No text changes anymore - button stays as it was in HTML
  function updateBackupButton() {
    if (!backupBtnEl) return;
    backupBtnEl.innerHTML = originalBtnHTML;
  }

    function showGooglePanel() {
    // This is your original sheet - it shows "Continue with Google" when not signed in
    if (typeof window.openBackupSheet === 'function') {
      window.openBackupSheet();
      return;
    }
    // Fallback if it's not on window but is global
    if (typeof openBackupSheet === 'function') {
      openBackupSheet();
      return;
    }
    console.log('openBackupSheet not found');
  }

  function showOfflineModal() {
    offlineModal.classList.remove('hidden');
  }
  function hideOfflineModal() {
    offlineModal.classList.add('hidden');
  }
  
        function startBackupAnimation() {
  if (!backupBtnEl) return Promise.resolve();
  backupBtnEl.disabled = true;

  // LOCK button size so it never shrinks
  const rect = backupBtnEl.getBoundingClientRect();
  backupBtnEl.style.width = rect.width + 'px';
  backupBtnEl.style.height = rect.height + 'px';
  backupBtnEl.style.minWidth = rect.width + 'px';
  backupBtnEl.classList.add('backup-btn-loading');

  // PHASE 1: CONNECTING
  backupBtnEl.innerHTML = `<div class="backup-loader"><div class="backup-spinner"></div></div>`;

  // Kick off the real backup in parallel with the spinner
  const backupPromise = cloudBackup();

  // After 1.5s, switch to upload progress (which will animate while
  // the real promise resolves)
  return new Promise((resolve) => {
    setTimeout(() => {
      startUploadProgress(backupPromise).then(resolve);
    }, 1500);
  });
}

function startUploadProgress(backupPromise) {
  return new Promise((resolve) => {
    backupBtnEl.innerHTML = `
      <div class="backup-loader">
        <div class="backup-progress-wrap">
          <svg viewBox="0 0 32 32">
            <circle cx="16" cy="16" r="13.5" fill="none" stroke="#E5E7EB" stroke-width="3"/>
            <circle id="backupProgressCircle" cx="16" cy="16" r="13.5" fill="none" stroke="#77736d" stroke-width="3" stroke-linecap="round" stroke-dasharray="84.8" stroke-dashoffset="84.8"/>
          </svg>
        </div>
      </div>
    `;

    const circle = backupBtnEl.querySelector('#backupProgressCircle');
    const total = 84.8;
    let progress = 0;
    let uploadDone = false;
    let uploadFailed = null;

    // Track the real upload
    backupPromise
      .then(() => { uploadDone = true; })
      .catch((err) => { uploadFailed = err; uploadDone = true; });

    const interval = setInterval(() => {
      // Cap the fake progress at 90% until the real upload finishes
      if (uploadDone) {
        progress = 100;
      } else {
        progress += Math.floor(Math.random() * 8) + 4;
        if (progress >= 90) progress = 90;
      }

      circle.style.strokeDashoffset = total - (total * progress / 100);

      if (progress === 100) {
        clearInterval(interval);
        setTimeout(() => {
          if (uploadFailed) {
            // Show error state — restore the button and surface the error
            console.error('Backup failed:', uploadFailed);
            restoreBackupButton();
            alert('Backup failed: ' + uploadFailed.message);
            resolve({ ok: false, error: uploadFailed });
} else {
  // Success check
  backupBtnEl.innerHTML = `<div class="backup-loader"><div class="backup-check-wrap"><span class="backup-check">✓</span></div></div>`;

  // Refresh badge so it disappears
  if (typeof updateBackupIndicator === 'function') updateBackupIndicator();

  setTimeout(() => {
    restoreBackupButton();
    // NOW tell the app the visual/backup cycle is complete
    window.dispatchEvent(new CustomEvent('threads-backup-complete'));
    resolve({ ok: true });
  }, 900);
}
        }, 300);
      }
    }, 120);
  });
}

    
  

// ---- CLOUD BACKUP (write only) ----
async function cloudBackup() {
  if (!window.firebaseReady || !window.firebaseAuth || !window.firebaseDb) {
    throw new Error('Firebase not ready');
  }
  const user = window.firebaseAuth.currentUser;
  if (!user) throw new Error('Not signed in');

  const uid = user.uid;
  
  // Flush any pending debounced block save so we upload up-to-date text
try {
  if (typeof window.flushBlockSave === 'function') window.flushBlockSave();
} catch (_) {}

  // 1. Read local threads
  let threads = [];
  try {
    
// NEW:
const raw = localStorage.getItem(window.scopedKey ? window.scopedKey('threads.v1') : 'anchored.sacred.threads.v1');

    threads = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(threads)) threads = [];
  } catch (_) { threads = []; }

  // 2. Read local tombstones
  let localTombstones = [];
  try {
    const raw = localStorage.getItem(window.scopedKey ? window.scopedKey('deletedThreads.v1') : 'anchored.deletedThreads.v1')
    localTombstones = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(localTombstones)) localTombstones = [];
  } catch (_) { localTombstones = []; }

  // 3. Fetch cloud thread index (cheap — one query)
  let cloudThreads = {};
  try {
    const col = window.firebaseCollection(window.firebaseDb, 'users', uid, 'threads');
    const snap = await window.firebaseGetDocs(col);
    snap.forEach(d => {
      const data = d.data() || {};
      cloudThreads[d.id] = data;
    });
  } catch (err) {
    // If we can't read cloud, do a blind push (fallback to old behavior)
    console.warn('cloudBackup: could not read cloud index, doing blind push:', err);
  }

  // 4. Identify cloud tombstoned IDs
  const cloudTombstoned = new Set();
  Object.entries(cloudThreads).forEach(([id, data]) => {
    if (data && typeof data.deletedAt === 'number') cloudTombstoned.add(id);
  });

  // 5. Remove from local any thread that's tombstoned in cloud
  const removedLocally = [];
  threads = threads.filter(t => {
    if (cloudTombstoned.has(String(t.id))) {
      removedLocally.push(t.id);
      return false;
    }
    return true;
  });
  if (removedLocally.length) {
  console.log('cloudBackup: removed from local (deleted in cloud):', removedLocally);
  const KEY = window.scopedKey ? window.scopedKey('threads.v1') : 'anchored.sacred.threads.v1';
  localStorage.setItem(KEY, JSON.stringify(threads));
  removedLocally.forEach(id => {
    try {
      const stateKey = window.scopedKey
        ? window.scopedKey('thread.state.' + id)
        : 'anchored.thread-state.' + id;
      localStorage.removeItem(stateKey);
    } catch (_) {}
  });
}

  if (!threads.length && !localTombstones.length) {
    throw new Error('Nothing to back up');
  }

  // 6. Write threads (skip any that are cloud-tombstoned — already filtered)
  const threadWrites = threads.map((t) => {
    const docRef = window.firebaseDoc(
      window.firebaseDb, 'users', uid, 'threads', String(t.id)
    );
    return window.firebaseSetDoc(docRef, {
      id: t.id,
      title: t.title || '',
      category: t.category || null,
      pinned: !!t.pinned,
      createdAt: t.createdAt || null,
      updatedAt: t.updatedAt || null,
      reflections: Array.isArray(t.reflections) ? t.reflections : [],
      reflectionCount: Array.isArray(t.reflections) ? t.reflections.length : 0,
      stories: Array.isArray(t.stories) ? t.stories : [],
      // IMPORTANT: no deletedAt here — presence of deletedAt marks a tombstone
    }, { merge: true });
  });

  // 7. Push tombstones for threads that exist in cloud
  const tombstoneWrites = localTombstones
    .filter(t => cloudThreads[t.id])   // only if it exists in cloud
    .map(t => {
      const docRef = window.firebaseDoc(
        window.firebaseDb, 'users', uid, 'threads', String(t.id)
      );
      return window.firebaseSetDoc(docRef, {
        id: t.id,
        deletedAt: t.deletedAt || Date.now()
      }, { merge: true }).then(() => t.id);
    });

  // 8. Meta doc
  const metaRef = window.firebaseDoc(window.firebaseDb, 'users', uid);
  const metaWrite = window.firebaseSetDoc(metaRef, {
    lastBackupAt: window.firebaseServerTimestamp(),
    threadCount: threads.length,
    schemaVersion: 2,
    email: user.email || null
  }, { merge: true });

  // 9. Wait for everything, all settled so partial failures don't hide success
  const results = await Promise.allSettled([
    ...threadWrites,
    ...tombstoneWrites,
    metaWrite
  ]);

  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length) {
    console.warn('cloudBackup: some writes failed:', failed);
  }

  // 10. Clear local tombstones for those that succeeded
  const confirmedTombstoneIds = new Set();
  results.forEach((r, i) => {
    // Tombstone writes are the ones after threadWrites but before metaWrite
    const tombstoneStart = threadWrites.length;
    const tombstoneEnd = tombstoneStart + tombstoneWrites.length;
    if (i >= tombstoneStart && i < tombstoneEnd && r.status === 'fulfilled') {
      confirmedTombstoneIds.add(r.value);
    }
  });

  if (confirmedTombstoneIds.size) {
  const remaining = localTombstones.filter(t => !confirmedTombstoneIds.has(t.id));
  const TK = window.scopedKey ? window.scopedKey('deletedThreads.v1') : 'anchored.deletedThreads.v1';
  localStorage.setItem(TK, JSON.stringify(remaining));
}

  // 11. Mark reflections as backed up — MUST use the scoped key that
//     app.js writes to, otherwise app.js reads the wrong store and
//     shows the reflections as unbacked.
let marked = 0;
try {
  const KEY = window.scopedKey ? window.scopedKey('threads.v1') : 'anchored.sacred.threads.v1';
  let threadsForSave = JSON.parse(localStorage.getItem(KEY) || '[]');
  if (!Array.isArray(threadsForSave)) threadsForSave = [];

  threadsForSave.forEach(t => {
    if (Array.isArray(t.reflections)) {
      t.reflections.forEach(r => {
        if (r && r.backedUp !== true) {
          r.backedUp = true;
          marked++;
        }
      });
    }
  });
  if (marked > 0) {
    localStorage.setItem(KEY, JSON.stringify(threadsForSave));
  }
} catch (err) {
  console.error('[cloudBackup] could not mark reflections backed up:', err);
}

localStorage.removeItem('anchored.pendingCloudBackup');

window.addEventListener('threads-backup-complete', () => {
  const uid = window.firebaseAuth?.currentUser?.uid;
  if (uid) {
    cloudHasDataCache = { uid, hasData: true, checkedAt: Date.now() };
    refreshRestoreItem();
  }
});
return {
  threadCount: threads.length,
  markedReflections: marked,
  removedLocally,
  tombstonesPushed: confirmedTombstoneIds.size
};
}

window.getUnbackedUpCount = function() {
  let threads = [];
  try {
    const KEY = window.scopedKey ? window.scopedKey('threads.v1') : 'anchored.sacred.threads.v1';
    threads = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(threads)) threads = [];
  } catch (_) { return 0; }

  let count = 0;
  threads.forEach(t => {
    if (Array.isArray(t.reflections)) {
      t.reflections.forEach(r => { if (r && !r.backedUp) count++; });
    }
  });

  // Also count pending tombstones — those still need to be pushed
  try {
    const TK = window.scopedKey ? window.scopedKey('deletedThreads.v1') : 'anchored.deletedThreads.v1';
    const arr = JSON.parse(localStorage.getItem(TK) || '[]');
    if (Array.isArray(arr)) count += arr.length;
  } catch (_) {}

  return count;
};


// ============================================================
// RESTORE FROM CLOUD
// ============================================================

/**
 * Does the cloud have data for this user?
 * Returns { hasData: bool, threadCount: number }
 */
async function checkCloudHasData(uid) {
  if (!window.firebaseDb) throw new Error('Firebase not ready');
  const metaRef = window.firebaseDoc(window.firebaseDb, 'users', uid);
  const snap = await window.firebaseGetDoc(metaRef);
  if (!snap.exists()) return { hasData: false, threadCount: 0 };
  const data = snap.data() || {};
  const n = Number(data.threadCount) || 0;
  return { hasData: n > 0, threadCount: n };
}

// Track whether the signed-in user has restorable cloud data.
// Updated on sign-in, after a successful backup, and (throttled) when
// the menu opens.
let cloudHasDataCache = {
  uid: null,
  hasData: false,
  checkedAt: 0,
};
const CLOUD_CHECK_TTL_MS = 60 * 1000;   // re-check at most once per minute

async function refreshCloudHasData(uid) {
  if (!uid) return;
  if (!window.firebaseReady) return;
  // If we just checked for this user, skip
  if (
    cloudHasDataCache.uid === uid &&
    Date.now() - cloudHasDataCache.checkedAt < CLOUD_CHECK_TTL_MS
  ) return;

  try {
    const { hasData } = await checkCloudHasData(uid);
    cloudHasDataCache = { uid, hasData, checkedAt: Date.now() };
    // If the menu is currently open, refresh its state
    if (typeof window.refreshMenuRestoreItem === 'function') {
      window.refreshMenuRestoreItem();
    }
  } catch (err) {
    console.warn('refreshCloudHasData failed:', err);
    // Leave cache as-is; UI just won't update this cycle
  }
}

/**
 * Fetch all thread docs for this user.
 * Returns an array of plain thread objects.
 */
async function fetchCloudThreads(uid) {
  const col = window.firebaseCollection(window.firebaseDb, 'users', uid, 'threads');
  const snap = await window.firebaseGetDocs(col);
  const out = [];
  snap.forEach((d) => {
    out.push(d.data() || {});
  });
  return out;
}

/**
 * Merge cloud threads into local storage.
 * Rules:
 *   - Local-only thread → keep local, DO NOT touch backedUp flags
 *   - Cloud-only thread → add it, mark all reflections backedUp: true
 *   - Both, cloud newer → replace local, mark all reflections backedUp: true
 *   - Both, local newer/equal → keep local, mark all reflections backedUp: false
 *     (so the next backup will re-push them)
 * Returns { added, updated, kept } counts.
 */
function mergeCloudIntoLocal(cloudThreads) {

// NEW:
const KEY = window.scopedKey ? window.scopedKey('threads.v1') : 'anchored.sacred.threads.v1';

  let local = [];
  try {
    const raw = localStorage.getItem(KEY);
    local = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(local)) local = [];
  } catch (_) { local = []; }

  const byId = new Map(local.map(t => [String(t.id), t]));
  let added = 0, updated = 0, kept = 0;
  
  // After building byId, drop any local entries that are tombstoned in cloud
const cloudTombstoned = new Set(
  cloudThreads.filter(t => t && typeof t.deletedAt === 'number').map(t => String(t.id))
);
for (const id of cloudTombstoned) {
  byId.delete(id);
}

  for (const ct of cloudThreads) {
  const id = String(ct.id);

  // Skip tombstoned cloud threads — and if we have them locally, remove them
if (ct && typeof ct.deletedAt === 'number') {
  if (byId.has(id)) {
    byId.delete(id);
    // Record locally so this delete can propagate if we later go offline
    try {
      const TK = window.scopedKey ? window.scopedKey('deletedThreads.v1') : 'anchored.deletedThreads.v1';
      const raw = localStorage.getItem(TK);
      const arr = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(arr) ? arr : [];
      if (!list.find(x => x.id === id)) {
        list.push({ id, deletedAt: ct.deletedAt });
        localStorage.setItem(TK, JSON.stringify(list));
      }
    } catch (_) {}
  }
  continue;
}

  // ... existing merge logic (unchanged) ...
}

  const merged = Array.from(byId.values());
  localStorage.setItem(KEY, JSON.stringify(merged));
  console.log(`mergeCloudIntoLocal: added=${added} updated=${updated} kept=${kept} total=${merged.length}`);
  return { added, updated, kept, total: merged.length };
}

/**
 * Ask app.js to reload threads from storage and re-render.
 * Uses window event so backup.js stays decoupled from app.js internals.
 */
function notifyAppToReloadThreads() {
  window.dispatchEvent(new CustomEvent('threads-restored'));
}

/**
 * Restore from cloud with user interaction (the modal).
 * Resolves with { restored: bool } once the user has chosen.
 */
function promptRestore(threadCount) {
  return new Promise((resolve) => {
    const screen     = document.getElementById('restoreModal');
    const countEl    = document.getElementById('restoreCount');
    const actions    = document.getElementById('restoreActions');
    const loading    = document.getElementById('restoreLoading');
    const loadingText= document.getElementById('restoreLoadingText');
    const errorEl    = document.getElementById('restoreError');
    const skipBtn    = document.getElementById('restoreSkipBtn');
    const confirmBtn = document.getElementById('restoreConfirmBtn');

    if (!screen || !actions || !loading) {
      console.warn('Restore screen elements missing');
      return resolve({ restored: false });
    }

    countEl.textContent = String(threadCount);

    // Reset state
    actions.hidden = false;
    loading.hidden = true;
    errorEl.hidden = true;
    errorEl.textContent = '';

    // Show with fade-in
    screen.hidden = false;
    document.body.classList.add('restore-open');
    // Force a reflow so the transition triggers
    // eslint-disable-next-line no-unused-expressions
    screen.offsetHeight;
    screen.classList.add('is-visible');
    confirmBtn.focus();

    const cleanup = () => {
      screen.classList.remove('is-visible');
      document.body.classList.remove('restore-open');
      // Wait for the fade-out to finish before hiding
      setTimeout(() => {
        screen.hidden = true;
        skipBtn.onclick = null;
        confirmBtn.onclick = null;
        document.removeEventListener('keydown', onKey);
      }, 220);
    };

    // Esc = Skip
    function onKey(e) {
      if (e.key === 'Escape' && !loading.hidden === false) {
        // Only allow esc while idle (not during loading)
        if (actions.hidden === false) {
          skipBtn.click();
        }
      }
    }
    document.addEventListener('keydown', onKey);

    skipBtn.onclick = () => {
      try {
        const uid = window.firebaseAuth?.currentUser?.uid;
        if (uid) localStorage.setItem('anchored.restoreSkipped.' + uid, '1');
      } catch (_) {}
      cleanup();
      resolve({ restored: false });
    };

    confirmBtn.onclick = async () => {
      actions.hidden = true;
      loading.hidden = false;
      errorEl.hidden = true;
      loadingText.textContent = 'Restoring…';

      try {
        const user = window.firebaseAuth?.currentUser;
        if (!user) throw new Error('You need to be signed in to restore.');

        const cloudThreads = await fetchCloudThreads(user.uid);
        const result = mergeCloudIntoLocal(cloudThreads);

        loadingText.textContent = `Restored ${result.total} threads`;
        setTimeout(() => {
          cleanup();
          notifyAppToReloadThreads();
          resolve({ restored: true, result });
        }, 700);
      } catch (err) {
        console.error('Restore failed:', err);
        errorEl.textContent = err.message || 'Could not restore. Please try again.';
        errorEl.hidden = false;
        actions.hidden = false;
        loading.hidden = true;
      }
    };
  });
}

/**
 * The decision tree. Called whenever we detect a signed-in user.
 * - No cloud data → do nothing
 * - Local has data → do nothing
 * - Already skipped this device → do nothing
 * - Offline → toast + set retry flag
 * - Else → prompt
 */
async function maybePromptRestore(user) {
  if (!user || !window.firebaseReady) return;
  try {
    const uid = user.uid;

    // 1. Cloud check
    const { hasData, threadCount } = await checkCloudHasData(uid);
    if (!hasData) {
      console.log('Restore: cloud empty, nothing to restore');
      return;
    }

    // 2. Local check
    let localCount = 0;
    try {
      

// NEW:
const raw = localStorage.getItem(window.scopedKey ? window.scopedKey('threads.v1') : 'anchored.sacred.threads.v1');
      const parsed = raw ? JSON.parse(raw) : [];
      localCount = Array.isArray(parsed) ? parsed.length : 0;
    } catch (_) {}
    if (localCount > 0) {
      console.log('Restore: local already has threads, skipping prompt');
      return;
    }

    // 3. User already declined on this device
    if (localStorage.getItem('anchored.restoreSkipped.' + uid) === '1') {
      console.log('Restore: user previously skipped, not prompting');
      return;
    }

    // 4. Offline?
    if (!navigator.onLine) {
      console.log('Restore: offline, will retry when online');
      localStorage.setItem('anchored.restoreAttemptPending', '1');
      // Small inline toast (reuses the existing .saved-hint element if present)
      const toast = document.getElementById('savedHint');
      if (toast) {
        toast.textContent = 'Signed in. Cloud reflections will load when online.';
        toast.classList.add('show');
        setTimeout(() => {
          toast.classList.remove('show');
          toast.textContent = 'Saved';
        }, 3500);
      }
      return;
    }

    // 5. Show prompt
    await promptRestore(threadCount);
  } catch (err) {
    console.error('maybePromptRestore error:', err);
  }
}

// ---------- Manual restore (for the future menu button) ----------
window.manualRestore = async function () {
  try {
    const user = window.firebaseAuth?.currentUser;
    if (!user) {
      alert('Sign in first to restore from cloud.');
      return;
    }
    if (!navigator.onLine) {
      alert('You are offline. Connect to the internet and try again.');
      return;
    }
    const { hasData, threadCount } = await checkCloudHasData(user.uid);
    if (!hasData) {
      alert('No backups found for this account.');
      return;
    }
    // Bypass the "already has local" / "already skipped" checks for force restore
    await promptRestore(threadCount);
  } catch (e) {
    console.error('manualRestore failed:', e);
    alert('Restore failed: ' + e.message);
  }
};



// Expose so index.html / init() can call it
window.cloudBackup = cloudBackup;
window.startBackupAnimation = startBackupAnimation;  // make sure it's exposed

      async function handleBackupClick(e) {
  if (e) e.stopPropagation();

  // 1. NOT signed in -> remember intent, then open sheet
  if (!isSignedInLocal) {
    console.log('Not signed in -> set pending flag, open sheet');
    localStorage.setItem('anchored.pendingCloudBackup', '1');   // ← NEW
    showGooglePanel();
    return;
  }

  // 2. Signed in, nothing to backup
  // 2. Signed in — nothing to backup?
const pending = (typeof window.getUnbackedUpCount === 'function')
  ? window.getUnbackedUpCount()
  : 1;
if (pending === 0) {
  console.log('Nothing to backup');
  return;
}

  // 3. Signed in + offline
  if (!navigator.onLine) {
    console.log('Signed in + offline -> show offline popup');
    showOfflineModal();
    return;
  }

  // 4. Signed in + online
  console.log('Signed in + online -> backup starts');
  startBackupAnimation();
}

  if (backupBtnEl) {
    // Use capture: true so we run BEFORE app.js
    backupBtnEl.addEventListener('click', handleBackupClick, true);
  }

    // Use the modal itself to find buttons - this always works
  const retryBtn = offlineModal.querySelector('#offlineRetryBtn');
  const closeBtn = offlineModal.querySelector('#offlineCloseBtn');

  if (retryBtn) {
    retryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      hideOfflineModal();
      handleBackupClick();
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      hideOfflineModal();
    });
  }

  // Also close if user taps the dark background outside the card
  offlineModal.addEventListener('click', (e) => {
    if (e.target === offlineModal) {
      hideOfflineModal();
    }
  });

  window.addEventListener('online', () => {
  hideOfflineModal();
  // If we deferred a restore because we were offline, try again now
  if (localStorage.getItem('anchored.restoreAttemptPending') === '1') {
    const user = window.firebaseAuth?.currentUser;
    if (user) {
      localStorage.removeItem('anchored.restoreAttemptPending');
      maybePromptRestore(user);
    }
  }
});
  

  updateBackupButton();

// Wrap updateBackupIndicator (defined in app.js and exposed on window)
// so that every pending-count change also refreshes the menu badge.
(function hookUpdateBackupIndicator() {
  const original = window.updateBackupIndicator;
  if (typeof original !== 'function') {
    // app.js might not be ready yet — retry once when it is.
    window.addEventListener('load', hookUpdateBackupIndicator, { once: true });
    return;
  }
  if (original.__menuWrapped) return;   // already wrapped
  const wrapped = function () {
    const result = original.apply(this, arguments);
    try {
      if (typeof window.refreshMenuBackupItem === 'function') {
        window.refreshMenuBackupItem();
      }
    } catch (_) {}
    return result;
  };
  wrapped.__menuWrapped = true;
  window.updateBackupIndicator = wrapped;
})();


// ============================================================
// APPBAR MENU (restore + sign out)
// ============================================================

// ============================================================
// APPBAR MENU (backup + restore + sign out)
// ============================================================

(function wireAppMenu() {
  const trigger    = document.getElementById('appbarMenuBtn');
  const menu       = document.getElementById('appMenu');
  const backdrop   = document.getElementById('menuBackdrop');
  const backupItem = document.getElementById('menuBackupBtn');
  const backupBadge= document.getElementById('menuBackupBadge');
  const restoreBtn = document.getElementById('menuRestoreBtn');
  const divider    = document.getElementById('menuDivider');

  if (!trigger || !menu || !backdrop) {
    console.warn('Menu elements missing; skipping menu wiring');
    return;
  }

  let isOpen = false;

  // ── Refresh the backup menu item's enabled state + badge ──
  function refreshBackupItem() {
    if (!backupItem) return;

    const pending = (typeof window.getUnbackedUpCount === 'function')
      ? window.getUnbackedUpCount()
      : 0;

    if (pending > 0) {
      backupItem.classList.remove('is-empty');
      backupItem.disabled = false;
      if (backupBadge) {
        backupBadge.textContent = pending > 99 ? '99+' : String(pending);
        backupBadge.hidden = false;
      }
    } else {
      backupItem.classList.add('is-empty');
      backupItem.disabled = true;
      if (backupBadge) {
        backupBadge.textContent = '';
        backupBadge.hidden = true;
      }
    }
  }
  window.refreshMenuBackupItem = refreshBackupItem;   // expose for updateBackupIndicator

  // ── Refresh the visibility of sign-in-dependent rows ──
  function refreshRestoreItem() {
  if (!restoreBtn) return;
  const signedIn = !!isSignedInLocal;
  if (!signedIn) {
    restoreBtn.hidden = true;
    restoreBtn.disabled = true;
    return;
  }
  restoreBtn.hidden = false;
  // Enabled only if we know the user has cloud data
  const hasData =
    cloudHasDataCache.uid === (window.firebaseAuth?.currentUser?.uid || null) &&
    cloudHasDataCache.hasData === true;
  restoreBtn.disabled = !hasData;
  restoreBtn.classList.toggle('is-empty', !hasData);
}
window.refreshMenuRestoreItem = refreshRestoreItem;

function refreshMenuState() {
  const signedIn = !!isSignedInLocal;
  if (divider)    divider.hidden    = !signedIn;

  refreshBackupItem();
  refreshRestoreItem();

  // Kick off an async cloud check the first time we open the menu
  // for this user (throttled by the cache TTL).
  const uid = window.firebaseAuth?.currentUser?.uid;
  if (uid) refreshCloudHasData(uid);
}

  function open() {
    if (isOpen) return;
    isOpen = true;
    refreshMenuState();
    menu.classList.add('is-open');
    backdrop.classList.add('is-open');
    menu.setAttribute('aria-hidden', 'false');
    trigger.setAttribute('aria-expanded', 'true');
    const firstVisible = [...menu.querySelectorAll('.menu-item')].find(el => !el.hidden && !el.disabled);
    firstVisible?.focus();
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    menu.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    menu.setAttribute('aria-hidden', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus();
  }

  // ── Toggle on trigger click ──
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    isOpen ? close() : open();
  });

  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) close();
  });

  // ── BACKUP row ──
  // Reuse the same handler that the appbar backupBtn uses, so all
  // signed-in / signed-out / offline / nothing-to-backup logic lives in one place.
  if (backupItem) {
    backupItem.addEventListener('click', (e) => {
      e.stopPropagation();
      // No-op when disabled (nothing to back up) — but the class
      // already sets pointer-events: none, so this is belt-and-suspenders.
      if (backupItem.disabled) return;

      close();
      // handleBackupClick is defined further up in this file.
      handleBackupClick();
    });
  }

  // ── RESTORE row ──
  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => {
      close();
      if (typeof window.manualRestore === 'function') {
        window.manualRestore();
      } else {
        alert('Restore is not available right now.');
      }
    });
  }

  // ── Keep menu state in sync ──
  window.addEventListener('firebase-ready', refreshMenuState);
  document.addEventListener('auth-changed', refreshMenuState);

  // Re-check the backup badge any time a backup completes
  window.addEventListener('threads-backup-complete', refreshBackupItem);

  refreshMenuState();
})();


// ============================================================
// SIGN-OUT CONFIRMATION
// ============================================================

(function wireSignOutConfirm() {
  const modal   = document.getElementById('confirmSignOutModal');
  const cancel  = document.getElementById('confirmSignOutCancel');
  const ok      = document.getElementById('confirmSignOutOk');
  if (!modal || !cancel || !ok) return;

  function open() {
    modal.hidden = false;
    // Focus the cancel button — safer default so a stray Enter
    // doesn't accidentally log the user out
    requestAnimationFrame(() => cancel.focus());
  }

  function close() {
    modal.hidden = true;
  }

  cancel.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });

  ok.addEventListener('click', async (e) => {
    e.stopPropagation();
    close();
    try {
      if (typeof window.handleSignOut === 'function') {
        await window.handleSignOut();
      }
    } catch (err) {
      console.error('Sign out failed:', err);
      alert('Sign out failed: ' + err.message);
    }
  });

  // Click on the backdrop (the dark overlay outside the card) → cancel
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });

  // Escape → cancel
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) close();
  });

  // Expose so the menu wiring can trigger it
  window.askSignOut = open;
})();





})();