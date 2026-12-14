/*
 * Mango SMP footprint layer for BlueMap 5.31.
 * Put this file and app-config.js next to BlueMap's index.html and add
 * "bluemap-overlay.js" to `scripts` in config/webapp.conf.
 *
 * It uses the same free Firebase project and Firestore rules as the planner.
 */
// Wrapped so it works as a normal script (how BlueMap loads `scripts`).
(() => {
const SET_ID = 'mango-building-plans';
const COLORS = {
  planned: { r: 105, g: 185, b: 220 },
  'in-progress': { r: 217, g: 169, b: 52 },
  completed: { r: 133, g: 185, b: 80 }
};
const label = { planned: 'Planned', 'in-progress': 'In Progress', completed: 'Completed' };

function waitForBlueMap() {
  return new Promise(resolve => {
    const interval = setInterval(() => {
      if (window.bluemap?.mapViewer?.markers && window.BlueMap?.MarkerSet) { clearInterval(interval); resolve(); }
    }, 250);
  });
}
function shapeFor(building) {
  const side = Math.max(1, Number(building.size) || 15); const half = side / 2; const x = Number(building.x); const z = Number(building.z);
  return [{ x: x - half, z: z - half }, { x: x + half, z: z - half }, { x: x + half, z: z + half }, { x: x - half, z: z + half }];
}
function markerData(building) {
  const color = COLORS[building.status] || COLORS.planned; const y = building.y != null && Number.isFinite(Number(building.y)) ? Number(building.y) : 64;
  return {
    type: 'shape', label: `${building.name} · ${label[building.status] || 'Planned'}`,
    detail: `<div style="font:14px system-ui;line-height:1.55"><b>${escape(building.name)}</b><br>Creator: ${escape(building.creatorIgn)}<br>Coordinates: X ${escape(building.x)}, Y ${escape(building.y ?? '—')}, Z ${escape(building.z)}<br>Reserved footprint: ${escape(building.size || 15)} × ${escape(building.size || 15)}<br>Status: ${label[building.status] || 'Planned'}</div>`,
    position: { x: Number(building.x), y, z: Number(building.z) }, shape: shapeFor(building), shapeY: y,
    lineColor: { ...color, a: 1 }, fillColor: { ...color, a: 0.18 }, lineWidth: 3, depthTest: false
  };
}
function escape(value = '') { const node = document.createElement('span'); node.textContent = String(value); return node.innerHTML; }

async function start() {
  const { firebaseConfig, COLLECTION } = await import('./app-config.js');
  if (!Object.values(firebaseConfig).every(Boolean)) { console.warn('[Mango Planner] Add the Firebase config before enabling the BlueMap layer.'); return; }
  await waitForBlueMap();
  const [{ initializeApp }, { getAuth, signInAnonymously }, { getFirestore, collection, onSnapshot }] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js')
  ]);
  const app = initializeApp(firebaseConfig, 'mango-bluemap');
  await signInAnonymously(getAuth(app));
  const db = getFirestore(app);
  const root = window.bluemap.mapViewer.markers;
  // BlueMap reloads markers.json every 10 s (and on map switch) and removes every
  // marker set that is not in that file. Tell it to keep this one.
  const update = root.updateMarkerSetsFromData.bind(root);
  root.updateMarkerSetsFromData = (data, ignore = []) => update(data, [...ignore, SET_ID]);
  const set = new window.BlueMap.MarkerSet(SET_ID, { label: 'Mango building plans', toggleable: true, sorting: 10 });
  root.add(set);
  onSnapshot(collection(db, COLLECTION), snapshot => {
    const markers = {};
    snapshot.forEach(document => { const building = document.data(); if (building.x == null || building.z == null) return; markers[`mango-${document.id}`] = markerData(building); });
    // BlueMap's own update routine reconciles the full marker set, including removals.
    set.updateFromData({ id: SET_ID, label: 'Mango building plans', toggleable: true, sorting: 10, markerSets: {}, markers });
  }, error => console.error('[Mango Planner] marker sync failed', error));
}
start().catch(error => console.error('[Mango Planner] footprint layer failed', error));
})();
