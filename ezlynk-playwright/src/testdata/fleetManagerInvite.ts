import { createRunEmail, createRunName } from './runData.js';
const CASE_ID = 'AA-900810-001';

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

/** Данные кейса AA-900810-001: приглашение эмплои на Email флит-менеджера отправляет письмо о регистрации. */
export const FLEET_MANAGER_INVITE = {
  caseId: CASE_ID,
  title: 'Приглашение на Email флит-менеджера отправляет письмо о регистрации эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, а данные теста не должны пересекаться между прогонами, ' +
          'поэтому флит-менеджер кейса регистрируется в Preconditions на адресе MAIL_IMAP_USER с меткой ' +
          '+aa900810-fm-<метка прогона> (заявка PREP-NEW-810 выполняется через веб).',
      },
    ],
  },
  readEnv,
  /** Метка адреса флит-менеджера кейса (адрес строит createRunEmail). */
  emailTag: 'aa900810-fm',
  /**
   * Строит адрес флит-менеджера кейса: {{MAIL_LOCAL}}+aa900810-fm-<метка прогона> на домене ящика IMAP.
   * @returns Адрес флит-менеджера.
   */
  buildFleetManagerEmail: (): string => createRunEmail('aa900810-fm'),
  /** Таймаут теста: регистрация флит-менеджера, приглашение и ожидание письма. */
  testTimeoutMs: 900_000,
  /** Ожидание порталов: переход между порталами на стенде занимает до минуты. */
  portalLoadTimeoutMs: 180_000,
  /** Задержка app-button: клик раньше 300 мс после отрисовки кнопки теряется. */
  buttonClickDelayMs: 300,
  routes: {
    fleetPortal: '/eld/wp/',
    fleetManagerCreate: '/eld/wp/fleet-manager/create',
  },
  confirmFleetManagerRequest: {
    path: '/api/web-application/operation/confirm-eldfleetmanager',
    method: 'POST',
  },
  roles: {
    /** Полноценный аккаунт флит-менеджера (не гостевой). */
    fleetManager: /^eldFleetManager$/,
    /** Любой аккаунт флит-менеджера (в том числе гостевой). */
    anyFleetManager: /^eldFleetManager/,
  },
  texts: {
    accessNow: 'Access now',
    submit: /^\s*Submit\s*$/,
    closeModal: /^\s*Close\s*$/,
    subscriptionNotActive: /subscription not active/i,
  },
  /** Форма "PLEASE FILL IN YOUR ACCOUNT INFO" флит-менеджера кейса. */
  fleetForm: {
    firstName: 'AA-900810',
    lastName: 'fleet',
    /**
     * Название перевозчика с меткой прогона.
     * @returns Название перевозчика.
     */
    buildCarrierName: (): string => createRunName('AA-900810 fleet'),
    address: '100 Congress Avenue',
    timeZone: 'Central Time UTC -6/-5',
    city: 'Austin',
    /** Начало названия штата вводится посимвольно: список штатов фильтруется по вводу с клавиатуры. */
    stateQueryStart: 'Te',
    stateQueryLastKey: 'x',
    state: 'Texas (TX)',
    zipCode: '73301',
    /**
     * Номер USDOT перевозчика: семь цифр от текущего времени.
     * @returns Номер USDOT.
     */
    buildUsdotNumber: (): string => String(1_000_000 + (Date.now() % 9_000_000)),
    usaCycleRule: 'USA 70-hour/8-day cycle',
  },
  invitee: {
    firstName: 'AA-900810',
    lastName: 'fleet',
  },
  inviteMail: {
    /** Тема письма-приглашения эмплои ("You were invited to join ..."); остальные письма адресату не учитываются. */
    subject: /invit/i,
    /** Признак письма о регистрации эмплои: приглашение присоединиться и кнопка "Complete registration". */
    registrationText: /invited to join[\s\S]*complete\s+registration/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    invitationListed:
      '3.1 Приглашение для Email {{MAIL_LOCAL}}+aa900810-fm@{{MAIL_DOMAIN}} отображается в "Manage Employees".',
    registrationMail:
      '4.1 В ящик приходит письмо о регистрации эмплои для {{MAIL_LOCAL}}+aa900810-fm@{{MAIL_DOMAIN}}.',
  },
};
