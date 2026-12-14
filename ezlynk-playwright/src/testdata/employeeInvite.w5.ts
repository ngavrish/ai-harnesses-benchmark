import { readRunTag } from './runData.w5.js';
const CASE_ID = 'AA-900812-001';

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
 * Строит Email приглашаемого: {{MAIL_LOCAL}}+aa900812-new-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой» на домене MAIL_IMAP_USER
 * приходят в тот же ящик (данные кейса — подготовка, context/README).
 * @returns Адрес приглашаемого с меткой прогона.
 */
function buildEmployeeEmail(): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  return `${local}+aa900812-new-${readRunTag()}@${domain}`;
}

/** Данные кейса AA-900812-001: приглашение эмплои на незанятый Email отправляет письмо о регистрации. */
export const EMPLOYEE_INVITE = {
  caseId: CASE_ID,
  title: 'Приглашение на незанятый Email отправляет письмо о регистрации эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому приглашаемый берётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900812-new-<метка прогона>.',
      },
    ],
  },
  buildEmployeeEmail,
  readEnv,
  /** Учётные данные и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readEnv('WEB_BASE_URL'),
      email: readEnv('TECH_A_EMAIL'),
      password: readEnv('TECH_A_PASSWORD'),
    };
  },
  /** Таймаут теста: вход, приглашение и ожидание письма. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц портала техника. */
  pageLoadTimeoutMs: 60_000,
  /** Задержка app-button: клик раньше 300 мс после отрисовки кнопки теряется. */
  buttonClickDelayMs: 300,
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    manageEmployees: '/wp/companyEmployee',
  },
  customerListRequest: { path: '/api/Customer/list', method: 'GET' },
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  inviteRequest: { path: '/api/company-employee/operation/invite', method: 'POST' },
  deleteEmployeeRequest: { pathPrefix: '/api/companyEmployee/', method: 'DELETE' },
  texts: {
    /** Доступное имя кнопки боковой панели удвоено ("Settings Settings"). */
    settingsMenu: /^\s*Settings\b/,
    manageEmployees: 'Manage Employees',
    gotIt: 'Got it!',
    /** Заголовок окна; верхний регистр "INVITE EMPLOYEE" задан стилями. */
    inviteTitle: /^\s*invite employee\s*$/i,
    sendInvitation: 'Send invitation',
    deleteInvite: 'Delete invite',
    deleteConfirm: /^\s*Delete\s*$/i,
  },
  invitee: {
    firstName: 'AA-900812',
    lastName: 'new',
  },
  inviteMail: {
    /** Доставка писем стенда в ящик Gmail иногда занимает больше 3 минут. */
    waitMs: 300_000,
    pollIntervalMs: 10_000,
    /** Признак письма о регистрации эмплои: приглашение присоединиться/зарегистрироваться. */
    registrationText: /invit|regist|join|sign ?up|complete/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    invitationListed:
      '3.1 Приглашение для Email {{MAIL_LOCAL}}+aa900812-new@{{MAIL_DOMAIN}} отображается в "Manage Employees".',
    registrationMail:
      '4.1 В ящик приходит письмо о регистрации эмплои для {{MAIL_LOCAL}}+aa900812-new@{{MAIL_DOMAIN}}.',
  },
};
