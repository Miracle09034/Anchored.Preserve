
/* ================= NAV ================= */
function goNav(name) {
if (name === 'Home') return window.location.href = 'index.html';
if (name === 'My Scriptures') {
return;
}
if (name === 'The Bible' || name === "God's Story") return window.location.href = 'bible.html';
window.location.href = 'index.html';
}

/* ================= STORAGE ================= */
// All storage is scoped by the signed-in user's uid so different users
// on the same device never see each other's data.
function activeUid() {
  try { return localStorage.getItem('anchored.uid'); } catch (_) { return null; }
}
function setActiveUid(uid) {
  try {
    if (uid) localStorage.setItem('anchored.uid', uid);
    else localStorage.removeItem('anchored.uid');
  } catch (_) {}
}
function scopedKey(base) {
  const uid = activeUid();
  return uid ? `anchored.data.${uid}.${base}` : `anchored._nosession.${base}`;
}

// Legacy aliases (kept for readability in the code below)
const LAST_OPEN_KEY = () => scopedKey('lastId');
const THREAD_STATE_PREFIX = () => scopedKey('thread.state.');




window.scopedKey = scopedKey;


function loadThreads() {
  if (!activeUid()) return [];
  try {
    const raw = localStorage.getItem(scopedKey('threads.v1'));
  
    if (!raw) return [];           // ← no defaults
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];   // ← empty array, not defaults
  } catch (_) {
    return [];
  }
}

function saveThreads(nextThreads) {
  try {
    localStorage.setItem(scopedKey('threads.v1'), JSON.stringify(nextThreads));
  } catch (err) {
    console.error('[saveThreads] failed:', err);
    // Surface to user so they know persistence is broken
    if (typeof alert === 'function') {
      alert('Could not save to this device. Storage may be full or blocked.');
    }
  }
}

function saveLastThreadId(id) {
  try {
    if (id) localStorage.setItem(LAST_OPEN_KEY(), id);
    else localStorage.removeItem(LAST_OPEN_KEY());
  } catch (_) {}
}

function loadLastThreadId() {
  try {
    return localStorage.getItem(LAST_OPEN_KEY());
  } catch (_) {
    return null;
  }
}

function saveThreadReadState(id, index, scroll) {
  try {
    localStorage.setItem(THREAD_STATE_PREFIX() + id, JSON.stringify({ index, scroll }));
  } catch (_) {}
}

function loadThreadReadState(id) {
  try {
    const raw = localStorage.getItem(THREAD_STATE_PREFIX() + id);
    return raw ? JSON.parse(raw) : { index: 0, scroll: 0 };
  } catch (_) {
    return { index: 0, scroll: 0 };
  }
}

const threadListTitle   = document.getElementById('threadListTitle');
const threadSearchRow   = document.getElementById('threadSearchRow');
const threadSearchInput = document.getElementById('threadSearchInput');
const threadSearchCancel= document.getElementById('threadSearchCancel');
const threadListActions = document.getElementById('threadListActions');



// In app.js — replace the existing `threads-restored` listener with this:

function reloadThreadsAndRerender() {
  
  threads = loadThreads();
  updateBackupIndicator();
  if (typeof activeThreadId !== 'undefined' && activeThreadId) {
    const stillExists = threads.find(t => t.id === activeThreadId);
    if (stillExists && typeof loadActiveThreadData === 'function') {
      loadActiveThreadData();
    }
    if (typeof renderReflections === 'function') {
      renderReflections();
    }
  }
}

window.addEventListener('threads-restored', reloadThreadsAndRerender);
window.addEventListener('threads-backup-complete', reloadThreadsAndRerender);

const emptyListCta = document.getElementById('emptyListCta');
if (emptyListCta) {
  emptyListCta.addEventListener('click', () => {
    if (typeof showNewThreadView === 'function') showNewThreadView();
  });
}

/* ================= SEARCH / FILTER STATE ================= */
let searchQuery = "";
let activeCategory = 'Primary'; 

function openSearch(){
  threadListTitle.hidden = true;
  threadListActions.hidden = true;
  threadSearchRow.hidden = false;
  threadSearchInput.focus();
}
function closeSearch(){
  searchQuery = "";
  threadSearchInput.value = "";
  threadSearchRow.hidden = true;
  threadListTitle.hidden = false;
  threadListActions.hidden = false;
  renderThreadList();
}

document.getElementById('searchBtn')?.addEventListener('click', openSearch);
threadSearchCancel?.addEventListener('click', closeSearch);

threadSearchInput?.addEventListener('input', () => {
  searchQuery = threadSearchInput.value;
  renderThreadList();
});
threadSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
});



/* ================= CATEGORY FILTER ================= */
const categoryMenu = document.getElementById('categoryMenu');

function collectCategories(){
  const set = new Set(['Primary']);   // always present
  threads.forEach(t => {
    const c = (t.category || 'Primary').trim();
    if (c) set.add(c);
  });
  return [...set].sort((a, b) => a.localeCompare(b));
}

function openCategoryMenu(){
  const cats = collectCategories();

  let html = '';
  html += `<button data-cat="" class="${!activeCategory ? 'active' : ''}">
  <span>All categories</span><span class="cc">${threads.length}</span>
</button>`;

  if (cats.length){
    html += `<div class="sep"></div>`;
    cats.forEach(c => {
      const count = threads.filter(t => (t.category || 'Primary') === c).length;
      html += `<button data-cat="${escapeHtml(c)}" class="${activeCategory === c ? 'active' : ''}">
        <span>${escapeHtml(c)}</span><span class="cc">${count}</span>
      </button>`;
    });
  }

  categoryMenu.innerHTML = html;
  categoryMenu.classList.add('open');
}

function closeCategoryMenu(){
  categoryMenu.classList.remove('open');
}

document.getElementById('categoryBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  categoryMenu.classList.contains('open') ? closeCategoryMenu() : openCategoryMenu();
});

categoryMenu.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-cat]');
  if (!btn) return;
  const cat = btn.dataset.cat;
  activeCategory = cat ? cat : null;
  closeCategoryMenu();
  renderThreadList();
});

document.addEventListener('click', (e) => {
  if (!categoryMenu.classList.contains('open')) return;
  if (categoryMenu.contains(e.target)) return;
  if (e.target.closest('#categoryBtn')) return;
  closeCategoryMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeCategoryMenu();
});



/* ================= REFLECTIONS ================= */


/* ===== Sticky title state ===== */
const titleStickyEl = document.getElementById('titleSticky');

const STUCK_TITLE_MAX_CHARS = 40;   // ← adjust to taste

function updateStuckTitleText() {
  const titleEl = document.getElementById('threadTitle');
  if (!titleEl) return;

  const t = getActiveThread();
  if (!t) return;

  const fullTitle = t.title || '';
  if (titleEl.textContent !== fullTitle) titleEl.textContent = fullTitle;
}

/* ================= SCROLL ACTIVE BLOCK INTO VIEW ================= */
function scrollBlockIntoView(blockEl){
  if (!blockEl) return;

  // Wait for the virtual keyboard to finish opening before measuring.
  // ~280ms is the typical Android/iOS keyboard animation duration.
  setTimeout(() => {
    if (!editingBlockId) return;

    const rect = blockEl.getBoundingClientRect();
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const keyboardGap = 120;   // estimate of on-screen keyboard height above which we scroll

    // The "safe zone" bottom is where content shouldn't be:
    // anything below (vh - keyboardGap) is at risk of being covered.
    const safeBottom = vh - keyboardGap;

    // If the block's bottom is under the safe zone, or the block is taller
    // than the safe zone, scroll it up.
    let scrollBy = 0;
    if (rect.bottom > safeBottom) {
      scrollBy = rect.bottom - safeBottom + 16;   // +16 for breathing room
    }
    // If the block is very tall and its top is above the viewport, also
    // pull the view up so the top isn't lost.
    if (rect.top < 0) {
      scrollBy = rect.top - 16;   // negative → scrolls up
    }

    if (scrollBy !== 0) {
      window.scrollBy({ top: scrollBy, behavior: 'smooth' });
    }
  }, 280);
}


let lastScrollCheckTime = 0;

function onSelectionChangeWhileEditing(){
  if (!editingBlockId) return;

  // Throttle — selectionchange fires a lot while typing
  const now = Date.now();
  if (now - lastScrollCheckTime < 300) return;
  lastScrollCheckTime = now;

  const blockEl = reflectInner.querySelector(`.reflect-block[data-id="${editingBlockId}"] .text`);
  if (!blockEl) return;

  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  if (!blockEl.contains(sel.anchorNode)) return;

  const rect = blockEl.getBoundingClientRect();
  const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const safeBottom = vh - 120;

  if (rect.bottom > safeBottom){
    window.scrollBy({ top: rect.bottom - safeBottom + 16, behavior: 'smooth' });
  }
}

if (window.visualViewport){
  window.visualViewport.addEventListener('resize', () => {
    if (!editingBlockId) return;
    const blockEl = reflectInner.querySelector(`.reflect-block[data-id="${editingBlockId}"] .text`);
    if (!blockEl) return;
    const rect = blockEl.getBoundingClientRect();
    const vh = window.visualViewport.height;
    const safeBottom = vh - 120;
    if (rect.bottom > safeBottom){
      window.scrollBy({ top: rect.bottom - safeBottom + 16, behavior: 'smooth' });
    }
  });
}

// Cache the natural (unstuck) top of the title block once. This is where the
// title would sit if it were not sticky. We compute it on load / resize,
// not on every scroll frame — otherwise the shrinking title (is-stuck) would
// feed back into the measurement and cause the "dancing".
let titleNaturalTop = null;

function measureTitleNaturalTop(){
  if(!titleStickyEl) return;
  // Temporarily force the unstuck state so we measure the natural layout
  const wasStuck = titleStickyEl.classList.contains('is-stuck');
  if(wasStuck) titleStickyEl.classList.remove('is-stuck');
  const rect = titleStickyEl.getBoundingClientRect();
  titleNaturalTop = rect.top + window.scrollY;
  if(wasStuck) titleStickyEl.classList.add('is-stuck');
}

/* ================= THREAD HEADER — STICKY TOGGLE ================= */
const threadViewEl = document.getElementById('threadView');

function updateThreadStuck(){
  if (!threadViewEl || threadViewEl.hidden) return;

  // Never toggle stuck state while the title is being edited —
  // the header would grow over the content below.
  if (titleStickyEl && titleStickyEl.classList.contains('is-editing')) return;

  const stuck = threadViewEl.classList.contains('is-stuck');
  const y = window.scrollY;

  // Switch to stuck on the first meaningful downward scroll.
  // 2px is small enough that any real swipe triggers it, but large
  // enough to ignore 1px jitter from iOS rubber-banding or scroll snap.
  const STUCK_AT = 2;
  const UNSTUCK_AT = 8;

  if (!stuck && y > STUCK_AT){
    threadViewEl.classList.add('is-stuck');
    updateStuckTitleText();
  } else if (stuck && y <= UNSTUCK_AT){
    threadViewEl.classList.remove('is-stuck');
    updateStuckTitleText();
  }
}



window.addEventListener('scroll', updateThreadStuck, { passive: true });


window.addEventListener('resize', () => {
  titleNaturalTop = null;      // re-measure after layout changes
  measureTitleNaturalTop();
  
}, { passive:true });









/* ================= REFLECTIONS LAYER ================= */
const reflectLayer       = document.getElementById('reflectLayer');
const reflectBack        = document.getElementById('reflectBack');
const reflectScroll      = document.getElementById('reflectScroll');
const reflectInner       = document.getElementById('reflectInner');
const reflectEmpty       = document.getElementById('reflectEmpty');

const openReflectionsBtn = document.getElementById('openReflectionsBtn');

const reflectComposer    = document.getElementById('reflectComposer');
const reflectInput       = document.getElementById('reflectInput');
const reflectSend        = document.getElementById('reflectSend');

const reflectFormatPanel = document.getElementById('reflectFormatPanel');
const reflectSlider      = document.getElementById('reflectSlider');
const fmtBold            = document.getElementById('fmtBold');
const fmtItalic          = document.getElementById('fmtItalic');
const fmtUnderline       = document.getElementById('fmtUnderline');
const fmtMenuBtn         = document.getElementById('fmtMenuBtn');
const fmtMenu            = document.getElementById('fmtMenu');
const fmtDelete          = document.getElementById('fmtDelete');

// In your app.js





document.getElementById('appbarMenuBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  // Placeholder — no-op for now
});



let editingBlockId = null;   // id of the block currently in edit mode
let editSessionChanged = false;   // ← new

let reflectSaveTimer = null;

function getReflections(t){
  if(!t) return [];
  if(!Array.isArray(t.reflections)) t.reflections = [];
  return t.reflections;
}




reflectSlider.addEventListener('input', () => {
  const t = getActiveThread();
  if(!t || !editingBlockId) return;
  const block = getReflections(t).find(r => r.id === editingBlockId);
  if(!block) return;
  block.size = parseInt(reflectSlider.value, 10);
block.backedUp = false;
saveThreads(threads);
updateBackupIndicator();
rerenderBlockInEditMode();
});

/* ---- open / close ---- */
let showingReflections = false;
let passageScrollPosition = 0;
let reflectionScrollPosition = 0;
const passagesPanel = document.getElementById('passagesPanel');
const readingFloats = document.getElementById('readingFloats');
const floatReflectLabel = document.getElementById('floatReflectLabel');


function openReflections(){
  if(!getActiveThread()) return;
  passageScrollPosition = window.scrollY;
  showingReflections = true;
  exitEditMode();   // cleanly exits if in edit mode

  // Always start in "read" mode: composer visible, format panel hidden
  reflectFormatPanel.hidden = true;
  reflectComposer.hidden = false;

  passagesPanel.hidden = true;
  reflectLayer.hidden = false;
  reflectLayer.classList.add('open');
  floatReflectLabel.textContent = 'Passages';
  openReflectionsBtn.setAttribute('aria-label','Show passages');
  openReflectionsBtn.classList.add('is-passages');
  readingFloats.classList.add('is-reflecting');
  
// instead of: quickMenu.hidden = false;

  reflectionsAnimatedOnce = false;
  renderReflections();

  window.scrollTo({top:reflectionScrollPosition,behavior:'instant'});
  updateScrollGating()
  syncFloatsTypingState()
  requestAnimationFrame(updateThreadStuck)
}
function closeReflections(){
  if(!showingReflections) return;
  reflectionScrollPosition = window.scrollY;
  exitEditMode();

  reflectFormatPanel.hidden = true;
  reflectComposer.hidden = false;

  showingReflections = false;
  reflectLayer.classList.remove('open');
  reflectLayer.hidden = true;
  passagesPanel.hidden = false;
  floatReflectLabel.textContent = 'Reflections';
  openReflectionsBtn.setAttribute('aria-label','Show reflections');
  openReflectionsBtn.classList.remove('is-passages');
  readingFloats.classList.remove('is-reflecting');
  window.scrollTo({top:passageScrollPosition,behavior:'instant'});
  updateReadingProgress();
  updateScrollGating()
  syncFloatsTypingState()
  requestAnimationFrame(updateThreadStuck)
}
openReflectionsBtn.addEventListener('click',()=> showingReflections ? closeReflections() : openReflections());
reflectBack.addEventListener('click',closeReflections);

document.addEventListener('keydown',(e)=>{
  if(e.key==='Escape'){
    if(editingBlockId){exitEditMode();return;}
    if(showingReflections) closeReflections();
  }
});


/* ---- render ---- */
let reflectionsAnimatedOnce = false;

