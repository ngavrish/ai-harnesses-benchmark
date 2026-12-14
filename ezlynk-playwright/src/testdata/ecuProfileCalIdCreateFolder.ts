import { createRunName } from './runData.js';

const CASE_ID = 'AA-900272-001';

/** Имя папки из текста кейса; на стенде к нему добавляется метка прогона. */
const CASE_FOLDER_NAME = 'AA-900272-folder';

/** Данные кейса AA-900272-001: "+ New" → "Create folder" добавляет папку в первую папку Cal ID вкладки PUBLIC. */
export const ECU_PROFILE_CAL_ID_CREATE_FOLDER = {
  caseId: CASE_ID,
  title: '"Create folder" добавляет папку в таблицу первой папки Cal ID вкладки PUBLIC',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  caseFolderName: CASE_FOLDER_NAME,
  /** Имя папки "AA-900272-folder" с меткой прогона: воркеры и повторные прогоны не пересекаются. */
  folderName: createRunName(CASE_FOLDER_NAME),
  createFolderOption: 'Create folder',
  deleteOption: 'Delete',
  /** В DOM заголовок окна может быть строчным, заглавным его делает CSS. */
  modalTitle: /^\s*create folder\s*$/i,
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  folderNamePlaceholder: 'Folder name',
  createButton: 'Create',
  api: {
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  loadTimeoutMs: 60000,
  /** Вход ждёт список клиентов до 180 с, подготовка и очистка открывают папку Cal ID. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 4.2 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Create folder".',
    modal:
      '2.1 Открывается модальное окно "Create folder" с полем "Folder name" и кнопкой "Create".',
    modalClosed: '4.1 Модальное окно закрывается.',
  },
};
