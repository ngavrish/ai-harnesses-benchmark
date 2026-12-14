import { createRunName } from './runData.js';

const CASE_ID = 'AA-900287-001';

/** Имена папки и подпапки из текста кейса; на стенде к ним добавляется метка прогона. */
const CASE_FOLDER_NAME = 'AA-900287 folder';
const CASE_SUBFOLDER_NAME = 'AA-900287 subfolder';

/** Данные кейса AA-900287-001: включение автошары папки меняет только её статус на "YES". */
export const ECU_PROFILE_AUTO_SHARE_FOLDER_ON = {
  caseId: CASE_ID,
  title: 'Включение автошары папки меняет только её статус на "YES"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  caseFolderName: CASE_FOLDER_NAME,
  /** Имя папки "AA-900287 folder" с меткой прогона: воркеры и повторные прогоны не пересекаются. */
  folderName: createRunName(CASE_FOLDER_NAME),
  /** Имя подпапки "AA-900287 subfolder" с меткой прогона. */
  subfolderName: createRunName(CASE_SUBFOLDER_NAME),
  /** Подготовка: новая папка создаётся с выключенной автошарой (в DOM строчный " off", заглавным делает CSS). */
  statusOff: /^\s*off\s*$/i,
  /** Ожидаемый результат 2.2 из текста кейса: статус "YES" (регистр задаёт CSS). */
  statusYes: /^\s*yes\s*$/i,
  createButton: 'Create',
  checkedClass: /(^|\s)checked(\s|$)/,
  api: {
    /** PUT /api/ecuProfileFolder/{id}/Generic?isGeneric=true — сохранение автошары папки. */
    folder: '/api/ecuProfileFolder',
    generic: 'Generic',
  },
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.3 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    toggleOn: '1.1 Тоггл отображает включённое состояние.',
    modalClosed: '2.1 Модальное окно закрывается.',
    statusYes: '2.2 В строке папки отображается статус "YES".',
  },
};
