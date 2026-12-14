import { createRunName } from './runData.w5.js';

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

const CASE_ID = 'AA-901035-001';

/**
 * Данные кейса AA-901035-001: после пополнения баланса на 10 токенов приходят письма
 * "Your payment is being processed" и "Your payment successfully completed".
 * Техник кейса — новый логин прогона (+aa901035-<попытка>-<метка прогона>), карта — карта прогона.
 */
export const REFILL_PAYMENT_MAILS = {
  caseId: CASE_ID,
  title:
    'После пополнения приходят письма "Your payment is being processed" и "Your payment successfully completed"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Пароль кейса ({{TEST_PASSWORD}}) — только из окружения. */
  get password(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /** Метка адреса кейса (+aa901035); к ней добавляются номер попытки и метка прогона. */
  emailTag: 'aa901035',
  /** Данные формы "Fill in to complete the registration" техника прогона. */
  get technician() {
    return { name: createRunName('AA-901035 tech'), phone: '+12025550123' };
  },
  /** Публичная тестовая карта Stripe (стенд в тестовом режиме платёжного модуля). */
  card: {
    number: '4242424242424242',
    expiry: '12 / 34',
    cvc: '123',
  },
  /** Имя владельца карты с меткой прогона: карта — сущность, которую создаёт тест. */
  get holderName(): string {
    return createRunName('AA-901035');
  },
  tokensToAdd: 10,
  balanceTitle: 'Your company balance',
  refillBalanceItem: 'Refill balance',
  billingInfoItem: 'Billing info',
  addCardButton: 'Add new card',
  deleteCardItem: 'Delete card',
  noCardText: 'None',
  mail: {
    processing: 'Your payment is being processed',
    completed: 'Your payment successfully completed',
  },
  routes: {
    billingInfo: '/wp/billingInfo',
  },
  api: {
    customerList: '/api/Customer/list',
    paymentIntent: '/api/stripe/operation/payment-intent',
  },
  pageTimeoutMs: 60000,
  paymentTimeoutMs: 90000,
  cleanupTimeoutMs: 90000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    mails:
      '2.1 Получены письма с темами "Your payment is being processed" и "Your payment successfully completed".',
  },
};
