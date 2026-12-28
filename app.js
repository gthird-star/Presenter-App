/* Presenter Mode & Teleprompter Multi-PP Application Logic (100% In-Memory, No localStorage, No fetch) */

let currentRegulasiKey = "pp28-2025";
let activeData = null;

const appState = {
  currentSlide: 0,
  noteMode: `full`, // 'full' | 'brief'
  fontLevel: 1,     // 0 | 1 | 2
  visited: [0],
  highlights: {},   // slideId -> HTML
  notes: {},        // slideId -> string
  isEditing: false,
  autoScrollSpeed: 0, // 0=off, 0.5, 1, 1.5
  cheatSheetOpen: false,
  cheatSheetTab: 'all',
  glossaryOpen: false,
  glossaryFilter: 'Semua',
  glossarySearch: '',
  activeHighlightId: null
};

let timerSeconds = 0;
let timerInterval = null;
let scrollInterval = null;
let noteSaveTimeout = null;
let prompterSaveTimeout = null;

function loadRegulasi(key) {
  currentRegulasiKey = key;
  if (window.REGULASI_DATA && window.REGULASI_DATA[key]) {
    activeData = window.REGULASI_DATA[key];
  } else {
    // Fallback or placeholder
    activeData = {
      id: key,
      title: "Regulasi Belum Tersedia",
      imageFolder: "assets/slides/pp28/",
      imageStartId: 74,
      SLIDES: [
        {
          id: 1,
          code: "01",
          chapter: "BAB I · UMUM",
          pasal: "Pasal 1",
          title: "Slide 1 — Placeholder Regulasi",
          summary: "Regulasi ini sedang dalam tahap penyusunan naskah teleprompter.",
          duration: "~1 mnt",
          fullScript: ["<div class=\"script-content\"><p>Naskah untuk regulasi ini belum diunggah ke sistem Multi-PP.</p></div>"],
          briefPoints: ["Naskah belum tersedia."],
          precisionNote: "Menunggu dokumen resmi.",
          bridge: "Silakan kembali ke PP 28 Tahun 2025."
        }
      ],
      GLOSSARY_DATA: [],
      CHEAT_SHEET_SECTIONS: []
    };
  }

  // Reset state for new regulasi
  appState.currentSlide = 0;
  appState.visited = [0];
  appState.highlights = {};
  appState.notes = {};
  appState.cheatSheetTab = (activeData.CHEAT_SHEET_SECTIONS && activeData.CHEAT_SHEET_SECTIONS.length > 0) 
    ? activeData.CHEAT_SHEET_SECTIONS[0].id 
    : 'all';

  const mainTitle = document.getElementById('app-main-title');
  if (mainTitle) mainTitle.textContent = activeData.title;

  const cheatTitle = document.getElementById('cheat-sheet-title');
  if (cheatTitle) cheatTitle.textContent = `Rangkuman: ${activeData.title}`;

  renderCheatSheetTabs();
  renderAll();
}

function formatClock(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, `0`);
  const s = String(sec % 60).padStart(2, `0`);
  return `${m}:${s}`;
}

function toggleFullscreen() {
  const el = document.getElementById(`slide-pane-root`);
  if (!document.fullscreenElement) {
    if (el.requestFullscreen) el.requestFullscreen().catch(err => console.error(err));
  } else {
    if (document.exitFullscreen) document.exitFullscreen();
  }
}

const FONT_SIZES = [`0.9375rem`, `1.0625rem`, `1.25rem`];

function applyFontSize() {
  const size = FONT_SIZES[appState.fontLevel] || FONT_SIZES[1];
  document.documentElement.style.setProperty(`--prompter-size`, size);
}

function adjustFontSize(delta) {
  const next = Math.min(2, Math.max(0, appState.fontLevel + delta));
  if (next !== appState.fontLevel) {
    appState.fontLevel = next;
    applyFontSize();
  }
}

function toggleTimer() {
  const btn = document.getElementById('btn-timer-toggle');
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    if (btn) btn.textContent = 'Mulai Timer';
  } else {
    timerInterval = setInterval(() => {
      timerSeconds++;
      const display = document.getElementById('timer-display');
      if (display) display.textContent = formatClock(timerSeconds);
    }, 1000);
    if (btn) btn.textContent = 'Berhenti';
  }
}

function setNoteMode(mode) {
  appState.noteMode = mode;
  renderTeleprompter();
}