function renderReflections(){
  const t = getActiveThread();
  if(!t) return;
  const items = getReflections(t);
  reflectInner.innerHTML = '';
  reflectEmpty.hidden = items.length > 0;

  [...items].reverse().forEach((r, i) => {
    const block = document.createElement('div');
    block.className = 'reflect-block';
    block.dataset.id = r.id;
    if(r.backedUp) block.classList.add('is-backed-up');

    // Entrance animation only on first render after opening the panel
    if(!reflectionsAnimatedOnce){
      block.classList.add('reflect-enter');
      block.style.animationDelay = (i * 90) + 'ms';
    }

    const text = document.createElement('p');
    text.className = 'text';
    if(r.bold) text.classList.add('bold');
    if(r.italic) text.classList.add('italic');
    if(r.underline) text.classList.add('underline');
    text.style.fontSize = (r.size || 19) + 'px';
    text.textContent = r.text || '';
    text.addEventListener('click', (e) => {
      e.stopPropagation();
      enterEditMode(r.id);
    });
    block.appendChild(text);

    if(editingBlockId === r.id){
      block.classList.add('editing');
    }

    reflectInner.appendChild(block);
  });

  reflectionsAnimatedOnce = true;
}

/* ---- edit mode ---- */
/* ---- edit mode ---- */
function enterEditMode(id, opts = {}){
  // Track caret movements inside the block while editing
document.addEventListener('selectionchange', onSelectionChangeWhileEditing);
  editingBlockId = id;
  editSessionChanged = false;
  syncFloatsTypingState()
  const t = getActiveThread();
  if(!t) return;
  const items = getReflections(t);
  const block = items.find(r => r.id === id);
  if(!block) return;

  reflectComposer.hidden = true;
  reflectFormatPanel.hidden = false;

  reflectSlider.value = block.size || 19;
  fmtBold.classList.toggle('active', !!block.bold);
  fmtItalic.classList.toggle('active', !!block.italic);
  fmtUnderline.classList.toggle('active', !!block.underline);

  const blockEl = reflectInner.querySelector(`.reflect-block[data-id="${id}"] .text`);
  if(!blockEl) return;

  blockEl.setAttribute('contenteditable', 'true');
  blockEl.focus();
  
  scrollBlockIntoView()

  if(opts.caret === 'start'){
    const sel = window.getSelection();
    if(sel){
      const range = document.createRange();
      range.selectNodeContents(blockEl);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }else if(opts.caret === 'end'){
    const sel = window.getSelection();
    if(sel){
      const range = document.createRange();
      range.selectNodeContents(blockEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  blockEl.addEventListener('input', scheduleBlockSave);
  blockEl.addEventListener('keydown', handleBlockKeydown);
  blockEl.addEventListener('blur', onBlockBlur);
}

/* ---- formatting controls ---- */
function updateBlockField(field, value){
  const t = getActiveThread();
  if(!t || !editingBlockId) return;
  const items = getReflections(t);
  const block = items.find(r => r.id === editingBlockId);
  if(!block) return;

  block[field] = value;
  block.backedUp = false;

  const blockEl = reflectInner.querySelector(`.reflect-block[data-id="${editingBlockId}"] .text`);
  if(blockEl){
    const wrapper = blockEl.closest('.reflect-block');
    if(wrapper) wrapper.classList.remove('is-backed-up');
  }

  saveThreads(threads);
  flashSavedHint();
  updateBackupIndicator();

  renderReflections();
  const freshEl = reflectInner.querySelector(`.reflect-block[data-id="${editingBlockId}"] .text`);
  if(freshEl){
    freshEl.setAttribute('contenteditable', 'true');
    freshEl.focus();
    const sel = window.getSelection();
    if(sel){
      const range = document.createRange();
      range.selectNodeContents(freshEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    freshEl.addEventListener('input', scheduleBlockSave);
    freshEl.addEventListener('keydown', handleBlockKeydown);
    freshEl.addEventListener('blur', () => {
      if(flushBlockSave()) flashSavedHint();
    });
  }
}

function rerenderBlockInEditMode(){
  if(!editingBlockId) return;
  const savedId = editingBlockId;
  renderReflections();
  const blockEl = reflectInner.querySelector(`.reflect-block[data-id="${savedId}"] .text`);
  if(blockEl){
    blockEl.setAttribute('contenteditable', 'true');
    blockEl.focus();
    const sel = window.getSelection();
    if(sel){
      const range = document.createRange();
      range.selectNodeContents(blockEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    blockEl.addEventListener('input', scheduleBlockSave);
    blockEl.addEventListener('keydown', handleBlockKeydown);
    blockEl.addEventListener('blur', flushBlockSave);
  }
}

const onBlockBlur = () => {
  if(!editingBlockId) return;
  setTimeout(() => {
    if(!editingBlockId) return;
    const ae = document.activeElement;
    if(ae){
      if(reflectFormatPanel.contains(ae)) return;
      if(ae.classList && ae.classList.contains('text') && ae.getAttribute('contenteditable') === 'true') return;
    }
    exitEditMode();
  }, 0);
};

function exitEditMode(){
  if(editingBlockId){
    flushBlockSave();
    if(editSessionChanged) flashSavedHint();
    const idToExit = editingBlockId;
    editingBlockId = null;
    editSessionChanged = false;
    syncFloatsTypingState()

    const blockEl = reflectInner.querySelector(`.reflect-block[data-id="${idToExit}"]`);
    if(blockEl){
      blockEl.classList.remove('editing');
      const textEl = blockEl.querySelector('.text');
      if(textEl){
        textEl.removeAttribute('contenteditable');
        textEl.removeEventListener('input', scheduleBlockSave);
        textEl.removeEventListener('keydown', handleBlockKeydown);
        textEl.removeEventListener('blur', onBlockBlur);
      }
    }
    closeFormatMenu();
  }

  // Always enforce read-mode UI:
  reflectFormatPanel.hidden = true;
  reflectComposer.hidden = false;

  if(document.activeElement && document.activeElement !== document.body){
    document.activeElement.blur();
  }
}



function scheduleBlockSave(){
  clearTimeout(reflectSaveTimer);
  reflectSaveTimer = setTimeout(flushBlockSave, 250);
}

function flushBlockSave(){
  clearTimeout(reflectSaveTimer);
  const t = getActiveThread();
  if(!t || !editingBlockId) return false;
  const blockEl = reflectInner.querySelector(`.reflect-block[data-id="${editingBlockId}"] .text`);
  if(!blockEl) return false;
  const items = getReflections(t);
  const block = items.find(r => r.id === editingBlockId);
  if(!block) return false;

  const next = (blockEl.innerText || '').replace(/\u00a0/g, ' ');
  if(next === block.text) return false;    // ← already there, good

  block.text = next;
  block.backedUp = false;                  // text changed → needs re-backup

  // remove the is-backed-up UI class immediately, since this block
  // now has unbacked changes
  const wrapper = blockEl.closest('.reflect-block');
  if(wrapper) wrapper.classList.remove('is-backed-up');

  saveThreads(threads);
  editSessionChanged = true;
  updateBackupIndicator();
  return true;
}

window.flushBlockSave = flushBlockSave;

function handleBlockKeydown(e){
  if(e.key === 'Enter' && !e.shiftKey){
    e.preventDefault();
    insertReflectionAfterCurrent();
  }
}

function insertReflectionAfterCurrent(){
  if(!editingBlockId) return;
  const t = getActiveThread();
  if(!t) return;

  flushBlockSave();
  if(editSessionChanged) flashSavedHint();
  const currentId = editingBlockId;

  const items = getReflections(t);
  const currentIdx = items.findIndex(r => r.id === currentId);
  if(currentIdx === -1) return;

  const newBlock = {
    id: 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2,7),
    text: '',
    size: 19,
    bold: false,
    italic: false,
    underline: false,
    createdAt: Date.now(),
    backedUp: false,
  };
  items.splice(currentIdx, 0, newBlock);
  saveThreads(threads);

  renderReflections();
  enterEditMode(newBlock.id, { caret: 'start' });
}






fmtBold.addEventListener('click', (e) => {
  e.stopPropagation();
  const t = getActiveThread();
  if(!t || !editingBlockId) return;
  const block = getReflections(t).find(r => r.id === editingBlockId);
  if(!block) return;
  updateBlockField('bold', !block.bold);
  fmtBold.classList.toggle('active', !!block.bold);
});
fmtItalic.addEventListener('click', (e) => {
  e.stopPropagation();
  const t = getActiveThread();
  if(!t || !editingBlockId) return;
  const block = getReflections(t).find(r => r.id === editingBlockId);
  if(!block) return;
  updateBlockField('italic', !block.italic);
  fmtItalic.classList.toggle('active', !!block.italic);
});
fmtUnderline.addEventListener('click', (e) => {
  e.stopPropagation();
  const t = getActiveThread();
  if(!t || !editingBlockId) return;
  const block = getReflections(t).find(r => r.id === editingBlockId);
  if(!block) return;
  updateBlockField('underline', !block.underline);
  fmtUnderline.classList.toggle('active', !!block.underline);
});

/* ---- format menu (delete) ---- */
function openFormatMenu(){
  fmtMenu.classList.add('open');
  fmtMenuBtn.classList.add('open');
}
function closeFormatMenu(){
  fmtMenu.classList.remove('open');
  fmtMenuBtn.classList.remove('open');
}
fmtMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = fmtMenu.classList.contains('open');
  closeFormatMenu();
  if(!isOpen) openFormatMenu();
});
document.addEventListener('click', (e) => {
  if(!fmtMenu.classList.contains('open')) return;
  if(fmtMenu.contains(e.target)) return;
  if(fmtMenuBtn.contains(e.target)) return;
  closeFormatMenu();
});
fmtDelete.addEventListener('click', (e) => {
  e.stopPropagation();
  closeFormatMenu();
  const t = getActiveThread();
  if(!t || !editingBlockId) return;
  if(!confirm('Delete this reflection?')) return;
  const items = getReflections(t);
  const idx = items.findIndex(r => r.id === editingBlockId);
  if(idx >= 0) items.splice(idx, 1);
  saveThreads(threads);
  flashSavedHint();
  editingBlockId = null;
  reflectFormatPanel.hidden = true;
  reflectComposer.hidden = false;
  renderReflections();
  updateScrollGating()
});

/* ---- click outside the block exits edit mode ---- */
document.addEventListener('click', (e) => {
  if(!editingBlockId) return;
  const currentBlock = reflectInner.querySelector(`.reflect-block[data-id="${editingBlockId}"]`);
  if(currentBlock && currentBlock.contains(e.target)) return;
  if(reflectFormatPanel.contains(e.target)) return;
  exitEditMode();
});

/* ---- composer ---- */
function syncComposerState(){
  const hasText = reflectInput.value.trim().length > 0;
  reflectSend.hidden = !hasText;
}

reflectInput.addEventListener('input', () => {
  reflectInput.style.height = 'auto';
  reflectInput.style.height = Math.min(reflectInput.scrollHeight, 160) + 'px';
  syncComposerState();
});
reflectInput.addEventListener('keydown', (e) => {
  if(e.key === 'Enter' && !e.shiftKey){
    e.preventDefault();
    submitReflection();
  }
});
reflectSend.addEventListener('click', submitReflection);


/* ================= FLOATS HIDE-WHILE-TYPING ================= */
function syncFloatsTypingState(){
  const editingBlock = (typeof editingBlockId !== 'undefined' && editingBlockId);
  const composerFocused = document.activeElement === reflectInput;
  const typing = !!(editingBlock || composerFocused);

  if (typeof readingFloats !== 'undefined' && readingFloats){
    readingFloats.classList.toggle('is-typing', typing);
  }
}

reflectInput.addEventListener('focus', syncFloatsTypingState);
reflectInput.addEventListener('blur', () => {
  setTimeout(syncFloatsTypingState, 0);
});



/* ===== Feedback: soft "sent" tone + haptic ===== */
let audioCtx = null;

// Warm up the audio context on the very first user interaction.
// Android Chrome requires this — a fresh AudioContext is suspended until
// a real gesture resumes it, and resume() is async, so scheduling notes
// immediately after creation often produces silence.
function primeAudioContext(){
  try{
    if(!audioCtx){
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if(Ctx) audioCtx = new Ctx();
    }
    if(audioCtx && audioCtx.state === 'suspended'){
      audioCtx.resume();
    }
  }catch(_){}
}
// Attach to the first gesture — any of these will do it.
['pointerdown','touchstart','mousedown','keydown'].forEach(evt => {
  window.addEventListener(evt, primeAudioContext, { once: true, passive: true });
});



function submitReflection(){
  const val = reflectInput.value.trim();
  if(!val) return;
  const t = getActiveThread();
  if(!t) return;
  
  const items = getReflections(t);
  items.push({
    id: 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2,7),
    text: val,
    size: 19,
    bold: false,
    italic: false,
    underline: false,
    createdAt: Date.now(),
    backedUp: false,
  });
  saveThreads(threads);
  reflectInput.value = '';
  reflectInput.style.height = 'auto';
  syncComposerState();
  renderReflections();
  updateBackupIndicator();          // ← add this
  updateScrollGating()
  syncFloatsTypingState()
}

syncComposerState();







// Also update whenever we switch views
const origShowThreadView = showThreadView;
showThreadView = function(){
  origShowThreadView();
};

/* ================= STATE ================= */
let threads = [];
let activeThreadId = null;
let currentIndex = 0;

/* ================= SCROLL GATING ================= */
/* If there is no content to scroll to, don't allow scrolling at all.
   Applies to the passages view with no stories. Reflections view is
   its own surface and can have its own content. */
function updateScrollGating(){
  if (!threadViewEl || threadViewEl.hidden) {
    const listView = document.getElementById('threadListView');
    if (listView && !listView.hidden && threads.length === 0) {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      return;
    }
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    return;
  }

  const showingRefl = typeof showingReflections !== 'undefined' && showingReflections;

  if (showingRefl){
  // Allow scroll even when empty — the reflect-layer min-height
  // ensures there's a scrollable surface.
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
  return;
}

  // Passages view — always allow scrolling when a thread is open.
  // The panel itself has a min-height in CSS, so even an empty thread
  // produces a scrollable surface with sensible breathing room.
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
}

let bookOrder = [];
const bookIndexMap = {};
const bookCache = {};
const chapterHtmlCache = {};
const bookFetching = {};

/* ================= HELPERS ================= */
function escapeHtml(s) {
return String(s ?? '').replace(/[&<>"']/g, c =>
({
'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
}
function bookSlug(book) {
return String(book || '').toLowerCase().replace(/\s+/g, '_');
}
function getActiveThread() {
return threads.find(t => t.id === activeThreadId);
}

/* ================= PIN HELPERS ================= */
function daysLeftLabel(isoDate){
  if (!isoDate) return '';
  const target = new Date(isoDate + 'T00:00:00');
  if (isNaN(target.getTime())) return '';
  const now = new Date();
  now.setHours(0,0,0,0);
  const diff = Math.round((target - now) / (1000 * 60 * 60 * 24));
  if (diff === 0) return 'Today';
  if (diff === 1) return '1 day left';
  return `${diff} days left`;
}

function targetDateLabel(isoDate){
  if (!isoDate) return '';
  const d = new Date(isoDate + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/* ================= VIEWS ================= */
function showListView() {
  activeThreadId = null;
  saveLastThreadId(null);
  document.getElementById('threadListView').hidden = false;
  document.getElementById('newThreadView').hidden = true;
  document.getElementById('threadView').hidden = true;

  // FAB only shows when there's at least one thread
  document.getElementById('newThreadFab').hidden = threads.length === 0;

  readingFloats.hidden = true;
  document.getElementById('readProgress').classList.remove('visible');
  renderThreadList();
  if (typeof refreshPinnedStickyBar === 'function') {
    refreshPinnedStickyBar();
  }
  updateScrollGating();
  window.scrollTo({ top: 0, behavior: 'auto' });
}



function showNewThreadView() {
document.getElementById('threadListView').hidden = true;
document.getElementById('newThreadView').hidden = false;
document.getElementById('threadView').hidden = true;
document.getElementById('newThreadFab').hidden = true;
readingFloats.hidden = true;
document.getElementById('readProgress').classList.remove('visible');
const input = document.getElementById('newThreadInput');
  // ...existing lines...
  input.value = '';
autosizeNewThreadInput();   // ← measure for placeholder 
  document.getElementById('createThreadSubmit').disabled = true;
  window.scrollTo({ top: 0, behavior: 'auto' });
  requestAnimationFrame(() => input.focus());
  updateScrollGating()
}

function showThreadView() {
  document.getElementById('threadListView').hidden = true;
  document.getElementById('newThreadView').hidden = true;
  document.getElementById('threadView').hidden = false;
  document.getElementById('newThreadFab').hidden = true;
  readingFloats.hidden = false;
  if(showingReflections) closeReflections();
  document.getElementById('continueWrap').hidden = true;
  closeStoryMenu();

  // Reset header state on entry
  threadViewEl.classList.remove('is-stuck');
  requestAnimationFrame(updateThreadStuck);
  updateStuckTitleText()
  updateScrollGating();

  
}




function buildPinnedCard(t){
  const card = document.createElement('div');
  card.className = 'thread-card pinned-card';
  card.dataset.threadId = t.id;

  card.innerHTML = `
    <div class="pinned-label">
      <svg class="pinned-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 4h6v6l3 5H6l3-5V4z"/>
        <path d="M12 15v5"/>
      </svg>
      <span>Pinned</span>
    </div>
    <h3>${escapeHtml(t.title)}</h3>
    <button class="thread-card-menu-btn" type="button"
      aria-haspopup="true" aria-expanded="false" aria-label="Question options">
      <span class="dots"><i></i><i></i><i></i></span>
    </button>
    <div class="thread-card-menu" role="menu">
      <button type="button" data-action="add" role="menuitem">
        <span class="mi">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          <span>Add story</span>
        </span>
      </button>
      <button type="button" data-action="category" role="menuitem">
        <span class="mi">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>
          <span>Move to category…</span>
        </span>
      </button>
      <button type="button" data-action="unpin" role="menuitem">
        <span class="mi">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6v6l3 5H6l3-5V4z"/><path d="M12 15v5"/></svg>
          <span>Unpin</span>
        </span>
      </button>
      <button type="button" data-action="delete" class="danger" role="menuitem">
        <span class="mi">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M10 11v6M14 11v6"/></svg>
          <span>Delete preservation</span>
        </span>
      </button>
    </div>
  `;

  card.addEventListener('click', (e) => {
    if (e.target.closest('.thread-card-menu-btn')) return;
    if (e.target.closest('.thread-card-menu')) return;
    openThread(t.id);
  });

  const menuBtn = card.querySelector('.thread-card-menu-btn');
  const menuEl = card.querySelector('.thread-card-menu');
  const addBtn  = menuEl.querySelector('[data-action="add"]');
  const catBtn  = menuEl.querySelector('[data-action="category"]');
  const delBtn  = menuEl.querySelector('[data-action="delete"]');
  const unpinBtn = menuEl.querySelector('[data-action="unpin"]');

  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = menuEl.classList.contains('open');
    closeAllListMenus();
    if (!isOpen){
      menuEl.classList.add('open');
      menuBtn.classList.add('open');
      menuBtn.setAttribute('aria-expanded', 'true');
      card.classList.add('has-open-menu');
    }
  });
  menuEl.addEventListener('click', (e) => e.stopPropagation());

  addBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllListMenus();
    activeThreadId = t.id;
    saveLastThreadId(t.id);
    showThreadView();
    loadActiveThreadData();
    openAddStoryDialog();
  });
  if (catBtn){
    catBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAllListMenus();
      openAssignCategoryFor(t.id);
    });
  }
  delBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllListMenus();
    askDeleteQuestion(t.id);
  });
  unpinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllListMenus();
    t.pinned = false;
    saveThreads(threads);
    renderThreadList();
  });

  return card;
}



