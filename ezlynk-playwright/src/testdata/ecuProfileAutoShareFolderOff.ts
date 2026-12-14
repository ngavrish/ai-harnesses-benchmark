import { createRunName } from './runData.js';

const CASE_ID = 'AA-900288-001';

/** Имена папки и подпапки из текста кейса; на стенде к ним добавляется метка прогона. */
const CASE_FOLDER_NAME = 'AA-900288 folder';
const CASE_SUBFOLDER_NAME = 'AA-900288 subfolder';

/** Данные кейса AA-900288-001: выключение автошары папки меняет только её статус на "NO". */
export const ECU_PROFILE_AUTO_SHARE_FOLDER_OFF = {
  caseId: CASE_ID,
  title: 'Выключение автошары папки меняет только её статус на "NO"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  caseFolderName: CASE_FOLDER_NAME,
  /** Имя папки "AA-900288 folder" с меткой прогона: воркеры и повторные прогоны не пересекаются. */
  folderName: createRunName(CASE_FOLDER_NAME),
  /** Имя подпапки "AA-900288 subfolder" с меткой прогона. */
  subfolderName: createRunName(CASE_SUBFOLDER_NAME),
  /** Подготовка: новая папка создаётся с выключенной автошарой (в DOM строчный " off", заглавным делает CSS). */
  statusOff: /^\s*off\s*$/i,
  /** Подготовка: включённая автошара папки на стенде подписана " on" (в кейсе — "YES"). */
  statusOn: /^\s*on\s*$/i,
  /** Ожидаемый результат 2.2 из текста кейса: статус "NO" (регистр задаёт CSS). */
  statusNo: /^\s*no\s*$/i,
  createButton: 'Create',
  checkedClass: /(^|\s)checked(\s|$)/,
  api: {
    /** PUT /api/ecuProfileFolder/{id}/Generic?isGeneric=true|false — сохранение автошары папки. */
    folder: '/api/ecuProfileFolder',
    generic: 'Generic',
  },
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.3 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    toggleOff: '1.1 Тоггл отображает выключенное состояние.',
    modalClosed: '2.1 Модальное окно закрывается.',
    statusNo: '2.2 В строке папки отображается статус "NO".',
  },
};
