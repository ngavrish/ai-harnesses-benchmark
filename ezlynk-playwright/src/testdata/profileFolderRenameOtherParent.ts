import { createRunName } from './runData.js';
const CASE_ID = 'AA-900555-001';

/** Данные кейса AA-900555-001: переименование папки в имя папки, которая лежит в другой папке. */
export const PROFILE_FOLDER_RENAME_OTHER_PARENT = {
  caseId: CASE_ID,
  title: 'Переименование папки в имя папки из другой папки выполняется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Общий префикс имён папок кейса (для Cleanup вместе с isRunName). */
  folderPrefix: 'AA-900555 ',
  /** Переименовываемая корневая папка "AA-900555 old" с меткой прогона. */
  get oldFolderName(): string {
    return createRunName('AA-900555 old');
  },
  /** Корневая папка "AA-900555 other parent" с меткой прогона. */
  get otherParentFolderName(): string {
    return createRunName('AA-900555 other parent');
  },
  /** Папка "AA-900555 same" внутри "other parent" и новое имя для "old" (с меткой прогона). */
  get sameFolderName(): string {
    return createRunName('AA-900555 same');
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    modal: '2.1 Открывается модальное окно "RENAME FOLDER" с полем имени.',
    input: '3.1 Поле имени содержит "AA-900555 same".',
    renamed: '4.1 Папка сразу отображается в таблице под именем "AA-900555 same".',
  },
};
