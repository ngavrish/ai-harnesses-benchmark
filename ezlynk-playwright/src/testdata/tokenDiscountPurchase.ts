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

const CASE_ID = 'AA-901348-001';

/**
 * Данные кейса AA-901348-001: добавленная скидка применяется к покупке токенов техником.
 * Таблица скидок общая для стенда — тест помечен @serial, строка 7 — 12% удаляется в Cleanup.
 */
export const TOKEN_DISCOUNT_PURCHASE = {
  caseId: CASE_ID,
  title: 'Добавленная скидка применяется к расчёту покупки токенов техником @serial',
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
  /** Добавляемая скидка: порог токенов и процент. */
  discount: { tokenAmount: 7, percentOff: 12 },
  /** Диапазон порогов, которых не должно быть в таблице перед шагом 1. */
  freeRange: { min: 0, max: 9 },
  tokensToAdd: 9,
  pricePerToken: '$20.00',
  subtotal: '$180.00',
  discountAmount: '$21.60',
  billingMenu: 'Billing',
  addDiscountButton: 'Add discount',
  deleteDiscountItem: 'Delete discount',
  refillBalanceItem: 'Refill balance',
  routes: {
    tokens: '/wp/billing/tokens',
    tokensSettings: '/wp/billing/tokens/settings',
    discounts: '/wp/billing/tokens/discounts',
  },
  api: {
    discounts: '/api/admin/token-configuration/default/discount-profile/discounts',
  },
  /** Сколько ждать, пока параллельный прогон уберёт свои строки 0–9 из таблицы скидок. */
  foreignRowsWaitMs: 180000,
  loginTimeoutMs: 60000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    discountRow:
      '3.1 В таблице "DISCOUNT SYSTEM" появляется новая строка: "For Purchasing At Once More Than" — 7, "% Off" — 12%.',
    purchaseCalculation:
      '6.1 "Subtotal" отображает $180.00, "Discount" — денежную сумму $21.60, равную 12% от "Subtotal", для введённых 9 токенов.',
  },
};
