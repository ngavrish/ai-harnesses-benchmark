import { createRunName } from './runData.js';
const CASE_ID = 'AA-900558-001';

/** Данные кейса AA-900558-001: 3dot пустой папки → "Delete" → окно-предупреждение → "Delete". */
export const PROFILE_EMPTY_FOLDER_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление пустой папки выполняется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Общий префикс имени папки кейса (для Cleanup вместе с isRunName). */
  folderPrefix: 'AA-900558 ',
  /** Одноразовая пустая папка "AA-900558" с меткой прогона. */
  get folderName(): string {
    return createRunName('AA-900558');
  },
  deleteOption: 'Delete',
  deleteButtonText: 'Delete',
  /** Текст предупреждения об удалении в теле окна. */
  warningConfirmText: /Please confirm deleting 1 item\./,
  /** Всплывающее уведомление об ошибке операции. */
  errorNotificationText: /error|fail|went wrong|unable|cannot delete/i,
  api: {
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Delete".',
    warning: '2.1 Открывается модальное окно с предупреждением об удалении и кнопкой "Delete".',
    closed: '3.1 Модальное окно закрывается без ошибок.',
    deleted: '3.2 Пустая папка "AA-900558" удалена и не отображается в таблице.',
  },
};
