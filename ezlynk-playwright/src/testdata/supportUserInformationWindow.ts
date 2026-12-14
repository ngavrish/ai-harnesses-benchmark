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

const CASE_ID = 'AA-901367-001';

/** Данные кейса AA-901367-001: окно "USER INFORMATION" сотрудника поддержки (эмплои администратора). */
export const SUPPORT_USER_INFORMATION_WINDOW = {
  caseId: CASE_ID,
  title:
    'Опция "User Information" открывает окно "USER INFORMATION" с именем, телефоном, Email и названием компании @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'serial',
        description:
          'Учётная запись {{SUPPORT_EMAIL}} общая: при пустом телефоне подготовка сохраняет временный телефон, Cleanup возвращает исходный.',
      },
    ],
  },
  /**
   * Возвращает Email сотрудника поддержки из окружения ({{SUPPORT_EMAIL}}).
   * @returns Адрес учётной записи.
   */
  readSupportEmail(): string {
    return readRequiredEnv('SUPPORT_EMAIL');
  },
  /** Группа главного меню и её пункт (шаги 1 и 2). */
  settingsGroup: 'Settings',
  settingsItem: 'User Information',
  /** Заголовок окна (в DOM — "User Information", в верхний регистр переводит CSS). */
  windowTitle: 'User Information',
  /** Подписи полей окна на стенде. */
  labels: {
    name: 'Name',
    phone: /Phone/iu,
    email: 'Email',
    companyName: 'Company name',
  },
  /** Телефон для подготовки, если у общей учётной записи он пуст: код страны и номер в поле. */
  preparedPhone: { dialCode: '+1', digits: '2025550167', display: '202-555-0167' },
  /** Тексты пунктов Expected results. */
  expected: {
    window: '2.1 Открывается окно "USER INFORMATION".',
    name: '2.2 В окне отображается имя ("Name").',
    phone: '2.3 В окне отображается телефон ("Phone").',
    email: '2.4 В окне отображается Email ("Email") — {{SUPPORT_EMAIL}}.',
    companyName: '2.5 В окне отображается название компании ("Company name").',
  },
};