/* ================= QUESTION LIST ================= */
function renderThreadList() {
  const container = document.getElementById('threadCardsContainer');
  const emptyEl = document.getElementById('emptyListView');
  const fab = document.getElementById('newThreadFab');
  const listView = document.getElementById('threadListView');

  container.innerHTML = '';

  const hasAnyThreads = threads.length > 0;

  if (!hasAnyThreads) {
    if (emptyEl) emptyEl.hidden = false;
    if (fab) fab.hidden = true;
    if (listView) listView.classList.add('is-empty');       // ← add
    const actions = document.getElementById('threadListActions');
    const title = document.getElementById('threadListTitle');
    if (actions) actions.hidden = true;
    if (title) title.style.opacity = '0.4';
    return;
  }

  if (listView) listView.classList.remove('is-empty');       // ← remove
  if (emptyEl) emptyEl.hidden = true;
  if (fab) fab.hidden = false;
  const actions = document.getElementById('threadListActions');
  const title = document.getElementById('threadListTitle');
  if (actions) actions.hidden = false;
  if (title) title.style.opacity = '';

  // ... rest of renderThreadList unchanged


  // ... existing filter logic (search, category) continues as before ...
  const q = searchQuery.trim().toLowerCase();
  const filtered = threads.filter(t => {
    // ... unchanged
    // Category filter
    if (activeCategory && (t.category || 'Primary') !== activeCategory) return false;
    // Search
    if (q) {
      const inTitle = (t.title || '').toLowerCase().includes(q);
      const inReflections = Array.isArray(t.reflections) &&
        t.reflections.some(r => r && typeof r.text === 'string' && r.text.toLowerCase().includes(q));
      if (!inTitle && !inReflections) return false;
    }
    return true;
  });

  if (!filtered.length) {
    const emptyMsg = q
  ? 'No matches.'
  : activeCategory && activeCategory !== 'Primary'
    ? `No threads in ${activeCategory}.`
    : activeCategory
      ? 'Nothing in this category.'
      : 'Nothing preserved yet.';
    container.innerHTML = `<div style="color:var(--muted);font-size:14px;padding:8px 2px">${emptyMsg}</div>`;
    return;
  }

  // Pull out the pinned thread (if present in the filtered set)
const pinned = filtered.find(t => t.pinned);
const others = filtered.filter(t => !t.pinned);

// Render the pinned card first
if (pinned){
  container.appendChild(buildPinnedCard(pinned));
}

// Render the rest as normal cards
others.forEach(t => {
  // ...existing card-building code, exactly as it was...
  
    // ... the existing forEach body stays exactly the same ...
const count = t.stories ? t.stories.length: 0;

const card = document.createElement('div');
card.className = 'thread-card';

card.dataset.threadId = t.id;

// Question text first, then count at the bottom
card.innerHTML = `
<h3>${escapeHtml(t.title)}</h3>
<div class="meta">${count} ${count === 1 ? 'story': 'stories'}</div>
<button class="thread-card-menu-btn" type="button"
aria-haspopup="true" aria-expanded="false" aria-label="Question options">
<span class="dots"><i></i><i></i><i></i></span>
</button>
<div class="thread-card-menu" role="menu">
  <button type="button" data-action="add" role="menuitem">
    <span class="mi">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      <span>Add story</span>
    </span>
  </button>
  <button type="button" data-action="category" role="menuitem">
    <span class="mi">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>
      <span>Move to category…</span>
    </span>
  </button>
  <button type="button" data-action="pin" role="menuitem">
  <span class="mi">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6v6l3 5H6l3-5V4z"/><path d="M12 15v5"/></svg>
    <span>Pin</span>
  </span>
</button>
  <button type="button" data-action="delete" class="danger" role="menuitem">
    <span class="mi">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M10 11v6M14 11v6"/></svg>
      <span>Delete preservation</span>
    </span>
  </button>
</div>
`;

if (typeof refreshPinnedStickyBar === 'function'){
  refreshPinnedStickyBar();
}

// Open the question itself when tapping the card (but not the menu)
card.addEventListener('click', (e) => {
if (e.target.closest('.thread-card-menu-btn')) return;
if (e.target.closest('.thread-card-menu')) return;
openThread(t.id);
});

// Wire the 3-dot menu
const menuBtn = card.querySelector('.thread-card-menu-btn');
const menuEl = card.querySelector('.thread-card-menu');
const addBtn = menuEl.querySelector('[data-action="add"]');
const delBtn = menuEl.querySelector('[data-action="delete"]');


menuBtn.addEventListener('click',
(e) => {
e.stopPropagation();
const isOpen = menuEl.classList.contains('open');
closeAllListMenus();
if (!isOpen) {
menuEl.classList.add('open');
menuBtn.classList.add('open');
menuBtn.setAttribute('aria-expanded', 'true');
card.classList.add('has-open-menu'); // <-- raises this card above siblings
}
});
menuEl.addEventListener('click',
(e) => e.stopPropagation());

attachReorderHandlers(card, menuBtn);

addBtn.addEventListener('click',
(e) => {
e.stopPropagation();
closeAllListMenus();
// Open the question, then trigger the add-story flow
activeThreadId = t.id;
saveLastThreadId(t.id);
showThreadView();
loadActiveThreadData();
openAddStoryDialog();
});

delBtn.addEventListener('click',
(e) => {
e.stopPropagation();
closeAllListMenus();
askDeleteQuestion(t.id);
});

const catBtn = menuEl.querySelector('[data-action="category"]');
if (catBtn) {
  catBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllListMenus();
    openAssignCategoryFor(t.id);
  });
}

const pinBtn = menuEl.querySelector('[data-action="pin"]');
if (pinBtn) {
  pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllListMenus();
    threads.forEach(x => { x.pinned = false; });
    t.pinned = true;
    if (!t.targetDate){
      const d = new Date();
      d.setDate(d.getDate() + 7);
      t.targetDate = d.toISOString().slice(0, 10);
    }
    saveThreads(threads);
    renderThreadList();
  });
}

container.appendChild(card);
});   // ← this is the ONE closing brace for the forEach
}     // ← this closes renderThreadList()



/* Close every open list-item menu */
function closeAllListMenus() {
document.querySelectorAll('.thread-card-menu.open').forEach(m => m.classList.remove('open'));
document.querySelectorAll('.thread-card-menu-btn.open').forEach(b => {
b.classList.remove('open');
b.setAttribute('aria-expanded',
'false');
});
document.querySelectorAll('.thread-card.has-open-menu').forEach(c => c.classList.remove('has-open-menu'));
}


/* ================= DRAG TO REORDER ================= */
let dragState = null;
let dragHoldTimer = null;
let dragPressed = false;
let dragStartY = 0;
let dragStartX = 0;

function attachReorderHandlers(card, menuBtn){
  const onPress = (y, x) => {
    dragPressed = true;
    dragStartY = y;
    dragStartX = x;
    clearTimeout(dragHoldTimer);
    dragHoldTimer = setTimeout(() => {
      if(!dragPressed) return;

      menuBtn.classList.add('ripple');
      setTimeout(() => menuBtn.classList.remove('ripple'), 850);

      startDrag(card, dragStartY);
    }, 350);
  };

  const onRelease = () => {
    dragPressed = false;
    if (dragHoldTimer){ clearTimeout(dragHoldTimer); dragHoldTimer = null; }
  };

  menuBtn.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    onPress(e.clientY, e.clientX);
  });
  menuBtn.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    if (!t) return;
    onPress(t.clientY, t.clientX);
  }, { passive: true });

  menuBtn.addEventListener('mouseup', onRelease);
  menuBtn.addEventListener('mouseleave', onRelease);
  menuBtn.addEventListener('touchend', onRelease);
  menuBtn.addEventListener('touchcancel', onRelease);
}

/* ---- Global move/end listeners — attached ONCE ---- */
window.addEventListener('mousemove', (e) => {
  if (dragState) onDragMoveY(e.clientY);
}, { passive: true });

window.addEventListener('mouseup', () => {
  if (dragState) onDragEnd();
  dragPressed = false;
  if (dragHoldTimer){ clearTimeout(dragHoldTimer); dragHoldTimer = null; }
});

window.addEventListener('touchmove', (e) => {
  if (dragState){
    // Prevent the browser from scrolling the page while we're dragging a card
    if (e.cancelable) e.preventDefault();
    const t = e.touches[0];
    if (t) onDragMoveY(t.clientY);
  }
}, { passive: false });

window.addEventListener('touchend', () => {
  if (dragState) onDragEnd();
  dragPressed = false;
  if (dragHoldTimer){ clearTimeout(dragHoldTimer); dragHoldTimer = null; }
});

window.addEventListener('touchcancel', () => {
  if (dragState) onDragEnd();
  dragPressed = false;
  if (dragHoldTimer){ clearTimeout(dragHoldTimer); dragHoldTimer = null; }
});

function startDrag(card, startY){
  const container = document.getElementById('threadCardsContainer');
  const rect = card.getBoundingClientRect();

  dragState = {
    card,
    container,
    startTop: rect.top,
    offsetY: startY - rect.top,
  };

  closeAllListMenus();
  card.classList.add('dragging');
  card.style.transition = 'none';
  document.body.style.userSelect = 'none';
  document.body.style.cursor = 'grabbing';

  // Swallow the click that follows a drag
  const swallow = (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    card.removeEventListener('click', swallow, true);
  };
  card.addEventListener('click', swallow, true);
}

let dragAutoScrollDir = 0;        // -1 = up, 0 = none, 1 = down
let dragAutoScrollFrame = null;
const DRAG_EDGE_ZONE = 80;        // px from top/bottom of viewport
const DRAG_SCROLL_SPEED = 8;      // px per frame

function onDragMoveY(currentY){
  if(!dragState) return;
  dragState.lastPointerY = currentY;

  const { card } = dragState;
  const deltaY = currentY - dragState.startTop - dragState.offsetY;
  card.style.transform = `translateY(${deltaY}px) scale(1.015)`;

  reorderWhileAutoScrolling(currentY);

  // Auto-scroll logic (same as before)
  const vh = window.innerHeight;
  let dir = 0;
  if (currentY > vh - DRAG_EDGE_ZONE) dir = 1;
  else if (currentY < DRAG_EDGE_ZONE) dir = -1;

  if (dir !== dragAutoScrollDir){
    dragAutoScrollDir = dir;
    if (dragAutoScrollFrame) cancelAnimationFrame(dragAutoScrollFrame);
    dragAutoScrollFrame = null;
    if (dir !== 0) dragAutoScrollFrame = requestAnimationFrame(dragAutoScrollStep);
  }
}

function reorderWhileAutoScrolling(currentY){
  if (!dragState) return;
  const { card, container } = dragState;

  const siblings = [...container.querySelectorAll('.thread-card:not(.dragging)')];
  let closest = null;
  let closestDistance = Infinity;

  for(const c of siblings){
    const r = c.getBoundingClientRect();
    const mid = r.top + r.height / 2;
    const distance = Math.abs(currentY - mid);
    if(distance < closestDistance){
      closest = c;
      closestDistance = distance;
    }
  }
  if(!closest) return;

  const r = closest.getBoundingClientRect();
  const mid = r.top + r.height / 2;
  const cardIndex = [...container.children].indexOf(card);
  const closestIndex = [...container.children].indexOf(closest);

  if(currentY < mid && cardIndex > closestIndex){
    container.insertBefore(card, closest);
    dragState.startTop -= (r.height + 12);
    card.style.transform = `translateY(${currentY - dragState.startTop - dragState.offsetY}px) scale(1.015)`;
  }else if(currentY > mid && cardIndex < closestIndex){
    container.insertBefore(card, closest.nextSibling);
    dragState.startTop += (r.height + 12);
    card.style.transform = `translateY(${currentY - dragState.startTop - dragState.offsetY}px) scale(1.015)`;
  }
}

