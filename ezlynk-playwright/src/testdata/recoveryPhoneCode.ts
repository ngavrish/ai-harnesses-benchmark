/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-901020-001';

/** Данные кейса AA-901020-001: "Add recovery phone" → номер → "Next" отправляет 4-значный код. */
export const RECOVERY_PHONE_CODE = {
  caseId: CASE_ID,
  /** Кейс не сохраняет телефон (окно закрывается без кода) и ничего не создаёт — без @serial. */
  title: 'Добавление "Recovery phone" отправляет 4-значный код подтверждения на указанный номер',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Переменные окружения номеров для приёма SMS по порядку перебора: стенд ограничивает частоту
   * отправки кода на один номер ("Please try again later", 405), поэтому на 405 кейс берёт следующий.
   */
  smsPhoneVariables: [
    'SMS_PHONE_5',
    'SMS_PHONE_1',
    'SMS_PHONE_2',
    'SMS_PHONE_3',
    'SMS_PHONE_4',
    'SMS_PHONE_6',
  ],
  /**
   * Читает номер для приёма SMS попытки отправки из окружения.
   * @param index Номер попытки, начиная с 0; номера перебираются по кругу.
   * @returns Номер телефона.
   */
  readSmsPhone(index: number): string {
    const variables = this.smsPhoneVariables;
    return readRequiredEnv(variables[index % variables.length] ?? 'SMS_PHONE_5');
  },
  /**
   * Учётки техника для отправки кода по порядку перебора: стенд ограничивает число отправок кода
   * на учётку (405 на всех номерах часами), поэтому после круга 405 по всем номерам кейс входит следующей.
   */
  loginAccounts: ['TECH_A', 'TECH_B'] as const,
  /**
   * Читает учётные данные техника из окружения.
   * @param index Номер учётки в loginAccounts, начиная с 0.
   * @returns Адрес стенда, email, пароль и имя переменной учётки для отчёта.
   */
  readAccount(index: number): { baseUrl: string; email: string; password: string; account: string } {
    const account = this.loginAccounts[index] ?? 'TECH_A';
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv(`${account}_EMAIL`),
      password: readRequiredEnv(`${account}_PASSWORD`),
      account: `${account}_EMAIL`,
    };
  },
  testTimeoutMs: 900000,
  /** Сколько раз отправлять код, если стенд отвечает 405 на частую отправку. */
  sendAttempts: 12,
  /** Пауза перед повторной отправкой кода. */
  resendDelayMs: 60000,
  /** Ожидание шага ввода кода, если ответ на отправку оборвался. */
  codeStepTimeoutMs: 15000,
  /** Ответ стенда на отправку кода. */
  responseTimeoutMs: 60000,
  /** Отправка кода подтверждения: POST {phoneNumber}. */
  verificationPath: '/api/web-application/phone-number-verifications',
  /** Длина кода подтверждения из кейса. */
  codeLength: 4,
  texts: {
    addRecoveryPhone: 'Add recovery phone',
    changeTitle: 'Change Recovery Phone',
    verifyTitle: 'Verify Recovery Phone',
    next: 'Next',
  },
  expected: {
    codeSent: '3.1 На указанный номер отправлен 4-значный код подтверждения.',
  },
};
