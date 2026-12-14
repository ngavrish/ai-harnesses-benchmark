import { test } from '@playwright/test';
import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-900103-001';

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
 * в том же воркере, поэтому каждому повтору нужен свой логин и свой приглашаемый.
 * @returns Метка вида r<повтор>.
 */
function buildRepeatTag(): string {
  const info = test.info();
  return `r${info.repeatEachIndex + info.retry * 100}`;
}

/** Данные кейса AA-900103-001: письмо-приглашение эмплои с именем техника и ссылкой регистрации. */
export const EMPLOYEE_INVITE_MAIL_CONTENTS = {
  caseId: CASE_ID,
  title:
    'Приглашение эмплои отправляет письмо с именем техника и ссылкой подтверждения регистрации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник и приглашаемый берутся ' +
          'на домене MAIL_IMAP_USER через createRunEmail: +aa900103-r<повтор>[-N]-<метка прогона> ' +
          'и +aa900103-emp-r<повтор>-<метка прогона>; "Name displayed" — с меткой прогона.',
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
    return createRunEmail(`aa900103-${buildRepeatTag()}${suffix}`);
  },
  /**
   * Email приглашаемого эмплои.
   * @returns Адрес приглашаемого с меткой прогона.
   */
  buildInviteeEmail(): string {
    return createRunEmail(`aa900103-emp-${buildRepeatTag()}`);
  },
  maxEmailAttempts: 5,
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  testTimeoutMs: 600_000,
  /** Ожидание загрузки страницы регистрации эмплои по ссылке из письма. */
  pageLoadTimeoutMs: 120_000,
  /** Задержка app-button: клик раньше 300 мс после отрисовки кнопки теряется. */
  buttonClickDelayMs: 300,
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    technicianCreate: '/wp/technician/create',
    appInformation: '/wp/settings/technician-app-information',
    manageEmployees: '/wp/companyEmployee',
  },
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  submitRequest: { path: '/api/web-application/operation/confirm-technician', method: 'POST' },
  roles: { technician: 'technician' },
  /** Регистрационная форма техника ("Fill in to complete the registration"). */
  form: {
    name: createRunName('AA-900103 tech'),
    phone: '+12025550103',
  },
  invitee: {
    firstName: 'AA-900103',
    lastName: 'Employee',
  },
  texts: {
    gotIt: 'Got it!',
    displayPhone: 'Display phone in emails',
    inviteEmployee: 'Invite employee',
    sendInvitation: 'Send invitation',
    deleteInvite: 'Delete invite',
  },
  /** Кнопки подтверждения удаления в модальном окне (если стенд его показывает). */
  confirmDeleteButton: /^\s*(?:Delete|Yes|Confirm|OK)\s*$/i,
  mail: {
    /** Тема письма-приглашения эмплои. */
    inviteSubject: /^\s*You were invited to join\b/i,
    /** Текст ссылки подтверждения регистрации в письме. */
    registrationLink: /complete\s+registration/i,
    /** Начало фразы приглашения: за ней следует имя (компания) техника. */
    invitePhrase: 'You were invited to join',
    /** Начало фразы контактов: "If you have questions, please contact <email>, or call <телефон>". */
    contactPhrase: 'please contact',
    /** Номер "Contact phone" +1 202 555 0103 в любом формате. */
    phonePattern: String.raw`(?:\+?1[\s.-]*)?\(?202\)?[\s.-]*555[\s.-]*0103\b`,
    waitMs: 180_000,
    pollIntervalMs: 10_000,
    /** Критерий IMAP SINCE — по дате, поэтому письма ищутся за сутки до отправки. */
    lookbackMs: 24 * 60 * 60 * 1000,
  },
  cleanupTimeoutMs: 90_000,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    modal: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    fields: '2.1 Поля содержат введённые имя, фамилию и тестовый Email.',
    mailReceived: '3.1 Приглашённый получает письмо-приглашение стать эмплои.',
    replyTo: '4.1 В "Reply-To" письма указан support email техника.',
    technicianName: '4.2 В тексте приглашения указано имя техника.',
    registrationLink: '4.3 В письме есть ссылка подтверждения регистрации.',
    contacts:
      '4.4 В контактах техника указан support email и телефон (переключатель "Display phone in emails" включён).',
    registrationPage: '5.1 Ссылка открывает процесс подтверждения регистрации эмплои.',
  },
};
