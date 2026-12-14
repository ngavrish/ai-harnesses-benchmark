import { test } from '@playwright/test';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900111-001';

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
 * в том же воркере, поэтому каждому повтору нужен свой приглашаемый.
 * @returns Метка вида r<повтор>.
 */
function buildRepeatTag(): string {
  const info = test.info();
  return `r${info.repeatEachIndex + info.retry * 100}`;
}

/**
 * Данные кейса AA-900111-001: телефон и переключатель "Display phone in emails" в ELD
 * (портал флит-менеджера, "Fleet Manager App Information") не влияют на те же настройки в AA.
 * Настройки AA и ELD — общие данные учётки TECH_A, поэтому тест помечен @serial,
 * а исходные значения возвращаются в Cleanup.
 */
export const ELD_PHONE_NO_AA_EFFECT = {
  caseId: CASE_ID,
  title: 'Изменение телефона и переключателя в ELD не влияет на аналогичную настройку в AA @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'ELD в вебе — портал FLEET MANAGER ("Fleet Manager App Information", /eld/wp/company); ' +
          'выбор портала действует на всю сессию, поэтому "отдельная вкладка" — отдельная сессия браузера. ' +
          'Если переключатель ELD выключен, подготовка включает его, чтобы шаг 1 его выключал. ' +
          'Письма на MAIL_DOMAIN не приходят в ящик IMAP, поэтому приглашаемый — ' +
          '+aa900111-emp-r<повтор>-<метка прогона> на домене MAIL_IMAP_USER.',
      },
    ],
  },
  readEnv,
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readEnv('WEB_BASE_URL'),
      email: readEnv('TECH_A_EMAIL'),
      password: readEnv('TECH_A_PASSWORD'),
    };
  },
  /**
   * Email приглашаемого эмплои.
   * @returns Адрес приглашаемого с меткой прогона и повтора.
   */
  buildInviteeEmail(): string {
    return createRunEmail(`aa900111-emp-${buildRepeatTag()}`);
  },
  /** "Contact phone" в AA, который задаёт подготовка. */
  aaPhone: '+12025550111',
  /** Новый телефон в ELD (шаг 1). */
  eldPhone: '+12025550112',
  /** Телефоны по умолчанию: восстанавливаются, если прошлый прогон оставил номер кейса. */
  defaultPhones: { aa: '+11231231231', eld: '+12015550123' },
  portals: { technician: 0, fleetManager: 1 },
  testTimeoutMs: 600_000,
  loginTimeoutMs: 60_000,
  /** Задержка app-button: клик раньше 300 мс после отрисовки кнопки теряется. */
  buttonClickDelayMs: 300,
  routes: {
    onboarding: '/wp/onboarding',
    aaInformation: '/wp/settings/technician-app-information',
    eldInformation: '/eld/wp/company',
    manageEmployees: '/wp/companyEmployee',
  },
  api: {
    aaSave: { method: 'PUT', path: '/api/company/technicianAppInformation' },
    aaDisplayPhone: { method: 'PATCH', path: '/api/company/supportSettings/displayPhoneInEmails' },
    eldSave: { method: 'PUT', path: '/api/eld/company' },
    eldDisplayPhone: { method: 'PUT', path: '/api/eld/company/supportSettings/displayPhone' },
    employeeList: { method: 'GET', path: '/api/companyEmployee/list' },
  },
  invitee: {
    firstName: 'AA-900111',
    lastName: 'employee',
  },
  texts: {
    accessNow: 'Access now',
    logIn: 'Log in',
    gotIt: 'Got it!',
    overview: /^\s*Overview\s*$/i,
    phone: 'Contact phone',
    displayPhone: 'Display phone in emails',
    editAaInformation: 'Edit information',
    editEldCompany: 'Edit company',
    save: 'Save',
    inviteEmployee: 'Invite employee',
    sendInvitation: 'Send invitation',
    deleteInvite: 'Delete invite',
  },
  /** Кнопки подтверждения удаления в модальном окне (если стенд его показывает). */
  confirmDeleteButton: /^\s*(?:Delete|Yes|Confirm|OK)\s*$/i,
  mail: {
    inviteSubject: /^\s*You were invited to join\b/i,
    /** Фраза контактов письма: "…, or call <телефон>". */
    callPhrase: String.raw`\bcall\s+`,
    waitMs: 180_000,
    pollIntervalMs: 10_000,
    /** Критерий IMAP SINCE — по дате, поэтому письма ищутся за сутки до отправки. */
    lookbackMs: 24 * 60 * 60 * 1000,
  },
  cleanupTimeoutMs: 90_000,
  /** Пункт Expected results; номер пункта входит в название шагов проверки. */
  expected: {
    displayPhone: '4.1 Переключатель "Display phone in emails" в AA включён.',
    phone: '4.1 "Contact phone" в AA — "+12025550111".',
    mailAaPhone: '4.1 Письмо содержит телефон AA ("call +12025550111").',
    mailNoEldPhone: '4.1 Письмо не содержит телефон ELD (+12025550112).',
  },
};