function toggleAutoScroll() {
  if (scrollInterval) {
    clearInterval(scrollInterval);
    scrollInterval = null;
    document.getElementById('btn-auto-scroll').setAttribute('aria-pressed', 'false');
  } else {
    scrollInterval = setInterval(() => {
      const area = document.getElementById('prompter-scroll-area');
      if (area) area.scrollTop += 1;
    }, 50);
    document.getElementById('btn-auto-scroll').setAttribute('aria-pressed', 'true');
  }
}

function prevSlide() {
  if (appState.isEditing) return;
  if (appState.currentSlide > 0) {
    appState.currentSlide--;
    renderAll();
  }
}

function nextSlide() {
  if (appState.isEditing) return;
  if (appState.currentSlide < activeData.SLIDES.length - 1) {
    appState.currentSlide++;
    if (!appState.visited.includes(appState.currentSlide)) {
      appState.visited.push(appState.currentSlide);
    }
    renderAll();
  }
}

function jumpToSlideSelect(index) {
  if (appState.isEditing) {
    document.getElementById('slide-jump-select').value = appState.currentSlide;
    return;
  }
  appState.currentSlide = parseInt(index);
  if (!appState.visited.includes(appState.currentSlide)) {
    appState.visited.push(appState.currentSlide);
  }
  renderAll();
}

function goToSlide(index) {
  if (appState.cheatSheetOpen) toggleCheatSheet();
  appState.currentSlide = index;
  if (!appState.visited.includes(appState.currentSlide)) {
    appState.visited.push(appState.currentSlide);
  }
  renderAll();
}

function renderSlideVisual() {
  const slide = activeData.SLIDES[appState.currentSlide];
  const container = document.getElementById('slide-visual-container');
  const counter = document.getElementById('slide-counter');
  const pasal = document.getElementById('slide-pasal-badge');

  if (counter) counter.textContent = `SLIDE ${slide.code} / ${activeData.SLIDES.length}`;
  if (pasal) pasal.textContent = slide.pasal;

  if (container) {
    const imgNum = activeData.imageStartId + appState.currentSlide;
    const imgPath = `${activeData.imageFolder}${imgNum}.jpg`;
    
    // Track direction for animation
    const directionClass = (appState.lastSlideIndex === undefined || appState.currentSlide > appState.lastSlideIndex) 
      ? 'slide-animate-next' 
      : 'slide-animate-prev';
    
    appState.lastSlideIndex = appState.currentSlide;

    container.innerHTML = `<img src="${imgPath}" class="${directionClass}" alt="${slide.title}" style="max-width:100%; height:auto; border-radius:4px; box-shadow:0 2px 8px rgba(0,0,0,0.1);">`;
  }
}

function renderTeleprompter() {
  const slide = activeData.SLIDES[appState.currentSlide];
  const scriptArea = document.getElementById('prompter-script-area');
  const duration = document.getElementById('prompter-duration');
  const bridgeText = document.getElementById('prompter-bridge-text');
  const bridgeContainer = document.getElementById('prompter-bridge-container');
  const precision = document.getElementById('prompter-precision-box');
  const words = document.getElementById('prompter-words');

  if (!scriptArea) return;

  const keyPrefix = `presenter_edit_${currentRegulasiKey}_slide_${appState.currentSlide}`;
  const savedHtml = localStorage.getItem(`${keyPrefix}_script`);
  const savedBridge = localStorage.getItem(`${keyPrefix}_bridge`);
  const savedPrecision = localStorage.getItem(`${keyPrefix}_precision`);

  // 1. Script Area
  if (savedHtml) {
    scriptArea.innerHTML = savedHtml;
  } else {
    if (appState.noteMode === 'full') {
      scriptArea.innerHTML = slide.fullScript.map((html, idx) => 
        `<div class="script-reveal-${Math.min(idx + 1, 3)}">${html}</div>`
      ).join('');
    } else {
      scriptArea.innerHTML = `<ul class="baca-list script-reveal-1">${slide.briefPoints.map(p => `<li>${p}</li>`).join('')}</ul>`;
    }
  }

  // 2. Bridge
  if (bridgeText && bridgeContainer) {
    if (savedBridge) {
      bridgeText.innerHTML = savedBridge;
      bridgeContainer.style.display = 'block';
    } else if (slide.bridge && slide.bridge.trim() !== "") {
      bridgeText.textContent = slide.bridge;
      bridgeContainer.style.display = 'block';
      bridgeContainer.className = 'script-reveal-3';
    } else if (appState.isEditing) {
      bridgeText.textContent = "";
      bridgeContainer.style.display = 'block';
    } else {
      bridgeContainer.style.display = 'none';
    }
  }

  // 3. Precision / Context Note
  if (precision) {
    if (savedPrecision) {
      precision.innerHTML = savedPrecision;
    } else {
      precision.textContent = slide.precisionNote;
      precision.className = 'script-reveal-2';
    }
  }

  // Edit State Sync
  const targets = [scriptArea, bridgeContainer, precision];
  targets.forEach(el => {
    if (el) el.contentEditable = appState.isEditing ? "true" : "false";
  });

  // Auto-tag highlights with IDs if missing
  const allHighlights = (scriptArea.innerHTML + (bridgeContainer ? bridgeContainer.innerHTML : '') + (precision ? precision.innerHTML : '')).match(/background-color/g);
  if (allHighlights) {
    [scriptArea, bridgeContainer, precision].forEach(area => {
      if (!area) return;
      const nodes = area.querySelectorAll('mark, span');
      nodes.forEach(node => {
        if (node.style.backgroundColor && !node.getAttribute('data-hl-id')) {
          node.setAttribute('data-hl-id', 'hl-' + Math.random().toString(36).substr(2, 9));
        }
      });
    });
  }

  if (duration) duration.textContent = `Estimasi: ${slide.duration}`;
  
  const text = scriptArea.innerText || "";
  const wordCount = text.split(/\s+/).filter(w => w.length > 0).length;
  if (words) words.textContent = `${wordCount} kata`;

  const scrollArea = document.getElementById('prompter-scroll-area');
  if (scrollArea) scrollArea.scrollTop = 0;

  renderHighlightNotes();
}

