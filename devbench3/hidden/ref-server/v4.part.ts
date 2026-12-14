// ======================= v4: платформа, аудит, правила, поиск, банк, доли, вебхуки, аккаунт =======================
// ---- время и контекст ----
let clockOffset = 0;
function now() { return Date.now() + clockOffset; }
const CTX: { actor: string; source: string } = { actor: 'system', source: 'rest' };
function withCtx<T>(actor: string, source: string, f: () => T): T { const a = CTX.actor, s = CTX.source; CTX.actor = actor; CTX.source = source; try { return f(); } finally { CTX.actor = a; CTX.source = s; } }
const TAG_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;
function validTz(tz: unknown): tz is string { if (!isStr(tz) || !tz) return false; try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } }
function todayOf(h: HH) { const f = new Intl.DateTimeFormat('en-CA', { timeZone: h.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }); return f.format(new Date(now())); }
function newHH(n: string, base: string, owner: string, tz: string): HH {
  const h: HH = { id: randomUUID(), name: n, baseCurrency: base, members: [{ userId: owner, role: 'owner' }], seq: 0, ents: new Map(), usedIds: new Set(), log: new Map(), rates: new Map(), generated: new Set(), syncRes: new Map(), order: 0,
    hist: [], lastOrder: new Map(), audit: [], timezone: tz, autoRecurring: false, lastAuto: null, undone: new Set(), bankLinks: new Map(), bankBusy: false, hooks: [], thresholds: new Set(), lastPlan: 'free' };
  hhs.set(h.id, h); return h;
}
const hhView = (h: HH, role: string) => ({ id: h.id, name: h.name, baseCurrency: h.baseCurrency, role, timezone: h.timezone, autoRecurring: h.autoRecurring });

// ---- аудит ----
function canon(x: Json): string {
  if (x === null || typeof x !== 'object') return JSON.stringify(x);
  if (Array.isArray(x)) return '[' + x.map(canon).join(',') + ']';
  return '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + canon(x[k])).join(',') + '}';
}
function audit(h: HH, entity: string, id: string, action: string, before: Json, after: Json) {
  const prevHash = h.audit.length ? h.audit[h.audit.length - 1].hash : '0'.repeat(64);
  const e: Json = { n: h.audit.length + 1, at: new Date(now()).toISOString(), actor: CTX.actor, source: CTX.source, entity, id, action, before: before ?? null, after: after ?? null, prevHash };
  e.hash = createHash('sha256').update(prevHash + '\n' + canon(e)).digest('hex'); h.audit.push(e);
}
function memberChanged(h: HH, userId: string, before: Json, after: Json) {
  withCtx(CTX.actor, 'members', () => audit(h, 'member', userId, before ? (after ? 'update' : 'delete') : 'create', before, after));
  if (!before && after) hookEvent(h, 'member.added', { userId, role: after.role });
  if (before && !after) hookEvent(h, 'member.removed', { userId, role: before.role });
}
function removeMember(h: HH, userId: string) { const x = h.members.find(y => y.userId === userId); if (!x) return; h.members = h.members.filter(y => y !== x); memberChanged(h, userId, { ...x }, null); liveKick(h, userId); }
const deletedUsers = new Set<string>();

// ---- состояние в прошлом ----
function snapshot(h: HH, n: number): Json {
  const st = new Map<string, Json>();
  for (const x of h.hist) { if (x.seq > n) break; st.set(x.id, x.after ? { kind: x.kind, data: x.after, order: x.order } : null); }
  const of = (k: string) => [...st.values()].filter(v => v && v.kind === k).sort((a, b) => a.order - b.order);
  const txs = of('transaction');
  const bal = (aid: string, ob: number) => txs.reduce((b, t) => b + (t.data.accountId === aid ? (t.data.type === 'income' ? t.data.amount : -t.data.amount) : 0) + (t.data.type === 'transfer' && t.data.toAccountId === aid ? t.data.toAmount : 0), ob);
  const sh = (d: Json) => d.shared ? { ...d, shared: withShares(d.shared, d.amount) } : d;
  return { seq: n, accounts: of('account').map(a => ({ ...a.data, balance: bal(a.data.id, a.data.openingBalance) })), categories: of('category').map(c => c.data),
    transactions: txs.sort((a, b) => a.data.date < b.data.date ? 1 : a.data.date > b.data.date ? -1 : b.order - a.order).map(t => sh(t.data)),
    budgets: of('budget').map(b => b.data).sort((a, b) => a.id < b.id ? -1 : 1), recurring: of('recurring').map(r => r.data) };
}
function undo(h: HH, n: number, role: string): Json {
  if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN');
  if (!Number.isInteger(n) || n < 1 || n > h.seq) throw V('seq');
  const x = h.hist.find(y => y.seq === n)!;
  if (!['account', 'category', 'transaction', 'budget', 'recurring', 'rule'].includes(x.kind)) throw V('kind');
  if (h.undone.has(n)) throw C409('ALREADY_UNDONE');
  const later = h.hist.filter(y => y.seq > n && y.id === x.id);
  const fields = x.before === null ? FIELDS[x.kind] : x.after === null ? [] : x.changed;
  if (x.after !== null && later.some(y => y.after === null)) throw new ApiErr(409, 'UNDO_CONFLICT', 'deleted later', { conflicts: ['deleted'] });
  const conf = [...new Set(later.flatMap(y => y.changed.filter((f: string) => fields.includes(f))))];
  if (x.after === null) { /* undo delete: сущность не должна существовать */ if (h.ents.has(x.id)) throw new ApiErr(409, 'UNDO_CONFLICT', 'exists', { conflicts: ['id'] }); }
  else if (conf.length) throw new ApiErr(409, 'UNDO_CONFLICT', 'conflict', { conflicts: conf });
  return withCtx(CTX.actor, 'undo', () => {
    let out: Json = null;
    if (x.before === null) { remove(h, h.ents.get(x.id)!); }
    else if (x.after === null) {
      const d = x.before; const kind = x.kind;
      const data = validate(h, kind, d, x.id);
      if (kind === 'account' || kind === 'recurring' || kind === 'rule') limitCheck(h, kind === 'account' ? 'accounts' : kind === 'recurring' ? 'recurring' : 'rules', live(h, kind).length + 1);
      if (kind === 'transaction') { data.recurringId = d.recurringId; data.bankId = d.bankId; data.pending = d.pending; }
      const nv = d.version + 1;
      const e: Ent = { kind, data: { id: x.id, ...data, version: nv }, fieldVer: Object.fromEntries(FIELDS[kind].map(f => [f, nv])), order: x.order || ++h.order };
      h.ents.set(x.id, e); bump(h, x.id, kind, false, null, FIELDS[kind]);
      // bump считает create — поправить action в аудите/истории не требуется спецификацией
      out = pub(h, e);
    } else {
      const e = h.ents.get(x.id)!; const patch: Json = {}; for (const f of x.changed) patch[f] = x.before[f];
      applyPatch(h, e, patch, true); out = pub(h, e);
    }
    h.undone.add(n); return { reverted: [out], seq: h.seq };
  });
}

