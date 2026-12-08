/* ==========================================================================
   Anchored — App Update Checker
   WhatsApp-style forced update with a 30-day grace period.

   • Checks for updates only when online (not on offline launches).
   • Starts a 30-day countdown the first time the user's device sees
     a newer version.
   • Shows one gentle reminder per week with a countdown in days.
   • After the deadline, blocks the app until the user updates.
   • State persists across reloads via localStorage.
   ========================================================================== */

(function () {
  'use strict';

  // ── The app's built-in version ──────────────────────────────────────────
  // This is what THIS build of the app knows itself to be. Whenever you
  // deploy a new version, bump this AND version.json together.
  const APP_VERSION = '0.0.1';
  window.APP_VERSION = APP_VERSION;

  // ── Tunables ────────────────────────────────────────────────────────────
  const GRACE_DAYS     = 30;
  const REMIND_EVERY_MS = 7 * 24 * 60 * 60 * 1000;   // 1 week
  const CHECK_EVERY_MS  = 24 * 60 * 60 * 1000;       // re-check daily if app left open
  const VERSION_URL     = 'version.json';

  // ── Storage keys ────────────────────────────────────────────────────────
  const K_FIRST_SEEN   = 'anchored.update.firstSeenVersion';
  const K_DEADLINE     = 'anchored.update.deadline';
  const K_LAST_REMIND  = 'anchored.update.lastReminderAt';
  const K_LAST_CHECK   = 'anchored.update.lastCheckAt';

  // ── Small helpers ───────────────────────────────────────────────────────
  const now = () => Date.now();

  const getNum = (k) => {
    const v = localStorage.getItem(k);
    return v ? Number(v) || 0 : 0;
  };
  const setNum = (k, v) => {
    try { localStorage.setItem(k, String(v)); } catch (_) {}
  };
  const del = (k) => { try { localStorage.removeItem(k); } catch (_) {} };

  // ── Core: fetch version.json and compare ────────────────────────────────
  let checking = false;

  async function checkForUpdate() {
    if (checking) return;
    if (!navigator.onLine) return;

    checking = true;
    try {
      const res = await fetch(VERSION_URL + '?t=' + now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);

      const data = await res.json();
      const remote = String(data?.version || '').trim();
      if (!remote) return;

      setNum(K_LAST_CHECK, now());

      if (remote === APP_VERSION) {
        // We're up to date — clear any existing countdown/block state
        // (this is what happens right after the user updates & reloads).
        del(K_FIRST_SEEN);
        del(K_DEADLINE);
        del(K_LAST_REMIND);
        hideReminder();
        hideBlock();
        return;
      }

      // A newer version exists. Start the countdown if not already running.
      if (!getNum(K_FIRST_SEEN)) {
        setNum(K_FIRST_SEEN, now());
        setNum(K_DEADLINE, now() + GRACE_DAYS * 24 * 60 * 60 * 1000);
        // First detection counts as "remind now"
        setNum(K_LAST_REMIND, 0);
      }

      evaluateUpdateState();
    } catch (err) {
      // Silent — never bother the user about a failed update check.
      console.warn('[updates] check failed:', err);
    } finally {
      checking = false;
    }
  }

  // ── Decide what to show based on stored state ───────────────────────────
  function evaluateUpdateState() {
  // DEV flags: force the reminder or the block for visual iteration.
  const params = new URLSearchParams(location.search);
  if (params.has('update')) {
    showReminder(GRACE_DAYS);
    return;
  }
  if (params.has('updateblock')) {
    showBlock();
    return;
  }

  

    
    
    


  const deadline = getNum(K_DEADLINE);
  if (!deadline) return;

  const msLeft = deadline - now();
  const daysLeft = Math.max(0, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));

  if (daysLeft <= 0) {
    hideReminder();
    showBlock();
    return;
  }

  const lastRemind = getNum(K_LAST_REMIND);
  if (now() - lastRemind >= REMIND_EVERY_MS) {
    setNum(K_LAST_REMIND, now());
    showReminder(daysLeft);
  }
}

  
  // ── Reminder bottom sheet (dismissible, one per week) ──────────────────
function showReminder(daysLeft) {
  hideReminder();

  const sheet = document.createElement('div');
  sheet.id = 'updateReminder';
  sheet.className = 'update-sheet-backdrop';
  sheet.innerHTML = `
    <div class="update-sheet" role="dialog" aria-modal="true" aria-labelledby="updateSheetTitle">
      <button class="update-sheet-close" type="button" aria-label="Dismiss">✕</button>

      <div class="update-sheet-logo" aria-hidden="true">
        <div class="update-sheet-logo-mark"></div>
      </div>

      <h1 class="update-sheet-title" id="updateSheetTitle">Anchored</h1>

      <p class="update-sheet-body">
        A new version is ready.
        ${daysLeft > 0
          ? `Please update within <strong>${daysLeft}</strong> day${daysLeft === 1 ? '' : 's'} to keep using Anchored.`
          : ''}
      </p>

      <button class="update-sheet-btn" type="button">Update now</button>
    </div>
  `;
  document.body.appendChild(sheet);

  // Animate in
  requestAnimationFrame(() => sheet.classList.add('is-open'));

  const close = () => {
    sheet.classList.remove('is-open');
    setTimeout(() => sheet.remove(), 300);
  };

  sheet.querySelector('.update-sheet-close').addEventListener('click', close);
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) close();   // backdrop click
  });
  sheet.querySelector('.update-sheet-btn').addEventListener('click', () => {
    reloadForUpdate();
  });

  document.addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') {
      close();
      document.removeEventListener('keydown', esc);
    }
  });
}

