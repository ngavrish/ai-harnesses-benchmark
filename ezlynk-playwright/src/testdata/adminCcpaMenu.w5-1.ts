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

const CASE_ID = 'AA-901261-001';

/** Данные кейса AA-901261-001: пункт "Do Not Sell My Personal Info" меню "Users Settings" администратора. */
export const ADMIN_CCPA_MENU = {
  caseId: CASE_ID,
  title: 'Пункт меню "Do Not Sell My Personal Info" открывает страницу заявок CCPA',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  loginTimeoutMs: 60000,
  routes: {
    firmware: '/wp/firmware/',
    supportPersonnel: '/wp/adminEmployee/list',
    ccpaRequests: '/wp/administration/doNotSellMyPersonalInfo',
  },
  /** Группа бокового меню администратора. */
  menuGroup: 'Users Settings',
  /** Проверяемый пункт группы "Users Settings". */
  menuItem: 'Do Not Sell My Personal Info',
  /** Пункт группы, открытый в Preconditions. */
  supportPersonnelItem: 'Manage Support Personnel',
  /**
   * Заголовок страницы заявок CCPA без числа заявок. Регистр слова "not" — как на стенде:
   * решение заказчика от 07.12.2026 (раздел кейса "Решение заказчика по расхождениям со стендом").
   */
  pageTitle:
    'Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information Requests',
  expected:
    '1.1 Открывается страница с заголовком "Do Not Sell or Share My Personal Information and Limit the Use of Sensitive Information Requests"; пункт меню выделен активным.',
};