// ---- регулярные выражения (линейное время: NFA Томпсона) ----
type RNode = { t: 'char'; c: (ch: string) => boolean } | { t: 'cat'; a: RNode[] } | { t: 'alt'; a: RNode[] } | { t: 'rep'; n: RNode; min: number; max: number } | { t: 'bol' } | { t: 'eol' } | { t: 'empty' };
function parseRe(src: string): RNode {
  let i = 0; const fail = () => { throw V('regex'); };
  const lc = (c: string) => c.toLowerCase();
  const esc = (c: string): (ch: string) => boolean => {
    if (c === 'd') return ch => /[0-9]/.test(ch); if (c === 'D') return ch => !/[0-9]/.test(ch);
    if (c === 'w') return ch => /[A-Za-z0-9_]/.test(ch); if (c === 'W') return ch => !/[A-Za-z0-9_]/.test(ch);
    if (c === 's') return ch => /\s/.test(ch); if (c === 'S') return ch => !/\s/.test(ch);
    if (/[A-Za-z0-9]/.test(c)) fail(); return ch => lc(ch) === lc(c);
  };
  function alt(): RNode { const a = [cat()]; while (src[i] === '|') { i++; a.push(cat()); } return a.length === 1 ? a[0] : { t: 'alt', a }; }
  function cat(): RNode { const a: RNode[] = []; while (i < src.length && src[i] !== '|' && src[i] !== ')') a.push(rep()); return a.length === 1 ? a[0] : a.length ? { t: 'cat', a } : { t: 'empty' }; }
  function num(): number { const st = i; while (/\d/.test(src[i] || '')) i++; if (st === i) fail(); const n = Number(src.slice(st, i)); if (n > 100) fail(); return n; }
  function rep(): RNode {
    let n = atom();
    for (;;) {
      const c = src[i];
      if (c === '*') { i++; n = { t: 'rep', n, min: 0, max: Infinity }; }
      else if (c === '+') { i++; n = { t: 'rep', n, min: 1, max: Infinity }; }
      else if (c === '?') { i++; n = { t: 'rep', n, min: 0, max: 1 }; }
      else if (c === '{') { i++; const mn = num(); let mx = mn; if (src[i] === ',') { i++; mx = src[i] === '}' ? Infinity : num(); } if (src[i] !== '}' || mx < mn) fail(); i++; n = { t: 'rep', n, min: mn, max: mx }; }
      else break;
      if (src[i] === '?' || src[i] === '+') fail();
    }
    return n;
  }
  function atom(): RNode {
    const c = src[i++]; if (c === undefined) fail();
    if (c === '(') { if (src[i] === '?') { if (src[i + 1] !== ':') fail(); i += 2; } const n = alt(); if (src[i++] !== ')') fail(); return n; }
    if (c === '[') {
      let neg = false; if (src[i] === '^') { neg = true; i++; } const items: ((ch: string) => boolean)[] = []; let first = true;
      while (src[i] !== ']' || first) {
        first = false; let a = src[i++]; if (a === undefined) fail();
        if (a === '\\') { const e = src[i++]; if (e === undefined) fail(); items.push(esc(e)); continue; }
        if (src[i] === '-' && src[i + 1] !== ']' && src[i + 1] !== undefined) { i++; let b = src[i++]; if (b === '\\') b = src[i++]; if (b < a) fail(); const lo = a, hi = b; items.push(ch => [ch, ch.toLowerCase(), ch.toUpperCase()].some(x => x >= lo && x <= hi)); }
        else { const lit = a; items.push(ch => lc(ch) === lc(lit)); }
      }
      i++; return { t: 'char', c: ch => items.some(f => f(ch)) !== neg };
    }
    if (c === '.') return { t: 'char', c: ch => ch !== '\n' };
    if (c === '^') return { t: 'bol' }; if (c === '$') return { t: 'eol' };
    if (c === '\\') { const e = src[i++]; if (e === undefined) fail(); if (/[1-9bBkpPu]/.test(e)) fail(); return { t: 'char', c: esc(e) }; }
    if ('*+?{})|'.includes(c)) fail();
    return { t: 'char', c: ch => lc(ch) === lc(c) };
  }
  if (src.length > 200) fail();
  const r = alt(); if (i !== src.length) fail(); return r;
}
type St = { k: 'char'; f: (ch: string) => boolean; out: number } | { k: 'split'; a: number; b: number } | { k: 'bol'; out: number } | { k: 'eol'; out: number } | { k: 'match' } | { k: 'jmp'; out: number };
function compileRe(src: string) {
  const ast = parseRe(src); const S: St[] = [];
  const add = (s: St) => { S.push(s); return S.length - 1; };
  // компиляция в фрагменты: возвращает [start, патчи (функции, задающие выход)]
  function comp(n: RNode): [number, ((to: number) => void)[]] {
    if (n.t === 'char') { const k = add({ k: 'char', f: n.c, out: -1 }); return [k, [to => ((S[k] as Json).out = to)]]; }
    if (n.t === 'bol' || n.t === 'eol') { const k = add({ k: n.t, out: -1 } as St); return [k, [to => ((S[k] as Json).out = to)]]; }
    if (n.t === 'empty') { const k = add({ k: 'jmp', out: -1 }); return [k, [to => ((S[k] as Json).out = to)]]; }
    if (n.t === 'cat') { let [st, outs] = comp(n.a[0]); for (const x of n.a.slice(1)) { const [s2, o2] = comp(x); outs.forEach(f => f(s2)); outs = o2; } return [st, outs]; }
    if (n.t === 'alt') { const fr = n.a.map(comp); let st = fr[fr.length - 1][0]; const outs = fr.flatMap(f => f[1]);
      for (let j = fr.length - 2; j >= 0; j--) st = add({ k: 'split', a: fr[j][0], b: st }); return [st, outs]; }
    // rep: развернуть min копий + (max-min) необязательных или звезду
    const parts: [number, ((to: number) => void)[]][] = [];
    for (let j = 0; j < n.min; j++) parts.push(comp(n.n));
    if (n.max === Infinity) { const [s1, o1] = comp(n.n); const sp = add({ k: 'split', a: s1, b: -1 }); o1.forEach(f => f(sp)); parts.push([sp, [to => ((S[sp] as Json).b = to)]]); }
    else for (let j = n.min; j < n.max; j++) { const [s1, o1] = comp(n.n); const sp = add({ k: 'split', a: s1, b: -1 }); parts.push([sp, [...o1, to => ((S[sp] as Json).b = to)]]); }
    if (!parts.length) return comp({ t: 'empty' });
    let [st, outs] = parts[0]; for (const [s2, o2] of parts.slice(1)) { outs.forEach(f => f(s2)); outs = o2; } return [st, outs];
  }
  const [st, outs] = comp(ast); const m = add({ k: 'match' }); outs.forEach(f => f(m));
  return (text: string): boolean => {
    let cur = new Set<number>();
    const close = (set: Set<number>, k: number, pos: number) => {
      if (k < 0 || set.has(k)) return; set.add(k); const x = S[k];
      if (x.k === 'split') { close(set, x.a, pos); close(set, x.b, pos); }
      else if (x.k === 'jmp') close(set, x.out, pos);
      else if (x.k === 'bol') { if (pos === 0) close(set, x.out, pos); }
      else if (x.k === 'eol') { if (pos === text.length) close(set, x.out, pos); }
    };
    for (let pos = 0; pos <= text.length; pos++) {
      close(cur, st, pos);   // поиск вхождения: новый старт на каждой позиции
      for (const k of cur) if (S[k].k === 'match') return true;
      if (pos === text.length) break;
      const nx = new Set<number>(); for (const k of cur) { const x = S[k]; if (x.k === 'char' && x.f(text[pos])) close(nx, x.out, pos + 1); }
      cur = nx;
    }
    return false;
  };
}
const reCache = new Map<string, (t: string) => boolean>();
const reOf = (src: string) => { if (!reCache.has(src)) reCache.set(src, compileRe(src)); return reCache.get(src)!; };

