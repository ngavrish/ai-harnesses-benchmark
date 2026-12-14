import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900541-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (repeat-each); задаёт фикстура перед подготовкой, входит в имена данных. */
const runLabel = { repeat: 0 };

/**
 * Формирует имя сущности кейса с меткой прогона и номером повтора.
 * @param name Имя сущности кейса, например "AA-900541 first".
 * @returns Имя вида "AA-900541 first r0 <метка прогона>".
 */
function formatCaseName(name: string): string {
  return createRunName(`${name} r${runLabel.repeat}`);
}

/** Данные кейса AA-900541-001: удаление из таблицы вложенной Public-папки и с вкладки INFO профиля корня DRAFT. */
export const ECU_PROFILE_DELETE_RETURN = {
  caseId: CASE_ID,
  title:
    'Удаление обновляет таблицу или возвращает в исходную папку в зависимости от точки запуска',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Своя папка в корне PUBLIC Cal ID — родитель вложенной Public-папки. */
  get parentFolderName(): string {
    return formatCaseName('AA-900541 parent');
  },
  /** Своя вложенная Public-папка с первым профилем. */
  get nestedFolderName(): string {
    return formatCaseName('AA-900541 nested');
  },
  /** Первый профиль: копия "AAT-REAL pub 5", опубликованная во вложенную Public-папку. */
  get firstProfileName(): string {
    return formatCaseName('AA-900541 first');
  },
  /** Второй профиль: копия "AAT-REAL pub 5" в корне DRAFT Cal ID. */
  get secondProfileName(): string {
    return formatCaseName('AA-900541 second');
  },
  /** Общий публичный профиль-источник копий "AAT-REAL pub 5" (только копируется, не меняется). */
  sourceProfileId: 38298,
  copyOption: 'Copy',
  publishOption: 'Publish',
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  confirmPublishingTitle: /^\s*2\. Confirm publishing\s*$/i,
  infoTabText: /^\s*info\s*$/i,
  /** Префикс test-id строки профиля в таблице; за ним — id профиля. */
  profileRowIdPrefix: 'ecu_profile_id_',
  routes: {
    /** Корень DRAFT Cal ID с сортировкой по имени по убыванию: свои строки ищутся прокруткой порций. */
    draftRootByNameDesc: `/wp/ecuProfile/list/draft/${CAL_ID}?sortBy=name&sortDir=desc`,
    /**
     * Строит маршрут таблицы Public-папки Cal ID.
     * @param folderId Id папки.
     * @returns Маршрут таблицы папки.
     */
    buildFolderRoute: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
    /**
     * Строит маршрут вкладки INFO профиля.
     * @param folder Вкладка Cal ID: public или draft.
     * @param id Id профиля.
     * @returns Маршрут страницы INFO.
     */
    buildProfileInfo: (folder: 'public' | 'draft', id: number): string =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/info`,
    draftRootUrl: new RegExp(`/wp/ecuProfile/list/draft/${CAL_ID}(\\?|$)`),
    /**
     * Строит шаблон URL вложенной Public-папки.
     * @param folderId Id папки.
     * @returns Шаблон URL таблицы папки.
     */
    buildFolderUrl: (folderId: number): RegExp =>
      new RegExp(`/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}(\\?|$)`),
    /**
     * Строит шаблон URL вкладки INFO draft-профиля.
     * @param id Id профиля.
     * @returns Шаблон URL вкладки INFO.
     */
    buildDraftInfoUrl: (id: number): RegExp =>
      new RegExp(`/wp/ecuProfile/list/draft/${CAL_ID}/profile/${id}/info(\\?|$)`),
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    deleteItems: '/api/ecuProfileItems/delete',
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    /**
     * Строит путь публикации профиля.
     * @param id Id draft-профиля.
     * @returns Путь POST /api/ECUProfile/<id>/Publish.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
  },
  /** Сколько раз открывать корень DRAFT заново, если порция с нужной строкой не пришла. */
  folderOpenAttempts: 2,
  slowRequestTimeoutMs: 150_000,
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    firstMenu: '1.1 Открывается дропдаун с опцией "Delete".',
    firstModal: '2.1 Открывается модальное окно "DELETE 1 ITEM".',
    tableUpdated:
      '3.1 Модальное окно закрывается, таблица вложенной Public-папки обновляется, и первый профиль в ней отсутствует.',
    infoOpened: '4.1 Открывается вкладка "INFO" второго профиля.',
    secondMenu: '5.1 Открывается дропдаун с опцией "Delete".',
    secondModal: '6.1 Открывается модальное окно "DELETE 1 ITEM".',
    draftRootOpened:
      '7.1 Модальное окно закрывается и открывается таблица корневой Draft-папки, из которой была открыта INFO; второй профиль в таблице отсутствует.',
  },
};
