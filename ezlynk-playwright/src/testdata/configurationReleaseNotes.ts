import { createRunName } from './runData.js';

const CASE_ID = 'AA-900640-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900640 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900640 Custom ECM r${attempt}`);
}

/**
 * Формирует исходный текст Release notes своей конфигурации (задаётся в Preconditions).
 * @param attempt — Номер повтора и попытки теста.
 * @returns Текст "AA-900640 original notes r<N> <метка прогона>".
 */
function buildOriginalNotes(attempt: number): string {
  return createRunName(`AA-900640 original notes r${attempt}`);
}

/** Данные кейса AA-900640-001: редактирование Release notes своей custom-конфигурации. */
export const CONFIGURATION_RELEASE_NOTES = {
  caseId: CASE_ID,
  title: 'Редактирование Release notes сохраняет введённый текст',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          '("Add configuration", sample_config.csv) с меткой прогона и задают ей исходный текст ' +
          'Release notes; Cleanup возвращает исходный текст и удаляет конфигурацию.',
      },
    ],
  },
  buildCustomConfigName,
  buildOriginalNotes,
  editedText: 'AA-900640 release notes edited',
  /** Заголовок блока (верхний регистр — из CSS). */
  panelTitle: /^\s*release notes\s*$/i,
  /** Заголовок окна. */
  modalTitle: /^\s*Release notes\s*$/i,
  selectors: {
    /** Строка блока "RELEASE NOTES". */
    row: 'app-pair.release-note',
    /** Текст строки блока. */
    rowText: 'app-pair-text-content.note-text',
    /** Окно "RELEASE NOTES". */
    modal: 'app-release-note-modal',
    modalTitle: 'app-modal-title .title',
    /** Текст заметки в окне до "Edit". */
    modalText: '[test-id$="_note-text"]',
    /** Поле заметки после "Edit". */
    field: 'textarea[formcontrolname="note"]',
    editButton: 'app-button[test-id$="_edit"]',
    saveButton: 'app-button[test-id$="_save"]',
    /** Крестик окна. */
    closeButton: 'app-modal-close-button',
  },
  /** Ответ сохранения: PUT /api/ecuMapConfigs/<id>/notes/<noteId>. */
  api: { saveMethod: 'PUT', notesPath: /^\/api\/ecuMapConfigs\/\d+\/notes\/\d+$/ },
  /** Таймаут теста: создание конфигурации визардом, три сохранения и удаление. */
  testTimeoutMs: 300_000,
  /** Таймаут ожидания ответа сохранения. */
  saveTimeoutMs: 60_000,
  steps: {
    modalTitle: '1.1 Открывается окно "RELEASE NOTES"',
    modalText: '1.1 Окно "RELEASE NOTES" показывает текущий текст',
    editButton: '1.1 В окне "RELEASE NOTES" есть кнопка "Edit"',
    editable: '2.1 Текст в окне становится доступен для редактирования',
    editedValue: '3.1 Поле содержит "AA-900640 release notes edited"',
  },
  expected:
    '4.1 В блоке "RELEASE NOTES" конфигурации отображается "AA-900640 release notes edited".',
};