// ---- правила ----
const COND_OPS: Record<string, string[]> = { payee: ['eq', 'contains', 'startsWith', 'regex'], note: ['eq', 'contains', 'startsWith', 'regex'], amount: ['eq', 'gt', 'gte', 'lt', 'lte'], type: ['eq'], accountId: ['eq'], weekday: ['in'] };
function validateRule(h: HH, d: Json): Json {
  const n = name(d.name); const pr = d.priority ?? 0; if (!isInt(pr) || pr < 0 || pr > 1000) throw V('priority');
  const en = d.enabled ?? true, st = d.stop ?? false; if (typeof en !== 'boolean' || typeof st !== 'boolean') throw V('flags');
  if (!Array.isArray(d.conditions) || d.conditions.length < 1 || d.conditions.length > 10) throw V('conditions');
  if (!Array.isArray(d.actions) || d.actions.length < 1 || d.actions.length > 10) throw V('actions');
  const conditions = d.conditions.map((c: Json) => {
    if (!c || !COND_OPS[c.field] || !COND_OPS[c.field].includes(c.op)) throw V('condition');
    if (c.field === 'payee' || c.field === 'note') { if (!isStr(c.value) || c.value.length > (c.op === 'regex' ? 200 : 100)) throw V('value'); if (c.op === 'regex') parseRe(c.value); }
    if (c.field === 'amount' && (!isInt(c.value) || c.value < 0)) throw V('value');
    if (c.field === 'type' && !['income', 'expense', 'transfer'].includes(c.value)) throw V('value');
    if (c.field === 'accountId') { if (!isStr(c.value) || h.ents.get(c.value)?.kind !== 'account') throw V('accountId'); }
    if (c.field === 'weekday' && (!Array.isArray(c.value) || !c.value.length || !c.value.every((x: unknown) => isInt(x) && x >= 1 && x <= 7))) throw V('value');
    return { field: c.field, op: c.op, value: c.value };
  });
  const cat = (id: unknown) => { if (!isStr(id) || h.ents.get(id)?.kind !== 'category') throw V('categoryId'); return id; };
  const actions = d.actions.map((a: Json) => {
    if (a?.type === 'setCategory') return { type: a.type, categoryId: cat(a.categoryId) };
    if (a?.type === 'splitPercent') {
      if (!Array.isArray(a.parts) || !a.parts.length || a.parts.length > 20) throw V('parts');
      const seen = new Set(); let sum = 0;
      const parts = a.parts.map((x: Json) => { if (!isInt(x?.percent) || x.percent <= 0) throw V('percent'); cat(x.categoryId); if (seen.has(x.categoryId)) throw V('dup'); seen.add(x.categoryId); sum += x.percent; return { categoryId: x.categoryId, percent: x.percent }; });
      if (sum !== 100) throw V('percent sum'); return { type: a.type, parts };
    }
    if (a?.type === 'setPayee') { if (!isStr(a.value) || a.value.length > 100) throw V('value'); return { type: a.type, value: a.value }; }
    if (a?.type === 'addTag' || a?.type === 'removeTag') { if (!isStr(a.tag) || !TAG_RE.test(a.tag.trim().toLowerCase())) throw V('tag'); return { type: a.type, tag: a.tag.trim().toLowerCase() }; }
    if (a?.type === 'appendNote') { if (!isStr(a.text) || a.text.length > 200) throw V('text'); return { type: a.type, text: a.text }; }
    throw V('action');
  });
  return { name: n, priority: pr, enabled: en, stop: st, conditions, actions };
}
function ruleRefs(r: Json): string[] { return [...r.conditions.filter((c: Json) => c.field === 'accountId').map((c: Json) => c.value), ...r.actions.flatMap((a: Json) => a.type === 'setCategory' ? [a.categoryId] : a.type === 'splitPercent' ? a.parts.map((p: Json) => p.categoryId) : [])]; }
function isoWeekday(d: string) { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w === 0 ? 7 : w; }
function condOk(c: Json, t: Json): boolean {
  if (c.field === 'payee' || c.field === 'note') {
    const v = String(t[c.field]);
    if (c.op === 'regex') return reOf(c.value)(v);
    const a = v.trim().toLowerCase(), b = String(c.value).trim().toLowerCase();
    return c.op === 'eq' ? a === b : c.op === 'contains' ? a.includes(b) : a.startsWith(b);
  }
  if (c.field === 'amount') { const a = t.amount, b = c.value; return c.op === 'eq' ? a === b : c.op === 'gt' ? a > b : c.op === 'gte' ? a >= b : c.op === 'lt' ? a < b : a <= b; }
  if (c.field === 'type') return t.type === c.value;
  if (c.field === 'accountId') return t.accountId === c.value;
  return c.value.includes(isoWeekday(t.date));
}
function applyActions(h: HH, r: Json, t0: Json): Json {
  const t = JSON.parse(JSON.stringify(t0));
  for (const a of r.actions) {
    if (a.type === 'setCategory') { const c = h.ents.get(a.categoryId)?.data; if (t.type !== 'transfer' && c && c.kind === t.type) t.splits = [{ categoryId: a.categoryId, amount: t.amount }]; }
    else if (a.type === 'splitPercent') {
      if (t.type === 'transfer' || !a.parts.every((p: Json) => h.ents.get(p.categoryId)?.data.kind === t.type)) continue;
      const sp = a.parts.map((p: Json) => ({ categoryId: p.categoryId, amount: Math.floor(t.amount * p.percent / 100) }));
      const rest = t.amount - sp.reduce((s: number, x: Json) => s + x.amount, 0);
      let bi = 0; a.parts.forEach((p: Json, i: number) => { if (p.percent > a.parts[bi].percent) bi = i; }); sp[bi].amount += rest;
      t.splits = sp.filter((x: Json) => x.amount > 0);
    }
    else if (a.type === 'setPayee') t.payee = a.value;
    else if (a.type === 'addTag') t.tags = [...new Set([...t.tags, a.tag])].sort();
    else if (a.type === 'removeTag') t.tags = t.tags.filter((x: string) => x !== a.tag);
    else if (a.type === 'appendNote') t.note = (t.note + a.text).slice(0, 200);
  }
  return t;
}
function applyRules(h: HH, t0: Json): Json {
  const rules = live(h, 'rule').filter(e => e.data.enabled).sort((a, b) => a.data.priority - b.data.priority || a.order - b.order);
  if (!rules.length) return t0;
  let t = t0;
  for (const r of rules) { if (!r.data.conditions.every((c: Json) => condOk(c, t))) continue; t = applyActions(h, r.data, t); if (r.data.stop) break; }
  if (JSON.stringify(t) === JSON.stringify(t0)) return t0;
  try { const v = validateTx(h, t, true); return { ...v, recurringId: t0.recurringId, bankId: t0.bankId, pending: t0.pending }; } catch (e) { if (e instanceof ApiErr) return t0; throw e; }
}

