import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900075-002';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит Email гостевого техника прогона: {{MAIL_LOCAL}}+aa900075-2[-N]-<метка прогона> на домене ящика IMAP.
 * Cleanup кейса требует новый Email на каждый прогон (-2-2, -2-3 …): номер N — повтор теста в том же воркере,
 * метка прогона отличает воркеры и прогоны. Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP,
 * поэтому адрес строится на домене MAIL_IMAP_USER (подготовка, context/README).
 * @param repeat Номер повтора теста в воркере, начиная с 0.
 * @returns Адрес гостевого техника.
 */
function buildEmail(repeat: number): string {
  return createRunEmail(repeat > 0 ? `aa900075-2-${repeat + 1}` : 'aa900075-2');
}

/**
 * Оставляет только цифры номера телефона: поле "Recovery phone" показывает номер в своём формате.
 * @param phone Номер в любом формате.
 * @returns Цифры номера.
 */
function formatPhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Данные кейса AA-900075-002: гостевой техник подтверждает recovery phone на регистрационной форме. */
export const GUEST_RECOVERY_PHONE_VERIFY = {
  caseId: CASE_ID,
  title:
    'Гостевой техник добавляет и подтверждает recovery phone на странице "Fill in to complete the registration"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900075-2[-N]-<метка прогона>.',
      },
    ],
  },
  readEnv,
  buildEmail,
  formatPhoneDigits,
  /** Таймаут теста: регистрация, письмо подтверждения, гостевой техник, ожидание SMS. */
  testTimeoutMs: 480_000,
  navigationTimeoutMs: 60_000,
  routes: { onboarding: '/wp/onboarding', technicianCreate: '/wp/technician/create' },
  verificationRequest: {
    path: '/api/web-application/phone-number-verifications',
    method: 'POST',
  },
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  roles: { technician: 'technician' },
  texts: {
    verifyLink: 'Verify recovery phone',
    modalTitle: 'Verify Recovery Phone',
    codePlaceholder: 'Enter verification code',
    confirm: 'Confirm',
  },
  /** Имена переменных окружения с номером телефона и адресом SMS-ящика (значения в отчёт не пишутся). */
  env: { phone: 'SMS_PHONE_2', inbox: 'SMS_INBOX_2' },
  fields: { recoveryPhone: 'Recovery phone' },
  sms: {
    /** 4-значный код подтверждения в тексте SMS. */
    code: /\b(\d{4})\b/,
    waitMs: 120_000,
    pollIntervalMs: 10_000,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    modalTitle: '2.1 Открывается модальное окно "Verify Recovery Phone".',
    modalCodeField: '2.1 В окне есть поле "Enter verification code".',
    modalConfirm: '2.1 В окне есть кнопка "Confirm".',
    smsCode: '2.2 На введённый номер приходит SMS с 4-значным кодом.',
    modalClosed: '4.1 Модальное окно закрывается.',
    phoneValue: '4.1 Поле "Recovery phone" содержит введённый номер.',
    phoneReadonly: '4.1 Поле "Recovery phone" становится нередактируемым.',
  },
};
