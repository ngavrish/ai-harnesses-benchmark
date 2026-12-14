import { createRunName } from './runData.js';

const CASE_ID = 'AA-900286-001';

/** Имя папки из текста кейса; на стенде к нему добавляется метка прогона. */
const CASE_FOLDER_NAME = 'AA-900286 folder';

/** Данные кейса AA-900286-001: статус Auto Share папки открывает окно "Auto Share Folder". */
export const ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL = {
  caseId: CASE_ID,
  title: 'Кнопка статуса Auto Share папки открывает модальное окно "Auto Share Folder"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  caseFolderName: CASE_FOLDER_NAME,
  /** Имя папки "AA-900286 folder" с меткой прогона: воркеры и повторные прогоны не пересекаются. */
  folderName: createRunName(CASE_FOLDER_NAME),
  /** Статус "OFF" в DOM строчный (" off"), заглавным его делает CSS. */
  statusOff: /^\s*off\s*$/i,
  modalTitle: 'Auto Share Folder',
  radioOn: 'Auto share folder on',
  radioOff: 'Auto share folder off',
  doneButton: 'Done',
  cancelButton: 'Cancel',
  /** Загрузка формы входа и выбора портала на стенде бывает дольше минуты. */
  slowLoginTimeoutMs: 150000,
  /** Вход ждёт список клиентов до 180 с, подготовка и очистка открывают папку Cal ID. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 1.2 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    modalOpened: '1.1 Открывается модальное окно "Auto Share Folder".',
  },
};