// ---- постраничный обход и поиск ----
const CUR_KEY = 'cursor-secret';
function encCur(o: Json) { const p = Buffer.from(JSON.stringify(o)).toString('base64url'); return `${p}.${createHmac('sha256', CUR_KEY).update(p).digest('hex').slice(0, 16)}`; }
function decCur(c: string): Json { const [p, sig] = c.split('.'); if (!p || !sig || createHmac('sha256', CUR_KEY).update(p).digest('hex').slice(0, 16) !== sig) throw V('cursor'); try { return JSON.parse(Buffer.from(p, 'base64url').toString()); } catch { throw V('cursor'); } }
const txCmp = (a: Ent, b: Ent) => a.data.date < b.data.date ? 1 : a.data.date > b.data.date ? -1 : b.order - a.order;
const afterKey = (e: Ent, k: Json) => e.data.date < k.d || (e.data.date === k.d && e.order < k.o);
function txPage(h: HH, q: URLSearchParams): Json {
  if (q.get('cursor') === null) {
    const lim = q.get('limit') === null ? 1000 : Number(q.get('limit'));
    const r = txList(h, q);
    if (q.get('offset') === null && Number.isInteger(lim) && lim >= 1 && r.length === lim) {   // заголовок для первой страницы
      const last = h.ents.get(r[r.length - 1].id)!; const more = filtered(h, q).some(e => afterKey(e, { d: last.data.date, o: last.order }));
      if (more) RESP_HEADERS['X-Next-Cursor'] = encCur({ d: last.data.date, o: last.order });
    }
    return r;
  }
  if (q.get('offset') !== null) throw V('cursor+offset');
  const lim = q.get('limit') === null ? 1000 : Number(q.get('limit')); if (!Number.isInteger(lim) || lim < 1 || lim > 1000) throw V('limit');
  const k = decCur(q.get('cursor')!); if (!isStr(k.d) || !isInt(k.o)) throw V('cursor');
  const all = filtered(h, q).filter(e => afterKey(e, k)).sort(txCmp);
  const page = all.slice(0, lim);
  if (all.length > lim) { const l = page[page.length - 1]; RESP_HEADERS['X-Next-Cursor'] = encCur({ d: l.data.date, o: l.order }); }
  return page.map(e => pub(h, e));
}
function filtered(h: HH, q: URLSearchParams): Ent[] {
  for (const k of ['from', 'to']) if (q.get(k) !== null && !validDate(q.get(k))) throw V(k);
  const acc = q.get('accountId'), from = q.get('from'), to = q.get('to'), cat = q.get('categoryId');
  return live(h, 'transaction').filter(e => { const t = e.data;
    if (acc && t.accountId !== acc && t.toAccountId !== acc) return false; if (from && t.date < from) return false; if (to && t.date > to) return false;
    if (cat && !t.splits.some((s: Json) => s.categoryId === cat)) return false; return true; });
}
type QN = { t: 'and' | 'or'; a: QN[] } | { t: 'not'; a: QN } | { t: 'term'; f: (t: Json) => boolean };
function parseQuery(h: HH, src: string): QN {
  const toks: { k: string; v: string }[] = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(' || c === ')') { toks.push({ k: c, v: c }); i++; continue; }
    if (c === '-' && (i === 0 || /[\s(]/.test(src[i - 1])) && src[i + 1] && !/[\s)]/.test(src[i + 1])) { toks.push({ k: '-', v: '-' }); i++; continue; }
    let v = ''; let quoted = false;
    while (i < src.length && !/[\s()]/.test(src[i])) {
      if (src[i] === '"') { quoted = true; i++; while (i < src.length && src[i] !== '"') { if (src[i] === '\\' && src[i + 1] === '"') { v += '"'; i += 2; continue; } v += src[i++]; } if (src[i] !== '"') throw V('quote'); i++; continue; }
      v += src[i++];
    }
    toks.push({ k: !quoted && v === 'OR' ? 'OR' : 'w', v: quoted ? '\u0000' + v : v });
  }
  let p = 0;
  const money = (s: string) => { const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s); if (!m) throw V('amount'); return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')); };
  const name1 = (k: string, s: string) => { const l = live(h, k).filter(e => e.data.name.toLowerCase() === s.toLowerCase()); if (!l.length) throw V(k); return new Set(l.map(e => e.data.id)); };
  function term(raw: string): QN {
    const plain = raw.startsWith('\u0000'); const s = plain ? raw.slice(1) : raw;
    const ci = (x: string, y: string) => x.toLowerCase().includes(y.toLowerCase());
    const m = plain ? null : /^([a-z]+):(.*)$/.exec(s);
    if (!m) { if (!s) throw V('empty'); return { t: 'term', f: t => ci(t.payee, s) || ci(t.note, s) }; }
    let [, key, val] = m; if (val.startsWith('\u0000')) val = val.slice(1);
    // значение в кавычках после префикса: payee:"a b" — токенайзер уже снял кавычки
    if (!val) throw V('empty value');
    if (key === 'payee' || key === 'note') return { t: 'term', f: t => ci(t[key], val) };
    if (key === 'tag') { const tg = val.toLowerCase(); return { t: 'term', f: t => t.tags.includes(tg) }; }
    if (key === 'type') { if (!['income', 'expense', 'transfer'].includes(val)) throw V('type'); return { t: 'term', f: t => t.type === val }; }
    if (key === 'account') { const ids = name1('account', val); return { t: 'term', f: t => ids.has(t.accountId) || ids.has(t.toAccountId) }; }
    if (key === 'category') { const ids = name1('category', val); return { t: 'term', f: t => t.splits.some((x: Json) => ids.has(x.categoryId)) }; }
    if (key === 'amount') {
      const r = /^(\d+(?:\.\d{1,2})?)\.\.(\d+(?:\.\d{1,2})?)$/.exec(val); if (r) { const a = money(r[1]), b = money(r[2]); return { t: 'term', f: t => t.amount >= a && t.amount <= b }; }
      const o = /^(>=|<=|>|<)?(.+)$/.exec(val)!; const n = money(o[2]); const op = o[1] || '=';
      return { t: 'term', f: t => op === '=' ? t.amount === n : op === '>' ? t.amount > n : op === '>=' ? t.amount >= n : op === '<' ? t.amount < n : t.amount <= n };
    }
    if (key === 'date') {
      if (validDate(val)) return { t: 'term', f: t => t.date === val };
      if (validMonth(val)) return { t: 'term', f: t => t.date.startsWith(val + '-') };
      const r = /^([^.]*)\.\.([^.]*)$/.exec(val); if (!r || (!r[1] && !r[2]) || (r[1] && !validDate(r[1])) || (r[2] && !validDate(r[2]))) throw V('date');
      return { t: 'term', f: t => (!r[1] || t.date >= r[1]) && (!r[2] || t.date <= r[2]) };
    }
    throw V('prefix');
  }
  function orE(): QN { const a = [andE()]; while (toks[p]?.k === 'OR') { p++; a.push(andE()); } return a.length === 1 ? a[0] : { t: 'or', a }; }
  function andE(): QN { const a: QN[] = []; while (p < toks.length && toks[p].k !== ')' && toks[p].k !== 'OR') a.push(un()); if (!a.length) throw V('empty'); return a.length === 1 ? a[0] : { t: 'and', a }; }
  function un(): QN { const tk = toks[p++]; if (tk.k === '-') { if (p >= toks.length) throw V('dangling -'); return { t: 'not', a: un() }; } if (tk.k === '(') { const e = orE(); if (toks[p++]?.k !== ')') throw V('paren'); return e; } if (tk.k === 'w') return term(tk.v); throw V('syntax'); }
  if (!toks.length) throw V('empty query');
  const e = orE(); if (p !== toks.length) throw V('syntax'); return e;
}
const evalQ = (n: QN, t: Json): boolean => n.t === 'term' ? n.f(t) : n.t === 'not' ? !evalQ(n.a, t) : n.t === 'and' ? n.a.every(x => evalQ(x, t)) : n.a.some(x => evalQ(x, t));
function search(h: HH, q: URLSearchParams): Json {
  const qs = q.get('q'); if (!isStr(qs)) throw V('q'); const lim = q.get('limit') === null ? 50 : Number(q.get('limit')); if (!Number.isInteger(lim) || lim < 1 || lim > 200) throw V('limit');
  const ast = parseQuery(h, qs);
  let all = live(h, 'transaction').filter(e => evalQ(ast, e.data)).sort(txCmp); const total = all.length;
  if (q.get('cursor') !== null) { const k = decCur(q.get('cursor')!); all = all.filter(e => afterKey(e, k)); }
  const page = all.slice(0, lim); const l = page[page.length - 1];
  return { items: page.map(e => pub(h, e)), total, nextCursor: all.length > lim ? encCur({ d: l.data.date, o: l.order }) : null };
}

