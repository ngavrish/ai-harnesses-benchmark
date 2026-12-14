import { test } from '@playwright/test';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900042-001';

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
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900042[-N]-<метка прогона> на домене ящика IMAP.
 * Удалённый логин не восстанавливается, поэтому номер учитывает повтор и перезапуск теста.
 * @param attempt — Номер запасного адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const info = test.info();
  const number = info.repeatEachIndex * 100 + info.retry * 10 + attempt;
  return createRunEmail(number > 1 ? `aa900042-${number}` : 'aa900042');
}

/**
 * Вычисляет ближайший плановый запуск джобы DeleteUserAccounts (ежедневно в 08:00 UTC) после момента.
 * @param from — Момент удаления логина.
 * @returns Время ближайшего запуска.
 */
function getNextJobRun(from: Date): Date {
  const run = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 8));
  if (run.getTime() <= from.getTime()) run.setUTCDate(run.getUTCDate() + 1);
  return run;
}

/** Данные кейса AA-900042-001: удаление логина с аккаунтами техника и флит-менеджера и джоба DeleteUserAccounts. */
export const DELETE_LOGIN_ALL_ACCOUNTS = {
  caseId: CASE_ID,
  title:
    'Удаление логина со всеми аккаунтами удаляет доступ и завершает очистку джобой DeleteUserAccounts',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется на адресе ' +
          'MAIL_IMAP_USER с меткой +aa900042[-N]-<метка прогона>; удалённый логин не восстанавливается, ' +
          'поэтому каждый прогон берёт свободный адрес (Cleanup кейса: "используйте другой Email").',
      },
    ],
  },
  buildEmail,
  readEnv,
  getNextJobRun,
  /** Таймаут подготовки и шагов 1–10: регистрация, письмо, форма техника, два браузера. */
  testTimeoutMs: 720_000,
  /** Ожидание загрузки страниц портала и переходов после удаления логина. */
  pageLoadTimeoutMs: 60_000,
  form: {
    name: 'AA-900042 tech',
    phone: '+12025550142',
  },
  routes: {
    login: /\/account\/login/,
    loginInfo: '/wp/loginInfo',
    logs: '/eld/wp/logs',
    customers: /\/wp\/customers(\?|$)/,
  },
  roles: {
    technician: 'technician',
    fleetManager: /fleetmanager/i,
  },
  infoRequest: { path: '/api/web-application/operation/info', method: 'GET' },
  deleteUserRequest: { path: '/api/web-application/operation/delete-user', method: 'POST' },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  unknownLoginCode: '401.0.10',
  loginCodes: { ok: 'OK' },
  texts: {
    loginInfo: 'Login info',
    deleteLogin: 'Delete login',
    confirm: 'Confirm',
    gotIt: 'Got it',
    technician: /^\s*Technician\s*$/,
    fleetManager: /^\s*Fleet Manager\s*$/,
    loginHeader: /^\s*LOG IN TO EZ LYNK\s*$/i,
    deleteModalTitle: /^\s*Download your data and delete login\s*$/,
    confirmationTitle: /^\s*CONFIRMATION\s*$/i,
    errorTip: 'Please check your email address and password',
  },
  /** Второй этап удаления: таблица БД стенда и ежедневная джоба. */
  job: {
    name: 'DeleteUserAccounts',
    table: '[dbo].[DeleteUserAccount]',
    connectionEnv: 'AA_DB_CONNECTION_STRING',
    driverModule: 'mssql',
    /** Запас после 08:00 UTC на выполнение джобы. */
    graceMs: 30 * 60_000,
    pollIntervalMs: 60_000,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    deleteModal:
      '3.1 Открывается полноэкранное модальное окно "Download your data and delete login".',
    confirmationModal:
      '4.1 Открывается модальное окно "Confirmation" с полем "Password" и кнопкой "Confirm".',
    loginDeleted:
      '6.1 Данные для авторизации и все аккаунты пользователя удаляются на первом этапе.',
    signedOut: '6.2 Пользователь выходит из системы.',
    loginPage: '6.3 Открывается страница "LOG IN TO EZ LYNK".',
    otherSessions:
      '6.4 Все активные сессии удалённого пользователя в других аккаунтах становятся недействительными.',
    noSession: '9.1 Аутентифицированная сессия не создаётся.',
    errorIcon: '9.2 В поле "Email" отображается круглая иконка (!).',
    errorTip: '10.1 Отображается тултип "Please check your email address and password".',
    jobRun: '11.1 Джоба "DeleteUserAccounts" запускает второй этап удаления в 08:00 UTC.',
    completed:
      '12.1 Для всех относящихся к удалённому пользователю записей в [dbo].[DeleteUserAccount] установлено "IsCompleted" = 1.',
    notProcessing: '12.2 Для этих записей установлено "IsProcessing" = 0.',
    noError: '12.3 Для этих записей установлено "HasError" = 0.',
  },
};