function hideReminder() {
  const el = document.getElementById('updateReminder');
  if (el) el.remove();
}

  // ── Hard block (non-dismissible) ────────────────────────────────────────
  // ── Hard block (non-dismissible) ────────────────────────────────────────
function showBlock() {
  if (document.getElementById('updateBlock')) return;

  const overlay = document.createElement('div');
  overlay.id = 'updateBlock';
  overlay.className = 'update-block';
  overlay.innerHTML = `
    <div class="update-block-inner">
      <div class="update-block-logo" aria-hidden="true">
        <img src="icons/app_logo.png" alt="" />
      </div>

      <h1 class="update-block-title">Update to continue</h1>

      <p class="update-block-body">
        This version of Anchored is no longer supported.
        Update to continue using Anchored.
      </p>

      <button class="update-block-btn" type="button">Update now</button>

      <p class="update-block-foot">
        Your preservations stay safe, private and sercured.
      </p>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.querySelector('.update-block-btn').addEventListener('click', () => {
    reloadForUpdate();
  });

  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';
}

  function hideBlock() {
    const el = document.getElementById('updateBlock');
    if (el) el.remove();
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
  }

  // ── Update action ───────────────────────────────────────────────────────
  function reloadForUpdate() {
    // Cache-bust so the browser definitely fetches fresh assets.
    const url = new URL(window.location.href);
    url.searchParams.set('v', String(now()));
    window.location.replace(url.toString());
  }

  // ── Scheduling ──────────────────────────────────────────────────────────
  function startSchedulers() {
    // Re-check daily while the app is open and online
    setInterval(() => {
      if (navigator.onLine) checkForUpdate();
    }, CHECK_EVERY_MS);

    // Re-evaluate every hour in case a user leaves the app open across
    // the deadline. This makes the block appear promptly.
    setInterval(evaluateUpdateState, 60 * 60 * 1000);
  }

  // ── Boot ────────────────────────────────────────────────────────────────
  function boot() {
    // Per your spec: don't check on launch if offline. If online at launch,
    // do one check (this is the "comes back online" case for most users
    // since the app opens with a network).
    if (navigator.onLine) {
      checkForUpdate();
    }

    // Always evaluate stored state immediately — a user who is past the
    // deadline and offline should still see the block.
    evaluateUpdateState();

    // Re-check and re-evaluate whenever connectivity is restored.
    window.addEventListener('online', () => {
      checkForUpdate();
    });

    // If we come back online and there's a running countdown, re-evaluate
    // (in case the user crossed the deadline while offline).
    window.addEventListener('online', evaluateUpdateState);

    startSchedulers();
  }

  // Public API (in case other modules want to nudge a check)
  window.checkForAppUpdate = checkForUpdate;

  boot();
})();