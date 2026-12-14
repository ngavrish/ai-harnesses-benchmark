import { createRunName } from './runData.js';

const CASE_ID = 'AA-900572-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900572-001: окно "DELETE N ITEM(S)" и удаление одного и нескольких элементов. */
export const ECU_PROFILE_BULK_DELETE = {
  caseId: CASE_ID,
  title:
    'Окно удаления показывает количество выбранных элементов, и "Delete" удаляет один и несколько элементов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Пустые папки "AA-900572 folder 1..3" только для удаления в этом кейсе (Test Data), с меткой прогона. */
  get folderNames(): string[] {
    return [1, 2, 3].map((index) => createRunName(`AA-900572 folder ${index}`));
  },
  /** Заголовок окна в DOM — "DELETE 1 item"; верхний регистр задаёт CSS. */
  singleTitle: /^\s*DELETE 1 ITEM\s*$/i,
  multipleTitle: /^\s*DELETE 2 ITEMS\s*$/i,
  singleSelected: /^\s*1 item selected/i,
  multipleSelected: /^\s*2 items selected/i,
  deleteButton: 'Delete',
  cancelButton: 'Cancel',
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    deleteItems: '/api/ecuProfileItems/delete',
  },
  wheelStepPx: 600,
  scrollWaitMs: 5000,
  loadTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    singleOpened: '2.1 Открывается модальное окно "DELETE 1 ITEM".',
    singleDeleted: '3.1 Папка "AA-900572 folder 1" удалена и отсутствует в таблице.',
    multipleOpened: '5.1 Открывается модальное окно "DELETE 2 ITEMS".',
    multipleDeleted:
      '6.1 Папки "AA-900572 folder 2" и "AA-900572 folder 3" удалены и отсутствуют в таблице.',
  },
};
