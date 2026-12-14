const CASE_ID = 'AA-900811-001';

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

/** Данные кейса AA-900811-001: приглашение эмплои на Email драйвера отправляет письмо о регистрации. */
export const DRIVER_EMPLOYEE_INVITE = {
  caseId: CASE_ID,
  /** Email драйвера — общие данные кейса (заявка PREP-NEW-811), поэтому тест идёт последовательно (@serial). */
  title: 'Приглашение на Email драйвера отправляет письмо о регистрации эмплои @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Email зарегистрированного драйвера кейса из окружения.
   * @returns Адрес {{MAIL_LOCAL}}+aa900811-drv@{{MAIL_DOMAIN}}.
   */
  buildEmployeeEmail: (): string =>
    `${readEnv('MAIL_LOCAL')}+aa900811-drv@${readEnv('MAIL_DOMAIN')}`,
  /** Таймаут теста: вход, приглашение, ожидание письма и Cleanup. */
  testTimeoutMs: 600_000,
  invitee: {
    firstName: 'AA-900811',
    lastName: 'driver',
  },
  inviteMail: {
    /** Тема письма о регистрации эмплои: "You were invited to join <компания техника A>". */
    subject: /invited to join/i,
    /** Признак письма о регистрации эмплои: приглашение в компанию и кнопка "Complete registration". */
    registrationText: /invited to join[\s\S]*complete\s+registration/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    invitationListed:
      '3.1 Приглашение для Email {{MAIL_LOCAL}}+aa900811-drv@{{MAIL_DOMAIN}} отображается в "Manage Employees".',
    registrationMail:
      '4.1 В ящик приходит письмо о регистрации эмплои для {{MAIL_LOCAL}}+aa900811-drv@{{MAIL_DOMAIN}}.',
  },
};
