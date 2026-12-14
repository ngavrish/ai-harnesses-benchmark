// Цикломатическая сложность функций (McCabe) и дублирование по TS-исходникам сервера.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ts = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hidden', 'api') + '/')('typescript');
const root = process.argv[2]; const files = [];
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
  if (e.isDirectory()) { if (!['node_modules', 'dist', 'test', 'tests', '__tests__', 'coverage'].includes(e.name)) walk(p); }
  else if (/\.(ts|mts)$/.test(e.name) && !/\.(test|spec)\./.test(e.name) && !e.name.endsWith('.d.ts')) files.push(p); } };
walk(root);
const fns = []; let loc = 0; const win = new Map(); const W = 6;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8'); const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true);
  const lines = src.split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('//') && !s.startsWith('*') && !s.startsWith('/*') && !s.startsWith('import ')); loc += lines.length;
  for (let i = 0; i + W <= lines.length; i++) { const h = crypto.createHash('md5').update(lines.slice(i, i + W).join('\n')).digest('hex'); if (lines.slice(i, i + W).join('').length < 120) continue; win.set(h, (win.get(h) || 0) + 1); }
  const isFn = n => ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isConstructorDeclaration(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n);
  const cc = fn => { let c = 1; const v = n => { if (n !== fn && isFn(n)) return;
      switch (n.kind) { case ts.SyntaxKind.IfStatement: case ts.SyntaxKind.ForStatement: case ts.SyntaxKind.ForInStatement: case ts.SyntaxKind.ForOfStatement: case ts.SyntaxKind.WhileStatement: case ts.SyntaxKind.DoStatement: case ts.SyntaxKind.CaseClause: case ts.SyntaxKind.CatchClause: case ts.SyntaxKind.ConditionalExpression: c++; break;
        case ts.SyntaxKind.BinaryExpression: { const k = n.operatorToken.kind; if (k === ts.SyntaxKind.AmpersandAmpersandToken || k === ts.SyntaxKind.BarBarToken || k === ts.SyntaxKind.QuestionQuestionToken) c++; } }
      ts.forEachChild(n, v); }; ts.forEachChild(fn, v); return c; };
  const visit = n => { if (isFn(n)) { const s = sf.getLineAndCharacterOfPosition(n.getStart()).line, e = sf.getLineAndCharacterOfPosition(n.getEnd()).line; fns.push({ cc: cc(n), len: e - s + 1 }); } ts.forEachChild(n, visit); };
  visit(sf);
}
const ccs = fns.map(f => f.cc).sort((a, b) => a - b); const q = p => ccs[Math.min(ccs.length - 1, Math.floor(ccs.length * p))];
let dupWin = 0, tot = 0; for (const v of win.values()) { tot += v; if (v > 1) dupWin += v; }
console.log(JSON.stringify({ files: files.length, loc, functions: fns.length, ccMean: +(ccs.reduce((a, b) => a + b, 0) / ccs.length).toFixed(2), ccP95: q(0.95), ccMax: ccs[ccs.length - 1],
  over15: fns.filter(f => f.cc > 15).length, over30: fns.filter(f => f.cc > 30).length, longFns100: fns.filter(f => f.len > 100).length, dupPct: +(100 * dupWin / Math.max(1, tot)).toFixed(1) }));
