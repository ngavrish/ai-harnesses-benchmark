import { test } from '@playwright/test';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900045-001';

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
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900045[-N]-<метка прогона> на домене ящика IMAP.
 * Удалённый логин не восстанавливается, поэтому номер учитывает повтор и перезапуск теста.
 * @param attempt — Номер запасного адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const info = test.info();
  const number = info.repeatEachIndex * 100 + info.retry * 10 + attempt;
  return createRunEmail(number > 1 ? `aa900045-${number}` : 'aa900045');
}

/** Данные кейса AA-900045-001: удаление логина во втором браузере завершает сессию первого. */
export const DELETE_LOGIN_OTHER_BROWSER = {
  caseId: CASE_ID,
  title:
    'Удаление логина в другом браузере отображает "To continue, please log into EZ LYNK Cloud again"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется на адресе ' +
          'MAIL_IMAP_USER с меткой +aa900045[-N]-<метка прогона>; второй браузер — отдельный контекст Playwright.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Таймаут теста: регистрация, письмо подтверждения, форма техника и вход во втором браузере. */
  testTimeoutMs: 600_000,
  /** Ожидание загрузки страниц портала и переходов после удаления логина. */
  pageLoadTimeoutMs: 60_000,
  form: {
    name: 'AA-900045 tech',
    phone: '+12025550145',
  },
  routes: {
    login: /\/account\/login/,
    loginInfo: /\/wp\/loginInfo/,
    ecuProfiles: '/wp/ecuProfile/list/public',
  },
  deleteUserRequest: { path: '/api/web-application/operation/delete-user', method: 'POST' },
  unknownLoginCode: '401.0.10',
  loginCodes: { ok: 'OK' },
  texts: {
    loginInfo: /^\s*Login info\s*$/,
    deleteLogin: /^\s*Delete login\s*$/,
    deleteModalTitle: /^\s*Download your data and delete login\s*$/,
    confirmationTitle: /^\s*CONFIRMATION\s*$/i,
    confirm: /^\s*Confirm\s*$/,
    ok: /^\s*OK\s*$/i,
    expiredSession: 'To continue, please log into EZ LYNK Cloud again',
    loginHeader: /^\s*LOG IN TO EZ LYNK\s*$/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    deleteModal:
      '2.1 Открывается полноэкранное модальное окно "Download your data and delete login".',
    confirmationModal:
      '3.1 Открывается модальное окно "Confirmation" с полем "Password" и кнопкой "Confirm".',
    loginDeleted:
      '5.1 Данные для авторизации и все аккаунты пользователя удаляются на первом этапе.',
    secondLoginPage: '5.2 Во втором браузере открывается страница "LOG IN TO EZ LYNK".',
    expiredModal:
      '6.1 В первом браузере отображается модальное окно "To continue, please log into EZ LYNK Cloud again".',
    loginPage: '7.1 Открывается страница "LOG IN TO EZ LYNK".',
  },
};
