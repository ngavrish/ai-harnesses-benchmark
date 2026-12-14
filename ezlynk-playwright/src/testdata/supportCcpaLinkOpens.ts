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

const CASE_ID = 'AA-901122-001';

/** Данные кейса AA-901122-001: ссылка CCPA в меню пользователя сотрудника поддержки. */
export const SUPPORT_CCPA_LINK_OPENS = {
  caseId: CASE_ID,
  title: 'Ссылка открывает страницу /ccpa/doNotSellMyPersonalInformation',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес стенда читается только из окружения. */
  get baseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /** Подпись пункта меню шага 2. */
  linkText:
    'Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information',
  /** Путь страницы из пункта 2.1 Expected results. */
  ccpaPath: '/ccpa/DoNotSellMyPersonalInformation',
  /** Ожидание открытия новой вкладки и загрузки страницы. */
  pageTimeoutMs: 30000,
  /** Пункт 2.1 — финальная проверка сценария. */
  expected: '2.1 Открывается страница /ccpa/DoNotSellMyPersonalInformation.',
};
