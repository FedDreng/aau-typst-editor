/*
 * The menus in the dialog for a task, milestone or event (item-dialog.js): the
 * column, priority, kind, repeating, people, tags, attachments, and what it waits for.
 */

// asks for an address and a name for it → the attachment, or nothing
async function wsAskLink() {
  const u = await askText('Add a link', { placeholder: 'https://…', ok: 'Add' });
  if (!u) return;
  let url = u.trim();
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    toast('That does not look like a link');
    return;
  }
  const name = await askText('Name for the link', { value: host.replace(/^www\./, ''), ok: 'Save' });
  return { t: 'link', u: url, l: (name || host).slice(0, 80) };
}

/* What the buttons that open a menu do, by their data-a. They get the button, and most of them the
   item too. From the dialog: `id` and `editing` (is it an item that exists?), cur() → the item as it
   is now, set(fields) and rrSet(fields of how it repeats), which change it, draw(), and for a
   meeting findDay() and noDay(): it is about one day, or no longer. */
function wsItemMenus({ id, editing, cur, set, rrSet, draw, findDay, noDay }) {
  return {
    // the column of a task
    async col(btn, it) {
      const v = await wsMenu(
        btn,
        WSD.cfg().cols.map((x) => ({ v: x.id, t: x.n, dot: x.h, on: x.id === it.col })),
        { w: 200 },
      );
      if (v && v !== it.col) {
        if (editing) WSD.moveTask(id, v, 1e9);
        else set({ col: v });
        draw();
      }
    },
    // its priority
    async pri(btn, it) {
      const v = await wsMenu(
        btn,
        WS_PRI.map(([n, l]) => ({ v: n, t: l, on: (it.pri | 0) === +n, ic: 'flag' })),
        { w: 190 },
      );
      if (v !== undefined) set({ pri: +v || null });
    },
    // the kind of event
    async ek(btn, it) {
      const v = await wsMenu(
        btn,
        WS_EVK.map((x) => ({ v: x[0], t: x[1], dot: x[2], on: (it.ek || 'other') === x[0] })),
        { w: 190 },
      );
      if (v) {
        set({ ek: v }, true);
        findDay();
      }
    },
    // how often it repeats
    async rep(btn, it) {
      const v = await wsMenu(
        btn,
        WS_REP.map((x) => ({ v: x[0] || '-', t: x[1], on: ((it.rr && it.rr.f) || '') === x[0] })),
        { w: 210 },
      );
      if (v !== undefined) {
        const f = v === '-' ? '' : v;
        if (editing) WSD.setItem(id, WSMT.repeat(it, !!f));
        if (!f) {
          noDay();
          set({ rr: null });
        } else {
          const p = { f };
          if ((f === 'w' || f === '2w') && !(it.rr && it.rr.d))
            p.d = [WD.dow(WD.day(it.start || WD.today()))];
          rrSet(p);
          findDay();
        }
      }
    },
    // who does it, or is there
    who(btn) {
      wsMenu(
        btn,
        () =>
          wsPeopleList().map((p) => ({
            v: p.email,
            t: p.name,
            sub: p.email === (me && me.email) ? 'You' : '',
            on: (cur().who || []).includes(p.email),
            ic: 'user',
          })),
        {
          multi: true,
          w: 240,
          search: wsPeopleList().length > 7,
          onPick: (v) => {
            const w = cur().who || [];
            set({ who: w.includes(v) ? w.filter((x) => x !== v) : [...w, v] });
          },
        },
      );
    },
    tags(btn) {
      wsMenu(
        btn,
        () => [
          ...WSD.cfg().tags.map((t) => ({
            v: t.id,
            t: t.n,
            dot: t.h,
            on: (cur().tags || []).includes(t.id),
          })),
          { sep: 1 },
          { v: '__new', t: 'New tag…', ic: 'plus' },
          ...(WSD.cfg().tags.length ? [{ v: '__manage', t: 'Manage tags…', ic: 'tag' }] : []),
        ],
        {
          multi: true,
          w: 220,
          onPick: async (v) => {
            if (v === '__new') {
              wsFloatClose();
              const t = await wsNewTag();
              if (t) set({ tags: [...(cur().tags || []), t.id] });
            } else if (v === '__manage') {
              wsFloatClose();
              await wsTagsDialog();
              draw();
            } else {
              const w = cur().tags || [];
              set({ tags: w.includes(v) ? w.filter((x) => x !== v) : [...w, v] });
            }
          },
        },
      );
    },
    // attachments: projects, and links to other sites
    att(btn) {
      const has = () => cur().att || [];
      async function pick(v) {
        if (v === '__link') {
          wsFloatClose();
          const link = await wsAskLink();
          if (link) set({ att: [...has(), link] });
          return;
        }
        const code = v.slice(2),
          p = (wsProjects() || []).find((x) => x.code === code),
          same = (x) => x.t === 'proj' && codeIs(p || { code }, x.c),
          added = { t: 'proj', c: code, n: ((p && p.title) || 'Project').slice(0, 80) };
        set({ att: has().some(same) ? has().filter((x) => !same(x)) : [...has(), added] });
      }
      const none = () => (wsProjects() === null ? 'Loading projects…' : 'No projects here yet');
      const list = () => {
        const projects = (wsProjects() || []).map((p) => ({
          v: 'p:' + p.code,
          t: p.title || 'Untitled',
          ic: 'docs',
          on: has().some((x) => x.t === 'proj' && codeIs(p, x.c)),
        }));
        return [
          { hdr: 1, t: 'Projects' },
          ...(projects.length ? projects : [{ hdr: 1, t: none() }]),
          { sep: 1 },
          { v: '__link', t: 'Add a link…', ic: 'link' },
        ];
      };
      wsDashLoad();
      const search = (wsProjects() || []).length > 8;
      wsMenu(btn, list, { multi: true, w: 260, search, onPick: pick });
    },
    // what has to be done first
    async dep(btn, it) {
      const others = WSD.items().filter(
        (x) =>
          (x.k === 'task' || x.k === 'ms') &&
          x.id !== id &&
          !(it.deps || []).includes(x.id) &&
          !(editing && (x.deps || []).includes(id)),
      );
      const v = await wsMenu(
        btn,
        others.map((x) => ({
          v: x.id,
          t: x.title || '(untitled)',
          sub: wsKindName(x.k) + (x.due ? ' · ' + wsRel(x.due) : ''),
          ic: x.k === 'ms' ? 'ms' : 'task',
        })),
        { w: 280, search: true },
      );
      if (v) set({ deps: [...(cur().deps || []), v] });
    },
  };
}