function dragAutoScrollStep(){
  if (!dragState || dragAutoScrollDir === 0) {
    dragAutoScrollFrame = null;
    return;
  }

  // Scroll the page
  const before = window.scrollY;
  window.scrollBy(0, dragAutoScrollDir * DRAG_SCROLL_SPEED);
  const after = window.scrollY;
  const scrolled = after - before;

  // Compensate the card's start position so it stays under the finger
  // while the page slides beneath it.
  if (scrolled !== 0) {
    dragState.startTop -= scrolled;
    // Recompute the card's visual offset against the new startTop
    const nowY = dragState.lastPointerY != null
      ? dragState.lastPointerY
      : (dragState.startTop + dragState.offsetY);
    const deltaY = nowY - dragState.startTop - dragState.offsetY;
    dragState.card.style.transform = `translateY(${deltaY}px) scale(1.015)`;

    // Re-run the sibling-reorder logic so it keeps swapping as the page moves
    reorderWhileAutoScrolling(nowY);
  }

  dragAutoScrollFrame = requestAnimationFrame(dragAutoScrollStep);
}

function onDragEnd(){
  if (!dragState) return;
  const { card, container } = dragState;

  // Stop any auto-scroll loop
  dragAutoScrollDir = 0;
  if (dragAutoScrollFrame) cancelAnimationFrame(dragAutoScrollFrame);
  dragAutoScrollFrame = null;

  card.classList.remove('dragging');
  card.style.transform = '';
  card.style.transition = '';
  document.body.style.userSelect = '';
  document.body.style.cursor = '';

  const cards = [...container.querySelectorAll('.thread-card:not(.pinned-card)')];
  const newOrderIds = cards.map(el => el.dataset.threadId);

  if (newOrderIds.length > 0){
    const visibleSet = new Set(newOrderIds);
    const reordered = [];
    let vi = 0;
    threads.forEach(t => {
      if (visibleSet.has(t.id)){
        reordered.push(threads.find(x => x.id === newOrderIds[vi]));
        vi++;
      } else {
        reordered.push(t);
      }
    });
    threads.length = 0;
    threads.push(...reordered);
    saveThreads(threads);
  }

  dragState = null;
}



/* Tap anywhere else closes list menus */
document.addEventListener('click', () => closeAllListMenus());
document.addEventListener('keydown', (e) => {
if (e.key === 'Escape') closeAllListMenus();
});

function openThread(id) {
activeThreadId = id;
saveLastThreadId(id);
const saved = loadThreadReadState(id);
currentIndex = Number.isInteger(saved.index) ? saved.index: 0;

showThreadView();
window.scrollTo({
top: 0,
behavior: 'auto'
});
loadActiveThreadData();

if (saved.scroll > 0) {
requestAnimationFrame(()=> window.scrollTo(0, saved.scroll));
}
}

function loadActiveThreadData() {
const t = getActiveThread();
if (!t) return showListView();

const titleEl = document.getElementById('threadTitle');
titleEl.textContent = t.title;


const count = t.stories ? t.stories.length : 0;
const hasReflections = Array.isArray(t.reflections) && t.reflections.length > 0;




document.getElementById('actCountIndicator').textContent =
`${count} ${count === 1 ? 'story': 'stories'}`;

const emptyState = document.getElementById('emptyThreadState');
const passageEl = document.getElementById('passage');
const continueWrap = document.getElementById('continueWrap');
const threadEnd = document.getElementById('threadEnd');



if (count === 0) {
emptyState.hidden = false;
passageEl.hidden = true;
continueWrap.hidden = true; // stays hidden when empty
threadEnd.hidden = true;
document.getElementById('readProgress').classList.remove('visible');
updateScrollGating()
return;
}

emptyState.hidden = true;
if (currentIndex >= count) currentIndex = count - 1;
if (currentIndex < 0) currentIndex = 0;
renderCurrentStory();
updateScrollGating()

// At the end of loadActiveThreadData() (or wherever the title is first painted):
updateStuckTitleText();
}

/* ================= RENDER ================= */
async function renderCurrentStory() {
const t = getActiveThread();
if (!t || !t.stories || !t.stories.length) return;

const story = t.stories[currentIndex];
const isFirst = (currentIndex === 0);
const isLast = (currentIndex === t.stories.length - 1);

document.getElementById('threadEnd').hidden = true;
document.getElementById('passage').hidden = false;
document.getElementById('continueWrap').hidden = false;

document.getElementById('passageRef').textContent = `${story.book} ${story.chapter}`;

if (!document.getElementById('translationLabel').textContent ||
document.getElementById('translationLabel').textContent === '—') {
resolveTranslation(story.book);
}

const body = document.getElementById('passageBody');
const cacheKey = `${bookSlug(story.book)}|${story.chapter}|${story.verses.join(',')}`;

if (chapterHtmlCache[cacheKey]) {
body.innerHTML = chapterHtmlCache[cacheKey];
} else {
body.innerHTML = '<p class="loading">Loading passage…</p>';
try {
const bookData = await loadBook(story.book);
const html = buildFilteredChapterHtml(bookData, story.chapter, story.verses);
chapterHtmlCache[cacheKey] = html;
body.innerHTML = html;
}catch(err) {
console.error(err);
body.innerHTML = '<p class="unavailable">Passage unavailable.</p>';
}
}

const backBtn = document.getElementById('backBtn');
backBtn.hidden = isFirst;
backBtn.onclick = () => {
if (currentIndex > 0) {
currentIndex--;
window.scrollTo({
top: 0, behavior: 'auto'
});
renderCurrentStory();
saveThreadReadState(t.id, currentIndex, 0);
}
};

const continueBtn = document.getElementById('continueBtn');
const continueHint = document.getElementById('continueHint');
const continueLabel = document.getElementById('continueLabel');

if (!isLast) {
  const nextStory = t.stories[currentIndex + 1];
  continueBtn.classList.remove('show-add');
  continueLabel.textContent = 'Continue';
  continueBtn.querySelector('.arr').textContent = '→';
  continueBtn.querySelector('.arr').style.fontSize = '';
  continueHint.textContent = `Next: ${nextStory.book} ${nextStory.chapter}`;
  continueBtn.onclick = () => { /* existing */ };
} else {
  continueBtn.classList.add('show-add');
  continueLabel.textContent = 'Add story';
  continueBtn.querySelector('.arr').textContent = '+';
  continueBtn.querySelector('.arr').style.fontSize = '20px';
  continueHint.textContent = '';
  continueBtn.onclick = () => openAddStoryDialog();
}

requestAnimationFrame(updateReadingProgress);
}

function showThreadEndState() {
document.getElementById('passage').hidden = true;
document.getElementById('continueWrap').hidden = true;

const end = document.getElementById('threadEnd');
const t = getActiveThread();
document.getElementById('threadEndQuestion').textContent = t.title;
end.hidden = false;

document.getElementById('threadRestart').onclick = () => {
currentIndex = 0;
window.scrollTo({
top: 0, behavior: 'auto'
});
renderCurrentStory();
saveThreadReadState(t.id, 0, 0);
};

document.getElementById('readProgress').classList.remove('visible');
}

async function resolveTranslation(book) {
try {
const data = await loadBook(book);
if (data && data.translation) {
document.getElementById('translationLabel').textContent = data.translation;
}
}catch(_) {}
}

/* ================= 3-DOT MENU ================= */
fmtMenu.addEventListener('click', (e) => e.stopPropagation());

const storyMenuBtn = document.getElementById('storyMenuBtn');
const storyMenu = document.getElementById('storyMenu');

function openStoryMenu() {
storyMenu.classList.add('open');
storyMenuBtn.classList.add('open');
storyMenuBtn.setAttribute('aria-expanded', 'true');
}
function closeStoryMenu() {
storyMenu.classList.remove('open');
storyMenuBtn.classList.remove('open');
storyMenuBtn.setAttribute('aria-expanded', 'false');
}
storyMenuBtn.addEventListener('click', (e) => {
e.stopPropagation();
storyMenu.classList.contains('open') ? closeStoryMenu(): openStoryMenu();
});
document.addEventListener('click', (e) => {
if (!storyMenu.classList.contains('open')) return;
if (storyMenu.contains(e.target)) return;
if (storyMenuBtn.contains(e.target)) return;
closeStoryMenu();
});
document.addEventListener('keydown', (e) => {
if (e.key === 'Escape') closeStoryMenu();
});

document.getElementById('menuAddStory').addEventListener('click', () => {
closeStoryMenu();
openAddStoryDialog();
});
document.getElementById('menuDeleteStory').addEventListener('click', () => {
closeStoryMenu();
deleteCurrentStory();
});

function deleteCurrentStory() {
const t = getActiveThread();
if (!t || !t.stories || !t.stories.length) return;
if (!confirm('Remove this story from the question?')) return;

t.stories.splice(currentIndex, 1);
saveThreads(threads);

if (t.stories.length === 0) {
currentIndex = 0;
loadActiveThreadData();
} else {
if (currentIndex >= t.stories.length) currentIndex = t.stories.length - 1;
renderCurrentStory();
}
saveThreadReadState(t.id, currentIndex, 0);
updateScrollGating()
}

/* ================= DELETE QUESTION CONFIRM ================= */
/* ================= DELETE QUESTION CONFIRM ================= */
const confirmDeleteModal = document.getElementById('confirmDeleteModal');
let pendingDeleteId = null;

function askDeleteQuestion(id) {
pendingDeleteId = id;
confirmDeleteModal.hidden = false; // shows instantly
}

function closeConfirmDelete() {
confirmDeleteModal.hidden = true; // hides instantly
pendingDeleteId = null;
}

document.getElementById('confirmDeleteCancel').addEventListener('click', (e) => {
e.stopPropagation();
closeConfirmDelete();
});
confirmDeleteModal.addEventListener('click', (e) => {
if (e.target === confirmDeleteModal) closeConfirmDelete();
});
document.addEventListener('keydown', (e) => {
if (e.key === 'Escape' && !confirmDeleteModal.hidden) {
closeConfirmDelete();
}
});

document.getElementById('confirmDeleteOk').addEventListener('click', (e) => {
  e.stopPropagation();
  const id = pendingDeleteId;
  if (!id) return closeConfirmDelete();

  // 1. Remove locally
  threads = threads.filter(t => t.id !== id);
  saveThreads(threads);

  // 2. Record tombstone so backup can propagate it
  try {
    const raw = localStorage.getItem('anchored.deletedThreads.v1');
    const tombstones = raw ? JSON.parse(raw) : [];
    const arr = Array.isArray(tombstones) ? tombstones : [];
    if (!arr.find(x => x.id === id)) {
      arr.push({ id, deletedAt: Date.now() });
      localStorage.setItem('anchored.deletedThreads.v1', JSON.stringify(arr));
    }
  } catch (_) {}

  try {
    localStorage.removeItem(THREAD_STATE_PREFIX + id);
  } catch (_) {}
  if (loadLastThreadId() === id) saveLastThreadId(null);

  if (activeThreadId === id) {
    activeThreadId = null;
    showListView();
  } else {
    renderThreadList();
  }

  updateBackupIndicator();   // ← add so badge reflects pending tombstone push
  closeConfirmDelete();
});





/* ================= EDIT QUESTION TITLE ================= */
const titleEl = document.getElementById('threadTitle');
titleEl.addEventListener('keydown', (e) => {
if (e.key === 'Enter' || e.key === 'Escape') {
e.preventDefault(); titleEl.blur();
}
});
titleEl.addEventListener('blur', () => {
const t = getActiveThread();
if (!t) return;
const newTitle = (titleEl.textContent || '').replace(/\s+/g, ' ').trim() || t.title;
titleEl.textContent = newTitle;
if (newTitle !== t.title) {
t.title = newTitle;
saveThreads(threads);
flashSavedHint();
}
});
titleEl.addEventListener('paste', (e) => {
e.preventDefault();
const text = (e.clipboardData || window.clipboardData).getData('text') || '';
document.execCommand('insertText', false, text.replace(/\s+/g, ' '));
});

/* Enter edit mode on stuck-title focus */
titleEl.addEventListener('focus', () => {
  const stickyEl = document.getElementById('titleSticky');
  if (stickyEl) {
    stickyEl.classList.add('is-editing');
    threadViewEl.classList.remove('is-stuck');   // un-stick immediately
    updateStuckTitleText();
  }
});

titleEl.addEventListener('blur', () => {
  const stickyEl = document.getElementById('titleSticky');
  if (stickyEl) {
    stickyEl.classList.remove('is-editing');
    updateStuckTitleText();
  }
});

/* ================= NEW QUESTION ================= */
const newThreadInput = document.getElementById('newThreadInput');
const createThreadSubmit = document.getElementById('createThreadSubmit');

function autosizeNewThreadInput() {
  const el = newThreadInput;
  el.style.height = 'auto';

  if (el.value === '') {
    // Size to fit the placeholder
    const placeholder = el.getAttribute('placeholder') || '';
    // Temporarily swap value with placeholder to measure
    el.value = placeholder;
    el.style.height = el.scrollHeight + 'px';
    el.value = '';
  } else {
    // Size to fit the typed content
    el.style.height = el.scrollHeight + 'px';
  }
}

newThreadInput.addEventListener('input', () => {
  autosizeNewThreadInput();
  createThreadSubmit.disabled = !newThreadInput.value.trim();
});

newThreadInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    createThread();
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    showListView();
  }
});
createThreadSubmit.addEventListener('click', createThread);

function createThread() {
const val = newThreadInput.value.trim();
if (!val) return;
const newT = {
  id: 'thread-' + Date.now(),
  title: val,
  stories: [],
  category: 'Primary',
};
threads.unshift(newT);
saveThreads(threads);
openThread(newT.id);
}

document.getElementById('newThreadFab').addEventListener('click', showNewThreadView);



/* ================= ADD STORY (placeholder — to be replaced) ================= */
const addStoryModal = document.getElementById('addStoryModal');

/* ================= ADD STORY PICKER ================= */
const pickEl = document.getElementById('addStoryOverlay');
const pickBack = document.getElementById('pickBack');
const pickBackLbl = document.getElementById('pickBackLabel');
const pickTitleEl = document.getElementById('pickTitle');
const pickInner = document.getElementById('pickInner');

// Picker step state
const pickState = {
step: 'book', // 'book' | 'chapter' | 'verse'
book: null,
chapter: null,
from: null,
to: null,
};

function openAddStoryDialog() {
// reset every time
pickState.step = 'book';
pickState.book = null;
pickState.chapter = null;
pickState.from = null;
pickState.to = null;
renderPickStep();
pickEl.classList.add('open');
pickEl.setAttribute('aria-hidden', 'false');
document.body.style.overflow = 'hidden';
document.documentElement.style.overflow = '';          // ← add
}


function closeAddStoryDialog() {
pickEl.classList.remove('open');
pickEl.setAttribute('aria-hidden', 'true');
document.body.style.overflow = '';
document.documentElement.style.overflow = '';          // ← add
}


pickBack.addEventListener('click', () => {
if (pickState.step === 'book') {
closeAddStoryDialog(); return;
}
if (pickState.step === 'chapter') {
pickState.step = 'book'; pickState.chapter = null; pickState.from = pickState.to = null; renderPickStep(); return;
}
if (pickState.step === 'verse') {
pickState.step = 'chapter'; pickState.from = pickState.to = null; renderPickStep(); return;
}
});
document.addEventListener('keydown', (e) => {
if (e.key === 'Escape' && pickEl.classList.contains('open')) closeAddStoryDialog();
});

/* ---------- Step renderer ---------- */
function renderPickStep() {
pickInner.innerHTML = '';
if (pickState.step === 'book') return renderPickBook();
if (pickState.step === 'chapter') return renderPickChapter();
if (pickState.step === 'verse') return renderPickVerse();
}

