import { createRunName } from './runData.js';

const CASE_ID = 'AA-901041-001';

/**
 * Данные кейса AA-901041-001: "Update card" в меню карты после подтверждения пароля
 * открывает окно "UPDATE CARD".
 * Карта для кейса привязывается к общему технику A, поэтому тест помечен @serial,
 * а Cleanup закрывает окно без сохранения и удаляет карту.
 */
export const BILLING_INFO_UPDATE_CARD = {
  caseId: CASE_ID,
  title: '"Update card" после подтверждения пароля открывает окно "UPDATE CARD" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя владельца карты с меткой прогона: карта — сущность, которую создаёт тест. */
  get holderName(): string {
    return createRunName('AA-901041');
  },
  updateMenuItem: 'Update card',
  /** Видимый заголовок окна (верхний регистр задаёт CSS). */
  updateCardModalTitle: 'UPDATE CARD',
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    updateCardModal: '3.1 Открывается окно "UPDATE CARD".',
  },
};
