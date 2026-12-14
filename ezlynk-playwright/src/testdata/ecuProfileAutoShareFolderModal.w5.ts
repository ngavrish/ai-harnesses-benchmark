import { createRunName } from './runData.js';

const CASE_ID = 'AA-900286-001';

/** Имя папки из текста кейса; на стенде к нему добавляется метка прогона. */
const CASE_FOLDER_NAME = 'AA-900286 folder';

/** Данные кейса AA-900286-001: кнопка статуса Auto Share папки открывает окно "Auto Share Folder". */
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
  /** Имя папки "AA-900286 folder" с меткой прогона: воркеры и повторные прогоны не пересекаются. */
  get folderName(): string {
    return createRunName(CASE_FOLDER_NAME);
  },
  /** Статус "OFF" в DOM строчный (" off"), заглавным его делает CSS. */
  autoShareOff: /^\s*off\s*$/i,
  modalTitle: /^\s*Auto Share Folder\s*$/i,
  radioOn: 'Auto share folder on',
  radioOff: 'Auto share folder off',
  doneButton: 'Done',
  /** Вход на стенде бывает долгим, подготовка и уборка открывают корень Cal ID. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 1.2 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    modalOpened: '1.1 Открывается модальное окно "Auto Share Folder".',
  },
};