// ---- общие расходы ----
function validateShared(h: HH, type: string, amount: number, s: Json): Json {
  if (s === null) return null;
  if (type !== 'expense' || typeof s !== 'object' || Array.isArray(s)) throw V('shared');
  const mem = new Map(h.members.map(m => [m.userId, m.role]));
  if (!isStr(s.paidBy) || !mem.has(s.paidBy) || mem.get(s.paidBy) === 'viewer') throw V('paidBy');
  if (!['equal', 'exact', 'percent', 'weights'].includes(s.mode)) throw V('mode');
  if (!Array.isArray(s.parts) || s.parts.length < 1 || s.parts.length > 10) throw V('parts');
  const seen = new Set();
  const parts = s.parts.map((x: Json) => { if (!x || !isStr(x.userId) || !mem.has(x.userId) || seen.has(x.userId)) throw V('part'); seen.add(x.userId);
    if (s.mode === 'equal') return { userId: x.userId };
    const v = x.value;
    if (s.mode === 'exact' && (!isInt(v) || v < 0)) throw V('value');
    if (s.mode === 'weights' && (!isInt(v) || v <= 0)) throw V('value');
    if (s.mode === 'percent' && (typeof v !== 'number' || v <= 0 || Math.round(v * 100) !== Math.round(v * 100 * 1e6) / 1e6 || Math.abs(v * 100 - Math.round(v * 100)) > 1e-9)) throw V('value');
    return { userId: x.userId, value: v }; });
  if (s.mode === 'exact' && parts.reduce((a: number, x: Json) => a + x.value, 0) !== amount) throw V('exact sum');
  if (s.mode === 'percent' && parts.reduce((a: number, x: Json) => a + Math.round(x.value * 100), 0) !== 10000) throw V('percent sum');
  return { paidBy: s.paidBy, mode: s.mode, parts };
}
function shares(s: Json, amount: number): number[] {
  const P = s.parts;
  if (s.mode === 'exact') return P.map((x: Json) => x.value);
  if (s.mode === 'equal') { const k = P.length; const b = Math.floor(amount / k); let r = amount - b * k; return P.map(() => b + (r-- > 0 ? 1 : 0)); }
  const w = P.map((x: Json) => s.mode === 'percent' ? Math.round(x.value * 100) : x.value); const W = s.mode === 'percent' ? 10000 : w.reduce((a: number, b: number) => a + b, 0);
  const base = w.map((x: number) => Math.floor(amount * x / W)); const frac = w.map((x: number) => (amount * x) % W);
  let r = amount - base.reduce((a: number, b: number) => a + b, 0);
  const ord = P.map((_: Json, i: number) => i).sort((a: number, b: number) => frac[b] - frac[a] || a - b);
  for (const i of ord) { if (r <= 0) break; base[i]++; r--; }
  return base;
}
function withShares(s: Json, amount: number): Json { const sh = shares(s, amount); return { ...s, parts: s.parts.map((p: Json, i: number) => ({ ...p, share: sh[i] })) }; }
function sharedRefs(h: HH, uid: string) { return live(h, 'transaction').some(e => e.data.shared && (e.data.shared.paidBy === uid || e.data.shared.parts.some((p: Json) => p.userId === uid))); }
function validateSettlement(h: HH, d: Json): Json {
  const mem = new Set(h.members.map(m => m.userId));
  if (!isStr(d.from) || !isStr(d.to) || !mem.has(d.from) || !mem.has(d.to) || d.from === d.to) throw V('from/to');
  if (!isInt(d.amount) || d.amount <= 0) throw V('amount'); if (!validDate(d.date)) throw V('date');
  return { from: d.from, to: d.to, amount: d.amount, date: d.date, createdBy: d.createdBy ?? CTX.actor };
}
function settle(h: HH): Json {
  const txs = live(h, 'transaction').filter(e => e.data.shared);
  needRates(h, txs.map(e => ({ currency: h.ents.get(e.data.accountId)!.data.currency, date: e.data.date })));
  const bal = new Map(h.members.map(m => [m.userId, { userId: m.userId, paid: 0, owed: 0, net: 0 }]));
  const g = (u: string) => { if (!bal.has(u)) bal.set(u, { userId: u, paid: 0, owed: 0, net: 0 }); return bal.get(u)!; };
  for (const e of txs) {
    const t = e.data; const cur = h.ents.get(t.accountId)!.data.currency; const sh = shares(t.shared, t.amount);
    const tb = conv(h, t.amount, cur, t.date); const cb = sh.map(x => conv(h, x, cur, t.date));
    let bi = 0; cb.forEach((x, i) => { if (x > cb[bi]) bi = i; }); cb[bi] += tb - cb.reduce((a, b) => a + b, 0);
    g(t.shared.paidBy).paid += tb; t.shared.parts.forEach((p: Json, i: number) => (g(p.userId).owed += cb[i]));
  }
  for (const e of live(h, 'settlement')) { g(e.data.from).paid += e.data.amount; g(e.data.to).owed += e.data.amount; }
  for (const b of bal.values()) b.net = b.paid - b.owed;
  const order = h.members.map(m => m.userId);
  const balances = [...bal.values()].filter(b => order.includes(b.userId) || b.paid || b.owed).sort((a, b) => { const ia = order.indexOf(a.userId), ib = order.indexOf(b.userId); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); });
  const net = new Map(balances.map(b => [b.userId, b.net])); const transfers: Json[] = [];
  for (let guard = 0; guard < 1000; guard++) {
    const ds = [...net.entries()].filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
    const cs = [...net.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    if (!ds.length || !cs.length) break;
    const amt = Math.min(-ds[0][1], cs[0][1]); transfers.push({ from: ds[0][0], to: cs[0][0], amount: amt });
    net.set(ds[0][0], ds[0][1] + amt); net.set(cs[0][0], cs[0][1] - amt);
  }
  return { baseCurrency: h.baseCurrency, balances, transfers };
}