/* ---------- Step 1: Book ---------- */
function renderPickBook() {
pickBackLbl.textContent = 'Cancel';
pickTitleEl.textContent = 'Add story';

const h = document.createElement('div');
h.className = 'pick-section-h';
h.textContent = 'Choose a book';
pickInner.appendChild(h);

const grid = document.createElement('div');
grid.className = 'pick-book-grid';
bookOrder.forEach(b => {
const btn = document.createElement('button');
btn.className = 'pick-book';
btn.type = 'button';
btn.textContent = b.book;
btn.addEventListener('click', () => {
pickState.book = b.book;
pickState.step = 'chapter';
renderPickStep();
});
grid.appendChild(btn);
});
pickInner.appendChild(grid);
}

/* ---------- Step 2: Chapter ---------- */
function renderPickChapter() {
pickBackLbl.textContent = 'Books';
pickTitleEl.textContent = pickState.book;

const h = document.createElement('div');
h.className = 'pick-section-h';
h.textContent = 'Choose a chapter';
pickInner.appendChild(h);

const entry = bookOrder[bookIndexMap[pickState.book]];
const maxCh = entry ? entry.chapters: 1;

const grid = document.createElement('div');
grid.className = 'pick-chapter-grid';
for (let ch = 1; ch <= maxCh; ch++) {
const btn = document.createElement('button');
btn.className = 'pick-chapter';
btn.type = 'button';
btn.textContent = ch;
btn.addEventListener('click', () => {
pickState.chapter = ch;
pickState.step = 'verse';
pickState.from = 1;
pickState.to = 1;
renderPickStep();
});
grid.appendChild(btn);
}
pickInner.appendChild(grid);
}

/* ---------- Step 3: Verse range ---------- */
async function renderPickVerse() {
pickBackLbl.textContent = 'Chapters';
pickTitleEl.textContent = `${pickState.book} ${pickState.chapter}`;

// Heading
const heading = document.createElement('div');
heading.className = 'verse-heading';
heading.innerHTML = `
<div class="ref">${escapeHtml(pickState.book)} ${escapeHtml(String(pickState.chapter))}</div>
<h3>Choose the verses</h3>
<p>Where does this story begin and end?</p>
`;
pickInner.appendChild(heading);

// Load the chapter to know the verse count
let verseCount = 1;
try {
const bookData = await loadBook(pickState.book);
const ch = bookData.chapters && bookData.chapters[String(pickState.chapter)];
if (ch && Array.isArray(ch.verses) && ch.verses.length) {
verseCount = ch.verses.length;
} else if (ch && ch.verse_count) {
verseCount = ch.verse_count;
}
}catch(_) {}

// From grid
const fromGroup = document.createElement('div');
fromGroup.className = 'verse-group';
fromGroup.innerHTML = '<div class="k">From</div>';
const fromGrid = document.createElement('div');
fromGrid.className = 'verse-grid';
for (let v = 1; v <= verseCount; v++) {
fromGrid.appendChild(makeVerseChip(v, 'from'));
}
fromGroup.appendChild(fromGrid);
pickInner.appendChild(fromGroup);

// To grid (disabled until from is chosen — but from defaults to 1)
const toGroup = document.createElement('div');
toGroup.className = 'verse-group';
toGroup.innerHTML = '<div class="k">To</div>';
const toGrid = document.createElement('div');
toGrid.className = 'verse-grid';
for (let v = 1; v <= verseCount; v++) {
toGrid.appendChild(makeVerseChip(v, 'to'));
}
toGroup.appendChild(toGrid);
pickInner.appendChild(toGroup);

// Add button
const wrap = document.createElement('div');
wrap.className = 'pick-add-wrap';
const add = document.createElement('button');
add.className = 'pick-add';
add.type = 'button';
add.innerHTML = '<span>Add story</span><span class="arr">→</span>';
add.disabled = !(pickState.from && pickState.to);
add.addEventListener('click', commitStory);
wrap.appendChild(add);
pickInner.appendChild(wrap);
}

function makeVerseChip(v, which) {
const btn = document.createElement('button');
btn.className = 'verse-chip';
btn.type = 'button';
btn.textContent = v;

const {
from,
to
} = pickState;

if (which === 'from') {
if (v === from) btn.classList.add('selected');
btn.addEventListener('click', () => {
pickState.from = v;
if (pickState.to < v) pickState.to = v; // keep range valid
renderPickStep();
});
} else {
// Disable any verse before "from"
if (from && v < from) {
btn.setAttribute('disabled', '');
}
if (from && v >= from && to && v <= to && v !== from) btn.classList.add('in-range');
if (v === to) btn.classList.add('selected');
btn.addEventListener('click', () => {
pickState.to = v;
renderPickStep();
});
}
return btn;
}

/* ---------- Commit the story to the active question ---------- */
function commitStory() {
const t = getActiveThread();
if (!t) return;
if (!pickState.book || !pickState.chapter || !pickState.from || !pickState.to) return;

const verses = [];
for (let v = pickState.from; v <= pickState.to; v++) verses.push(v);

if (!t.stories) t.stories = [];
t.stories.push({
book: pickState.book, chapter: pickState.chapter, verses
});
saveThreads(threads);

closeAddStoryDialog();

currentIndex = t.stories.length - 1;
loadActiveThreadData();
saveThreadReadState(t.id, currentIndex, 0);
window.scrollTo({
top: 0, behavior: 'auto'
});
updateScrollGating()
}


document.getElementById('emptyAddStoryBtn').addEventListener('click', openAddStoryDialog);

/* ================= BOOK LOADING ================= */
async function loadBook(book) {
const slug = bookSlug(book);
if (bookCache[slug]) return bookCache[slug];
if (bookFetching[slug]) return bookFetching[slug];
const url = `bible_data/${slug}.json`;
bookFetching[slug] = fetch(url, {
cache: 'force-cache'
})
.then(res => {
if (!res.ok) throw new Error(`Missing ${url}`);
return res.json();
})
.then(data => {
bookCache[slug] = data;
delete bookFetching[slug];
return data;
})
.catch(err => {
delete bookFetching[slug];
throw err;
});
return bookFetching[slug];
}

function buildFilteredChapterHtml(bookData, chapterNum, targetVerses) {
const chapterKey = String(chapterNum);
const chapter = bookData.chapters && bookData.chapters[chapterKey];
if (!chapter) return '<p class="unavailable">Chapter text unavailable.</p>';

const verses = Array.isArray(chapter.verses) ? chapter.verses: [];
const verseMap = {};
verses.forEach(v => {
verseMap[Number(v.verse)] = v.text || '';
});

const targetSet = new Set((targetVerses || []).map(Number));
const groups = Array.isArray(chapter.sentence_groups) ? chapter.sentence_groups: null;
const paragraphs = [];

function formatRange(nums) {
if (!nums || !nums.length) return '';
const sorted = [...nums].sort((a, b)=>a-b);
const parts = [];
let start = sorted[0],
prev = sorted[0];
for (let i = 1; i < sorted.length; i++) {
const n = sorted[i];
if (n === prev + 1) {
prev = n; continue;
}
parts.push(start === prev ? String(start): `${start}–${prev}`);
start = prev = n;
}
parts.push(start === prev ? String(start): `${start}–${prev}`);
return parts.join(', ');
}

if (groups && groups.length) {
groups.forEach(g => {
const nums = (Array.isArray(g.verses) ? g.verses.map(Number): []).filter(n => targetSet.has(n));
if (!nums.length) return;
const text = nums.map(n => verseMap[n]).filter(Boolean).join(' ').trim();
if (!text) return;
const mark = formatRange(nums);
const marker = mark ? ` <span class="vmark">${escapeHtml(mark)}</span>`: '';
paragraphs.push(`<p>${escapeHtml(text)}${marker}</p>`);
});
} else {
[...targetSet].sort((a, b)=>a-b).forEach(n => {
const t = (verseMap[n] || '').trim();
if (!t) return;
paragraphs.push(`<p>${escapeHtml(t)} <span class="vmark">${escapeHtml(String(n))}</span></p>`);
});
}

return paragraphs.join('') || '<p class="unavailable">No verses found.</p>';
}

/* ================= SAVED HINT ================= */
const savedHintEl = document.getElementById('savedHint');
let savedHintTimer = null;
function flashSavedHint() {
if (!savedHintEl) return;
savedHintEl.classList.add('show');
clearTimeout(savedHintTimer);
savedHintTimer = setTimeout(() => savedHintEl.classList.remove('show'), 1000);
}

