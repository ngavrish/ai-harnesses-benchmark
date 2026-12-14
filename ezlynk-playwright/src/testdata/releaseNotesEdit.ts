import { createRunName } from './runData.js';

const CASE_ID = 'AA-901258-001';

/** Данные кейса AA-901258-001: изменения существующей записи Release Notes сохраняются. */
export const RELEASE_NOTES_EDIT = {
  caseId: CASE_ID,
  title: 'Изменения существующей записи Release Notes сохраняются',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Тестовая запись из Preconditions. Поле "Version" ограничено 15 символами, поэтому метка прогона
   * добавлена к тексту заметок: по версии и метке строка находится до и после изменения текста.
   */
  note: {
    platform: 'Technician portal',
    version: 'AA-901258',
    notes: createRunName('AA-901258 original notes'),
  },
  /** Новый текст заметок из шага 3. */
  editedNotes: createRunName('AA-901258 edited notes'),
  /** API изменения записи: PUT <releaseNotes>/<id>. */
  api: { releaseNotes: '/api/admin/release-notes' },
  /** Видимые названия пункта меню 3dot и кнопки окна "EDIT NOTES". */
  buttons: { edit: 'Edit', save: 'Save' },
  /** Заголовок окна изменения записи. */
  editModalTitle: 'EDIT NOTES',
  /** Промежуточный ожидаемый результат кейса (4.1 — в uiExpectedResults.json). */
  expected: { editOption: '1.1 Открывается дропдаун с опцией "Edit".' },
};
