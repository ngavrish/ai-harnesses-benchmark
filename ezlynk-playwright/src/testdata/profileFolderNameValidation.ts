import { createRunName } from './runData.js';
const CASE_ID = 'AA-900466-001';

/** Данные кейса AA-900466-001: пустое или занятое на текущем уровне имя блокирует создание папки. */
export const PROFILE_FOLDER_NAME_VALIDATION = {
  caseId: CASE_ID,
  title: 'Пустое или занятое на текущем уровне имя блокирует создание папки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя подпапки "AA-900466 existing" в корне Cal ID (Preconditions, шаг 5). */
  get existingFolderName(): string {
    return createRunName('AA-900466 existing');
  },
  emptyNameTip: 'Please specify a name',
  duplicateNameTip: 'Folder name already exists',
  /** Пауза app-button между нажатиями одной кнопки, мс (clickDelay приложения). */
  buttonClickDelayMs: 350,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Create folder".',
    modal:
      '2.1 Открывается модальное окно "Create folder" с полем "Folder name" и кнопкой "Create".',
    emptyIcon: '3.1 В поле "Folder name" появляется круглая иконка (!).',
    emptyTip: '4.1 Отображается тултип с текстом "Please specify a name".',
    duplicateIcon: '6.1 В поле "Folder name" появляется круглая иконка (!).',
    noDuplicate:
      '6.2 В таблице корневой папки Cal ID не появляется ещё одна папка с именем "AA-900466 existing".',
    duplicateTip: '7.1 Отображается тултип с текстом "Folder name already exists".',
  },
};