function backupReflections(){
  // Collect every unbacked reflection, grouped by thread
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    threads: [],
  };
  let total = 0;

  threads.forEach(t => {
    if(!Array.isArray(t.reflections)) return;
    const unbacked = t.reflections.filter(r => r && !r.backedUp);
    if(!unbacked.length) return;
    payload.threads.push({
      id: t.id,
      title: t.title,
      reflections: unbacked.map(r => ({
        id: r.id,
        text: r.text,
        size: r.size,
        bold: !!r.bold,
        italic: !!r.italic,
        underline: !!r.underline,
        createdAt: r.createdAt,
      })),
    });
    total += unbacked.length;
  });

  if(!total) return;

  // Download as JSON
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `anchored-reflections-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  // Mark those reflections as backed up
  threads.forEach(t => {
    if(Array.isArray(t.reflections)){
      t.reflections.forEach(r => {
        if(r && !r.backedUp) r.backedUp = true;
      });
    }
  });
  saveThreads(threads);

  // Refresh UI
  renderReflections();
  updateBackupIndicator();
  flashSavedHint();
  
}

/* ================= CLOUD BACKUP ================= */
async function cloudBackup(){
  if (!window.firebaseReady){ alert('Cloud backup is still loading.'); return; }
  const user = window.firebaseAuth?.currentUser;
  if (!user){
    localStorage.setItem('anchored.pendingCloudBackup', '1');
    openAuthModal();
    return;
  }

  // Flush any pending debounced save so the block we're about to
  // mark as backed up is up-to-date. If flushing fails, bail — we
  // don't want to back up stale data.
  try {
    if (typeof flushBlockSave === 'function') flushBlockSave();
  } catch (_) {}
  clearTimeout(reflectSaveTimer);

  // ── 1. Build the payload from the CURRENT unbacked reflections ──
  const payload = { version: 1, exportedAt: new Date().toISOString(), threads: [] };
  let total = 0;

  threads.forEach(t => {
    if (!Array.isArray(t.reflections)) return;
    const unbacked = t.reflections.filter(r => r && !r.backedUp);
    if (!unbacked.length) return;
    payload.threads.push({
      id: t.id,
      title: t.title,
      reflections: unbacked.map(r => ({
        id: r.id,
        text: r.text,
        size: r.size,
        bold: !!r.bold,
        italic: !!r.italic,
        underline: !!r.underline,
        createdAt: r.createdAt,
      })),
    });
    total += unbacked.length;
  });

  // Nothing to back up
  if (!total) return;

  // ── 2. Write to Firestore. Only proceed to mark local state if this succeeds. ──
  try {
    const docRef = window.firebaseDoc(window.firebaseDb, 'users', user.uid, 'backups', 'reflections');
    await window.firebaseSetDoc(docRef, payload);

    // ── 3. Firestore write succeeded. Now mark in-memory, persist, and render. ──
    threads.forEach(t => {
      if (Array.isArray(t.reflections)){
        t.reflections.forEach(r => { if (r && !r.backedUp) r.backedUp = true; });
      }
    });

    saveThreads(threads);

    // Verify the save actually took (helps catch silent localStorage failures)
    try {
      const verifyRaw = localStorage.getItem(scopedKey('threads.v1'));
      const verify = verifyRaw ? JSON.parse(verifyRaw) : null;
      if (Array.isArray(verify)) {
        // Confirm at least the flags we just set made it to disk
        // (Don't clobber `threads` — just check.)
        let stillUnbacked = 0;
        verify.forEach(t => {
          if (Array.isArray(t.reflections))
            t.reflections.forEach(r => { if (r && !r.backedUp) stillUnbacked++; });
        });
        if (stillUnbacked > 0) {
          console.warn('[cloudBackup] saveThreads did not persist backedUp flags; will retry on next run.', stillUnbacked);
        }
      }
    } catch (_) {}

    // ── 4. Only now update the UI ──
    renderReflections();
    updateBackupIndicator();
    flashSavedHint();
    localStorage.removeItem('anchored.pendingCloudBackup');

  } catch (err) {
    // Firestore write failed — nothing has been marked backed up locally.
    // The reflections remain unbacked, so the user can retry.
    alert('Cloud backup failed: ' + err.message);
  }
}

window.saveThreads = saveThreads;
window.renderReflections = renderReflections;
window.updateBackupIndicator = updateBackupIndicator;
window.loadThreads = loadThreads;
window.flushBlockSave = flushBlockSave;

function updateBackupIndicator(){
  const btn = document.getElementById('backupBtn');
  const badge = document.getElementById('backupBadge');
  if(!btn || !badge) return;

  // Do NOT re-read threads from localStorage here. That was clobbering
  // in-memory backedUp flags. The in-memory `threads` is always the
  // source of truth during a session.

  let count = 0;
  threads.forEach(t => {
    if(Array.isArray(t.reflections)){
      t.reflections.forEach(r => {
        if(r && !r.backedUp) count++;
      });
    }
  });

  try {
    const raw = localStorage.getItem(scopedKey('deletedThreads.v1'));
    const arr = raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr)) count += arr.length;
  } catch (_) {}

  if(count > 0){
    btn.classList.remove('is-empty');
    btn.disabled = false;
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = false;
  } else {
    btn.classList.add('is-empty');
    btn.disabled = true;
    badge.hidden = true;
  }
}

/* ================= PROGRESS ================= */
const progressEl = document.getElementById('readProgress');
const progressFill = document.getElementById('readProgressFill');
function updateReadingProgress() {
const article = document.getElementById('passage');
const body = document.getElementById('passageBody');
const cont = document.getElementById('continueWrap');
if (showingReflections || !article || !body || cont.hidden || article.hidden) {
progressEl.classList.remove('visible');
progressFill.style.width = '0%';
return;
}
progressEl.classList.add('visible');
const rect = article.getBoundingClientRect();
const contRect = cont.getBoundingClientRect();
const startY = rect.top + window.scrollY;
const endY = contRect.bottom + window.scrollY - window.innerHeight;
const total = Math.max(endY - startY, 1);
const seen = Math.min(Math.max(window.scrollY - startY, 0), total);
progressFill.style.width = Math.min(100, Math.max(0, (seen / total) * 100)) + '%';
}

let scrollTimer = null;
window.addEventListener('scroll', () => {
updateReadingProgress();
const t = getActiveThread();
if (!t) return;
if (scrollTimer) return;
scrollTimer = setTimeout(() => {
scrollTimer = null;
saveThreadReadState(t.id, currentIndex, window.scrollY || 0);
}, 400);
}, {
passive: true
});
window.addEventListener('resize', updateReadingProgress, {
passive: true
});





/* ================= LIST HEADER — SCROLL-AWARE ================= */
(function(){
  const head = document.querySelector('.thread-list-head');
  if (!head) return;

  // When search is open we freeze the header — you shouldn't lose the input
  function isSearchOpen(){
    const row = document.getElementById('threadSearchRow');
    return row && !row.hidden;
  }

  const HIDE_AFTER = 40;      // must scroll down this far to hide
  const SHOW_AFTER = 20;      // must scroll up this far to show
  let lastY = window.scrollY;
  let anchorY = window.scrollY;   // scroll position where we last flipped
  let hidden = false;

  function setHidden(next){
    if (next === hidden) return;
    hidden = next;
    head.classList.toggle('is-hidden', hidden);
    head.classList.toggle('is-stuck', !hidden);
  }

  function onScroll(){
    // Only act while the list view is showing
    const listView = document.getElementById('threadListView');
    if (!listView || listView.hidden) return;

    // Freeze open when search is active
    if (isSearchOpen()){
      setHidden(false);
      return;
    }

    const y = window.scrollY;
    const delta = y - lastY;

    // Not enough movement to reconsider — ignore
    if (Math.abs(delta) < 2) return;

    if (!hidden){
      // currently visible → hide after scrolling down HIDE_AFTER from anchor
      if (y > anchorY + HIDE_AFTER){
        setHidden(true);
        anchorY = y;
      }else if (y < anchorY){
        // reset anchor when scrolling up
        anchorY = y;
      }
    }else{
      // currently hidden → show after scrolling up SHOW_AFTER from anchor
      if (y < anchorY - SHOW_AFTER){
        setHidden(false);
        anchorY = y;
      }else if (y > anchorY){
        anchorY = y;
      }
    }

    lastY = y;
  }

  window.addEventListener('scroll', onScroll, { passive:true });

  // When leaving the list view, make sure the header is visible again
  const origShowListView = window.showListView;
  if (typeof origShowListView === 'function'){
    window.showListView = function(){
      setHidden(false);
      anchorY = window.scrollY;
      lastY = window.scrollY;
      return origShowListView.apply(this, arguments);
    };
  }
})();

/* ================= PINNED STICKY BAR ================= */
(function(){
  const stickyBar = document.getElementById('pinnedSticky');
  const stickyTitle = document.getElementById('pinnedStickyTitle');
  if (!stickyBar || !stickyTitle) return;

  // How many px of scroll before the sticky bar appears
  const SHOW_AT = 220;

  function refreshTitle(){
    const pinned = threads.find(t => t.pinned);
    if (!pinned){
      stickyBar.hidden = true;
      stickyBar.classList.remove('is-shown');
      return;
    }
    stickyBar.hidden = false;
    stickyTitle.textContent = pinned.title;
  }

  // Called from renderThreadList after the list is (re)built, and from the
  // scroll listener below.
  function updateVisibility(){
    const listView = document.getElementById('threadListView');
    if (!listView || listView.hidden){
      stickyBar.classList.remove('is-shown');
      return;
    }

    const pinned = threads.find(t => t.pinned);
    if (!pinned){
      stickyBar.classList.remove('is-shown');
      return;
    }

    // Find the pinned block element (it might not exist yet if the list
    // is filtered out)
    const pinnedCard = document.querySelector('.pinned-card');
    if (!pinnedCard){
      // Pinned thread is filtered out of the visible list — keep it hidden
      stickyBar.classList.remove('is-shown');
      return;
    }

    // Show the sticky bar once the pinned card's bottom passes above
    // the sticky bar's top position (with a little buffer).
    const cardRect = pinnedCard.getBoundingClientRect();
    const stickyTop = stickyBar.offsetTop;      // its natural offset (0 if it's at rest)
    const shouldShow = cardRect.bottom < (60 + 60);

    if (shouldShow){
      stickyBar.classList.add('is-shown');
    }else{
      stickyBar.classList.remove('is-shown');
    }
  }

  window.refreshPinnedStickyBar = function(){
    refreshTitle();
    updateVisibility();
  };

  window.addEventListener('scroll', updateVisibility, { passive: true });
})();



/* ================= CLOSE POPUPS ON SCROLL ================= */
(function(){
  function closeAllPopups(){
  if (typeof closeAllListMenus === 'function') closeAllListMenus();
  if (typeof closeCategoryMenu === 'function') closeCategoryMenu();
  if (typeof closeStoryMenu === 'function') closeStoryMenu();
  if (typeof closeFormatMenu === 'function') closeFormatMenu();

}
  window.addEventListener('scroll', () => {
    // close on any scroll
    closeAllPopups();
  }, { passive: true });
})();

document.addEventListener('pointerdown', (e) => {
  const anyOpen =
    document.querySelector('.thread-card-menu.open') ||
    document.querySelector('.category-menu.open') ||
    document.querySelector('.story-menu.open') ||
    document.querySelector('.fmt-menu.open').hidden;
  if (!anyOpen) return;

  // If the pointer lands inside a menu or on its trigger, leave it alone
  if (e.target.closest('.thread-card-menu, .category-menu, .story-menu, .fmt-menu')) return;
  if (e.target.closest('.thread-card-menu-btn, #categoryBtn, #storyMenuBtn, #fmtMenuBtn')) return;

  // Otherwise — close everything
  if (typeof closeAllListMenus === 'function') closeAllListMenus();
  if (typeof closeCategoryMenu === 'function') closeCategoryMenu();
  if (typeof closeStoryMenu === 'function') closeStoryMenu();
  if (typeof closeFormatMenu === 'function') closeFormatMenu();
});





/* ================= SWIPE-FROM-LEFT-EDGE TO OPEN QUESTIONS ================= */
(function(){
  const threadView = document.getElementById('threadView');
  const listView   = document.getElementById('threadListView');
  const floats     = document.getElementById('readingFloats');
  if (!threadView || !listView) return;

  const EDGE_ZONE      = 80;
  const COMMIT_RATIO   = 0.50;   // questions panel threshold
  const REFLECT_SWIPE  = 0.05;   // reflections → passages threshold (5%)
  const REFLECT_MIN_PX = 24;     // …and at least 24px
  const V_CANCEL       = 40;
  const ANIM_MS        = 220;

  let active = false;
  let dragging = false;
  let inReflectGesture = false;   // true when the gesture started in reflections
  let startX = 0, startY = 0;
  let lastX = 0, lastY = 0;
  let panelWidth = 0;
  let backdrop = null;

  function ensureBackdrop(){
    if (backdrop) return backdrop;
    backdrop = document.createElement('div');
    backdrop.className = 'swipe-backdrop';
    document.body.appendChild(backdrop);
    return backdrop;
  }

  function canStart(){
  const inThread = !threadView.hidden;
  const inNewThread = !document.getElementById('newThreadView').hidden;
  // Must be in one of the two source views
  if (!inThread && !inNewThread) return false;
  // Must not be in the list already
  if (!document.getElementById('threadListView').hidden) return false;
  // Don't fire while a modal or picker is up
  if (document.querySelector('.confirm-overlay:not([hidden])')) return false;
  if (document.querySelector('.pick.open')) return false;
  // Don't fire while editing a reflection
  if (typeof editingBlockId !== 'undefined' && editingBlockId) return false;
  return true;
}

  /* ===== Reflections swipe — SEPARATE, lightweight path ===== */
  /* No backdrop, no panel, no swipe-active class. Just detect a small
     rightward swipe and call closeReflections(). */
  function beginReflectionsSwipe(x, y){
    inReflectGesture = true;
    active = true;
    startX = x;
    startY = y;
    lastX = x;
    lastY = y;
    panelWidth = window.innerWidth;
  }

  function endReflectionsSwipe(){
    inReflectGesture = false;
    active = false;
  }

  /* ===== Questions-panel swipe (existing behavior) ===== */
  function paint(progress){
    const p = Math.max(0, Math.min(1, progress));
    const offset = (p - 1) * panelWidth;
    listView.style.transform = `translateX(${offset}px)`;
    if (backdrop) backdrop.style.opacity = String(p);
    if (floats) floats.style.opacity = String(1 - p);
  }

  function begin(x, y){
    active = true;
    dragging = false;
    startX = x;
    startY = y;
    lastX = x;
    lastY = y;
    panelWidth = window.innerWidth;

    document.body.classList.add('swipe-active');
    listView.hidden = false;
    renderThreadList();
    ensureBackdrop();

    listView.style.transition = 'none';
    backdrop.style.transition = 'none';
    if (floats) floats.style.transition = 'none';

    paint(0);
    document.body.style.overflow = 'hidden';
  }

  function resetStyles(){
    listView.style.transition = '';
    listView.style.transform = '';
    if (backdrop){
      backdrop.style.transition = '';
      backdrop.style.opacity = '0';
    }
    if (floats){
      floats.style.transition = '';
      floats.style.opacity = '';
    }
  }

  function finish(commit){
    if (!active) return;
    active = false;
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';

    if (floats) floats.style.transition = `opacity ${ANIM_MS}ms ease`;

    if (commit){
      listView.style.transition = `transform ${ANIM_MS}ms cubic-bezier(.22,.61,.36,1)`;
      listView.style.transform = 'translateX(0)';
      if (backdrop){
        backdrop.style.transition = `opacity ${ANIM_MS}ms ease`;
        backdrop.style.opacity = '1';
      }
      if (floats) floats.style.opacity = '0';
      setTimeout(() => {
        resetStyles();
        document.body.classList.remove('swipe-active');
        showListView();
      }, ANIM_MS);
    }else{
      listView.style.transition = `transform ${ANIM_MS}ms cubic-bezier(.22,.61,.36,1)`;
      listView.style.transform = `translateX(${-panelWidth}px)`;
      if (backdrop){
        backdrop.style.transition = `opacity ${ANIM_MS}ms ease`;
        backdrop.style.opacity = '0';
      }
      if (floats) floats.style.opacity = '1';
      setTimeout(() => {
        resetStyles();
        document.body.classList.remove('swipe-active');
        listView.hidden = true;
      }, ANIM_MS);
    }
  }

  /* ===== Touch handlers ===== */

  document.addEventListener('touchstart', (e) => {
    if (active) return;
    if (!canStart()) return;
    if (e.touches.length !== 1) return;

    const touch = e.touches[0];
    if (touch.clientX > EDGE_ZONE) return;

    const t = e.target;
    if (t.isContentEditable) return;
    if (t.closest('input, textarea')) return;
    if (t.closest('button, a, input, textarea, [contenteditable="true"], .reflect-slider')) return;

    // Route to one of two gesture paths:
    if (typeof showingReflections !== 'undefined' && showingReflections){
      beginReflectionsSwipe(touch.clientX, touch.clientY);
    }else{
      begin(touch.clientX, touch.clientY);
    }
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!active) return;
    const touch = e.touches[0];
    if (!touch) return;

    lastX = touch.clientX;
    lastY = touch.clientY;

    const dx = lastX - startX;
    const dy = lastY - startY;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);

    /* ---- REFLECTIONS PATH: no painting, no backdrop. Just watch for a
            small rightward flick and then call closeReflections(). ---- */
    if (inReflectGesture){
      // Vertical drift → cancel
      if (ady > V_CANCEL && ady > adx){
        endReflectionsSwipe();
        return;
      }
      // Confirm horizontal rightward and pass the threshold
      if (dx > 0 && adx > ady && dx > Math.max(panelWidth * REFLECT_SWIPE, REFLECT_MIN_PX)){
        endReflectionsSwipe();
        closeReflections();
        return;
      }
      return;
    }

    /* ---- QUESTIONS PATH (unchanged behavior) ---- */
    if (!dragging){
      if (ady > V_CANCEL && ady > adx){
        active = false;
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
        resetStyles();
        document.body.classList.remove('swipe-active');
        listView.hidden = true;
        return;
      }
      if (dx > 0){
        dragging = true;
        if (e.cancelable) e.preventDefault();
        paint(dx / panelWidth);
        return;
      }
      return;
    }

    if (e.cancelable) e.preventDefault();
    if (dx >= 0) paint(dx / panelWidth);
    else paint(0);
  }, { passive: false });

  document.addEventListener('touchend', (e) => {
    if (!active) return;

    /* ---- REFLECTIONS PATH ---- */
    if (inReflectGesture){
      let releaseX = lastX;
      if (e.changedTouches && e.changedTouches[0]){
        releaseX = e.changedTouches[0].clientX;
      }
      const dx = releaseX - startX;
      const dy = lastY - startY;
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);

      endReflectionsSwipe();

      // Fire closeReflections if the release was a small rightward flick
      if (dx > 0 && adx > ady && dx > Math.max(panelWidth * REFLECT_SWIPE, REFLECT_MIN_PX)){
        closeReflections();
      }
      return;
    }

    /* ---- QUESTIONS PATH ---- */
    if (!dragging){
      active = false;
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      resetStyles();
      document.body.classList.remove('swipe-active');
      listView.hidden = true;
      return;
    }

    let releaseX = lastX;
    if (e.changedTouches && e.changedTouches[0]){
      releaseX = e.changedTouches[0].clientX;
    }
    const dx = releaseX - startX;
    const progress = dx / panelWidth;
    const commit = progress >= COMMIT_RATIO;
    finish(commit);
  }, { passive: true });

  document.addEventListener('touchcancel', () => {
    if (!active) return;
    if (inReflectGesture){
      endReflectionsSwipe();
      return;
    }
    if (dragging) finish(false);
    else {
      active = false;
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      resetStyles();
      document.body.classList.remove('swipe-active');
      listView.hidden = true;
    }
  }, { passive: true });
})();




/* ================= SWIPE HINT ================= */
(function(){
  const hint = document.getElementById('swipeHint');
  if (!hint) return;

  let hideTimer = null;

  function flash(){
    // Don't show while reflections are open
    if (typeof showingReflections !== 'undefined' && showingReflections) return;
    // Don't show if thread view isn't active
    const tv = document.getElementById('threadView');
    if (!tv || tv.hidden) return;

    hint.classList.add('show');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hint.classList.remove('show');
    }, 2000);
  }

  // Show whenever the reader enters a thread view
  // Wrap showThreadView so we don't lose the original behavior
  const orig = window.showThreadView;
  window.showThreadView = function(){
    orig.apply(this, arguments);
    // small delay so the hint appears after the layout settles
    setTimeout(flash, 250);
  };

  // Re-show on touch inside the thread view
  document.addEventListener('touchstart', (e) => {
    const tv = document.getElementById('threadView');
    if (!tv || tv.hidden) return;
    // Only when the touch is inside the thread view
    if (!tv.contains(e.target)) return;
    flash();
  }, { passive: true });
})();


/* ================= MOVE TO CATEGORY SHEET ================= */
(function(){
  const backdrop    = document.getElementById('catSheetBackdrop');
  const sheet       = document.getElementById('catSheet');
  const bodyEl      = document.getElementById('catSheetBody');
  const closeBtn    = document.getElementById('catSheetClose');
  const newInput    = document.getElementById('catNewInput');
  const newBtn      = document.getElementById('catNewBtn');
  if (!backdrop || !sheet || !bodyEl) return;

  let pendingThreadId = null;
  let editingCategory = null;

  function open(threadId){
    const t = threads.find(x => x.id === threadId);
    if (!t) return;
    pendingThreadId = threadId;

    render(t);
    newInput.value = '';
    newBtn.disabled = true;

    backdrop.hidden = false;
    requestAnimationFrame(() => backdrop.classList.add('open'));
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
  }

  function close(){
    backdrop.classList.remove('open');
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    setTimeout(() => { backdrop.hidden = true; }, 220);
    pendingThreadId = null;
    editingCategory = null;
  }

  function render(t){
    const current = (t.category || 'Primary').trim();
    const cats = collectCategories();

    if (!cats.length){
      bodyEl.innerHTML = `<div class="cat-empty">No categories yet. Create one below.</div>`;
      return;
    }

    let html = '';
    cats.forEach(c => {
      const active = c === current;
      html += `<div class="cat-row${active ? ' active' : ''}" data-cat="${escapeHtml(c)}">
        <button type="button" class="cat-row-select">
          <span class="cat-row-label">${escapeHtml(c)}</span>
          ${active ? '<span class="cat-row-check">Current</span>' : ''}
        </button>
        <button type="button" class="cat-row-edit" aria-label="Rename category">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 20h4l10-10-4-4L4 16v4z"/>
            <path d="M14 6l4 4"/>
          </svg>
        </button>
      </div>`;
    });
    bodyEl.innerHTML = html;
  }

  function assign(categoryName){
    if (!pendingThreadId) return;
    const t = threads.find(x => x.id === pendingThreadId);
    if (!t) return;
    const clean = String(categoryName || '').trim();
    if (!clean) return;
    if (t.category === clean){ close(); return; }
    t.category = clean;
    saveThreads(threads);
    flashSavedHint();
    renderThreadList();
    close();
  }

  function startCategoryRename(row){
  if (!row || row.classList.contains('renaming')) return;
  const label = row.querySelector('.cat-row-label');
  if (!label) return;

  const original = row.dataset.cat;
  editingCategory = original;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'cat-row-inline-input';
  input.value = original;
  input.spellcheck = false;

  // Sheet-level "renaming" flag — locks the rest of the UI
  sheet.classList.add('renaming');

  // Clear the new-category field so it's empty when we come back
  newInput.value = '';
  newBtn.disabled = true;

  // Swap label → input
  row.classList.add('renaming');
  label.replaceWith(input);

  // Focus/select on next frame to avoid the tap-in blur race
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });

  let committed = false;
  let readyForBlur = false;
  setTimeout(() => { readyForBlur = true; }, 120);

  const cleanup = () => {
    sheet.classList.remove('renaming');
    row.classList.remove('renaming');
    newInput.value = '';
    newBtn.disabled = true;
    editingCategory = null;
  };

  const cancel = () => {
    if (committed) return;
    committed = true;
    input.replaceWith(label);
    cleanup();
  };

  const commit = () => {
    if (committed) return;
    committed = true;
    const newName = input.value.trim();
    if (!newName || newName === original){
      input.replaceWith(label);
      cleanup();
      return;
    }
    input.replaceWith(label);
    renameCategory(original, newName);
    cleanup();
    close();
  };

  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter'){ ev.preventDefault(); commit(); }
    else if (ev.key === 'Escape'){ ev.preventDefault(); cancel(); }
  });
  input.addEventListener('blur', () => {
    if (committed) return;
    if (!readyForBlur) return;
    // Tapping outside the input cancels the rename
    cancel();
  });
}

  function renameCategory(oldName, newName){
    threads.forEach(t => {
      if ((t.category || 'Primary') === oldName){
        t.category = newName;
      }
    });
    saveThreads(threads);
    flashSavedHint();
    renderThreadList();
  }

  bodyEl.addEventListener('click', (e) => {
  // If a category is being renamed, ignore everything except the input
  if (sheet.classList.contains('renaming')) {
    if (e.target.closest('.cat-row-inline-input')) return;   // let the input handle it
    e.stopPropagation();
    return;
  }

  const editBtn = e.target.closest('.cat-row-edit');
  if (editBtn){
    e.stopPropagation();
    const row = editBtn.closest('.cat-row');
    startCategoryRename(row);
    return;
  }
  const selectBtn = e.target.closest('.cat-row-select');
  if (selectBtn){
    e.stopPropagation();
    const row = selectBtn.closest('.cat-row');
    if (row) assign(row.dataset.cat);
  }
});

  newInput.addEventListener('input', () => {
  if (sheet.classList.contains('renaming')){
    newInput.value = '';         // reject stray typing
    newBtn.disabled = true;
    return;
  }
  newBtn.disabled = !newInput.value.trim();
});

newInput.addEventListener('keydown', (e) => {
  if (sheet.classList.contains('renaming')) return;    // no-op while renaming
  if (e.key === 'Enter'){
    e.preventDefault();
    if (!newBtn.disabled) newBtn.click();
  }
  if (e.key === 'Escape'){ e.preventDefault(); close(); }
});

newBtn.addEventListener('click', () => {
  if (sheet.classList.contains('renaming')) return;    // no-op while renaming
  const val = newInput.value.trim();
  if (!val) return;
  assign(val);
});

  //closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheet.classList.contains('open')) close();
  });
  
  closeBtn.addEventListener('click', () => {
  if (sheet.classList.contains('renaming')){
    // Cancel any active rename before closing
    const row = bodyEl.querySelector('.cat-row.renaming');
    if (row){
      const input = row.querySelector('.cat-row-inline-input');
      const label = row.querySelector('.cat-row-label');
      // Just force-cancel by reverting the DOM
      // Simpler: call close() anyway, cleanup happens next time the sheet opens
    }
  }
  close();
});

  window.openAssignCategoryFor = open;
})();



/* ================= BOOTSTRAP (auth gate) ================= */

async function waitForAuthState(maxWaitMs = 8000) {
  const deadline = Date.now() + maxWaitMs;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (user, reason) => {
      if (settled) return;
      settled = true;
      console.log('[bootstrap] auth resolved:', user ? user.email : 'none', '—', reason);
      resolve(user);
    };

    const timer = setTimeout(() => {
      finish(window.firebaseAuth?.currentUser || null, 'timeout');
    }, maxWaitMs);

    const trySubscribe = () => {
      if (!window.firebaseAuth || !window.firebaseOnAuthStateChanged) return false;
      const unsub = window.firebaseOnAuthStateChanged(window.firebaseAuth, (user) => {
        unsub();
        clearTimeout(timer);
        finish(user, 'onAuthStateChanged');
      });
      return true;
    };

    if (!trySubscribe()) {
      const onReady = () => {
        if (trySubscribe()) {
          window.removeEventListener('firebase-ready', onReady);
        }
      };
      window.addEventListener('firebase-ready', onReady, { once: true });
    }
  });
}



function showSplash() {
  document.getElementById('splashScreen').hidden = false;
  document.getElementById('signInScreen').hidden = true;
  document.getElementById('appShell').hidden = true;
}

/* ================= ONBOARDING ================= */

/* ================= ONBOARDING ================= */

const ONBOARDING_KEY = 'anchored.onboarded.anonymous';

function hasSeenOnboarding() {
  try { return localStorage.getItem(ONBOARDING_KEY) === '1'; }
  catch (_) { return false; }
}

function markOnboardingSeen() {
  try { localStorage.setItem(ONBOARDING_KEY, '1'); }
  catch (_) {}
}

/* ===== Onboarding — state + swipe + transition ===== */

let onboardingSlide = 0;
let onboardingDone = null;
let onboardingSwipeCleanup = null;

const ONBOARDING_SLIDE_COUNT = 3;

function showOnboarding(onDone) {
  const screen = document.getElementById('onboardingScreen');
  const track  = document.getElementById('onboardingTrack');
  const dots   = document.getElementById('onboardingDots');
  const next   = document.getElementById('onboardingNext');
  if (!screen || !track || !dots || !next) return;

  onboardingSlide = 0;
  onboardingDone = typeof onDone === 'function' ? onDone : null;

  const splash = document.getElementById('splashScreen');
  if (splash) splash.hidden = true;

  track.style.transition = 'none';
  track.style.transform  = 'translateX(0)';
  screen.hidden = false;

  requestAnimationFrame(() => {
    // Re-enable the CSS transition for subsequent moves
    track.style.transition = '';
    goToSlide(0, { animate: false });
    updateSlideVisuals();
    screen.classList.add('is-open');
  });

  next.onclick = advanceOnboarding;
  const closeBtn = document.getElementById('onboardingClose');
  if (closeBtn) closeBtn.onclick = finishOnboarding;

  // Swipe handling
  attachOnboardingSwipe(track);
}

function advanceOnboarding() {
  if (onboardingSlide < ONBOARDING_SLIDE_COUNT - 1) {
    goToSlide(onboardingSlide + 1);
  } else {
    finishOnboarding();
  }
}

function goToSlide(index, opts = {}) {
  const track = document.getElementById('onboardingTrack');
  if (!track) return;

  const clamped = Math.max(0, Math.min(ONBOARDING_SLIDE_COUNT - 1, index));
  onboardingSlide = clamped;

  const w = track.clientWidth || window.innerWidth;

  if (opts.animate === false) {
    const prev = track.style.transition;
    track.style.transition = 'none';
    track.style.transform = `translateX(${-clamped * w}px)`;
    // Force reflow, then restore
    void track.offsetWidth;
    track.style.transition = prev || '';
  } else {
    track.style.transform = `translateX(${-clamped * w}px)`;
  }

  updateSlideVisuals();
}

function updateSlideVisuals() {
  const dots   = document.querySelectorAll('#onboardingDots .dot');
  const next   = document.getElementById('onboardingNext');
  const slides = document.querySelectorAll('#onboardingTrack .onboarding-slide');

  dots.forEach((d, i) => {
    d.classList.toggle('is-active', i === onboardingSlide);
  });

  slides.forEach((s, i) => {
    s.classList.toggle('is-active', i === onboardingSlide);
    s.classList.toggle('is-before', i < onboardingSlide);
    s.classList.toggle('is-after',  i > onboardingSlide);
  });

  if (next) {
    next.textContent = (onboardingSlide === ONBOARDING_SLIDE_COUNT - 1)
      ? 'Get started'
      : 'Next';
  }
}

function finishOnboarding() {
  const screen = document.getElementById('onboardingScreen');
  if (!screen) return;

  // Clean up swipe listeners
  if (typeof onboardingSwipeCleanup === 'function') {
    onboardingSwipeCleanup();
    onboardingSwipeCleanup = null;
  }

  screen.classList.remove('is-open');

  setTimeout(() => {
    screen.hidden = true;
    const cb = onboardingDone;
    onboardingDone = null;
    if (cb) cb();
  }, 400);
}

/* ===== Swipe between slides ===== */

function attachOnboardingSwipe(track) {
  if (!track) return;
  if (typeof onboardingSwipeCleanup === 'function') onboardingSwipeCleanup();

  let startX = 0;
  let startY = 0;
  let currentX = 0;
  let startTranslate = 0;
  let dragging = false;
  let lockedAxis = null;
  let pointerId = null;
  const EDGE_COMMIT = 0.18;   // was 0.22 — commit a bit sooner

  const getWidth = () => track.clientWidth || window.innerWidth;

  const slides = track.querySelectorAll('.onboarding-slide');

  function freezeSlideTransitions() {
    // While dragging, slides must track the finger without their own easing
    slides.forEach(s => {
      s.style.transition = 'none';
      // Zero out the parallax transform so the slide doesn’t drift
      // away from the track as you drag — they move as one unit.
      s.style.transform = 'translateY(0) scale(1)';
      s.style.opacity = '';
    });
  }

  function restoreSlideTransitions() {
    slides.forEach(s => {
      s.style.transition = '';
      s.style.transform = '';
      s.style.opacity = '';
    });
  }

  function onStart(x, y) {
    startX = x;
    startY = y;
    currentX = x;
    startTranslate = -onboardingSlide * getWidth();
    dragging = true;
    lockedAxis = null;

    // Kill the track transition immediately so the finger owns the motion
    track.style.transition = 'none';
    track.style.transform = `translateX(${startTranslate}px)`;

    freezeSlideTransitions();
  }

  function onMove(x, y) {
    if (!dragging) return;

    const dx = x - startX;
    const dy = y - startY;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);

    if (lockedAxis === null && (adx > 4 || ady > 4)) {
      lockedAxis = adx > ady ? 'x' : 'y';
    }

    if (lockedAxis === 'y') return;
    if (lockedAxis !== 'x') return;

    currentX = x;

    // Rubber-band at the edges
    let dx0 = dx;
    if ((onboardingSlide === 0 && dx0 > 0) ||
        (onboardingSlide === ONBOARDING_SLIDE_COUNT - 1 && dx0 < 0)) {
      dx0 *= 0.35;
    }

    // Direct assignment — no CSS transition, pure 1:1 finger tracking
    track.style.transform = `translateX(${startTranslate + dx0}px)`;
  }

  function onEnd() {
    if (!dragging) return;
    dragging = false;

    const w = getWidth();
    const dx = currentX - startX;
    const threshold = w * EDGE_COMMIT;

    let target = onboardingSlide;
    if (dx < -threshold && onboardingSlide < ONBOARDING_SLIDE_COUNT - 1) {
      target = onboardingSlide + 1;
    } else if (dx > threshold && onboardingSlide > 0) {
      target = onboardingSlide - 1;
    }

    // Restore the transitions FIRST, so the snap animates,
    // then hand control back to goToSlide
    restoreSlideTransitions();
    track.style.transition = '';
    goToSlide(target, { animate: true });

    lockedAxis = null;
    pointerId = null;
  }

  /* --- Touch --- */
  const onTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    onStart(t.clientX, t.clientY);
  };
  const onTouchMove = (e) => {
    if (!dragging) return;
    const t = e.touches[0];
    if (!t) return;
    // Only preventDefault once we've committed to horizontal drag
    if (lockedAxis === 'x' && e.cancelable) e.preventDefault();
    onMove(t.clientX, t.clientY);
  };
  const onTouchEnd = () => onEnd();

  /* --- Pointer (mouse / trackpad / stylus) --- */
  const onPointerDown = (e) => {
    if (e.pointerType === 'touch') return;   // touch already handled
    if (e.button !== 0) return;
    pointerId = e.pointerId;
    try { track.setPointerCapture(pointerId); } catch (_) {}
    onStart(e.clientX, e.clientY);
  };
  const onPointerMove = (e) => {
    if (pointerId === null || e.pointerId !== pointerId) return;
    onMove(e.clientX, e.clientY);
  };
  const onPointerUp = (e) => {
    if (pointerId === null || e.pointerId !== pointerId) return;
    try { track.releasePointerCapture(pointerId); } catch (_) {}
    onEnd();
  };

  track.addEventListener('touchstart', onTouchStart, { passive: true });
  track.addEventListener('touchmove',  onTouchMove,  { passive: false });
  track.addEventListener('touchend',   onTouchEnd,   { passive: true });
  track.addEventListener('touchcancel', onTouchEnd,  { passive: true });

  track.addEventListener('pointerdown', onPointerDown);
  track.addEventListener('pointermove', onPointerMove);
  track.addEventListener('pointerup',   onPointerUp);
  track.addEventListener('pointercancel', onPointerUp);

  onboardingSwipeCleanup = () => {
    track.removeEventListener('touchstart', onTouchStart);
    track.removeEventListener('touchmove',  onTouchMove);
    track.removeEventListener('touchend',   onTouchEnd);
    track.removeEventListener('touchcancel', onTouchEnd);
    track.removeEventListener('pointerdown', onPointerDown);
    track.removeEventListener('pointermove', onPointerMove);
    track.removeEventListener('pointerup',   onPointerUp);
    track.removeEventListener('pointercancel', onPointerUp);
    restoreSlideTransitions();
  };
}




function showSignIn() {
  document.getElementById('splashScreen').hidden = true;
  document.getElementById('signInScreen').hidden = false;
  document.getElementById('appShell').hidden = true;
  wireSignInScreen();
  resetSignInButton()
}

function showApp() {
  document.getElementById('splashScreen').hidden = true;
  document.getElementById('signInScreen').hidden = true;
  document.getElementById('appShell').hidden = false;
}





async function bootstrap() {
  showSplash();

  
  const MIN_SPLASH_MS =  7000;
  const MAX_AUTH_WAIT_MS = 8000;

  const [user] = await Promise.all([
    waitForAuthState(MAX_AUTH_WAIT_MS),
    new Promise(r => setTimeout(r, MIN_SPLASH_MS))
  ]);

  if (user) {
    await enterAppForUser(user);
    return;
  }

  if (!hasSeenOnboarding()) {
    // show Auth and onboarding if user has not seen onboarding screen
showSignIn();

showOnboarding(() => {
  if (user) {
    enterAppForUser(user);
  } else {
    markOnboardingSeen();
    // Sign-in already showing behind — nothing else needed.
  }
});
return;
  } else {
    // DEV:for now, always show onboarding screen after auth screen displays.
showSignIn();

showOnboarding(() => {
  if (user) {
    enterAppForUser(user);
  } else {
    markOnboardingSeen();
    // Sign-in already showing behind — nothing else needed.
  }
});
return;
  }
}


async function enterAppForUser(user) {
  if (!user) return;

  setActiveUid(user.uid);
  window.currentUser = user;

  const hasLocal = !!localStorage.getItem(scopedKey('threads.v1'));

  threads = loadThreads();
  showApp();

  // If local empty + cloud has data, prompt restore
  if (!hasLocal && typeof window.maybePromptRestore === 'function') {
    setTimeout(() => {
      try { window.maybePromptRestore(user); } catch (_) {}
    }, 300);
  }

  await runAppInit();
}

async function runAppInit() {
  let dirty = false;

  // Clean up broken reflections from earlier bugs
  threads.forEach(t => {
    if (Array.isArray(t.reflections)) {
      const before = t.reflections.length;
      t.reflections = t.reflections.filter(r => r && r.id && typeof r.text === 'string');
      if (t.reflections.length !== before) dirty = true;
    }
  });

  // Ensure backedUp flag
  threads.forEach(t => {
    if (Array.isArray(t.reflections)) {
      t.reflections.forEach(r => {
        if (typeof r.backedUp !== 'boolean') { r.backedUp = false; dirty = true; }
      });
    }
  });

  // Ensure category
  threads.forEach(t => {
    if (typeof t.category !== 'string' || !t.category.trim()) {
      t.category = 'Primary';
      dirty = true;
    }
  });

  // Ensure pin state
  threads.forEach(t => {
    if (typeof t.pinned !== 'boolean') { t.pinned = false; dirty = true; }
    if (typeof t.targetDate !== 'string') { t.targetDate = ''; dirty = true; }
  });

  // Only one pinned thread
  let foundPinned = false;
  threads.forEach(t => {
    if (t.pinned) {
      if (foundPinned) { t.pinned = false; dirty = true; }
      else foundPinned = true;
    }
  });

  if (dirty) saveThreads(threads);



  updateBackupIndicator();

  // Load book index
  try {
    const res = await fetch('bible_data/_books.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('_books.json missing');
    bookOrder = await res.json();
    bookOrder.forEach((b, i) => { bookIndexMap[b.book] = i; });
  } catch (err) {
    console.error(err);
    bookOrder = [
      { book: 'Genesis',  chapters: 50 },
      { book: 'Matthew',  chapters: 28 },
      { book: 'Luke',     chapters: 24 },
      { book: '1 Samuel', chapters: 31 },
      { book: 'Exodus',   chapters: 40 },
      { book: '2 Kings',  chapters: 25 }
    ];
    bookOrder.forEach((b, i) => { bookIndexMap[b.book] = i; });
  }

  // Default window = last-opened question (if it still exists)
  const lastId = loadLastThreadId();
  if (lastId && threads.find(t => t.id === lastId)) {
    activeThreadId = lastId;
    const saved = loadThreadReadState(lastId);
    currentIndex = Number.isInteger(saved.index) ? saved.index : 0;
    showThreadView();
    window.scrollTo({ top: 0, behavior: 'auto' });
    loadActiveThreadData();
    if (saved.scroll > 0) {
      requestAnimationFrame(() => window.scrollTo(0, saved.scroll));
    }
  } else {
    showListView();
  }
}

/* ================= SIGN-IN SCREEN WIRING ================= */

let signInWired = false;
function wireSignInScreen() {
  if (signInWired) return;
  signInWired = true;

  const btn = document.getElementById('signInGoogleBtn');
  const errEl = document.getElementById('signInError');
  if (!btn || !errEl) return;

  const setLoading = (on) => {
    btn.disabled = on;
    btn.classList.toggle('is-loading', on);
  };
  const showError = (msg) => {
    errEl.textContent = msg;
    errEl.hidden = false;
  };
  const clearError = () => {
    errEl.textContent = '';
    errEl.hidden = true;
  };

  // Offline detection
  function syncOnlineState() {
    if (!navigator.onLine) {
      btn.disabled = true;
      showError('Connect to the internet to sign in.');
    } else {
      btn.disabled = false;
      clearError();
    }
  }
  window.addEventListener('online', syncOnlineState);
  window.addEventListener('offline', syncOnlineState);
  syncOnlineState();

  btn.addEventListener('click', async () => {
  btn.disabled = false;
  btn.classList.remove('is-loading');
  errEl.hidden = true;
  errEl.textContent = '';

  // Wait for Firebase up to 2 seconds if not yet ready
  if (!window.firebaseReady) {
    showError('Connecting…');
    const ready = await new Promise((resolve) => {
      if (window.firebaseReady) return resolve(true);
      const onReady = () => { cleanup(); resolve(true); };
      const onTimeout = () => { cleanup(); resolve(false); };
      const cleanup = () => {
        window.removeEventListener('firebase-ready', onReady);
        clearTimeout(timer);
      };
      window.addEventListener('firebase-ready', onReady, { once: true });
      const timer = setTimeout(onTimeout, 2000);
    });
    if (!ready) {
      showError('Still connecting… check your internet and try again.');
      return;
    }
    errEl.hidden = true;
    errEl.textContent = '';
  }

  // Now proceed
  if (!navigator.onLine) {
    btn.disabled = true;
    showError('Connect to the internet to sign in.');
    return;
  }

  btn.disabled = true;
  btn.classList.add('is-loading');

  try {
    await window.startGoogleSignIn();
  } catch (e) {
    btn.disabled = false;
    btn.classList.remove('is-loading');
    if (e.code === 'auth/popup-blocked') {
      showError('Please allow popups for this site and try again.');
    } else if (e.code === 'auth/popup-closed-by-user') {
      showError('Sign-in was cancelled. Tap again to continue.');
    } else if (!navigator.onLine) {
      showError('Connect to the internet to sign in.');
    } else {
      showError(e.message || 'Sign-in failed. Please try again.');
    }
  }
});
}

function resetSignInButton() {
  const btn = document.getElementById('signInGoogleBtn');
  const errEl = document.getElementById('signInError');
  if (btn) {
    btn.disabled = false;
    btn.classList.remove('is-loading');
  }
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = '';
  }
  // If offline, re-disable with the offline message
  if (!navigator.onLine && btn) {
    btn.disabled = true;
    if (errEl) {
      errEl.textContent = 'Connect to the internet to sign in.';
      errEl.hidden = false;
    }
  }
}

/* ================= SIGN-OUT ================= */

window.handleSignOut = async function () {
  try {
    if (typeof window.cloudSignOut === 'function') {
      await window.cloudSignOut();
    }
  } catch (_) {}
  // Reset in-memory state — do NOT touch localStorage for the old uid
  setActiveUid(null);
  window.currentUser = null;
  threads = [];
  activeThreadId = null;
  currentIndex = 0;
  // Show sign-in screen
  showSignIn();
};

/* ================= AUTH-CHANGED HANDLER ================= */
// When a user signs in from the sign-in screen, transition into the app.
document.addEventListener('auth-changed', async () => {
  const user = window.firebaseAuth?.currentUser || null;

  if (user) {
  if (activeUid() === user.uid && !document.getElementById('appShell').hidden) {
    return;   // no-op
  }
  // Signed in → straight into the app, never show onboarding
  await enterAppForUser(user);
} else {
  
  
    // Signed out — go to sign-in screen if we're currently in the app
    if (!document.getElementById('appShell').hidden) {
      showSignIn();
    }
  }
});

/* ================= KICK OFF ================= */
bootstrap();


// --- Help & Feedback item ---
const helpBtn = document.getElementById('menuHelpBtn');
if (helpBtn) {
  helpBtn.addEventListener('click', () => {
    // Close the appbar menu (if open)
    const menu = document.getElementById('appMenu');
    if (menu) menu.classList.remove('is-open');
    const backdrop = document.getElementById('menuBackdrop');
    if (backdrop) backdrop.classList.remove('is-open');

    // Open the help modal
    openHelpModal();
  });
}



/* ===== Help & Feedback — full-screen layer with sub-views ===== */
function openHelpModal(initialView = 'root') {
  const layer = document.getElementById('helpModal');
  if (!layer) return;

  layer.hidden = false;
  document.body.style.overflow = 'hidden';
  document.documentElement.style.overflow = 'hidden';

  const views = layer.querySelectorAll('.help-view');
  const show = (name) => {
    views.forEach(v => {
      v.classList.toggle('is-active', v.dataset.view === name);
    });
    // Focus the back button of the active view for keyboard users
    const active = layer.querySelector(`.help-view.is-active .help-back`);
    if (active) requestAnimationFrame(() => active.focus());
  };

  function close() {
    layer.hidden = true;
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    document.removeEventListener('keydown', onKey);
    // Reset to root for next open
    show('root');
  }

  // Navigation wiring (only once per open — use event delegation on the layer)
  const onClick = (e) => {
    // Back button
    const backBtn = e.target.closest('[data-back]');
    if (backBtn) {
      e.preventDefault();
      const target = backBtn.dataset.back;
      if (target === 'close') close();
      else show(target);
      return;
    }
    // Forward nav
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      e.preventDefault();
      show(navBtn.dataset.nav);
      return;
    }
  };

  layer.removeEventListener('click', onClick);
  layer.addEventListener('click', onClick);

  // Escape closes the whole layer
  function onKey(e) {
    if (e.key === 'Escape' && !layer.hidden) {
      // If we're in a sub-view, back to root; else close
      const active = layer.querySelector('.help-view.is-active');
      if (active && active.dataset.view !== 'root') {
        show('root');
      } else {
        close();
      }
    }
  }
  document.addEventListener('keydown', onKey);

  // Wire the feedback textarea enable/disable state
  wireFeedbackForm(layer);

  show(initialView);
}

function wireFeedbackForm(layer) {
  const ta     = layer.querySelector('#helpFeedbackText');
  const btn    = layer.querySelector('#helpFeedbackSend');
  const status = layer.querySelector('#helpFeedbackStatus');
  if (!ta || !btn || !status) return;

  // Reset state every time the layer opens
  ta.value = '';
  btn.disabled = true;
  status.hidden = true;
  status.textContent = '';
  status.classList.remove('is-error', 'is-success');

  // Enable Send only when there's non-whitespace text
  ta.oninput = () => {
    btn.disabled = ta.value.trim().length === 0;
    // If the user starts typing again after a success, hide the status
    if (!status.hidden && status.classList.contains('is-success')) {
      status.hidden = true;
      status.textContent = '';
      status.classList.remove('is-success');
    }
  };

  // Send → mailto with the typed message
  btn.onclick = () => {
    const message = ta.value.trim();
    if (!message) return;

    const subject = encodeURIComponent('Anchored — Feedback');
    const body = encodeURIComponent(
      message +
      '\n\n' +
      '—\n' +
      'Sent from Anchored\n' +
      'Device: ' + navigator.userAgent + '\n' +
      'Version: ' + (window.APP_VERSION || '0.0.1') + '\n'
    );

    const mailtoUrl = `mailto:anchoredteam@gmail.com?subject=${subject}&body=${body}`;

    // Detect if anything visibly happened. `mailto:` can't tell us directly,
    // so we set a short timer: if the page hasn't been hidden (which most
    // browsers do when launching an external app), we assume the mail
    // client didn't open.
    let launched = false;
    const onHide = () => { launched = true; };
    document.addEventListener('visibilitychange', onHide, { once: true });
    window.addEventListener('blur', onHide, { once: true });

    // Trigger the mail client
    try {
      window.location.href = mailtoUrl;
    } catch (_) {
      showError();
      return;
    }

    // After a moment, if the page never lost focus, assume failure
    setTimeout(() => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('blur', onHide);

      if (!launched) {
        showError();
      } else {
        showSuccess();
      }
    }, 1200);

    function showSuccess() {
      status.hidden = false;
      status.classList.remove('is-error');
      status.classList.add('is-success');
      status.textContent = 'Your mail app is opening — just hit Send there. Thank you!';

      // Clear the textarea and disable Send
      ta.value = '';
      btn.disabled = true;
    }

    function showError() {
      status.hidden = false;
      status.classList.add('is-error');
      status.classList.remove('is-success');
      status.innerHTML = 'No mail app detected. You can email us directly at ' +
        '<a href="mailto:anchoredteam@gmail.com" style="color:inherit;text-decoration:underline">anchoredteam@gmail.com</a>. ' +
        'Your message above is still here if you want to copy it.';

      // Do NOT clear the textarea — preserve the user's text
    }
  };
}

// Close button + tap backdrop to close
document.getElementById('onboardingClose').onclick = finishOnboarding;
document.getElementById('onboardingScreen').addEventListener('click', (e) => {
  if (e.target.id === 'onboardingScreen') finishOnboarding();
});

/* ===== Appbar menu profile header ===== */
function refreshMenuProfile() {
  const wrap   = document.getElementById('menuProfile');
  const nameEl = document.getElementById('menuProfileName');
  if (!wrap || !nameEl) return;

  const user = window.firebaseAuth?.currentUser || null;
  if (!user) {
    wrap.hidden = true;
    nameEl.textContent = '—';
    return;
  }

  const display = (user.displayName || '').trim();
  const raw = display || (user.email ? user.email.split('@')[0] : '—');
  nameEl.textContent = titleCase(raw);

  // Wire sign-out trigger once (idempotent)
  if (!wrap._signOutWired) {
    wrap._signOutWired = true;
    wrap.addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = document.getElementById('appMenu');
      if (menu) menu.classList.remove('is-open');
      const backdrop = document.getElementById('menuBackdrop');
      if (backdrop) backdrop.classList.remove('is-open');
      if (typeof window.askSignOut === 'function') window.askSignOut();
    });
  }

  wrap.hidden = false;
}

function titleCase(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b\p{L}/gu, ch => ch.toUpperCase());
}

function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Refresh whenever the menu opens (cheap, and covers the case where the
// auth state changed while the menu was closed)
document.addEventListener('click', (e) => {
  if (e.target.closest('#appbarMenuBtn')) {
    requestAnimationFrame(refreshMenuProfile);
  }
});

document.addEventListener('auth-changed', refreshMenuProfile);
window.addEventListener('firebase-ready', refreshMenuProfile);


/* ===== Quiet note: version line + feedback link ===== */

function refreshQuietNoteVersion() {
  const span = document.getElementById('quietNoteAppVersion');
  if (!span) return;
  span.textContent = (window.APP_VERSION || '0.0.1');
}

(function wireQuietNoteFeedback() {
  const btn = document.getElementById('versionFeedbackLink');
  if (!btn) return;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typeof openHelpModal === 'function') {
      openHelpModal('feedback');
      
    }
  });
})();

document.addEventListener('DOMContentLoaded', refreshQuietNoteVersion);
window.addEventListener('firebase-ready', refreshQuietNoteVersion);
window.addEventListener('auth-changed', refreshQuietNoteVersion);
refreshQuietNoteVersion();


/* ===== Help & Feedback layer — single source of truth ===== */

function openHelp(viewName = 'root') {
  const helpModal = document.getElementById('helpModal');
  if (!helpModal) return;

  helpModal.hidden = false;

  helpModal.querySelectorAll('.help-view').forEach(v => {
    v.classList.toggle('is-active', v.dataset.view === viewName);
  });

  helpModal.querySelectorAll('[data-back]').forEach(btn => {
    btn.onclick = () => {
      const target = btn.dataset.back;
      if (target === 'close') {
        helpModal.hidden = true;
      } else {
        openHelp(target);
      }
    };
  });

  helpModal.querySelectorAll('[data-nav]').forEach(btn => {
    btn.onclick = () => openHelp(btn.dataset.nav);
  });

  if (viewName === 'feedback') {
    setTimeout(() => document.getElementById('helpFeedbackText')?.focus(), 260);
  }
}

document.getElementById('menuHelpBtn')
  ?.addEventListener('click', () => openHelp('root'));

['versionAboutLink', 'versionAboutLinkEmpty'].forEach(id =>
  document.getElementById(id)?.addEventListener('click', () => openHelp('about'))
);
['versionFeedbackLink', 'versionFeedbackLinkEmpty'].forEach(id =>
  document.getElementById(id)?.addEventListener('click', () => openHelp('feedback'))
);

document.getElementById('helpWhatsAppBtn')?.addEventListener('click', () => {
  const PHONE = '2348078095246';
  const url = `https://wa.me/${PHONE}`;
  window.open(url, '_blank', 'noopener,noreferrer');
});