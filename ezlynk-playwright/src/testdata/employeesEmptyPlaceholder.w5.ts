import { test } from '@playwright/test';
import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-900793-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит метку повтора теста: метка прогона одна на воркер, а --repeat-each повторяет тест
 * в том же воркере, поэтому каждому повтору нужен свой техник без эмплои.
 * @returns Метка вида r<повтор>.
 */
function buildRepeatTag(): string {
  const info = test.info();
  return `r${info.repeatEachIndex + info.retry * 100}`;
}

/** Данные кейса AA-900793-001: плейсхолдер "No employees" у техника без эмплои. */
export const EMPLOYEES_EMPTY_PLACEHOLDER = {
  caseId: CASE_ID,
  title: 'Без эмплои "Manage Employees" показывает плейсхолдер',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник берётся на домене ' +
          'MAIL_IMAP_USER через createRunEmail: +aa900793-r<повтор>[-N]-<метка прогона>.',
      },
    ],
  },
  readEnv,
  /**
   * Email техника кейса; -N (с 2) — запасные адреса, если прежний логин непригоден.
   * @param attempt — Номер адреса, начиная с 1.
   * @returns Email техника.
   */
  buildTechnicianEmail(attempt: number): string {
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900793-${buildRepeatTag()}${suffix}`);
  },
  maxEmailAttempts: 5,
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  testTimeoutMs: 600_000,
  /** Ожидание загрузки страниц портала: после "Access now" стенд долго показывает пустую "/". */
  pageLoadTimeoutMs: 60_000,
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    technicianCreate: '/wp/technician/create',
    manageEmployees: '/wp/companyEmployee',
  },
  /** Задержка app-button и пунктов меню: клик раньше 300 мс после отрисовки теряется. */
  buttonClickDelayMs: 300,
  customerListRequest: { path: '/api/Customer/list', method: 'GET' },
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  submitRequest: { path: '/api/web-application/operation/confirm-technician', method: 'POST' },
  roles: { technician: 'technician' },
  /** Регистрационная форма техника ("Fill in to complete the registration"). */
  form: {
    name: 'AA-900793 tech',
    phone: '+12025550793',
  },
  texts: {
    gotIt: 'Got it!',
    settings: /^\s*Settings\b/,
    manageEmployees: 'Manage Employees',
    placeholderTitle: 'No employees',
    placeholderMessage:
      'Your company doesn\'t have any employees. Click "Invite employee" button above to get started.',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    placeholder:
      '1.1 Отображается плейсхолдер "No employees" с текстом "Your company doesn\'t have any employees. ' +
      'Click "Invite employee" button above to get started.".',
  },
};
