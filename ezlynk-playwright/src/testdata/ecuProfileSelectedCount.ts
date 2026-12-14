import { createRunName } from './runData.js';

const CASE_ID = 'AA-900566-001';

/** Данные кейса AA-900566-001: счётчик выбранных элементов и иконки перемещения и удаления. */
export const ECU_PROFILE_SELECTED_COUNT = {
  caseId: CASE_ID,
  title:
    'Счётчик выбранных элементов и иконки перемещения и удаления соответствуют выбору в таблице',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Собственная папка в корне Cal ID на вкладке PUBLIC — таблица кейса (Test Data). */
  get containerName(): string {
    return createRunName('AA-900566 table');
  },
  /** Два собственных элемента таблицы (Test Data): первый выбирается на шаге 2. */
  get itemNames(): string[] {
    return [1, 2].map((index) => createRunName(`AA-900566 item ${index}`));
  },
  noneSelected: /^\s*0 items selected\s*$/i,
  oneSelected: /^\s*1 item selected\s*$/i,
  /** "N items selected", где N — число элементов таблицы кейса. */
  allSelected: /^\s*2 items selected\s*$/i,
  disabledClass: /\bdisabled-action\b/,
  enabledClass: /^(?!.*\bdisabled-action\b).*$/,
  inactiveOpacity: '0.5',
  activeOpacity: '1',
  folderUrl: /\/folder\/(\d+)(\?|$)/,
  wheelStepPx: 600,
  scrollWaitMs: 5000,
  loadTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noneSelected:
      '1.1 Отображается "0 items selected"; кнопки с иконками стрелки (перемещение) и корзины (удаление) неактивны (полупрозрачные, нажатие ничего не открывает).',
    oneSelected: '2.1 Отображается "1 item selected".',
    iconsActive: '2.2 Кнопки с иконками стрелки (перемещение) и корзины (удаление) активны.',
    allSelected: '3.1 Выбраны все элементы таблицы; "N items selected" показывает их количество.',
  },
};
