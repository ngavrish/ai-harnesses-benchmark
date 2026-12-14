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

const CASE_ID = 'AA-901032-001';

/**
 * Данные кейса AA-901032-001: оплата 10 токенов второй картой ("Use another card")
 * в мастере "Refill balance" при активной карте.
 */
export const REFILL_ANOTHER_CARD = {
  caseId: CASE_ID,
  title:
    'При активной карте "Use another card" с новой картой ведёт в "3. CONFIRM PAYMENT", "Confirm" запускает обработку платежа @serial',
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
   * Тестовая карта Stripe (test mode), добавленная для кейса (активная карта).
   * Имя держателя содержит метку прогона.
   */
  get card() {
    return {
      number: '4242424242424242',
      expiry: '12/34',
      cvc: '123',
      holderName: createRunName('AA-901032'),
      masked: '4242',
    };
  },
  /** Вторая тестовая карта Stripe (test mode), отличная от активной. */
  get secondCard() {
    return {
      number: '5555555555554444',
      expiry: '12/34',
      cvc: '123',
      holderName: createRunName('AA-901032-2'),
      masked: '4444',
    };
  },
  tokensToAdd: 10,
  noCardText: 'None',
  billingInfoItem: 'Billing info',
  refillBalanceItem: 'Refill balance',
  useAnotherCardLink: 'Use another card',
  deleteCardItem: 'Delete card',
  updateCardItem: 'Update card',
  titles: {
    confirmPayment: '3. CONFIRM PAYMENT',
  },
  notification: 'Your payment is being processed',
  routes: {
    billingInfo: '/wp/billingInfo',
  },
  api: {
    paymentIntent: '/api/stripe/operation/payment-intent',
    balance: '/api/Company/me/Balance',
  },
  loginTimeoutMs: 60000,
  /** Сколько ждать завершения обработки платежа после "Confirm" (по замерам ~11 с). */
  paymentTimeoutMs: 60000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmPaymentOpened: '3.1 Открывается окно "3. CONFIRM PAYMENT".',
    wizardClosed: '4.1 Окно закрывается.',
    notificationShown: '4.2 Появляется уведомление "Your payment is being processed".',
  },
};
