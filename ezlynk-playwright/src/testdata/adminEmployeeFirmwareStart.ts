import { readRunTag } from './runData.js';
const CASE_ID = 'AA-901352-001';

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
 * Строит адрес сотрудника поддержки кейса {{MAIL_LOCAL}}+aa901352-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой» на домене MAIL_IMAP_USER
 * приходят в тот же ящик.
 * @returns Адрес сотрудника поддержки кейса.
 */
function buildEmployeeEmail(): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  return `${local}+aa901352-${readRunTag()}@${domain}`;
}

/** Данные кейса AA-901352-001: вход сотрудника поддержки с доступом "Full" открывает "Firmware Versions". */
export const ADMIN_EMPLOYEE_FIRMWARE_START = {
  caseId: CASE_ID,
  title:
    'Вход сотрудника поддержки с доступом "Full" открывает "Firmware Versions" на вкладке "AUTO AGENT 3"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому сотрудник поддержки кейса ' +
          'приглашается на адрес MAIL_IMAP_USER с меткой +aa901352-<метка прогона>.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение, письмо (до 5 минут), приём приглашения, вход. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц портала и страницы входа. */
  pageLoadTimeoutMs: 60_000,
  /** Задержка app-button (300 мс) с запасом 100 мс, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: 400,
  routes: {
    login: '/account/login',
    portal: '/wp/',
    employeeList: '/wp/adminEmployee/list',
  },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  employeeListRequest: { path: '/api/admin/adminEmployee/list', method: 'GET' },
  inviteRequest: { path: '/api/admin/adminEmployee/invite', method: 'POST' },
  deleteEmployeeRequest: { pathPrefix: '/api/admin/adminEmployee/', method: 'DELETE' },
  infoRequestPath: '/api/web-application/operation/info',
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  /** Алиас роли сотрудника поддержки с доступом "Full". */
  employeeRole: 'adminEmployeeFull',
  /** Имя сотрудника поддержки в форме приёма приглашения (обязательное, ASCII). */
  employeeName: 'AA-901352 support',
  inviteMail: {
    /** Текст ссылки письма-приглашения, ведущей на завершение регистрации. */
    button: /complete|confirm|regist|accept|join/i,
    /** Запасной признак ссылки приглашения в адресе. */
    href: /confirmEmail/i,
    /** Ожидание письма: до 5 минут. */
    waitMs: 300_000,
    pollIntervalMs: 10_000,
    /** Число попыток подключения IMAP (сбой сети к почтовому серверу случается). */
    imapAttempts: 3,
    /** Запас по дате поиска писем до отправки приглашения. */
    sinceOffsetMs: 24 * 60 * 60 * 1000,
  },
  /** Предельное число юридических документов мастера после "Proceed" (на стенде два). */
  maxLegalDocuments: 4,
  texts: {
    logIn: 'Log in',
    logOut: 'Log out',
    proceed: /^\s*Proceed\s*$/,
    full: /^\s*Full\s*$/,
    sendInvitation: 'Send invitation',
    deleteEmployee: 'Delete employee',
    employeeSearch: 'Search by name, email',
    deleteModalTitle: /Delete this employee\?/i,
    deleteConfirm: /^\s*Delete\s*$/,
    completed: /You.ve successfully completed the registration/i,
    firmwareVersions: /^\s*Firmware Versions\s*$/,
    /** В DOM "Auto Agent 3 (N)", заглавными вкладка отображается через CSS text-transform. */
    autoAgent3Tab: /^\s*AUTO AGENT 3\b/i,
  },
  /** Адрес вкладки "AUTO AGENT 3" страницы "Firmware Versions". */
  firmwareUrl: /\/wp\/firmware\/history\/version\/3(\?|$)/,
  /** Ссылка вкладки "AUTO AGENT 3". */
  autoAgent3Href: /\/wp\/firmware\/history\/version\/3$/,
  /** Класс активной вкладки и активного пункта боковой панели. */
  activeLinkClass: /\bactive\b/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    firmware: '1.1 Открывается страница "Firmware Versions" (вкладка "AUTO AGENT 3").',
  },
};
