import { createRunName } from './runData.js';

const CASE_ID = 'AA-900742-001';

/**
 * Данные кейса AA-900742-001: в ECU Editor чернового профиля на мапе "Vehicle Speed Limits" закрытие
 * секции "Notes" скрывает её, а её место занимает расширенная секция "Info".
 */
export const ECU_NOTES_CLOSE_INFO = {
  caseId: CASE_ID,
  title: 'Закрытие "Notes" скрывает секцию, её место занимает расширенная секция "Info"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только чтение) и с
   * повреждёнными данными, поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID
   * F_SUPERDUTY_1112_67LCA, ECM+TCM).
   */
  copyName: createRunName('AA-900742 draft'),
  /** Локаторы секции "Notes" и её флажка в меню "View options" (проверены вручную). */
  selectors: {
    /** Значок закрытия в заголовке секции "Notes". */
    notesCloseIcon: '.map-body-info-container .notes-panel .map-panel-close-icon',
    /** Флажок "Notes" меню "View options" и его подпись (по подписи переключается флажок). */
    notesOption: '#noteOption',
    notesOptionLabel: 'label[for="noteOption"]',
  },
  /** Допуск сравнения координат и высот секций, px. */
  layoutTolerancePx: 1,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    notesClosed: '1.1 Секция "Notes" скрыта, её место занимает расширенная секция "Info".',
  },
};
