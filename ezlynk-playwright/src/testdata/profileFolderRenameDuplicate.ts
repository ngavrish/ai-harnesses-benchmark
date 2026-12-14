import { createRunName } from './runData.js';
const CASE_ID = 'AA-900554-001';

/** Данные кейса AA-900554-001: переименование папки в имя существующей папки того же уровня. */
export const PROFILE_FOLDER_RENAME_DUPLICATE = {
  caseId: CASE_ID,
  title:
    'Переименование папки в имя существующей папки того же уровня отклоняется ошибкой валидации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Общий префикс имён папок кейса (для Cleanup вместе с isRunName). */
  folderPrefix: 'AA-900554 ',
  /** Переименовываемая папка "AA-900554 old" с меткой прогона. */
  get oldFolderName(): string {
    return createRunName('AA-900554 old');
  },
  /** Существующая папка того же уровня "AA-900554 existing" с меткой прогона. */
  get existingFolderName(): string {
    return createRunName('AA-900554 existing');
  },
  /** Текст ошибки уникальности имени папки в тултипе иконки (!). */
  duplicateNameError: /^\s*Folder name already exists\s*$/,
  /** Тултип раскрыт: у app-tip-content нет класса "hide". */
  tipShownClass: /^(?![\s\S]*\bhide\b)/,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    modal: '2.1 Открывается модальное окно "RENAME FOLDER" с полем имени.',
    input: '3.1 Поле имени содержит "AA-900554 existing".',
    error: '4.1 Отображается ошибка валидации: папки в одной папке должны иметь уникальные имена.',
  },
};
