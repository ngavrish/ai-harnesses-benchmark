import { createRunName } from './runData.js';

const CASE_ID = 'AA-901043-001';

/**
 * Данные кейса AA-901043-001: "Delete card" в меню карты после подтверждения пароля
 * открывает окно "DELETE THIS CARD?".
 * Карта для кейса привязывается к общему технику A, поэтому тест помечен @serial,
 * а Cleanup нажимает "Delete" в открытом окне и удаляет карту.
 */
export const BILLING_INFO_DELETE_CARD = {
  caseId: CASE_ID,
  title: '"Delete card" после подтверждения пароля открывает окно "DELETE THIS CARD?" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя владельца карты с меткой прогона: карта — сущность, которую создаёт тест. */
  get holderName(): string {
    return createRunName('AA-901043');
  },
  /** Видимый заголовок окна (верхний регистр задаёт CSS). */
  deleteCardModalTitle: 'DELETE THIS CARD?',
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    deleteCardModal: '3.1 Открывается окно "DELETE THIS CARD?".',
  },
};
