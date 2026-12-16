/* Mango SMP - BlueMap area picker
 *
 * Click a block on the map, then use the panel at the bottom of the screen:
 *   Set position 1  ->  click another block  ->  Set position 2  ->  Plan a building
 * The planner opens with X, Y, Z and the reserved side already filled in.
 *
 * Install: copy this file next to bluemap-overlay.js in BlueMap's web folder and add it to
 * config/webapp.conf:   scripts: [ "bluemap-overlay.js", "bluemap-picker.js" ]
 * Then regenerate/redeploy the map as before.
 */
(() => {
  'use strict';

  // Only needed when the map is opened on its own (the "Open full screen" link) instead of inside
  // the planner. Put the address of your planner site here, e.g. 'https://your-planner.netlify.app/'
  const PLANNER_URL = '';

  const picks = { click: null, p1: null, p2: null };
  const insideFrame = window.parent !== window;
  let panel, preview;

  // ---------------------------------------------------------------- area maths
  // Reserved reservations are squares centred on X/Z, so the picked rectangle is covered by the
  // smallest square that contains it. Y is the higher of the two clicked blocks.
  function area() {
    if (!picks.p1 || !picks.p2) return null;
    const minX = Math.min(picks.p1.x, picks.p2.x), maxX = Math.max(picks.p1.x, picks.p2.x);
    const minZ = Math.min(picks.p1.z, picks.p2.z), maxZ = Math.max(picks.p1.z, picks.p2.z);
    const width = maxX - minX + 1, depth = maxZ - minZ + 1;
    return {
      x: (minX + maxX) / 2, z: (minZ + maxZ) / 2,
      y: Math.max(picks.p1.y, picks.p2.y),
      size: Math.max(width, depth), width, depth,
    };
  }

  // ---------------------------------------------------------------- planner hand-off
  function targetOrigin() {
    try { if (location.ancestorOrigins && location.ancestorOrigins.length) return location.ancestorOrigins[0]; } catch (e) { /* ignore */ }
    try { if (document.referrer) return new URL(document.referrer).origin; } catch (e) { /* ignore */ }
    return '*';
  }
  function planBuilding() {
    const a = area(); if (!a) return;
    if (insideFrame) {
      window.parent.postMessage({ source: 'mango-bluemap-picker', type: 'plan-area', x: a.x, y: a.y, z: a.z, size: a.size }, targetOrigin());
    } else if (PLANNER_URL) {
      window.open(PLANNER_URL.replace(/#.*$/, '') + '#plan=' + [a.x, a.y, a.z, a.size].join(','), '_blank');
    } else {
      setNote('Set PLANNER_URL at the top of bluemap-picker.js to open the planner from here.');
    }
  }

  // ---------------------------------------------------------------- map preview (best effort)
  function drawPreview(a) {
    try {
      if (!window.BlueMap || !window.bluemap || !bluemap.popupMarkerSet) return;
      if (!preview) {
        preview = new BlueMap.LineMarker('mango-picker-area');
        preview.line.depthTest = false;
        preview.line.linewidth = 3;
        bluemap.popupMarkerSet.add(preview);
      }
      preview.visible = !!a;
      if (!a) return;
      // World coordinates: a block spans [x, x+1), so the picked area is centred half a block further on.
      const cx = a.x + 0.5, cz = a.z + 0.5, h = a.size / 2;
      preview.position = { x: cx, y: a.y + 1, z: cz };
      preview.setLine([-h, 0, -h, h, 0, -h, h, 0, h, -h, 0, h, -h, 0, -h]);
    } catch (error) { console.warn('[mango-picker] could not draw the preview', error); }
  }

  // ---------------------------------------------------------------- panel
  const css = `
  .mp-panel{position:fixed;z-index:2147483000;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);
    width:min(calc(100vw - 24px),400px);padding:14px;background:#000;color:#fff;border:1px solid #666;border-radius:2px;
    font:14px/1.4 'IBM Plex Sans',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;box-sizing:border-box}
  .mp-panel[hidden]{display:none}
  .mp-panel *{box-sizing:border-box}
  .mp-head{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}
  .mp-title{font-weight:600}
  .mp-mono{font:500 13px/1.5 'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace}
  .mp-x{border:0;background:transparent;color:#999;font-size:22px;line-height:1;padding:0 4px;cursor:pointer}
  .mp-x:hover{color:#fff}
  .mp-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
  .mp-btn{flex:1;min-width:120px;padding:10px 12px;background:transparent;color:#fff;border:1px solid #888;border-radius:2px;font:inherit;font-weight:500;cursor:pointer}
  .mp-btn:hover{border-color:#fff}
  .mp-btn.mp-primary{background:#fff;color:#000;border-color:#fff;font-weight:600}
  .mp-btn.mp-primary:hover{background:#ddd}
  .mp-btn.mp-set{background:#222;border-color:#fff}
  .mp-k{color:#999;display:inline-block;min-width:104px}
  .mp-note{margin-top:10px;color:#bbb;font-size:13px}`;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  const fmt = p => `${p.x}, ${p.y}, ${p.z}`;

  function buildPanel() {
    const style = el('style'); style.textContent = css; document.head.append(style);
    panel = el('div', 'mp-panel'); panel.hidden = true;
    // Keep taps on the panel from reaching the map underneath.
    ['pointerdown', 'mousedown', 'touchstart', 'click', 'dblclick'].forEach(type => panel.addEventListener(type, event => event.stopPropagation()));
    document.body.append(panel);
  }

  let note = '';
  function setNote(text) { note = text; render(); }

  function render() {
    if (!panel) return;
    const a = area();
    const hasAnything = picks.click || picks.p1 || picks.p2;
    panel.hidden = !hasAnything;
    if (!hasAnything) return;
    panel.replaceChildren();

    const head = el('div', 'mp-head');
    head.append(el('span', 'mp-title', a ? 'Area selected' : 'Plan an area'));
    const close = el('button', 'mp-x', '\u00d7'); close.type = 'button'; close.title = 'Close'; close.setAttribute('aria-label', 'Close');
    close.onclick = clearAll; head.append(close); panel.append(head);

    if (picks.click) {
      const line = el('div', 'mp-mono'); line.append(el('span', 'mp-k', 'Block')); line.append(document.createTextNode(fmt(picks.click)));
      panel.append(line);
      const row = el('div', 'mp-row');
      const set1 = el('button', 'mp-btn' + (picks.p1 ? ' mp-set' : ''), 'Set position 1'); set1.type = 'button';
      const set2 = el('button', 'mp-btn' + (picks.p2 ? ' mp-set' : ''), 'Set position 2'); set2.type = 'button';
      set1.onclick = () => { picks.p1 = { ...picks.click }; picks.click = null; note = ''; update(); };
      set2.onclick = () => { picks.p2 = { ...picks.click }; picks.click = null; note = ''; update(); };
      row.append(set1, set2); panel.append(row);
    }

    const summary = el('div', 'mp-mono'); summary.style.marginTop = '10px';
    const l1 = el('div'); l1.append(el('span', 'mp-k', 'Position 1')); l1.append(document.createTextNode(picks.p1 ? fmt(picks.p1) : '\u2013'));
    const l2 = el('div'); l2.append(el('span', 'mp-k', 'Position 2')); l2.append(document.createTextNode(picks.p2 ? fmt(picks.p2) : '\u2013'));
    summary.append(l1, l2);
    if (a) {
      const l3 = el('div'); l3.append(el('span', 'mp-k', 'Selection')); l3.append(document.createTextNode(`${a.width} \u00d7 ${a.depth}, top Y ${a.y}`));
      const l4 = el('div'); l4.append(el('span', 'mp-k', 'Reserves')); l4.append(document.createTextNode(`${a.size} \u00d7 ${a.size} around ${a.x}, ${a.z}`));
      summary.append(l3, l4);
    }
    panel.append(summary);

    if (!a) {
      const missing = !picks.p1 && !picks.p2 ? 'Click a block, then set it as position 1.' : !picks.p1 ? 'Click a block for position 1.' : 'Click another block for position 2.';
      panel.append(el('div', 'mp-note', missing));
    } else {
      const row = el('div', 'mp-row');
      const plan = el('button', 'mp-btn mp-primary', 'Plan a building'); plan.type = 'button'; plan.onclick = planBuilding;
      const clear = el('button', 'mp-btn', 'Clear'); clear.type = 'button'; clear.onclick = clearAll;
      row.append(plan, clear); panel.append(row);
    }
    if (note) panel.append(el('div', 'mp-note', note));
  }

  function update() { drawPreview(area()); render(); }
  function clearAll() { picks.click = picks.p1 = picks.p2 = null; note = ''; drawPreview(null); render(); }

  // ---------------------------------------------------------------- hook into BlueMap
  function onBlockClick(position) {
    if (!position) return;
    picks.click = { x: Math.floor(position.x), y: Math.floor(position.y), z: Math.floor(position.z) };
    note = ''; render();
  }

  function start() {
    buildPanel();
    // BlueMap shows its own block popup through popupMarker.open(); we listen to that call.
    const marker = bluemap.popupMarker, original = marker.open;
    marker.open = function (...args) {
      try { onBlockClick(marker.position); } catch (error) { console.warn('[mango-picker]', error); }
      return original.apply(this, args);
    };
  }

  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    if (window.bluemap && bluemap.popupMarker && typeof bluemap.popupMarker.open === 'function' && document.body) {
      clearInterval(timer); start();
    } else if (tries > 120) {
      clearInterval(timer);
      console.warn('[mango-picker] BlueMap did not expose bluemap.popupMarker, so the area picker is inactive.');
    }
  }, 250);
})();