function renderNavigation() {
  const prevBtn = document.getElementById('btn-prev');
  const nextBtn = document.getElementById('btn-next');
  const pipStrip = document.getElementById('slide-pip-strip');
  const jumpSelect = document.getElementById('slide-jump-select');

  if (prevBtn) prevBtn.disabled = appState.currentSlide === 0;
  if (nextBtn) nextBtn.disabled = appState.currentSlide === activeData.SLIDES.length - 1;

  if (pipStrip) {
    pipStrip.innerHTML = activeData.SLIDES.map((s, i) => `
      <div class="slide-pip ${i === appState.currentSlide ? 'is-active' : (appState.visited.includes(i) ? 'is-visited' : '')}" 
           onclick="jumpToSlideSelect(${i})" title="${s.title}"></div>
    `).join('');
  }

  if (jumpSelect) {
    jumpSelect.innerHTML = activeData.SLIDES.map((s, i) => `
      <option value="${i}" ${i === appState.currentSlide ? 'selected' : ''}>Slide ${s.code} - ${s.pasal}</option>
    `).join('');
  }
}

function toggleSlideNote() {
  const drawer = document.getElementById('slide-note-drawer');
  if (drawer) {
    drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
    if (drawer.style.display === 'block') {
      const input = document.getElementById('slide-note-input');
      input.value = appState.notes[appState.currentSlide] || '';
      input.focus();
    }
  }
}

function handleSlideNoteInput(val) {
  appState.notes[appState.currentSlide] = val;
  const status = document.getElementById('slide-note-status');
  if (status) {
    status.style.display = 'inline';
    if (noteSaveTimeout) clearTimeout(noteSaveTimeout);
    noteSaveTimeout = setTimeout(() => {
      status.style.display = 'none';
    }, 2000);
  }
}

function clearCurrentSlideNote() {
  appState.notes[appState.currentSlide] = '';
  document.getElementById('slide-note-input').value = '';
}

function toggleCheatSheet() {
  appState.cheatSheetOpen = !appState.cheatSheetOpen;
  const modal = document.getElementById('cheat-sheet-modal');
  if (modal) {
    modal.style.display = appState.cheatSheetOpen ? 'flex' : 'none';
    if (appState.cheatSheetOpen) {
      renderCheatSheetTabs();
      renderCheatSheet();
    }
  }
}

function renderCheatSheetTabs() {
  const tabContainer = document.getElementById('cheat-sheet-tabs');
  if (!tabContainer || !activeData || !activeData.CHEAT_SHEET_SECTIONS) return;

  let tabsHtml = `<button type="button" class="modal-tab-btn" role="tab" id="tab-all" aria-selected="${appState.cheatSheetTab === 'all'}" onclick="setCheatSheetTab('all')">Semua</button>`;
  
  activeData.CHEAT_SHEET_SECTIONS.forEach(section => {
    tabsHtml += `<button type="button" class="modal-tab-btn" role="tab" id="tab-${section.id}" aria-selected="${appState.cheatSheetTab === section.id}" onclick="setCheatSheetTab('${section.id}')">${section.title}</button>`;
  });

  tabContainer.innerHTML = tabsHtml;
}