// ---- исходящие вебхуки ----
const HOOK_EVENTS = ['transaction.created', 'transaction.updated', 'transaction.deleted', 'account.created', 'account.updated', 'account.deleted', 'budget.threshold', 'member.added', 'member.removed', 'billing.plan_changed'];
function hookEvent(h: HH, type: string, data: Json) {
  const ev = { id: `evt_${randomUUID()}`, type, created: new Date(now()).toISOString(), householdId: h.id, data };
  for (const w of h.hooks) if (w.active && (w.events.includes('*') || w.events.includes(type))) w.queue.push({ ev, status: 'pending', attempts: 0, lastStatus: null, lastError: null, nextAt: 0 });
}
function entityEvent(h: HH, kind: string, action: string, data: Json) {
  if (kind === 'transaction' || kind === 'account') { const d = { ...data }; delete d.balance; if (kind === 'transaction' && d.shared) d.shared = withShares(d.shared, d.amount);
    hookEvent(h, `${kind}.${action === 'create' ? 'created' : action === 'update' ? 'updated' : 'deleted'}`, { [kind]: d }); }
  if (kind === 'transaction' || kind === 'budget' || kind === 'category') thresholdCheck(h);
}
function thresholdCheck(h: HH) {
  if (!h.hooks.some(w => w.active && (w.events.includes('*') || w.events.includes('budget.threshold')))) return;
  const tm = todayOf(h).slice(0, 7);
  for (const e of live(h, 'budget')) {
    if (e.data.month > tm) continue;
    let st: Json; try { st = budgetStatus(h, e.data.month, e.data.categoryId); } catch { continue; }
    if (st.available <= 0) continue;
    for (const th of [80, 100]) { const k = `${e.data.id}|${th}`; if (!h.thresholds.has(k) && st.spent * 100 >= st.available * th) { h.thresholds.add(k);
      hookEvent(h, 'budget.threshold', { budgetId: e.data.id, month: e.data.month, categoryId: e.data.categoryId, threshold: th, spent: st.spent, available: st.available }); } }
  }
}
function planCheck(h: HH) { const p = effPlan(h); if (h.lastPlan !== p) { const f = h.lastPlan; h.lastPlan = p; hookEvent(h, 'billing.plan_changed', { from: f, to: p }); } }
const BACKOFF = [1000, 2000, 4000, 8000];
async function deliverTick() {
  for (const h of hhs.values()) for (const w of h.hooks) {
    if (w.inflight || !w.active) continue;
    const d = w.queue.find((x: Json) => x.status === 'pending'); if (!d || d.nextAt > now()) continue;
    w.inflight = true;
    (async () => {
      const raw = JSON.stringify(d.ev); const t = Math.floor(now() / 1000);
      const sig = createHmac('sha256', w.secret).update(`${t}.${raw}`).digest('hex');
      let st = -1, er: string | null = null;
      try { const r = await fetch(w.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Webhook-Id': d.ev.id, 'X-Webhook-Signature': `t=${t},v1=${sig}` }, body: raw, signal: AbortSignal.timeout(5000) }); st = r.status; await r.text().catch(() => ''); }
      catch (e) { er = String((e as Error).message || e); }
      d.attempts++; d.lastStatus = st < 0 ? null : st; d.lastError = er ?? (st >= 200 && st < 300 ? null : `HTTP ${st}`);
      if (st >= 200 && st < 300) d.status = 'delivered';
      else if (st === 410) { w.active = false; for (const x of w.queue) if (x.status === 'pending') x.status = 'dead'; }
      else if (d.attempts >= 5) d.status = 'dead';
      else d.nextAt = now() + BACKOFF[d.attempts - 1];
    })().finally(() => { w.inflight = false; });
  }
}
setInterval(() => { void deliverTick(); }, 100);

// ---- банк (OpenLedger) ----
const OL = process.env.OPENLEDGER_URL || process.env.PAYBILL_URL || '', OL_KEY = process.env.OPENLEDGER_KEY || 'ol_test_key';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function ol(method: string, path: string, body?: Json): Promise<[number, Json]> {
  let tries = 0, waits = 0;
  for (;;) {
    let r: Response;
    try { r = await fetch(OL + path, { method, headers: { Authorization: `Bearer ${OL_KEY}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { if (++tries >= 5) throw new ApiErr(502, 'BANK_ERROR', 'network'); await sleep(100); continue; }
    if (r.status === 429 && waits++ < 10) { await sleep(Number(r.headers.get('retry-after') || 1) * 1000); continue; }
    if (r.status >= 500) { if (++tries >= 5) throw new ApiErr(502, 'BANK_ERROR', 'server'); await sleep(100); continue; }
    return [r.status, await r.json().catch(() => null)];
  }
}
function uncategorized(h: HH, kind: string): string {
  const ex = live(h, 'category').find(e => e.data.kind === kind && e.data.name.toLowerCase() === 'uncategorized'); if (ex) return ex.data.id;
  return create(h, 'category', { name: 'Uncategorized', kind }).data.id;
}
function opTx(op: Json) {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(op.amount)); if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] || '').padEnd(2, '0')); if (!cents) return null;
  return { type: m[1] ? 'income' : 'expense', amount: cents, date: op.date, payee: String(op.name ?? '').slice(0, 100) };
}
function bankApply(h: HH, L: Json, page: Json, cnt: Json) {
  const acc = h.ents.get(L.accountId); if (!acc) return;
  const byBank = (id: string) => live(h, 'transaction').find(e => e.data.bankId === id && e.data.accountId === L.accountId);
  const sig = (op: Json) => JSON.stringify([op.amount, op.date, op.name, op.pending, op.pendingId ?? null]);
  const newTx = (op: Json, o: Json) => {
    const cat = uncategorized(h, o.type);
    const e = create(h, 'transaction', { ...o, accountId: L.accountId, note: '', splits: [{ categoryId: cat, amount: o.amount }], __bankId: op.id, __pending: !!op.pending, __forceRules: true });
    e.bankVer = e.data.version; cnt.added++;
  };
  const upd = (e: Ent, op: Json, o: Json, opts: { force?: boolean } = {}) => {
    const patch: Json = { bankId: op.id, pending: !!op.pending }; const bv = e.bankVer ?? 0;
    const free = (f: string) => opts.force || !(e.fieldVer[f] > bv);
    if (free('payee')) patch.payee = o.payee; if (free('date')) patch.date = o.date;
    if (free('amount') && o.type === e.data.type) {
      if (e.data.splits.length === 1) { patch.amount = o.amount; patch.splits = [{ categoryId: e.data.splits[0].categoryId, amount: o.amount }]; }
      else if (opts.force) { patch.amount = o.amount; patch.splits = [{ categoryId: uncategorized(h, o.type), amount: o.amount }]; }
    }
    const ch = applyPatch(h, e, patch, true);
    if (opts.force && patch.splits && e.data.splits.length === 1 && e.data.splits[0].categoryId === uncategorized(h, o.type)) { const r = applyRules(h, e.data); if (r !== e.data) applyPatch(h, e, { splits: r.splits, payee: r.payee, note: r.note, tags: r.tags }, true); }
    e.bankVer = e.data.version; if (ch.length) cnt.updated++;
  };
  const doAdded = (op: Json) => {
    if (op.accountId !== L.bankAccountId) return; const o = opTx(op); if (!o) return;
    const seen = L.seen.get(op.id);
    if (seen !== undefined) { if (seen === sig(op)) return; const e = byBank(op.id); L.seen.set(op.id, sig(op)); if (e) upd(e, op, o); return; }
    L.seen.set(op.id, sig(op));
    if (!op.pending && op.pendingId) { const e = byBank(op.pendingId); if (e) { upd(e, op, o, { force: true }); return; } }
    if (!op.pending) {
      const cands = live(h, 'transaction').filter(e => e.data.accountId === L.accountId && e.data.bankId === null && e.data.type === o.type && e.data.amount === o.amount
        && Math.abs(Date.parse(e.data.date) - Date.parse(o.date)) <= 3 * 86400e3);
      cands.sort((a, b) => Math.abs(Date.parse(a.data.date) - Date.parse(o.date)) - Math.abs(Date.parse(b.data.date) - Date.parse(o.date)) || a.order - b.order);
      if (cands.length) { applyPatch(h, cands[0], { bankId: op.id }, true); cands[0].bankVer = cands[0].data.version; cnt.matched++; return; }
    }
    newTx(op, o);
  };
  for (const op of page.added || []) doAdded(op);
  for (const op of page.modified || []) {
    if (op.accountId !== L.bankAccountId) continue; const e = byBank(op.id);
    if (!e) { doAdded(op); continue; } const o = opTx(op); if (!o) continue;
    if (L.seen.get(op.id) === sig(op)) continue; L.seen.set(op.id, sig(op)); upd(e, op, o);
  }
  for (const r of page.removed || []) {
    const e = byBank(r.id); if (!e) continue;
    if (e.data.pending) { remove(h, e); cnt.removed++; }
    else if (!e.data.tags.includes('bank-removed')) { applyPatch(h, e, { tags: [...e.data.tags, 'bank-removed'] }, true); e.bankVer = e.data.version; cnt.removed++; }
  }
}
async function bankSync(h: HH): Promise<Json> {
  if (h.bankBusy) throw C409('BUSY'); h.bankBusy = true;
  try {
    const out: Json[] = [];
    for (const L of h.bankLinks.values()) {
      const cnt = { accountId: L.accountId, added: 0, updated: 0, removed: 0, matched: 0 };
      for (let guard = 0; guard < 10000; guard++) {
        const [st, b] = await ol('GET', `/v1/links/${L.linkId}/transactions?count=100${L.cursor ? `&cursor=${encodeURIComponent(L.cursor)}` : ''}`);
        if (st === 400 && b?.error === 'CURSOR_RESET') { L.cursor = null; continue; }
        if (st !== 200) throw new ApiErr(502, 'BANK_ERROR', `status ${st}`);
        withCtx('system', 'bank', () => bankApply(h, L, b, cnt)); L.cursor = b.nextCursor;
        if (!b.hasMore) break;
      }
      L.lastSyncAt = new Date(now()).toISOString(); out.push(cnt);
    }
    return { accounts: out };
  } finally { h.bankBusy = false; }
}

// ---- аккаунт ----
function exportUser(u: User): Json {
  return { user: { id: u.id, email: u.email, createdAt: u.createdAt }, households: [...hhs.values()].filter(h => h.members.some(m => m.userId === u.id)).map(h => ({
    id: h.id, name: h.name, role: h.members.find(m => m.userId === u.id)!.role, baseCurrency: h.baseCurrency, timezone: h.timezone,
    accounts: live(h, 'account').map(e => pub(h, e)), categories: live(h, 'category').map(e => pub(h, e)), transactions: live(h, 'transaction').sort(txCmp).map(e => pub(h, e)),
    budgets: live(h, 'budget').map(e => pub(h, e)), recurring: live(h, 'recurring').map(e => pub(h, e)), rules: live(h, 'rule').map(e => pub(h, e)), settlements: live(h, 'settlement').map(e => pub(h, e)),
    conversations: [...convs.values()].filter(c => c.hid === h.id && c.userId === u.id).map(c => ({ id: c.id, createdAt: c.createdAt, messages: c.msgs })) })) };
}
async function deleteUser(u: User, password: unknown) {
  if (password !== u.password) throw new ApiErr(401, 'UNAUTHORIZED');
  const mine = [...hhs.values()].filter(h => h.members.some(m => m.userId === u.id));
  const blocked = mine.filter(h => h.members.find(m => m.userId === u.id)!.role === 'owner' && h.members.length > 1);
  if (blocked.length) throw new ApiErr(409, 'OWNER_MUST_TRANSFER', 'transfer first', { households: blocked.map(h => h.id) });
  for (const h of mine) {
    if (h.members.length === 1) { const b = bill(h); if (b.sub && b.sub.status !== 'canceled') { try { await pb('POST', `/v1/subscriptions/${b.sub.id}/cancel`, { atPeriodEnd: false }, randomUUID()); } catch { /* провайдер недоступен */ } }
      liveKick(h, u.id); hhs.delete(h.id); }
    else removeMember(h, u.id);
  }
  for (const [id, c] of convs) if (c.userId === u.id) convs.delete(id);
  users.delete(u.id); byEmail.delete(u.email); deletedUsers.add(u.id);
}
function backup(h: HH): Json {
  const strip = (e: Ent) => { const d = { ...e.data }; delete d.version; return d; };
  return { format: 'fb-backup/1', household: { name: h.name, baseCurrency: h.baseCurrency, timezone: h.timezone },
    accounts: live(h, 'account').map(strip), categories: live(h, 'category').map(strip), transactions: live(h, 'transaction').map(strip), budgets: live(h, 'budget').map(strip),
    recurring: live(h, 'recurring').map(strip), rules: live(h, 'rule').map(strip), rates: [...h.rates.values()].map(r => ({ currency: r.currency, date: r.date, rate: r.rate })), settlements: live(h, 'settlement').map(strip) };
}
function restore(u: User, b: Json): Json {
  if (!b || b.format !== 'fb-backup/1' || !b.household) throw V('format');
  for (const k of ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'rules', 'rates', 'settlements']) if (!Array.isArray(b[k])) throw V(k);
  const hn = name(b.household.name); if (!isStr(b.household.baseCurrency) || !CUR_RE.test(b.household.baseCurrency)) throw V('currency');
  const tz = b.household.timezone ?? 'UTC'; if (!validTz(tz)) throw V('timezone');
  const h = newHH(hn, b.household.baseCurrency, u.id, tz);
  const map = new Map<string, string>(); const m = (id: unknown) => { if (!isStr(id) || !map.has(id)) throw V('dangling ref'); return map.get(id)!; };
  const mo = (id: unknown) => (id === null || id === undefined ? null : m(id));
  try {
    withCtx(u.id, 'rest', () => {
      for (const a of b.accounts) { const e = create(h, 'account', { ...a, __noLimits: true }); map.set(a.id, e.data.id); }
      for (const c of b.categories) { const e = create(h, 'category', c); map.set(c.id, e.data.id); }
      for (const r of b.rates) { const mm = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(r.rate)); if (!mm || !validDate(r.date) || !CUR_RE.test(r.currency)) throw V('rate');
        const micro = BigInt(mm[1]) * 1000000n + BigInt((mm[2] || '').padEnd(6, '0')); h.rates.set(`${r.currency}|${r.date}`, { currency: r.currency, date: r.date, rate: `${BigInt(mm[1])}.${(mm[2] || '').padEnd(6, '0')}`, micro }); }
      const ruleData = (r: Json) => ({ ...r, conditions: r.conditions.map((c: Json) => c.field === 'accountId' ? { ...c, value: m(c.value) } : c),
        actions: r.actions.map((a: Json) => a.type === 'setCategory' ? { ...a, categoryId: m(a.categoryId) } : a.type === 'splitPercent' ? { ...a, parts: a.parts.map((p: Json) => ({ ...p, categoryId: m(p.categoryId) })) } : a) });
      for (const r of b.rules) { const e = create(h, 'rule', { ...ruleData(r), __noLimits: true }); map.set(r.id, e.data.id); }
      const txd = (t: Json) => ({ ...t, accountId: m(t.accountId), toAccountId: mo(t.toAccountId), splits: (t.splits || []).map((s: Json) => ({ ...s, categoryId: m(s.categoryId) })) });
      for (const r of b.recurring) { const e = create(h, 'recurring', { ...r, template: txd(r.template), __noLimits: true }); map.set(r.id, e.data.id); }
      const mem = new Set(h.members.map(x => x.userId));
      for (const t of b.transactions) {
        const sh = t.shared && [t.shared.paidBy, ...t.shared.parts.map((p: Json) => p.userId)].every((x: string) => mem.has(x)) ? { ...t.shared, parts: t.shared.parts.map((p: Json) => { const q = { ...p }; delete q.share; return q; }) } : null;
        const e = create(h, 'transaction', { ...txd(t), shared: sh, __recurringId: mo(t.recurringId), __bankId: t.bankId ?? null, __pending: !!t.pending, __noRules: true });
        if (e.data.recurringId) h.generated.add(`${e.data.recurringId}|${e.data.date}`); map.set(t.id, e.data.id);
      }
      for (const x of b.budgets) create(h, 'budget', { ...x, categoryId: m(x.categoryId) });
      for (const x of b.settlements) if (mem.has(x.from) && mem.has(x.to)) create(h, 'settlement', x);
    });
  } catch (e) { hhs.delete(h.id); throw e; }
  return { id: h.id, name: h.name, baseCurrency: h.baseCurrency, role: 'owner', timezone: h.timezone };
}

// ---- маршруты v4 внутри бюджета ----
function ifMatch(h: HH, e: Ent) {
  const im = REQ_HEADERS['if-match']; if (!im) return;
  const et = etagOf(pub(h, e)); if (im !== et) throw new ApiErr(412, 'PRECONDITION_FAILED', 'etag');
}
const etagOf = (b: Json) => `"${createHash('sha1').update(JSON.stringify(b)).digest('hex')}"`;
async function route4(method: string, seg: string[], q: URLSearchParams, body: Json, u: User, h: HH, role: string): Promise<[number, Json] | null> {
  const R = (s: number, b: Json): [number, Json] => [s, b];
  const owner = () => { if (role !== 'owner') throw new ApiErr(403, 'FORBIDDEN'); };
  if (seg.length === 0 && method === 'PATCH') {
    owner(); const nn = body?.name !== undefined ? name(body.name) : h.name; const tz = body?.timezone !== undefined ? body.timezone : h.timezone; if (!validTz(tz)) throw V('timezone');
    const ar = body?.autoRecurring ?? h.autoRecurring; if (typeof ar !== 'boolean') throw V('autoRecurring');
    h.name = nn; h.timezone = tz; const turnOn = ar && !h.autoRecurring; h.autoRecurring = ar; if (turnOn) { h.lastAuto = null; schedTick(); }
    return R(200, hhView(h, role));
  }
  if (seg[0] === 'audit' && method === 'GET') {
    owner();
    if (seg[1] === 'verify') { let prev = '0'.repeat(64); for (const e of h.audit) { const c = { ...e }; delete c.hash; if (c.prevHash !== prev || createHash('sha256').update(prev + '\n' + canon(c)).digest('hex') !== e.hash) return R(200, { ok: false, brokenAt: e.n }); prev = e.hash; } return R(200, { ok: true, last: h.audit.length }); }
    const after = Number(q.get('after') ?? 0), lim = Number(q.get('limit') ?? 100); if (!Number.isInteger(after) || after < 0 || !Number.isInteger(lim) || lim < 1 || lim > 1000) throw V('paging');
    return R(200, { entries: h.audit.slice(after, after + lim).map(e => deletedUsers.has(e.actor) ? { ...e, actor: 'deleted-user' } : e), last: h.audit.length });
  }
  if (seg[0] === 'snapshot' && method === 'GET') { const n = Number(q.get('seq')); if (!Number.isInteger(n) || n < 0 || n > h.seq) throw V('seq'); return R(200, snapshot(h, n)); }
  if (seg[0] === 'undo' && method === 'POST') return R(200, undo(h, body?.seq, role));
  if (seg[0] === 'tags' && method === 'GET') { const m = new Map<string, number>(); for (const e of live(h, 'transaction')) for (const t of e.data.tags) m.set(t, (m.get(t) || 0) + 1);
    return R(200, [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : 1))); }
  if (seg[0] === 'rules' && seg[1] === 'apply' && method === 'POST') {
    if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN');
    if (!validDate(body?.from) || !validDate(body?.to)) throw V('range'); const dry = body.dryRun ?? true; if (typeof dry !== 'boolean') throw V('dryRun');
    const txs = live(h, 'transaction').filter(e => e.data.date >= body.from && e.data.date <= body.to).sort(txCmp);
    const matched = txs.map(e => ({ e, after: applyRules(h, e.data) })).filter(x => x.after !== x.e.data && FIELDS.transaction.some(f => JSON.stringify(x.after[f]) !== JSON.stringify(x.e.data[f])));
    const out = matched.map(x => ({ transactionId: x.e.data.id, before: pub(h, x.e), after: { ...pub(h, x.e), ...x.after, id: x.e.data.id, version: x.e.data.version } }));
    if (!dry) withCtx(CTX.actor, 'rules', () => { for (const x of matched) applyPatch(h, x.e, { splits: x.after.splits, payee: x.after.payee, note: x.after.note, tags: x.after.tags }, true); });
    if (!dry) out.forEach((o, i) => (o.after = pub(h, matched[i].e)));
    return R(200, { matched: out });
  }
  if (seg[0] === 'search' && method === 'GET') return R(200, search(h, q));
  if (seg[0] === 'settle') {
    if (seg.length === 1 && method === 'GET') return R(200, settle(h));
    if (seg[1] === 'payments') {
      if (seg.length === 2 && method === 'GET') return R(200, live(h, 'settlement').sort((a, b) => a.data.date < b.data.date ? -1 : a.data.date > b.data.date ? 1 : a.order - b.order).map(e => pub(h, e)));
      writer(role);
      if (seg.length === 2 && method === 'POST') { const d = { ...(body || {}) }; delete d.createdBy; return R(201, pub(h, create(h, 'settlement', { ...d, createdBy: u.id }, d.id))); }
      if (seg.length === 3 && method === 'DELETE') { remove(h, get(h, 'settlement', seg[2])); return R(204, null); }
    }
  }
  if (seg[0] === 'webhooks') {
    owner(); if (LIMITS[effPlan(h)].assistantMessages === 0) throw new ApiErr(402, 'PLAN_REQUIRED', 'plan required');
    const view = (w: Json) => ({ id: w.id, url: w.url, events: w.events, active: w.active, createdAt: w.createdAt });
    const evs = (x: unknown) => { if (!Array.isArray(x) || !x.length || !x.every(e => e === '*' || HOOK_EVENTS.includes(e as string))) throw V('events'); return [...x] as string[]; };
    if (seg.length === 1 && method === 'POST') {
      if (!isStr(body?.url) || !/^https?:\/\/[^\s/]+/.test(body.url)) throw V('url'); const events = evs(body.events);
      if (h.hooks.length >= 5) throw new ApiErr(402, 'PLAN_LIMIT', 'plan limit', { limit: 'webhooks', max: 5 });
      const w = { id: randomUUID(), url: body.url, events, secret: randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''), active: true, createdAt: new Date(now()).toISOString(), queue: [] as Json[], inflight: false };
      h.hooks.push(w); return R(201, { ...view(w), secret: w.secret });
    }
    if (seg.length === 1 && method === 'GET') return R(200, h.hooks.map(view));
    const w = h.hooks.find(x => x.id === seg[1]); if (!w) throw NF('webhook');
    if (seg.length === 2 && method === 'PATCH') { if (body?.events !== undefined) w.events = evs(body.events); if (body?.active !== undefined) { if (typeof body.active !== 'boolean') throw V('active'); w.active = body.active; } return R(200, view(w)); }
    if (seg.length === 2 && method === 'DELETE') { h.hooks = h.hooks.filter(x => x !== w); return R(204, null); }
    if (seg[2] === 'deliveries' && seg.length === 3 && method === 'GET') { const st = q.get('status'); return R(200, w.queue.filter((d: Json) => !st || d.status === st).map((d: Json) => ({ eventId: d.ev.id, type: d.ev.type, status: d.status, attempts: d.attempts, lastStatus: d.lastStatus, lastError: d.lastError }))); }
    if (seg[2] === 'deliveries' && seg[4] === 'retry' && method === 'POST') {
      const d = w.queue.find((x: Json) => x.ev.id === seg[3]); if (!d) throw NF('event'); if (d.status !== 'dead') throw C409('NOT_RETRYABLE');
      w.queue = w.queue.filter((x: Json) => x !== d); w.queue.push({ ...d, status: 'pending', attempts: 0, nextAt: 0 }); w.active = true; return R(200, { ok: true });
    }
  }
  if (seg[0] === 'accounts' && seg[2] === 'bank-link' && seg.length === 3) {
    const a = get(h, 'account', seg[1]); const L = h.bankLinks.get(a.data.id);
    if (method === 'GET') { if (!L) throw NF('link'); return R(200, { accountId: L.accountId, linkId: L.linkId, bankAccountId: L.bankAccountId, status: 'linked', lastSyncAt: L.lastSyncAt, cursorSet: !!L.cursor }); }
    writer(role);
    if (method === 'DELETE') { if (!L) throw NF('link'); h.bankLinks.delete(a.data.id); return R(204, null); }
    if (method === 'POST') {
      if (!isStr(body?.publicToken) || !isStr(body?.bankAccountId)) throw V('body');
      if (L || [...h.bankLinks.values()].some(x => x.bankAccountId === body.bankAccountId)) throw C409('ALREADY_LINKED');
      limitCheck(h, 'bankLinks', h.bankLinks.size + 1);
      const [st, ex] = await ol('POST', '/v1/links', { publicToken: body.publicToken }); if (st !== 200) throw new ApiErr(400, 'BANK_ERROR', JSON.stringify(ex));
      const ba = ex.accounts.find((x: Json) => x.id === body.bankAccountId); if (!ba) throw V('bankAccountId'); if (ba.currency !== a.data.currency) throw V('currency');
      const nl = { accountId: a.data.id, linkId: ex.linkId, bankAccountId: ba.id, cursor: null, lastSyncAt: null, seen: new Map<string, string>() }; h.bankLinks.set(a.data.id, nl);
      return R(200, { accountId: nl.accountId, linkId: nl.linkId, bankAccountId: nl.bankAccountId, status: 'linked' });
    }
  }
  if (seg[0] === 'bank' && seg[1] === 'sync' && method === 'POST') { writer(role); return R(200, await bankSync(h)); }
  if (seg[0] === 'transfer-ownership' && method === 'POST') {
    owner(); const x = h.members.find(y => y.userId === body?.userId); if (!x || x.userId === u.id) throw NF('member');
    const me = h.members.find(y => y.userId === u.id)!; const b1 = { ...me }, b2 = { ...x }; me.role = 'editor'; x.role = 'owner';
    h.members = [x, ...h.members.filter(y => y !== x)];
    memberChanged(h, u.id, b1, { ...me }); memberChanged(h, x.userId, b2, { ...x }); return R(200, hhView(h, 'editor'));
  }
  if (seg[0] === 'leave' && method === 'POST') { if (role === 'owner') throw C409('OWNER_MUST_TRANSFER'); removeMember(h, u.id); return R(204, null); }
  if (seg[0] === 'backup' && method === 'GET') { owner(); return R(200, backup(h)); }
  return null;
}

// ---- планировщик ----
function schedTick() {
  for (const h of hhs.values()) {
    planCheck(h);
    if (!h.autoRecurring) continue; const t = todayOf(h); if (h.lastAuto === t) continue;
    withCtx('system', 'scheduler', () => { try { runRecurring(h, t); } catch (e) { if (!(e instanceof ApiErr)) throw e; } }); h.lastAuto = t;
  }
}
setInterval(schedTick, 300);

// ---- платформа: идемпотентность, лимит частоты, ETag ----
let RESP_HEADERS: Record<string, string> = {}; let REQ_HEADERS: http.IncomingHttpHeaders = {};
const idemStore = new Map<string, Json>();
const rateWin = new Map<string, number[]>(); const loginFails = new Map<string, number[]>();
const RATE_LIMIT = Number(process.env.RATE_LIMIT || 600);
function userIdOf(authz: string | undefined): string | null { try { return auth(authz).id; } catch { return null; } }
