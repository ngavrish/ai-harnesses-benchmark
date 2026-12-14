import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900741-001';

/**
 * Данные кейса AA-900741-001: в ECU Editor чернового профиля на мапе "Vehicle Speed Limits" в секцию
 * "Notes" вводится текст заметки, и он отображается в секции.
 */
export const ECU_MAP_NOTES_INPUT = {
  caseId: CASE_ID,
  title: 'В секцию "Notes" вводятся данные',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный: "Notes" в нём только
   * для чтения. Поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA,
   * ECM+TCM).
   */
  copyName: createRunName('AA-900741 draft'),
  /** Мапа, открытая в Preconditions (верхний уровень ECM MAPS). */
  mapName: 'Vehicle Speed Limits',
  /** Текст заметки из данных кейса. */
  noteText: 'AAT-REAL note 1',
  /** Локаторы секции "Notes" черновика (проверены вручную). */
  selectors: {
    /** Поле заметки секции "Notes" (в публичном профиле его нет). */
    notesField: '.map-body-info-container .notes-panel #wrapper-notes',
    /** Значок редактирования заметки. */
    editIcon: '.textarea__content__controls-img',
    /** Поле ввода заметки: скрыто, пока заметку не открыли для ввода. */
    input: 'textarea',
    /** Кнопка подтверждения ввода ("готово"). */
    doneButton: '.textarea__content__field__actions__button-ok',
    /** Текст заметки в секции; пустая заметка показывает подсказку с классом placeholder. */
    preview: 'p.textarea__content__field__field-item_text_preview',
  },
  /** Класс текста секции, когда заметка пуста и показана подсказка. */
  placeholderClass: /(^|\s)placeholder(\s|$)/,
  api: {
    /** Сохранение заметки: POST /api/EcuMapDataNote/<profileId>/<catalogId>, тело {"value": "..."}. */
    notePrefix: '/api/EcuMapDataNote/',
  },
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noteShown: '2.1 Введённый текст отображается в секции "Notes".',
  },
};
