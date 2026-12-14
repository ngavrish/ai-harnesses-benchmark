import { createRunName } from './runData.js';

const CASE_ID = 'AA-901042-001';

/**
 * Данные кейса AA-901042-001: после "Save" в окне "UPDATE CARD" со второй тестовой картой
 * в блоке "Active card" отображается новая карта.
 * Карты привязываются к общему технику A, поэтому тест помечен @serial, а Cleanup удаляет карту.
 */
export const BILLING_INFO_UPDATE_CARD_SAVE = {
  caseId: CASE_ID,
  title: 'После "Save" в окне "UPDATE CARD" в блоке "Active card" отображается новая карта @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Вторая публичная тестовая карта Stripe (стенд в тестовом режиме платёжного модуля). */
  secondCard: {
    number: '5555555555554444',
    expiry: '12 / 34',
    cvc: '123',
    brand: 'MASTERCARD',
    lastFour: '4444',
  },
  /** Имя владельца первой карты (Preconditions) с меткой прогона. */
  get firstHolderName(): string {
    return createRunName('AA-901042-first');
  },
  /** Имя владельца второй карты (шаг 1) с меткой прогона. */
  get secondHolderName(): string {
    return createRunName('AA-901042-second');
  },
  saveButton: 'Save',
  /** Запрос, которым страница перечитывает привязанную карту после "Save". */
  paymentMethodPath: /\/api\/stripe\/operation\/payment-method$/,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    newCard: '2.1 В блоке "Active card" отображается новая карта.',
  },
};
