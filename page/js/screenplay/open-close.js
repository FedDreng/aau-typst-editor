/*
 * Opening and closing the writing view when a .final file is chosen, and turning
 * Fountain files into .final files.
 */

function spOnFile(name) {
  if (!name || !/\.final$/i.test(name) || !files || !files.has(name)) {
    spClose();
    return;
  }
  if (spOn && spName === name && spYT === files.get(name)) {
    return;
  }
  spOpen(name);
}
/* a script wants a wide page: give the editor most of the room unless the person has chosen their
   own split */
function spPanes(on) {
  try {
    if (innerWidth < 900 || store.get('aau:editw')) return;
    if (on) {
      const ed = $('ed'),
        avail =
          ed.clientWidth - ($('side').classList.contains('shut') ? 50 : $('side').offsetWidth);
      setEditW(Math.round(avail * 0.62));
    } else $('epane').style.flex = '';
  } catch {}
}
function spOpen(name) {
  spClose();
  spBuild();
  spPanes(true);
  spName = name;
  spYT = files.get(name);
  spDom = spEl('spdoc');
  if (spYT.length === 0 && spCan()) {
    spYT.doc.transact(
      () =>
        spYT.insert(
          0,
          FL.stringify(
            FL.newDoc({ title: (proj && proj.title) || '', blocks: [{ t: 'scene', x: '' }] }),
          ),
        ),
      SP_ORI,
    );
  }
  spDom.contentEditable = spCan() ? 'true' : 'false';
  spReload();
  if (spDoc && spFixFolders()) spReload();
  spUM = new Y.UndoManager(spYT, { trackedOrigins: new Set([SP_ORI]), captureTimeout: 700 });
  spYT.observe(spObs);
  if (provider) provider.awareness.on('change', spPresence);
  spLoadPrefs();
  spSideSig = '';
  spOn = true;
  spCur = 0;
  spView = 'write';
  spRaw = false;
  const pane = $('epane');
  pane.classList.add('sp');
  pane.classList.remove('spraw');
  const bk = spEl('spback');
  if (bk) bk.hidden = true;
  spEl('spv').hidden = false;
  if (spDoc) {
    spRenderAll();
    spEl('spscroll').hidden = false;
    spEl('sppanel').hidden = true;
  } else spShowError();
  spFit();
  spBinderPaint();
  if (spDoc) {
    spStatusPaint();
    spUpdateBar();
    spEnsureLib();
  }
  setTimeout(spFit, 60);
  if (spDoc && spCan() && spDoc.blocks.length === 1 && !spDoc.blocks[0].x) {
    spCaretTo(0, 0);
  }
}
function spClose() {
  if (!spOn) return;
  try {
    spYT && spYT.unobserve(spObs);
  } catch {}
  try {
    provider && provider.awareness.off('change', spPresence);
    provider && provider.awareness.setLocalStateField('sp', null);
  } catch {}
  try {
    spUM && spUM.destroy();
  } catch {}
  spUM = null;
  spYT = null;
  spOn = false;
  spName = null;
  spDoc = null;
  spSugHide();
  clearTimeout(spTimer);
  clearTimeout(spPanelT);
  const pane = $('epane');
  if (pane) {
    pane.classList.remove('sp');
    pane.classList.remove('spraw');
    spPanes(false);
  }
  const v = spEl('spv');
  if (v) v.hidden = true;
  const bk = spEl('spback');
  if (bk) bk.hidden = true;
  if (spDom) spDom.replaceChildren();
}
const SP = {
  onFile: spOnFile,
  close: spClose,
  open: spOpen,
  get on() {
    return spOn;
  },
};
/* the dashboard and the upload button turn .fountain files into .final files, and .final files into
   projects */
const spFinalName = (n) => String(n).replace(/\.(fountain|spmd)$/i, '') + '.final';
async function spConvertFiles(fl) {
  const out = [];
  for (const f of fl) {
    if (/\.fountain$/i.test(f.name)) {
      try {
        const d = FL.fromFountain(await f.text());
        if (!d.title) d.title = f.name.replace(/\.fountain$/i, '');
        out.push(new File([FL.stringify(d)], spFinalName(f.name), { type: 'application/json' }));
      } catch (x) {
        toast('Could not read ' + f.name + ': ' + x.message);
      }
    } else out.push(f);
  }
  return out;
}
/* a dropped .final or .fountain becomes a ready-to-write screenplay project (a main.typ, the layout
   and the script) */
async function spProjectFiles(f) {
  const txt = await f.text();
  let doc;
  if (/\.fountain$/i.test(f.name)) {
    doc = FL.fromFountain(txt);
    if (!doc.title) doc.title = f.name.replace(/\.fountain$/i, '');
  } else {
    const r = FL.parse(txt);
    if (!r.ok) throw new Error(f.name + ': ' + r.error);
    doc = r.doc;
  }
  const title = doc.title || f.name.replace(/\.[^.]+$/, '');
  return {
    title,
    files: [
      { path: 'script.final', file: new Blob([FL.stringify(doc)]) },
      { path: 'main.typ', file: new Blob([SP_MAIN]) },
      { path: 'screenplay.typ', file: new Blob([SP_LIB]) },
    ],
  };
}