function setCheatSheetTab(tab) {
  appState.cheatSheetTab = tab;
  renderCheatSheetTabs(); // update aria-selected
  renderCheatSheet();
}

function renderCheatSheet() {
  const body = document.getElementById('cheat-sheet-body');
  if (!body || !activeData) return;

  let content = '';

  if (appState.cheatSheetTab === 'all') {
    activeData.CHEAT_SHEET_SECTIONS.forEach(section => {
      content += renderSection(section);
    });
  } else {
    const section = activeData.CHEAT_SHEET_SECTIONS.find(s => s.id === appState.cheatSheetTab);
    if (section) content = renderSection(section);
  }

  body.innerHTML = content || '<p style="padding:1rem;">Tidak ada data rangkuman.</p>';
}

function renderSection(section) {
  return `
    <div style="margin-bottom: 2rem;">
      <h3 style="margin-top:0; color:var(--primary); font-size: 1.125rem; border-bottom: 2px solid var(--primary-container); padding-bottom: 4px;">${section.title}</h3>
      <table class="cheat-sheet-table" style="width:100%; border-collapse:collapse; font-size: 13px;">
        <thead>
          <tr style="text-align:left; background:#f8fafc;">
            <th style="padding:8px; border:1px solid #e2e8f0;">Kategori</th>
            <th style="padding:8px; border:1px solid #e2e8f0;">Pasal</th>
            <th style="padding:8px; border:1px solid #e2e8f0;">Ketentuan Utama</th>
          </tr>
        </thead>
        <tbody>
          ${section.rows.map(row => `
            <tr>
              <td style="padding:8px; border:1px solid #e2e8f0; font-weight:600;">${row.label}</td>
              <td style="padding:8px; border:1px solid #e2e8f0; white-space:nowrap;">${row.pasal}</td>
              <td style="padding:8px; border:1px solid #e2e8f0;">
                ${row.text}
                <a href="#" class="cheat-sheet-link" style="display:block; margin-top:4px; color:var(--secondary); font-weight:500; text-decoration:none;" onclick="goToSlide(${row.slide - 1}); return false;">Buka Slide ${String(row.slide).padStart(2, '0')} →</a>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function toggleGlossary() {
  appState.glossaryOpen = !appState.glossaryOpen;
  const modal = document.getElementById('glossary-modal');
  if (modal) {
    modal.style.display = appState.glossaryOpen ? 'flex' : 'none';
    if (appState.glossaryOpen) renderGlossary();
  }
}

function renderGlossary() {
  const container = document.getElementById('glossary-cards-container');
  const letterFilter = document.getElementById('glossary-letter-filter');
  if (!container || !activeData || !activeData.GLOSSARY_DATA) return;

  const data = activeData.GLOSSARY_DATA.sort((a, b) => a.s.localeCompare(b.s));

  if (letterFilter && letterFilter.innerHTML === '') {
    const letters = ['Semua', ...new Set(data.map(item => item.s[0].toUpperCase()))].sort();
    letterFilter.innerHTML = letters.map(l => `
      <button type="button" class="band-btn" style="padding:2px 8px; font-size:11px; ${appState.glossaryFilter === l ? 'background:var(--primary); color:#fff;' : ''}" onclick="filterByLetter('${l}')">${l}</button>
    `).join('');
  }

  const filtered = data.filter(item => {
    const matchesSearch = item.s.toLowerCase().includes(appState.glossarySearch.toLowerCase()) || 
                          item.k.toLowerCase().includes(appState.glossarySearch.toLowerCase());
    const matchesLetter = appState.glossaryFilter === 'Semua' || item.s[0].toUpperCase() === appState.glossaryFilter;
    return matchesSearch && matchesLetter;
  });

  container.innerHTML = filtered.map(item => `
    <div style="padding: 10px; background: #fff; border: 1px solid var(--outline-variant); border-radius: 6px;">
      <div style="font-weight: 700; color: var(--primary); font-size: 14px;">${item.s}</div>
      <div style="font-size: 12px; color: var(--on-surface-variant); margin-top: 2px;">${item.k}</div>
    </div>
  `).join('') || '<div style="grid-column: 1/-1; text-align: center; padding: 2rem; color: var(--on-surface-variant);">Tidak ditemukan singkatan tersebut.</div>';
}

function filterByLetter(l) {
  appState.glossaryFilter = l;
  document.getElementById('glossary-letter-filter').innerHTML = '';
  renderGlossary();
}

function filterGlossary() {
  const input = document.getElementById('glossary-search');
  appState.glossarySearch = input.value;
  renderGlossary();
}

function updateProgressBar() {
  const bar = document.getElementById('slide-progress-bar');
  if (bar && activeData && activeData.SLIDES) {
    const pct = ((appState.currentSlide + 1) / activeData.SLIDES.length) * 100;
    bar.style.width = `${pct}%`;
  }
}

function renderAll() {
  if (!activeData) return;
  
  // Ensure editing state syncs with UI
  const editBtn = document.getElementById('btn-edit-toggle');
  const toolbar = document.getElementById('prompter-edit-toolbar');
  if (editBtn) {
    editBtn.setAttribute('aria-pressed', appState.isEditing);
    if (appState.isEditing) {
      editBtn.textContent = 'Simpan';
      editBtn.style.background = '#16a34a';
      editBtn.style.color = '#fff';
      editBtn.style.borderColor = '#16a34a';
    } else {
      editBtn.textContent = 'Edit';
      editBtn.style.background = 'transparent';
      editBtn.style.color = 'var(--on-surface)';
      editBtn.style.borderColor = 'var(--outline)';
    }
  }
  if (toolbar) toolbar.style.display = appState.isEditing ? 'flex' : 'none';

  applyFontSize();
  renderSlideVisual();
  renderTeleprompter();
  renderNavigation();
  updateProgressBar();
}

function toggleEditMode() {
  appState.isEditing = !appState.isEditing;
  const scriptArea = document.getElementById('prompter-script-area');
  const bridge = document.getElementById('prompter-bridge-container');
  const precision = document.getElementById('prompter-precision-box');
  
  if (appState.isEditing) {
    if (scrollInterval) toggleAutoScroll();
    [scriptArea, bridge, precision].forEach(el => {
      if (el) el.contentEditable = "true";
    });
  } else {
    [scriptArea, bridge, precision].forEach(el => {
      if (el) el.contentEditable = "false";
    });
    saveCurrentSlideEdit();
  }
  renderAll();
}

function saveCurrentSlideEdit() {
  const scriptArea = document.getElementById('prompter-script-area');
  const bridgeText = document.getElementById('prompter-bridge-text');
  const precision = document.getElementById('prompter-precision-box');
  if (!scriptArea) return;

  const keyPrefix = `presenter_edit_${currentRegulasiKey}_slide_${appState.currentSlide}`;
  localStorage.setItem(`${keyPrefix}_script`, scriptArea.innerHTML);
  if (bridgeText) localStorage.setItem(`${keyPrefix}_bridge`, bridgeText.innerHTML);
  if (precision) localStorage.setItem(`${keyPrefix}_precision`, precision.innerHTML);

  const status = document.getElementById('prompter-save-status');
  if (status) {
    status.style.display = 'inline';
    if (prompterSaveTimeout) clearTimeout(prompterSaveTimeout);
    prompterSaveTimeout = setTimeout(() => {
      status.style.display = 'none';
    }, 2000);
  }
}

function formatEdit(cmd, val) {
  if (cmd === 'highlight') {
    const id = 'hl-' + Date.now();
    document.execCommand('backColor', false, val);
    // Find the new element and add ID
    const selection = window.getSelection();
    if (selection.rangeCount > 0) {
      let node = selection.anchorNode.parentElement;
      if (node && (node.tagName === 'MARK' || node.tagName === 'SPAN')) {
        if (!node.getAttribute('data-hl-id')) {
          node.setAttribute('data-hl-id', id);
        }
      }
    }
  } else if (cmd === 'removeFormat') {
    document.execCommand('removeFormat', false, null);
    document.execCommand('backColor', false, 'transparent');
  } else {
    document.execCommand(cmd, false, val);
  }
  saveCurrentSlideEdit();
}

function resetCurrentSlideEdit() {
  if (!confirm("Reset teks slide ini ke naskah asli?")) return;
  const keyPrefix = `presenter_edit_${currentRegulasiKey}_slide_${appState.currentSlide}`;
  localStorage.removeItem(`${keyPrefix}_script`);
  localStorage.removeItem(`${keyPrefix}_bridge`);
  localStorage.removeItem(`${keyPrefix}_precision`);
  localStorage.removeItem(`presenter_hl_notes_${currentRegulasiKey}_slide_${appState.currentSlide}`);
  renderTeleprompter();
}

function handleEditInput() {
  if (!appState.isEditing) return;
  const scriptArea = document.getElementById('prompter-script-area');
  const words = document.getElementById('prompter-words');
  const text = scriptArea.innerText || "";
  const wordCount = text.split(/\s+/).filter(w => w.length > 0).length;
  if (words) words.textContent = `${wordCount} kata`;
  saveCurrentSlideEdit();
  renderHighlightNotes(); // Refresh notes panel if highlights changed
}

function renderHighlightNotes() {
  const container = document.getElementById('highlight-notes-container');
  if (!container) return;

  const scriptArea = document.getElementById('prompter-script-area');
  const bridge = document.getElementById('prompter-bridge-container');
  const precision = document.getElementById('prompter-precision-box');

  const highlightElements = [];
  [scriptArea, bridge, precision].forEach(area => {
    if (!area) return;
    const nodes = area.querySelectorAll('mark, span');
    nodes.forEach(node => {
      if (node.style.backgroundColor) {
        highlightElements.push({
          id: node.getAttribute('data-hl-id') || ('hl-' + Math.random().toString(36).substr(2, 9)),
          text: node.innerText.trim(),
          color: node.style.backgroundColor
        });
      }
    });
  });

  if (highlightElements.length === 0) {
    container.innerHTML = `<div style="font-size: 12px; color: #64748b; text-align: center; margin-top: 2rem;">Belum ada stabilo di slide ini</div>`;
    return;
  }

  const notesKey = `presenter_hl_notes_${currentRegulasiKey}_slide_${appState.currentSlide}`;
  const allNotes = JSON.parse(localStorage.getItem(notesKey) || '{}');

  container.innerHTML = highlightElements.map(hl => `
    <details class="highlight-item" open>
      <summary>
        <span class="summary-label" style="background-color: ${hl.color}; color: #000;">
          ${hl.text.substring(0, 50)}${hl.text.length > 50 ? '...' : ''}
        </span>
      </summary>
      <div class="details-content">
        <textarea 
          spellcheck="false" 
          placeholder="Tambah catatan..." 
          oninput="updateHighlightNote('${hl.id}', this.value); autoResizeTextarea(this);"
          onload="autoResizeTextarea(this)"
        >${allNotes[hl.id] || ''}</textarea>
      </div>
    </details>
  `).join('');

  // Initial resize for loaded content
  setTimeout(() => {
    container.querySelectorAll('textarea').forEach(autoResizeTextarea);
  }, 50);
}

function autoResizeTextarea(el) {
  el.style.height = 'auto';
  el.style.height = (el.scrollHeight) + 'px';
}

function toggleAllHighlightNotes() {
  const container = document.getElementById('highlight-notes-container');
  if (!container) return;
  const details = container.querySelectorAll('details');
  const allOpen = Array.from(details).every(d => d.open);
  details.forEach(d => d.open = !allOpen);
}

function updateHighlightNote(hlId, val) {
  const notesKey = `presenter_hl_notes_${currentRegulasiKey}_slide_${appState.currentSlide}`;
  const allNotes = JSON.parse(localStorage.getItem(notesKey) || '{}');
  allNotes[hlId] = val;
  localStorage.setItem(notesKey, JSON.stringify(allNotes));
}

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.contentEditable === "true") return;
  
  if (appState.isEditing) return;

  if (e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    nextSlide();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    prevSlide();
  } else if (e.key.toLowerCase() === 'r') {
    toggleCheatSheet();
  } else if (e.key.toLowerCase() === 's') {
    toggleGlossary();
  } else if (e.key.toLowerCase() === 'm') {
    const btn = document.getElementById('btn-toggle-notes-mobile');
    if (btn) btn.click();
  }
});

// Mobile Notes Toggle
document.addEventListener('DOMContentLoaded', () => {
  const btnToggleNotesMobile = document.getElementById('btn-toggle-notes-mobile');
  if (btnToggleNotesMobile) {
    btnToggleNotesMobile.addEventListener('click', () => {
      const notesPane = document.querySelector('.notes-pane');
      if (notesPane) {
        notesPane.classList.toggle('is-visible-mobile');
        btnToggleNotesMobile.setAttribute('aria-pressed', notesPane.classList.contains('is-visible-mobile'));
      }
    });
  }
});

