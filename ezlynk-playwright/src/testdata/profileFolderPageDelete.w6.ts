import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900561-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (repeat-each); задаёт фикстура перед подготовкой, входит в имя папки. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900561-001: удаление папки со страницы самой папки. */
export const PROFILE_FOLDER_PAGE_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление папки со страницы самой папки удаляет эту папку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Одноразовая папка "AA-900561" с номером повтора и меткой прогона. */
  get folderName(): string {
    return createRunName(`AA-900561 r${runLabel.repeat}`);
  },
  deleteOption: 'Delete',
  deleteButtonText: 'Delete',
  /** Текст предупреждения об удалении в теле окна. */
  warningConfirmText: /Please confirm deleting 1 item\./,
  routes: {
    /**
     * Строит шаблон URL страницы папки в корне Cal ID на вкладке PUBLIC.
     * @param id Id папки.
     * @returns Регулярное выражение URL папки.
     */
    buildFolderUrl: (id: number): RegExp => new RegExp(`/public/${CAL_ID}/folder/${id}(\\?|$)`),
    /** URL корневой папки Cal ID на вкладке PUBLIC (без подпапки). */
    rootUrl: new RegExp(`/wp/ecuProfile/list/public/${CAL_ID}(\\?|$)`),
  },
  api: {
    /** Список таблицы папки Cal ID на вкладке PUBLIC (запрос отправляет само приложение). */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Ожидание ответа приложения со списком папки. */
  listTimeoutMs: 60_000,
  testTimeoutMs: 240_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    folderPage: '1.1 Открывается страница папки "AA-900561".',
    menu: '2.1 Открывается дропдаун с опцией "Delete".',
    warning: '3.1 Открывается модальное окно с предупреждением об удалении и кнопкой "Delete".',
    closed: '4.1 Модальное окно закрывается.',
    deleted: '4.2 Папка "AA-900561" не отображается в таблице корневой папки Cal ID.',
  },
};
