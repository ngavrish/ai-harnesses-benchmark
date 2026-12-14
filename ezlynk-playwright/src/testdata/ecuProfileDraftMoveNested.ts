import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900476-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Формирует имя объекта кейса с меткой прогона, чтобы варианты не пересекались.
 * @param label Часть имени, отличающая объект кейса.
 * @returns Имя с меткой прогона.
 */
function formatCaseName(label: string): string {
  return `AA-900476 ${label} ${readRunTag()}`;
}

/**
 * Данные кейса AA-900476-001: draft ECU-профиль перемещается из корня Cal ID на вкладке DRAFT
 * во вложенную Draft-подпапку через 3dot → "Move".
 */
export const ECU_PROFILE_DRAFT_MOVE_NESTED = {
  caseId: CASE_ID,
  title: 'Draft ECU-профиль перемещается из корня во вложенную подпапку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Public-профиль техника A в корне Cal ID: его копия становится draft-профилем кейса. */
  sourceProfileName: 'AAT-REAL pub 5',
  /** Draft-профиль кейса в корне DRAFT (Preconditions). */
  get profileName(): string {
    return formatCaseName('draft');
  },
  /** Папка в корне DRAFT, внутри которой лежит вложенная подпапка (Preconditions). */
  get parentFolderName(): string {
    return formatCaseName('parent');
  },
  /** Вложенная Draft-подпапка — цель перемещения (Preconditions). */
  get nestedFolderName(): string {
    return formatCaseName('nested');
  },
  moveOption: 'Move',
  deleteOption: 'Delete',
  createFolderOption: 'Create folder',
  folderNamePlaceholder: 'Folder name',
  createButton: 'Create',
  moveButton: 'Move',
  /** Заголовок окна в DOM строчный или заглавный — заглавные буквы рисует CSS. */
  moveModalTitle: /^\s*move 1 item to\s*$/i,
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  /** Первая хлебная крошка папок вкладки DRAFT. */
  draftBreadcrumb: /^\s*Draft ECU Profiles\s*$/,
  routes: {
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь страницы Draft-подпапки Cal ID.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы стенда.
     */
    buildDraftFolder: (folderId: number): string =>
      `/wp/ecuProfile/list/draft/${CAL_ID}/folder/${folderId}`,
    /**
     * Формирует шаблон адреса страницы Draft-подпапки Cal ID.
     * @param folderId Идентификатор подпапки.
     * @returns Регулярное выражение адреса.
     */
    buildDraftFolderUrl: (folderId: number): RegExp =>
      new RegExp(`/wp/ecuProfile/list/draft/${CAL_ID}/folder/${folderId}(\\?.*)?$`),
  },
  api: {
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&skip=0&take=100&owner=3&source=3',
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
    /**
     * Формирует начало пути перемещения профиля: POST .../moveToFolder/<id папки | null>.
     * @param profileId Идентификатор профиля.
     * @returns Начало пути API.
     */
    buildMoveToFolder: (profileId: number): string => `/api/ECUProfile/${profileId}/moveToFolder/`,
  },
  /** Ответы копирования, перемещения и загрузки списков на стенде бывают дольше минуты. */
  apiTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Move".',
    modal:
      '2.1 Открывается модальное окно "MOVE 1 ITEM TO"; корневая Draft-папка выбрана, а кнопка "Move" неактивна.',
    nestedSelected:
      '3.1 Выбранная подпапка отмечена иконкой галочки, и кнопка "Move" становится активной.',
    closed: '4.1 Модальное окно закрывается.',
  },
};
