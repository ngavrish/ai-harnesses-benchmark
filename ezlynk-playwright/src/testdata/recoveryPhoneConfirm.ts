import { test } from '@playwright/test';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900075-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит Email техника кейса: {{MAIL_LOCAL}}+aa900075-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Подтверждённый recovery phone не удаляется (Cleanup кейса), поэтому каждому прогону и каждому
 * повтору (--repeat-each делит метку прогона одного воркера) нужен свой новый логин.
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900075-r${test.info().repeatEachIndex}${suffix}`);
}

/** Данные кейса AA-900075-001: добавление и подтверждение recovery phone на "Login Information". */
export const RECOVERY_PHONE_CONFIRM = {
  caseId: CASE_ID,
  /** Кейс меняет только собственного техника с меткой прогона — без @serial. */
  title:
    'Подтверждённый техник добавляет и подтверждает "Recovery phone" кодом из SMS, номер отображается вместо ссылки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник кейса регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900075-r<повтор>[-N]-<метка прогона>.',
      },
    ],
  },
  buildEmail,
  readEnv: readRequiredEnv,
  /** Номер для приёма SMS читается только из окружения. */
  get smsPhone(): string {
    return readRequiredEnv('SMS_PHONE_1');
  },
  /** Страница входящих SMS номера читается только из окружения. */
  get smsInboxUrl(): string {
    return readRequiredEnv('SMS_INBOX_1');
  },
  /** Регистрация техника, письмо подтверждения, SMS и мастер. */
  testTimeoutMs: 600_000,
  pageLoadTimeoutMs: 60_000,
  /** Сколько ждать SMS с кодом на странице входящих. */
  smsWaitMs: 180_000,
  smsPollIntervalsMs: [5_000, 10_000, 15_000],
  routes: { onboarding: '/wp/onboarding', customers: '/wp/customers', loginInfo: '/wp/loginInfo' },
  /** Отправка кода подтверждения: POST {phoneNumber}. */
  verificationRequest: {
    path: '/api/web-application/phone-number-verifications',
    method: 'POST',
  },
  /** Длина кода подтверждения из кейса. */
  codeLength: 4,
  /** Код в SMS стенда: 4 цифры рядом со словом code или названием EZ LYNK. */
  smsCodePattern: /(?:code|ez ?lynk)[^\n]{0,120}?\b(\d{4})\b|\b(\d{4})\b[^\n]{0,60}?code/iu,
  form: {
    name: 'AA-900075 tech',
    phone: '+12025550175',
  },
  texts: {
    addRecoveryPhone: 'Add recovery phone',
    changeTitle: 'Change Recovery Phone',
    verifyTitle: 'Verify Recovery Phone',
    codePlaceholder: 'Enter verification code',
    next: 'Next',
    confirm: 'Confirm',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    changeModal:
      '1.1 Открывается модальное окно "Change Recovery Phone" с полем для номера телефона и кнопкой "Next".',
    smsCode: '3.1 На введённый номер приходит SMS с 4-значным кодом.',
    verifyStep:
      '3.2 Открывается шаг "Verify Recovery Phone" с полем "Enter verification code" и кнопкой "Confirm".',
    phoneShown:
      '5.1 Модальное окно закрывается, а в поле "Recovery phone" на странице "Login Information" вместо ссылки отображается введённый номер телефона.',
  },
};
