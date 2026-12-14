const CASE_ID = 'AA-900807-001';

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

/** Данные кейса AA-900807-001: приглашение эмплои на Email другого техника отправляет письмо о регистрации. */
export const TECH_B_EMPLOYEE_INVITE = {
  caseId: CASE_ID,
  /** Email техника B общий для прогонов (данные кейса), поэтому тест идёт последовательно (@serial). */
  title: 'Приглашение на Email другого техника отправляет письмо о регистрации эмплои @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  readEnv,
  /**
   * Email техника B ("AAT-ECU Tech B") из окружения.
   * @returns Адрес {{TECH_B_EMAIL}}.
   */
  buildEmployeeEmail: (): string => readEnv('TECH_B_EMAIL'),
  /** Таймаут теста: вход, приглашение, ожидание письма и Cleanup. */
  testTimeoutMs: 600_000,
  /** Параметр поиска "Search by name, email" в запросе списка эмплои. */
  searchParam: 'query',
  invitee: {
    firstName: 'AA-900807',
    lastName: 'tech',
  },
  inviteMail: {
    /** Текст для поиска на сервере IMAP: ящик техника B получает сотни писем в сутки. */
    searchText: 'invited to join',
    /** Тема письма о регистрации эмплои: "You were invited to join <компания техника A>". */
    subject: /invited to join/i,
    /** Признак письма о регистрации эмплои: приглашение в компанию и кнопка "Complete registration". */
    registrationText: /invited to join[\s\S]*complete\s+registration/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    invitationListed:
      '3.1 Приглашение для Email {{TECH_B_EMAIL}} отображается в "Manage Employees".',
    registrationMail: '4.1 В ящик {{TECH_B_EMAIL}} приходит письмо о регистрации эмплои.',
  },
};
