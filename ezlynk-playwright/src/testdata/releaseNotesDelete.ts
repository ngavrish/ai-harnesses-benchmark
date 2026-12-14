import { createRunName } from './runData.js';

const CASE_ID = 'AA-901260-001';

/** Данные кейса AA-901260-001: удаление записи Release Notes убирает её из списка. */
export const RELEASE_NOTES_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление записи Release Notes убирает её из списка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Одноразовая тестовая запись из Preconditions. Поле "Version" ограничено 15 символами, поэтому метка
   * прогона добавлена к тексту заметок: по версии и метке находится строка именно этого прогона.
   */
  note: {
    platform: 'Technician portal',
    version: 'AA-901260',
    notes: createRunName('AA-901260 test notes'),
  },
  /** Промежуточные ожидаемые результаты кейса (3.1 — в uiExpectedResults.json). */
  expected: {
    deleteOption: '1.1 Открывается дропдаун с опцией "Delete".',
    deleteModal: '2.1 Открывается модальное окно "DELETE RELEASE NOTES".',
  },
};
