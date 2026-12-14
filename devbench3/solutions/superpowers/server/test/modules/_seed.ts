/** Fast bulk seeding of transactions directly into `ent` (perf tests only; bypasses store/audit). */
import crypto from 'node:crypto';
import type { App } from '../../src/app.js';
import { writeTx } from '../../src/db.js';
import { rebuildQueryIndex } from '../../src/modules/query/qindex.js';

const PAYEES = ['Lidl', 'Aldi', 'Uber', 'Shell', 'Amazon', 'Netflix', 'Café Roma', 'Магазин', 'Rent Co', 'Gym'];
const NOTES = ['', '', 'weekly', 'gift for mom', 'business trip', ''];

export function seedTxns(
  app: App,
  hid: string,
  n: number,
  opts: { accounts: string[]; expenseCats: string[]; incomeCats: string[]; startDate?: string; days?: number },
): void {
  const start = Date.parse((opts.startDate ?? '2017-01-01') + 'T00:00:00Z');
  const days = opts.days ?? 3650;
  const db = app.db;
  const ins = db.prepare(
    `INSERT INTO ent(hid, type, id, data, version, deleted, seq, k_date, k_acc, k_acc2, k_amount, k_amount2, k_kind, k_text) VALUES (?, 'transaction', ?, ?, 1, 0, 0, ?, ?, NULL, ?, NULL, ?, ?)`,
  );
  let i = 0;
  while (i < n) {
    writeTx(db, () => {
      for (let k = 0; k < 10000 && i < n; k++, i++) {
        const date = new Date(start + (i % days) * 86400000).toISOString().slice(0, 10);
        const type = i % 7 === 0 ? 'income' : 'expense';
        const amount = 100 + ((i * 7919) % 100000);
        const cats = type === 'income' ? opts.incomeCats : opts.expenseCats;
        const splits =
          i % 5 === 0 && cats.length > 1
            ? [
                { categoryId: cats[0], amount: Math.floor(amount / 2) },
                { categoryId: cats[1], amount: amount - Math.floor(amount / 2) },
              ]
            : [{ categoryId: cats[i % cats.length], amount }];
        const payee = PAYEES[i % PAYEES.length] + (i % 3 === 0 ? ` #${i % 97}` : '');
        const note = NOTES[i % NOTES.length];
        const tags = i % 4 === 0 ? ['food'] : i % 9 === 0 ? ['trip', 'work'] : [];
        const accountId = opts.accounts[i % opts.accounts.length];
        const id = crypto.randomUUID();
        const t = {
          id, type, date, accountId, amount, splits, toAccountId: null, toAmount: null, payee, note,
          recurringId: null, tags, shared: null, bankId: null, pending: false, version: 1,
        };
        ins.run(hid, id, JSON.stringify(t), date, accountId, amount, type, `${payee}\n${note}`.toLowerCase());
      }
    });
  }
  writeTx(db, () => rebuildQueryIndex(db, hid));
}

/** After a long synchronous seed the server may reset stale keep-alive sockets: burn one request. */
export async function settle(url: string): Promise<void> {
  for (let i = 0; i < 3; i++) {
    try {
      await fetch(url + '/api/health');
    } catch {
      /* retry */
    }
  }
}
