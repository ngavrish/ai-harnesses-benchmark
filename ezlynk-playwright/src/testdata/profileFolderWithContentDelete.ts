import { createRunName } from './runData.js';
const CASE_ID = 'AA-900559-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (repeat-each); задаёт фикстура перед подготовкой, входит в имена данных. */
const runLabel = { repeat: 0 };

/**
 * Формирует имя сущности кейса с номером повтора и меткой прогона.
 * @param name Имя из кейса, например "AA-900559 nested".
 * @returns Имя вида "AA-900559 nested r0 <метка прогона>".
 */
function formatCaseName(name: string): string {
  return createRunName(`${name} r${runLabel.repeat}`);
}

/** Данные кейса AA-900559-001: 3dot папки с вложениями → "Delete" → окно-предупреждение → "Delete". */
export const PROFILE_FOLDER_WITH_CONTENT_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление папки с вложениями выполняется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Общий префикс имён папки кейса в корне Cal ID (для Cleanup вместе с isRunName). */
  folderPrefix: 'AA-900559 r',
  /** Одноразовая папка "AA-900559" в корне Cal ID. */
  get folderName(): string {
    return formatCaseName('AA-900559');
  },
  /** Вложенная папка "AA-900559 nested". */
  get nestedFolderName(): string {
    return formatCaseName('AA-900559 nested');
  },
  /** Профиль "AA-900559 profile" в папке "AA-900559" (копия общего "AAT-REAL pub 5"). */
  get profileName(): string {
    return formatCaseName('AA-900559 profile');
  },
  deleteOption: 'Delete',
  deleteButtonText: 'Delete',
  cancelButtonText: 'Cancel',
  warningTitle: /^\s*DELETE 1 item\s*$/i,
  /** Текст предупреждения об удалении в теле окна. */
  warningConfirmText: /Please confirm deleting 1 item\./,
  /** Всплывающее уведомление об ошибке операции. */
  errorNotificationText: /error|fail|went wrong|unable|cannot delete/i,
  routes: {
    notFound: /\/wp\/notFound(\?|$)/,
    /**
     * Строит маршрут подпапки Cal ID на вкладке PUBLIC.
     * @param id Id папки.
     * @returns Маршрут папки.
     */
    buildFolder: (id: number): string => `/wp/ecuProfile/list/public/${CAL_ID}/folder/${id}`,
    /**
     * Строит маршрут вкладки INFO публичного профиля.
     * @param id Id профиля.
     * @returns Маршрут страницы INFO.
     */
    buildProfileInfo: (id: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/info`,
  },
  api: {
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Копирование, публикация и удаление на стенде бывают дольше минуты. */
  slowRequestTimeoutMs: 150_000,
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Delete".',
    warning:
      '2.1 Открывается модальное окно с предупреждением об удалении и кнопкой "Delete"; удаление непустой папки не блокируется.',
    closed: '3.1 Модальное окно закрывается без ошибок.',
    deleted:
      '3.2 Папка "AA-900559" вместе с вложенной папкой "AA-900559 nested" и профилем "AA-900559 profile" удалена и не отображается в таблице.',
  },
};
