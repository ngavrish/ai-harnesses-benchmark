import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901032-001';

/**
 * Данные кейса AA-901032-001: при активной карте оплата 10 токенов второй картой ("Use another card")
 * ведёт в "3. CONFIRM PAYMENT", "Confirm" запускает обработку платежа.
 * Техник кейса — новый логин прогона (+aa901032-<попытка>-<метка прогона>), активная карта — карта прогона.
 */
export const REFILL_ANOTHER_CARD = {
  caseId: CASE_ID,
  title:
    'При активной карте "Use another card" с новой картой ведёт в "3. CONFIRM PAYMENT", "Confirm" запускает обработку платежа',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Метка адреса кейса (+aa901032); к ней добавляются номер попытки и метка прогона. */
  emailTag: 'aa901032',
  /** Данные формы "Fill in to complete the registration" техника прогона. */
  get technician() {
    return { name: createRunName('AA-901032 tech'), phone: '+12025550123' };
  },
  /** Вторая публичная тестовая карта Stripe (Mastercard), отличная от активной VISA 4242. */
  secondCard: {
    number: '5555555555554444',
    expiry: '12 / 34',
    cvc: '123',
  },
  /** Имя владельца второй карты с меткой прогона. */
  get secondHolderName(): string {
    return createRunName('AA-901032-2');
  },
  tokensToAdd: 10,
  useAnotherCardLink: 'Use another card',
  confirmPaymentTitle: '3. CONFIRM PAYMENT',
  notification: 'Your payment is being processed',
  /** Сколько ждать обработки платежа и обновления баланса после "Confirm". */
  paymentTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmPaymentOpened: '3.1 Открывается окно "3. CONFIRM PAYMENT".',
    wizardClosed: '4.1 Окно закрывается.',
    notificationShown: '4.2 Появляется уведомление "Your payment is being processed".',
  },
};
