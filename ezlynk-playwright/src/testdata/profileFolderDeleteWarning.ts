import { createRunName } from './runData.js';
const CASE_ID = 'AA-900557-001';

/** Данные кейса AA-900557-001: 3dot папки → "Delete" → окно-предупреждение → "Delete". */
export const PROFILE_FOLDER_DELETE_WARNING = {
  caseId: CASE_ID,
  title:
    '"Delete" для папки показывает предупреждающий алерт, а удаление выполняется только по нажатию "Delete" в алерте',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Общий префикс имени папки кейса (для Cleanup вместе с isRunName). */
  folderPrefix: 'AA-900557 ',
  /** Одноразовая папка "AA-900557" с меткой прогона. */
  get folderName(): string {
    return createRunName('AA-900557');
  },
  deleteOption: 'Delete',
  deleteButtonText: 'Delete',
  cancelButtonText: 'Cancel',
  /** Заголовок окна-предупреждения: в DOM "DELETE 1 item". */
  warningTitle: /^\s*delete 1 item\s*$/i,
  /** Текст предупреждения об удалении в теле окна. */
  warningConfirmText: /Please confirm deleting 1 item\./,
  warningCriticalText: /^\s*This cannot be undone\.\s*$/,
  api: {
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Delete".',
    warning:
      '2.1 Открывается модальное окно с предупреждением об удалении и кнопкой "Delete"; папка "AA-900557" пока не удалена и по-прежнему отображается в таблице за модальным окном.',
    closed: '3.1 Модальное окно закрывается.',
    deleted: '3.2 Папка "AA-900557" удалена и не отображается в таблице.',
  },
};
