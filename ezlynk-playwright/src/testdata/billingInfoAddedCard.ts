import { createRunName } from './runData.js';

const CASE_ID = 'AA-901040-001';

/**
 * Данные кейса AA-901040-001: добавленная карта отображается в блоке "Active card",
 * в меню карты есть "Update card" и "Delete card".
 * Карта привязывается к общему технику A, поэтому тест помечен @serial, а Cleanup удаляет карту.
 */
export const BILLING_INFO_ADDED_CARD = {
  caseId: CASE_ID,
  title:
    'Добавленная карта отображается в блоке "Active card", в меню карты есть "Update card" и "Delete card" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Публичная тестовая карта Stripe (стенд в тестовом режиме платёжного модуля). */
  card: {
    number: '4242424242424242',
    expiry: '12 / 34',
    cvc: '123',
    brand: 'VISA',
    lastFour: '4242',
  },
  /** Имя владельца карты с меткой прогона: карта — сущность, которую создаёт тест. */
  get holderName(): string {
    return createRunName('AA-901040');
  },
  /** Пункты меню карты в порядке отображения. */
  menuItems: ['Update card', 'Delete card'],
  deleteMenuItem: 'Delete card',
  deleteButton: 'Delete',
  /** Видимый заголовок окна удаления карты. */
  deleteModalTitle: 'DELETE THIS CARD?',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    activeCard:
      '2.1 В блоке "Active card" отображается карта: бренд тестовой карты и последние четыре цифры.',
    cardMenu: '2.2 В меню карты доступны "Update card" и "Delete card".',
  },
};
