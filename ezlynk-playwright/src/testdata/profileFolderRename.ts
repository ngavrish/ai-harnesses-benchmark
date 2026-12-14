import { createRunName } from './runData.js';
const CASE_ID = 'AA-900553-001';

/** Данные кейса AA-900553-001: переименование папки в уникальное имя через 3dot → "Rename". */
export const PROFILE_FOLDER_RENAME = {
  caseId: CASE_ID,
  title: 'Переименование папки в уникальное имя сразу отображает новое имя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Общий префикс имён папок кейса (для Cleanup вместе с isRunName). */
  folderPrefix: 'AA-900553 ',
  /** Исходное имя папки "AA-900553 old" с меткой прогона. */
  get oldFolderName(): string {
    return createRunName('AA-900553 old');
  },
  /** Новое уникальное имя "AA-900553 new" с меткой прогона. */
  get newFolderName(): string {
    return createRunName('AA-900553 new');
  },
  renameOption: 'Rename',
  /** Заголовок окна: в DOM "Rename folder", заглавными буквами выводится через CSS. */
  renameModalTitle: /^\s*rename folder\s*$/i,
  saveButtonText: /^\s*Save\s*$/,
  cancelButtonText: /^\s*Cancel\s*$/,
  api: {
    rename: /^\/api\/ecuProfileFolder\/\d+\/rename$/,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    modal: '2.1 Открывается модальное окно "RENAME FOLDER" с полем имени.',
    input: '3.1 Поле имени содержит "AA-900553 new".',
    renamed: '4.1 Папка сразу отображается в таблице под именем "AA-900553 new".',
  },
};
