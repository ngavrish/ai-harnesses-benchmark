import { test } from '@playwright/test';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900109-001';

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

/** Данные кейса AA-900109-001: письмо-приглашение эмплои при выключенном "Display phone in emails". */
export const EMPLOYEE_INVITE_PHONE_MAIL = {
  caseId: CASE_ID,
  title:
    'При выключенном "Display phone in emails" письмо техника не содержит фразы о телефонной связи',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник и приглашаемый берутся ' +
          'на домене MAIL_IMAP_USER через createRunEmail: +aa900109-r<повтор>[-N]-<метка прогона> ' +
          'и +aa900109-emp-r<повтор>-<метка прогона>.',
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
    return createRunEmail(`aa900109-${buildRepeatTag()}${suffix}`);
  },
  /**
   * Email приглашаемого эмплои.
   * @returns Адрес приглашаемого с меткой прогона.
   */
  buildInviteeEmail(): string {
    return createRunEmail(`aa900109-emp-${buildRepeatTag()}`);
  },
  maxEmailAttempts: 5,
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  testTimeoutMs: 600_000,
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
    name: 'AA-900109 tech',
    phone: '+12025550109',
  },
  invitee: {
    firstName: 'AA-900109',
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
    waitMs: 180_000,
    pollIntervalMs: 10_000,
    /** Критерий IMAP SINCE — по дате, поэтому письма ищутся за сутки до отправки. */
    lookbackMs: 24 * 60 * 60 * 1000,
  },
  /**
   * Фраза о связи с техником по телефону и номер "Contact phone" (+1 202 555 0109 в любом формате).
   * По ответам заказчика (04.12.2026) с телефоном блок контактов дополняется ", or call <номер>";
   * поэтому запрещено любое упоминание телефона или звонка и сам номер.
   */
  phoneContactPattern: /\b(?:phone|telephone|call|calling)\b|\(?202\)?[\s.-]*555[\s.-]*0109/i,
  cleanupTimeoutMs: 90_000,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    noPhonePhrase: '2.1 В письме нет фразы о том, что с техником можно связаться по телефону.',
  },
};
