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

const CASE_ID = 'AA-901346-001';

/**
 * Данные кейса AA-901346-001: новая цена токена используется в расчёте стоимости для техника.
 * Цена токена общая для стенда — тест помечен @serial, цена $20.00 возвращается в Cleanup.
 */
export const TOKEN_PRICE_CHANGE = {
  caseId: CASE_ID,
  title: 'Новая цена токена используется при расчёте стоимости для техника @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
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
  /** Пароль окна "CONFIRMATION" техника ({{TEST_PASSWORD}}). */
  get confirmationPassword() {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /** Исходная цена токена: ввод в поле, отображение и число из API. */
  initialPrice: { input: '20.00', display: '$20.00', amount: 20 },
  /** Новая цена токена кейса. */
  newPrice: { input: '2.50', display: '$2.50', amount: 2.5 },
  tokensToAdd: 1,
  totalCost: '$2.50',
  billingMenu: 'Billing',
  pricePerTokenLabel: 'Price per token',
  changeButton: 'Change',
  refillBalanceItem: 'Refill balance',
  totalCostLabel: 'Total cost',
  routes: {
    tokens: '/wp/billing/tokens',
    tokensSettings: '/wp/billing/tokens/settings',
  },
  api: {
    configuration: '/api/admin/token-configuration/default',
    unitPrice: '/api/admin/token-configuration/default/unitPrice',
    discounts: '/api/admin/token-configuration/default/discount-profile/discounts',
  },
  /** Сколько ждать, пока параллельный прогон вернёт цену $20.00. */
  foreignPriceWaitMs: 180000,
  pricePollIntervalMs: 5000,
  loginTimeoutMs: 60000,
  testTimeoutMs: 480000,
  /** Пункт 3.1 Expected results; текст 6.1 берётся из uiExpectedResults.json. */
  expected: {
    newPrice: '3.1 В "Price per token" отображается $2.50.',
  },
};
