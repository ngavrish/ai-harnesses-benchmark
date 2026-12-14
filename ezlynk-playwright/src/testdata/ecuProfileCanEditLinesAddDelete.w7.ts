import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900406-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900406-001: редактор строк добавляет и удаляет строку CAN-команды. */
export const ECU_PROFILE_CAN_EDIT_LINES_ADD_DELETE = {
  caseId: CASE_ID,
  title: 'Редактор строк добавляет и удаляет строку CAN-команды',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Имя собственной копии профиля с меткой прогона. */
  profileName: createRunName('AA-900406 CAN'),
  /** CAN-команда кейса: описание пустое, строка "Line 1" — Arb id 7E0, byte 1 01. */
  command: { name: createRunName('AA-900406 cmd'), description: '' },
  copyOption: 'Copy',
  cancelButton: 'Cancel',
  profileCreatedTitle: 'PROFILE CREATED',
  /** Заголовок окна (прописные буквы могут задаваться CSS). */
  editLinesTitle: /^\s*edit command lines\s*$/i,
  addLineText: 'Add line',
  firstLineName: 'Line 1',
  secondLineName: 'Line 2',
  /** Поля данных строки: Arb id и byte 1…8. */
  lineValueFieldCount: 9,
  infoTabText: /^\s*info\s*$/i,
  emptyCanTab: /^\s*can commands \(0\)\s*$/i,
  canTabWithCommand: /^\s*can commands \(1\)\s*$/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
  },
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    lineAdded:
      '1.1 Под строкой "Line 1" появляется новая строка "Line 2" с редактируемыми полями данных.',
    trashShown: '2.1 Рядом со строкой "Line 2" появляется кнопка с иконкой корзины.',
    lineDeleted: '3.1 Строка "Line 2" удаляется, а строка "Line 1" остаётся в модальном окне.',
  },
};
