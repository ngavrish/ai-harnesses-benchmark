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

const CASE_ID = 'AA-901347-001';

/** Данные кейса AA-901347-001: сортировка "DISCOUNT SYSTEM" по столбцу и направлению. */
export const TOKEN_DISCOUNT_SORT = {
  caseId: CASE_ID,
  title: 'Сортировка упорядочивает скидки по выбранному столбцу и направлению',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Строки, которые должны быть в таблице до шага 1: порог токенов и процент. */
  baselineDiscounts: [
    { tokenAmount: 10, percentOff: 10 },
    { tokenAmount: 50, percentOff: 25 },
    { tokenAmount: 200, percentOff: 50 },
  ],
  /** Заголовки столбцов и параметр sortBy, который отправляет клик по ним. */
  columns: {
    percentOff: { header: '% Off', sortBy: 'percentOff' },
    tokenAmount: { header: 'For Purchasing At Once More Than', sortBy: 'tokenAmount' },
  },
  billingMenu: 'Billing',
  addDiscountButton: 'Add discount',
  deleteDiscountItem: 'Delete discount',
  routes: {
    tokens: '/wp/billing/tokens',
    tokensSettings: '/wp/billing/tokens/settings',
    discounts: '/wp/billing/tokens/discounts',
  },
  api: {
    discounts: '/api/admin/token-configuration/default/discount-profile/discounts',
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    percentAsc: '2.1 Все строки упорядочены по числовому значению "% Off" по возрастанию.',
    percentDesc: '3.1 Все строки упорядочены по числовому значению "% Off" по убыванию.',
    tokenAmountAsc:
      '4.1 Все строки упорядочены по числовому значению "For Purchasing At Once More Than" по возрастанию.',
    tokenAmountDesc:
      '5.1 Все строки упорядочены по числовому значению "For Purchasing At Once More Than" по убыванию.',
  },
};
