import { route, ok } from '../http.js';
import { reqMonth } from '../lib/validate.js';
import { cashflow, categoriesReport, networth } from '../reports.js';

export function registerReportRoutes(): void {
  const H = '/api/households/:hid';
  route('GET', `${H}/reports/cashflow`, (r) => ok(cashflow(r.ctx, r.query)));
  route('GET', `${H}/reports/networth`, (r) => ok(networth(r.ctx, r.query)));
  route('GET', `${H}/reports/categories`, (r) => ok(categoriesReport(r.ctx, reqMonth(r.query.get('month')))));
}
