import { createRunName } from './runData.js';

const CASE_ID = 'AA-901044-001';

/**
 * Данные кейса AA-901044-001: после "Delete" в окне "DELETE THIS CARD?" в блоке "Active card"
 * указано "None" и есть кнопка "Add new card".
 * Карта для кейса привязывается к общему технику A, поэтому тест помечен @serial;
 * карту удаляет сам сценарий, Cleanup страхует удаление при падении раньше шага 1.
 */
export const BILLING_INFO_DELETE_CARD_CONFIRM = {
  caseId: CASE_ID,
  title:
    'После "Delete" в окне "DELETE THIS CARD?" в блоке "Active card" отображается "None" и "Add new card" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя владельца карты с меткой прогона: карта — сущность, которую создаёт тест. */
  get holderName(): string {
    return createRunName('AA-901044');
  },
  deleteCardModalTitle: 'DELETE THIS CARD?',
  noCardText: 'None',
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    cardDeleted: '1.1 В блоке "Active card" указано "None" и есть кнопка "Add new card".',
  },
};
