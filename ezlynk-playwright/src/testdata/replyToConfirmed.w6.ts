import { test } from '@playwright/test';
import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-900786-001';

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
 * Строит адрес кейса для роли: метка кейса, метка повтора и метка прогона на домене ящика IMAP.
 * Метка прогона одна на воркер, а --repeat-each повторяет тест в том же воркере,
 * поэтому каждому повтору нужен свой адрес.
 * @param role — Роль адреса из кейса: tech, new или emp.
 * @returns Адрес вида <ящик>+aa900786-<роль>-r<повтор>-<метка прогона>@<домен ящика>.
 */
function buildCaseEmail(role: 'tech' | 'new' | 'emp'): string {
  const info = test.info();
  return createRunEmail(`aa900786-${role}-r${info.repeatEachIndex + info.retry * 100}`);
}

/**
 * Данные кейса AA-900786-001: после подтверждения нового "Send replies to"
 * в письме-приглашении эмплои Reply-To — подтверждённый новый адрес.
 */
export const REPLY_TO_CONFIRMED = {
  caseId: CASE_ID,
  title:
    'После подтверждения "Send replies to" в письмах техника используется подтверждённый адрес @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому адреса кейса (tech, new, emp) ' +
          'берутся на домене MAIL_IMAP_USER через createRunEmail: +aa900786-<роль>-r<повтор>-<метка прогона>. ' +
          '"Send replies to" общего техника A после теста возвращается к исходному значению (@serial).',
      },
    ],
  },
  readEnv,
  buildCaseEmail,
  /** Учётные данные и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readEnv('WEB_BASE_URL'),
      email: readEnv('TECH_A_EMAIL'),
      password: readEnv('TECH_A_PASSWORD'),
    };
  },
  /** Таймаут теста: до четырёх писем подтверждения и письмо-приглашение. */
  testTimeoutMs: 1_500_000,
  /** Ожидание загрузки страниц портала техника. */
  pageLoadTimeoutMs: 60_000,
  /** POST приглашения бывает дольше 30 с; приглашение при этом создаётся. */
  inviteTimeoutMs: 120_000,
  routes: {
    appInformation: '/wp/settings/technician-app-information',
    appInformationEdit: '/wp/settings/technician-app-information/edit',
  },
  appInformationRequest: { path: '/api/company/technicianAppInformation' },
  confirmSupportEmailRequest: { path: '/api/account/confirmsupportemail', method: 'POST' },
  inviteRequest: { path: '/api/company-employee/operation/invite', method: 'POST' },
  texts: {
    technicianAppInformation: 'Technician App Information',
    /** Заголовок блока; верхний регистр "OVERVIEW" задан стилями. */
    overview: /^\s*Overview\s*$/i,
    editInformation: 'Edit information',
    confirmEmailButton: /^\s*Confirm email\s*$/i,
  },
  invitee: {
    firstName: 'AA-900786',
    lastName: 'employee',
  },
  mail: {
    confirmSubject: 'Confirm your Reply To address',
    inviteSubject: /^\s*You were invited to join\b/i,
    /** Доставка писем стенда в ящик Gmail иногда занимает несколько минут. */
    waitMs: 300_000,
    pollIntervalMs: 5_000,
    /** Запас поиска писем до старта теста (критерий SINCE в IMAP — дата). */
    lookbackMs: 24 * 60 * 60 * 1000,
    /** Повторы удаления писем при сбоях IMAP. */
    deleteAttempts: 3,
  },
  /** Значения сравнения Reply-To: какой адрес оказался в письме. */
  replyToKinds: {
    confirmedNew: 'подтверждённый новый адрес (new)',
    previous: 'прежний адрес (tech)',
    other: 'другой адрес',
  },
  expected: {
    replyTo: '3.1 В "Reply-To" письма указан подтверждённый новый адрес.',
  },
};
