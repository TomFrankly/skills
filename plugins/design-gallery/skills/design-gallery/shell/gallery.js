/*
  Design gallery: the shared shell for every page in this folder.

  Each page is one HTML file that links gallery.css, loads this script, and calls
  Gallery.page({ options, presets, current, apply, perRow, ... }). This script draws the top bar
  (page switcher, theme, the page's globals, motion, per row, Gallery/Customizer tabs), both tabs,
  and runs one animation clock for every preview on the page.

  The gallery contract (the design-gallery skill's SKILL.md, "The shell contract"):
  - The top bar is sticky and is always one line. When it runs out of room, its switchers turn
    into dropdowns one at a time (a select: rounded border, label and value, chevron), then the dropdowns drop their labels.
  - A control with 10 or more options is always a combobox (a dropdown you can type to filter).
  - Customizer switchers that don't fit their panel turn into dropdowns the same way.
  - Per row (1, 2, 3) is always in the bar; the page's `perRow` is the default, the viewer's
    choice is remembered per page. Phones always show one.
  - A global with `steps: true` gives every preview its own step switcher (‹ Cycle … ›), and
    ← → step every preview (or, with focus in one preview's switcher, just that one).

  To add a page: create the HTML file next to this one and add it to PAGES.
*/
(function () {
  // Set these three for each gallery.
  const APP = 'My app';
  const PAGES = [
    { file: 'index.html', title: 'First decision' },
  ];
  const PREFS_KEY = 'gallery:my-app-area';
  /** At this many options a control is a combobox. */
  const COMBO_AT = 10;

  /* ---------- Storage (never required; private windows may throw) ---------- */
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  const hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const CHEV = '<svg class="ddchev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const CHECK = '<svg class="ddcheck" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  /* ---------- Switchers, dropdowns and comboboxes ---------- */

  /** A segmented switcher. */
  function segEl(options, value, onPick, label) {
    const el = document.createElement('span');
    el.className = 'seg';
    el.setAttribute('role', 'radiogroup');
    if (label) el.setAttribute('aria-label', label);
    for (const [v, text] of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.className = v === value ? 'on' : '';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(v === value));
      b.onclick = () => onPick(v);
      el.appendChild(b);
    }
    return el;
  }

  /** A dropdown trigger (a select): "Label  Value ⌄". A combobox when there are many options. */
  function menuEl(options, value, onPick, label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dd';
    b.setAttribute('aria-haspopup', 'listbox');
    b.setAttribute('aria-expanded', 'false');
    const cur = options.find(([v]) => v === value);
    b.innerHTML = `${label ? `<span class="ddlab">${esc(label)}</span>` : ''}<span class="ddval">${esc(cur ? cur[1] : '')}</span>${CHEV}`;
    if (label) b.setAttribute('aria-label', `${label}: ${cur ? cur[1] : ''}`);
    b.onclick = () => openMenu(b, options, value, onPick, options.length >= COMBO_AT);
    return b;
  }

  let openPop = null;
  function closeMenu(focusBack) {
    if (!openPop) return;
    const { pop, anchor, off } = openPop;
    openPop = null;
    pop.remove();
    off();
    anchor.setAttribute('aria-expanded', 'false');
    if (focusBack) anchor.focus();
  }

  function openMenu(anchor, options, value, onPick, combo) {
    if (openPop && openPop.anchor === anchor) return closeMenu(true);
    closeMenu();
    const pop = document.createElement('div');
    pop.className = 'ddpop';
    pop.innerHTML = `${combo ? '<input class="ddsearch" type="text" placeholder="Search…" aria-label="Search options" />' : ''}<div class="ddlist" role="listbox"></div>`;
    document.body.appendChild(pop);
    const list = pop.querySelector('.ddlist');
    const input = pop.querySelector('.ddsearch');
    let shown = options;
    let active = Math.max(0, options.findIndex(([v]) => v === value));
    function draw() {
      list.innerHTML = shown.length
        ? shown.map(([v, text], i) => `<div class="dditem ${i === active ? 'act' : ''}" role="option" aria-selected="${v === value}" data-i="${i}"><span>${esc(text)}</span>${v === value ? CHECK : ''}</div>`).join('')
        : '<div class="ddnone">No matches</div>';
      list.querySelector('.act')?.scrollIntoView({ block: 'nearest' });
    }
    function pick(i) {
      const o = shown[i];
      if (!o) return;
      closeMenu(true);
      onPick(o[0]);
    }
    list.onpointermove = (e) => {
      const it = e.target.closest('.dditem');
      if (it && Number(it.dataset.i) !== active) { active = Number(it.dataset.i); draw(); }
    };
    list.onclick = (e) => { const it = e.target.closest('.dditem'); if (it) pick(Number(it.dataset.i)); };
    if (input) input.oninput = () => {
      const q = input.value.trim().toLowerCase();
      shown = options.filter(([, text]) => String(text).toLowerCase().includes(q));
      active = 0;
      draw();
    };
    draw();

    // Under the trigger, kept on screen.
    const r = anchor.getBoundingClientRect();
    pop.style.minWidth = `${Math.max(r.width, 140)}px`;
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    pop.style.top = `${r.bottom + 4 + h > innerHeight - 8 && r.top - 4 - h > 8 ? r.top - 4 - h : r.bottom + 4}px`;

    const keys = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (shown.length) { active = (active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; draw(); }
      } else if (e.key === 'Enter') { e.preventDefault(); pick(active); }
      else if (e.key === 'Tab') closeMenu();
    };
    const outside = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
    const away = (e) => { if (!pop.contains(e.target)) closeMenu(); };
    document.addEventListener('keydown', keys, true);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', away);
    document.addEventListener('scroll', away, true);
    openPop = { pop, anchor, off: () => {
      document.removeEventListener('keydown', keys, true);
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', away);
      document.removeEventListener('scroll', away, true);
    } };
    anchor.setAttribute('aria-expanded', 'true');
    (input || pop).focus?.();
    if (!input) { pop.tabIndex = -1; pop.focus(); }
  }

  /* ---------- A page ---------- */
  function page(def) {
    const file = decodeURIComponent(location.pathname.split('/').pop() || 'index.html');
    const pageKey = `${PREFS_KEY}:${file}`;
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    const prefs = Object.assign({ theme: dark || !window.matchMedia ? 'dark' : 'light', motion: reduce ? 'off' : 'on' }, load(PREFS_KEY) || {});
    if (reduce) prefs.motion = 'off';
    const own = load(pageKey) || {};

    const state = { theme: prefs.theme, motion: prefs.motion, tab: own.tab === 'customizer' ? 'customizer' : 'gallery' };
    for (const g of def.globals || []) {
      state[g.key] = g.options.some(([v]) => v === own[g.key]) ? own[g.key] : g.default;
    }
    state.perRow = ['1', '2', '3'].includes(own.perRow) ? own.perRow : String(def.perRow || 2);
    const fromHash = location.hash.slice(1);
    if (fromHash === 'gallery' || fromHash === 'customizer') state.tab = fromHash;

    const KEYS = Object.keys(def.options);
    const pick = (s) => Object.fromEntries(KEYS.map((k) => [k, s[k]]));
    const same = (a, b) => KEYS.every((k) => a[k] === b[k]);
    let custom = pick(def.current);

    /* One clock for every preview. A global can freeze it (e.g. State: Paused). */
    const t0 = performance.now();
    let frozen = null;
    const raw = () => (performance.now() - t0) / 1000;
    const now = () => (state.motion === 'off' ? def.stillTime ?? 30 : frozen ?? raw());
    for (const g of def.globals || []) if (g.freeze && state[g.key] === g.freeze) frozen = def.stillTime ?? 30;

    /* Steps: a global with `steps: true` (options 'cycle' plus each step, `period` seconds a step).
       Every preview gets its own step switcher with ‹ ›, and ← → step every preview at once. */
    const stepG = (def.globals || []).find((g) => g.steps);
    const stepList = stepG ? stepG.options.filter(([v]) => v !== 'cycle') : [];
    function shownStep(st) {
      const v = st[stepG.key];
      if (v !== 'cycle') return v;
      return stepList[Math.floor(now() / (stepG.period || 3)) % stepList.length][0];
    }
    function stepBy(st, d) {
      const i = stepList.findIndex(([v]) => v === shownStep(st));
      return stepList[(i + d + stepList.length) % stepList.length][0];
    }
    const steppers = new Set();
    /** A preview's own step switcher: ‹, Cycle and each step, ›. Its state falls back to the bar's. */
    function stepperEl(st) {
      const box = document.createElement('div');
      box.className = 'stepper';
      const entry = { box, st, shown: null };
      function btn(dir) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'stepbtn';
        b.setAttribute('aria-label', dir < 0 ? 'Previous step (←)' : 'Next step (→)');
        b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${dir < 0 ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'}"/></svg>`;
        b.onclick = () => set(stepBy(st, dir));
        return b;
      }
      /** Sets this preview's step; focus stays in its stepper, so ← → keep stepping this one. */
      function set(v) {
        const had = box.contains(document.activeElement);
        const at = had ? [...box.querySelectorAll('button')].indexOf(document.activeElement) : -1;
        st[stepG.key] = v;
        draw();
        if (had) (box.querySelectorAll('button')[at] || box.querySelector('button')).focus();
      }
      function draw() {
        box.innerHTML = '';
        entry.shown = null;
        box.append(btn(-1));
        const pickV = (v) => { set(v); if (!box.contains(document.activeElement)) box.querySelector('button')?.focus(); };
        let sw = stepG.options.length >= COMBO_AT ? menuEl(stepG.options, st[stepG.key], pickV) : segEl(stepG.options, st[stepG.key], pickV, stepG.label);
        box.append(sw, btn(1));
        if (box.isConnected && sw.classList.contains('seg') && box.scrollWidth > box.clientWidth + 1) sw.replaceWith(menuEl(stepG.options, st[stepG.key], pickV));
        mark();
      }
      // While cycling, the step that's playing is marked.
      function mark() {
        const s = st[stepG.key] === 'cycle' ? shownStep(st) : null;
        if (s === entry.shown) return;
        entry.shown = s;
        for (const b of box.querySelectorAll('.seg button')) {
          const i = [...b.parentNode.children].indexOf(b);
          b.classList.toggle('playing', s !== null && stepG.options[i]?.[0] === s);
        }
      }
      entry.draw = draw;
      entry.mark = mark;
      entry.step = (d) => set(stepBy(st, d));
      steppers.add(entry);
      return entry;
    }

    const ctx = { state, now };

    /* Shell */
    document.body.innerHTML = `
      <header class="top">
        <h1 class="appname">${APP}</h1>
        <div class="bar-ctls" id="barCtls"></div>
      </header>
      <section id="galleryTab">
        <div class="intro">${def.intro || ''}</div>
        <main class="grid" id="grid"></main>
      </section>
      <section id="customizerTab" hidden>
        <div class="cust">
          <div class="custmain"><div id="custPreview"></div><div id="custStepper"></div></div>
          <div class="panel">
            <div class="matchline" id="matchline"></div>
            <div id="controls"></div>
            <div class="actions">
              <button class="btn primary" id="copyBtn">Copy settings</button>
              <button class="btn" id="resetBtn">${def.resetLabel || 'Reset to current design'}</button>
            </div>
            <pre class="json" id="json"></pre>
          </div>
        </div>
      </section>`;

    /* Live previews */
    const live = new Set();
    /** Renders one preview. With steps, it gets its own state (falling back to the bar's) and a stepper in `stepHost`. */
    function mount(settings, root, stepHost) {
      for (const e of live) if (e.root === root) live.delete(e);
      root.innerHTML = '';
      const st = stepG ? Object.create(state) : state;
      if (stepHost) {
        for (const s of steppers) if (s.box.parentNode === stepHost || !s.box.isConnected) steppers.delete(s);
        stepHost.innerHTML = '';
        const sp = stepperEl(st);
        stepHost.appendChild(sp.box);
        sp.draw();
      }
      const entry = def.apply(pick(settings), root, { state: st, now }) || {};
      entry.root = root;
      live.add(entry);
      if (entry.tick) entry.tick(now());
    }
    function loop() {
      const t = now();
      for (const e of live) if (e.tick && e.root.isConnected) e.tick(t);
      for (const s of steppers) s.mark();
      requestAnimationFrame(loop);
    }

    const chipLabel = { rec: 'Recommended', alt: 'Alt', cur: 'Current' };
    function renderGallery() {
      const grid = document.getElementById('grid');
      grid.style.setProperty('--per-row', state.perRow);
      grid.innerHTML = '';
      for (const p of def.presets) {
        const card = document.createElement('div');
        card.className = 'gcard';
        const chips = (p.chips || []).map((c) => `<span class="chip ${c in chipLabel ? c : ''}">${chipLabel[c] || c}</span>`).join('');
        card.innerHTML = `
          <div class="ghead"><span class="gnum">${p.id}</span><span class="gname">${p.name}</span></div>
          ${chips ? `<div class="chips">${chips}</div>` : ''}
          <p class="gnote">${p.note}</p>
          <div class="preview"></div>
          ${stepG ? '<div class="stephost"></div>' : ''}
          <div><button class="btn">Open in Customizer</button></div>`;
        grid.appendChild(card);
        mount(p, card.querySelector('.preview'), card.querySelector('.stephost'));
        card.querySelector('button').onclick = () => { custom = pick(p); setTab('customizer'); };
      }
    }

    /* Customizer: each option a switcher, or a dropdown when its switcher doesn't fit the panel. */
    function renderControls() {
      const box = document.getElementById('controls');
      box.innerHTML = '';
      for (const key of KEYS) {
        const o = def.options[key];
        const options = Object.entries(o.values);
        const row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = `<label>${o.label}</label>${o.note ? `<p class="rownote">${o.note}</p>` : ''}`;
        const set = (v) => { custom[key] = v; renderCustomizer(); };
        let el = options.length >= COMBO_AT ? menuEl(options, custom[key], set) : segEl(options, custom[key], set, o.label);
        row.appendChild(el);
        box.appendChild(row);
        if (el.classList.contains('seg') && el.scrollWidth > row.clientWidth + 1) {
          const m = menuEl(options, custom[key], set);
          el.replaceWith(m);
        }
      }
    }
    function renderCustomizer() {
      renderControls();
      mount(custom, document.getElementById('custPreview'), stepG ? document.getElementById('custStepper') : null);
      const match = def.presets.find((p) => same(p, custom));
      document.getElementById('matchline').innerHTML = match ? `Preset <b>${match.id}</b> · ${match.name}` : 'Custom';
      document.getElementById('json').textContent = JSON.stringify(custom);
    }

    document.getElementById('copyBtn').onclick = async (ev) => {
      try { await navigator.clipboard.writeText(JSON.stringify(custom)); ev.target.textContent = 'Copied'; }
      catch { ev.target.textContent = 'Select the JSON below'; }
      setTimeout(() => (ev.target.textContent = 'Copy settings'), 1500);
    };
    document.getElementById('resetBtn').onclick = () => { custom = pick(def.current); renderCustomizer(); };

    /* ---------- The top bar: one line, always ---------- */
    function barControls() {
      const c = [];
      // link-ok: v is a file name from this gallery's own PAGES list, never user input.
      if (PAGES.length > 1) c.push({ key: 'page', label: 'Page', quiet: true, options: PAGES.map((p) => [p.file, p.title]), value: file, set: (v) => { if (v !== file) location.href = v + '#' + state.tab; } });
      c.push({ key: 'theme', label: 'Theme', options: [['light', 'Light'], ['dark', 'Dark']] });
      for (const g of def.globals || []) c.push({ key: g.key, label: g.label, options: g.options, global: g });
      c.push({ key: 'motion', label: 'Motion', options: [['on', 'On'], ['off', 'Reduced']] });
      // Phones always show one per row (gallery.css), so the control would do nothing there.
      if (state.tab === 'gallery' && innerWidth > 720) c.push({ key: 'perRow', label: 'Per row', options: [['1', '1'], ['2', '2'], ['3', '3']] });
      c.push({ key: 'tab', label: 'View', quiet: true, end: true, options: [['gallery', 'Gallery'], ['customizer', 'Customizer']] });
      return c;
    }
    /** The order switchers turn into dropdowns as the bar narrows: the most options first, the view tabs last. */
    function collapseOrder(cs) {
      const rank = (c) => (c.key === 'tab' ? 1e4 : c.key === 'page' ? 1e3 : 0) - c.options.reduce((n, [, t]) => n + String(t).length, 0);
      return [...cs].sort((a, b) => rank(a) - rank(b)).map((c) => c.key);
    }
    function setGlobal(c, v) {
      if (c.set) return c.set(v);
      if (c.global?.freeze) frozen = v === c.global.freeze ? now() : null;
      state[c.key] = v;
      renderAll();
    }
    function renderBar(menus, tight, tucked = new Set()) {
      const host = document.getElementById('barCtls');
      host.innerHTML = '';
      host.classList.toggle('tight', tight);
      const all = barControls();
      for (const c of all) {
        if (tucked.has(c.key)) continue;
        const wrap = document.createElement('div');
        const asMenu = menus.has(c.key) || c.options.length >= COMBO_AT;
        wrap.className = `ctl${c.end ? ' end' : ''}${asMenu ? ' as-menu' : ''}`;
        if (!asMenu && !c.quiet) wrap.innerHTML = `<span class="lab">${c.label}</span>`;
        const value = c.value ?? state[c.key];
        const pickV = (v) => setGlobal(c, v);
        // A dropdown carries its label inside ("Stage  Unpinned ⌄") until the bar is tight.
        wrap.appendChild(asMenu ? menuEl(c.options, value, pickV, c.quiet || tight ? '' : c.label) : segEl(c.options, value, pickV, c.label));
        if (asMenu) wrap.querySelector('.dd').setAttribute('aria-label', `${c.label}: ${c.options.find(([v]) => v === value)?.[1] ?? ''}`);
        if (c.end && tucked.size) host.appendChild(gearEl(all.filter((x) => tucked.has(x.key))));
        host.appendChild(wrap);
      }
    }
    /** Last resort on a narrow screen: the controls that didn't fit, in one settings menu. */
    function gearEl(cs) {
      const wrap = document.createElement('div');
      wrap.className = 'ctl end';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dd icon';
      b.setAttribute('aria-label', 'More settings: ' + cs.map((c) => c.label).join(', '));
      b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('aria-expanded', 'false');
      b.innerHTML = '<svg class="ddchev" viewBox="0 0 24 24" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>' + CHEV;
      b.onclick = () => openPanel(b, cs);
      wrap.appendChild(b);
      return wrap;
    }
    function openPanel(anchor, cs) {
      if (openPop && openPop.anchor === anchor) return closeMenu(true);
      closeMenu();
      const pop = document.createElement('div');
      pop.className = 'ddpop panel-pop';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'More settings');
      for (const c of cs) {
        const row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = `<label>${c.label}</label>`;
        const value = c.value ?? state[c.key];
        const pickV = (v) => { closeMenu(); setGlobal(c, v); };
        row.appendChild(c.options.length >= COMBO_AT || c.options.length > 4 ? menuEl(c.options, value, pickV) : segEl(c.options, value, pickV, c.label));
        pop.appendChild(row);
      }
      document.body.appendChild(pop);
      const r = anchor.getBoundingClientRect();
      pop.style.left = `${Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8))}px`;
      pop.style.top = `${r.bottom + 4}px`;
      const keys = (e) => { if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); } };
      const outside = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target) && !e.target.closest?.('.ddpop')) closeMenu(); };
      document.addEventListener('keydown', keys, true);
      document.addEventListener('pointerdown', outside, true);
      openPop = { pop, anchor, off: () => { document.removeEventListener('keydown', keys, true); document.removeEventListener('pointerdown', outside, true); } };
      anchor.setAttribute('aria-expanded', 'true');
      pop.querySelector('button')?.focus();
    }
    function fitBar() {
      const bar = document.querySelector('header.top');
      const over = () => {
        const last = document.getElementById('barCtls').lastElementChild;
        const room = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
        return bar.scrollWidth > bar.clientWidth + 1 || (last && last.getBoundingClientRect().right > room + 0.5);
      };
      const menus = new Set();
      renderBar(menus, false);
      for (const key of collapseOrder(barControls())) {
        if (!over()) return;
        menus.add(key);
        renderBar(menus, false);
      }
      if (!over()) return;
      renderBar(menus, true);
      // Still too wide: tuck controls into one settings menu, the least used first.
      const tucked = new Set();
      const keys = barControls().map((c) => c.key);
      const order = ['theme', 'motion', 'perRow', ...keys.filter((k) => !['theme', 'motion', 'perRow', 'page', 'tab'].includes(k)).reverse(), 'page'];
      for (const key of order) {
        if (!over()) return;
        if (!keys.includes(key)) continue;
        tucked.add(key);
        renderBar(menus, true, tucked);
      }
    }

    function setTab(tab) { state.tab = tab; renderAll(); }

    function renderAll() {
      closeMenu();
      document.documentElement.dataset.theme = state.theme;
      fitBar();
      history.replaceState(null, '', `#${state.tab}`);
      document.getElementById('galleryTab').hidden = state.tab !== 'gallery';
      document.getElementById('customizerTab').hidden = state.tab !== 'customizer';
      live.clear();
      steppers.clear();
      if (state.tab === 'gallery') renderGallery(); else renderCustomizer();
      save(PREFS_KEY, { theme: state.theme, motion: state.motion });
      const mine = { tab: state.tab, perRow: state.perRow };
      for (const g of def.globals || []) mine[g.key] = state[g.key];
      save(pageKey, mine);
    }

    // ← → step: the preview whose stepper has focus, else every preview (the bar's step).
    if (stepG) document.addEventListener('keydown', (e) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.metaKey || e.ctrlKey || e.altKey || openPop) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      const d = e.key === 'ArrowLeft' ? -1 : 1;
      const own = [...steppers].find((s) => s.box.contains(document.activeElement));
      if (own) return own.step(d);
      state[stepG.key] = stepBy(state, d);
      renderAll();
    });

    let lastW = innerWidth;
    window.addEventListener('resize', () => {
      if (innerWidth === lastW) return;
      lastW = innerWidth;
      fitBar();
      if (state.tab === 'customizer') renderControls();
    });
    // Fonts arrive after the first layout and change every width; the design site's menu button
    // (site.js) joins the bar after it.
    document.fonts?.ready.then(() => { fitBar(); if (state.tab === 'customizer') renderControls(); });
    new MutationObserver(() => fitBar()).observe(document.querySelector('header.top'), { childList: true });

    renderAll();
    requestAnimationFrame(loop);
  }

  window.Gallery = { page, hash, PAGES };
})();
