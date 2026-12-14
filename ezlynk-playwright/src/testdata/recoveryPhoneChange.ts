import { test } from '@playwright/test';
import { RECOVERY_PHONE_CONFIRM } from './recoveryPhoneConfirm.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900077-001';

/**
 * Строит Email техника кейса: {{MAIL_LOCAL}}+aa900077-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Новый recovery phone по Cleanup кейса остаётся привязанным, поэтому каждому прогону и каждому
 * повтору (--repeat-each делит метку прогона одного воркера) нужен свой новый логин.
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900077-r${test.info().repeatEachIndex}${suffix}`);
}

/** Данные кейса AA-900077-001: смена recovery phone через меню 3dot на "Login Information". */
export const RECOVERY_PHONE_CHANGE = {
  caseId: CASE_ID,
  /** Кейс меняет только собственного техника с меткой прогона — без @serial. */
  title:
    'Техник меняет "Recovery phone" через меню 3dot кодом из SMS, новый номер отображается на "Login Information"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник кейса регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900077-r<повтор>[-N]-<метка прогона>. ' +
          'Recovery phone +12025550277 на форме регистрации требует кода из SMS, получить который нельзя, ' +
          'поэтому форма отправляется без recovery phone; пункт "Change recovery phone" в меню 3dot есть и так.',
      },
    ],
  },
  buildEmail,
  readEnv: RECOVERY_PHONE_CONFIRM.readEnv,
  /** Новый номер для приёма SMS читается только из окружения. */
  get smsPhone(): string {
    return RECOVERY_PHONE_CONFIRM.readEnv('SMS_PHONE_5');
  },
  /** Страница входящих SMS нового номера: имя переменной и адрес из окружения. */
  get smsInbox(): { name: string; url: string } {
    return { name: 'SMS_INBOX_5', url: RECOVERY_PHONE_CONFIRM.readEnv('SMS_INBOX_5') };
  },
  testTimeoutMs: RECOVERY_PHONE_CONFIRM.testTimeoutMs,
  /** Длина кода подтверждения из кейса. */
  codeLength: 4,
  form: {
    name: 'AA-900077 tech',
    phone: '+12025550177',
  },
  texts: {
    changeRecoveryPhone: 'Change recovery phone',
    changeTitle: 'Change Recovery Phone',
    verifyTitle: 'Verify Recovery Phone',
    codePlaceholder: 'Enter verification code',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    changeModal:
      '2.1 Открывается модальное окно "Change Recovery Phone" с полем для номера телефона и кнопкой "Next".',
    smsCode: '4.1 На номер {{SMS_PHONE_5}} приходит SMS с 4-значным кодом.',
    verifyStep:
      '4.2 Открывается шаг "Verify Recovery Phone" с полем "Enter verification code" и кнопкой "Confirm".',
    phoneShown:
      '6.1 Модальное окно закрывается, а в поле "Recovery phone" на странице "Login Information" отображается новый номер {{SMS_PHONE_5}}.',
  },
};
