import { createRunName } from './runData.js';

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

const CASE_ID = 'AA-901031-001';

/** Данные кейса AA-901031-001: оплата 10 токенов активной картой в мастере "Refill balance". */
export const REFILL_CONFIRM_PAYMENT = {
  caseId: CASE_ID,
  title:
    'При активной карте "Next" ведёт в "3. CONFIRM PAYMENT", "Confirm" запускает обработку платежа',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  /** Пароль окна "CONFIRMATION" ({{TEST_PASSWORD}}). */
  get confirmationPassword() {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /**
   * Тестовая карта Stripe (test mode) для случая, когда у техника A нет активной карты.
   * Имя держателя содержит метку прогона.
   */
  get card() {
    return {
      number: '4242424242424242',
      expiry: '12/34',
      cvc: '123',
      holderName: createRunName('AA-901031'),
    };
  },
  tokensToAdd: 10,
  noCardText: 'None',
  billingInfoItem: 'Billing info',
  refillBalanceItem: 'Refill balance',
  deleteCardItem: 'Delete card',
  titles: {
    addTokens: '1. ADD TOKENS',
    paymentInfo: '2. SPECIFY PAYMENT INFO',
    confirmPayment: '3. CONFIRM PAYMENT',
  },
  notification: 'Your payment is being processed',
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    billingInfo: '/wp/billingInfo',
  },
  api: {
    customerList: '/api/Customer/list',
    paymentMethod: '/api/stripe/operation/payment-method',
    setupIntent: 'setup-intent',
    paymentIntent: '/api/stripe/operation/payment-intent',
    balance: '/api/Company/me/Balance',
  },
  loginTimeoutMs: 60000,
  /** Сколько ждать завершения обработки платежа после "Confirm" (по замерам ~11 с). */
  paymentTimeoutMs: 60000,
  testTimeoutMs: 240000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmPaymentOpened: '1.1 Открывается окно "3. CONFIRM PAYMENT".',
    wizardClosed: '2.1 Окно закрывается.',
    notificationShown: '2.2 Появляется уведомление "Your payment is being processed".',
  },
};
