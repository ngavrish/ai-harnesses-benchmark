import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900480-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Формирует имя профиля кейса с меткой прогона, чтобы варианты не пересекались.
 * @param label Часть имени, отличающая профиль кейса.
 * @returns Имя профиля с меткой прогона.
 */
function formatCaseName(label: string): string {
  return `AA-900480 ${label} ${readRunTag()}`;
}

/**
 * Данные кейса AA-900480-001: копии из корня PUBLIC, PUBLIC-подпапки и корня DRAFT
 * создаются в корневой Draft-папке Cal ID.
 */
export const ECU_PROFILE_COPIES_DRAFT_ROOT = {
  caseId: CASE_ID,
  title: 'Копии профилей из Public и корня Draft создаются в корневой Draft-папке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Public-профиль техника A в корне Cal ID. */
  publicRootProfileName: 'AAT-REAL pub 5',
  /** Public-профиль техника A во вложенной подпапке (подпапка лежит в "AAT-REAL Target folder"). */
  publicSubfolderProfileName: 'AAT-REAL pub 3',
  /** Вложенная PUBLIC-подпапка с профилем "AAT-REAL pub 3"; id ищется по имени. */
  subfolderName: 'AAT-REAL Folder with content',
  /** Draft-профиль в корне DRAFT, создаваемый в Preconditions копированием "AAT-REAL pub 5". */
  get draftSourceName(): string {
    return formatCaseName('source draft');
  },
  /** Имя копии "AAT-REAL pub 5", созданной шагами 1–5. */
  get publicRootCopyName(): string {
    return formatCaseName('pub 5 copy');
  },
  /** Имя копии "AAT-REAL pub 3", созданной шагами 8–12. */
  get publicSubfolderCopyName(): string {
    return formatCaseName('pub 3 copy');
  },
  /** Имя копии draft-профиля, созданной шагами 14–18. */
  get draftCopyName(): string {
    return formatCaseName('draft copy');
  },
  /**
   * Суффикс имени, которое стенд предлагает в окне "Create a copy"; если такое имя уже есть в DRAFT
   * (копия другого варианта харнеса), стенд добавляет номер "(N)".
   */
  copySuffix: '-copy',
  copyOption: 'Copy',
  copyModal: 'app-copy-ecu-profile-modal',
  /** Текст заголовка в DOM — "Create a copy"; заглавными его делает CSS. */
  copyModalTitle: /^\s*Create a copy\s*$/,
  /** Текст заголовка информационного окна в DOM (textContent). */
  createdModalTitle: /^\s*PROFILE CREATED\s*$/,
  createButton: 'Create',
  okButton: 'OK',
  infoModal: 'app-info-modal',
  /** Первая хлебная крошка папок вкладки DRAFT. */
  draftBreadcrumb: /^\s*Draft ECU Profiles\s*$/,
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь страницы PUBLIC-подпапки Cal ID.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы стенда.
     */
    buildPublicSubfolder: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
    /**
     * Формирует шаблон адреса страницы PUBLIC-подпапки Cal ID.
     * @param folderId Идентификатор подпапки.
     * @returns Регулярное выражение адреса.
     */
    buildPublicSubfolderUrl: (folderId: number): RegExp =>
      new RegExp(`/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}(\\?.*)?$`),
    /** Адрес корня Cal ID на DRAFT: без подпапки, допускаются только параметры сортировки. */
    draftRootUrl: new RegExp(`/wp/ecuProfile/list/draft/${CAL_ID}(\\?.*)?$`),
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    listQuery: '?sortBy=name&sortDir=asc&skip=0&take=100&owner=3&source=3',
  },
  /** Ответы копирования и загрузки списков на стенде бывают дольше минуты. */
  apiTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicRootMenu: '1.1 Открывается дропдаун с опцией "Copy".',
    publicRootCopyModal:
      '2.1 Открывается модальное окно "Create a copy" для public-профиля из корня.',
    publicRootUnchecked: '3.1 Чекбокс "Open in editor" выключен.',
    publicRootCreated: '4.1 Открывается модальное окно "PROFILE CREATED".',
    publicRootClosed: '5.1 Модальное окно закрывается.',
    publicRootCopyInDraft: '6.1 В корневой Draft-папке отображается копия public-профиля из корня.',
    subfolderOpened: '7.1 Открывается Public-подпапка с исходным профилем.',
    subfolderMenu: '8.1 Открывается дропдаун с опцией "Copy".',
    subfolderCopyModal:
      '9.1 Открывается модальное окно "Create a copy" для public-профиля из подпапки.',
    subfolderUnchecked: '10.1 Чекбокс "Open in editor" выключен.',
    subfolderCreated: '11.1 Открывается модальное окно "PROFILE CREATED".',
    subfolderClosed: '12.1 Модальное окно закрывается.',
    subfolderCopyInDraft:
      '13.1 В корневой Draft-папке отображается копия public-профиля из подпапки.',
    draftMenu: '14.1 Открывается дропдаун с опцией "Copy".',
    draftCopyModal: '15.1 Открывается модальное окно "Create a copy" для draft-профиля из корня.',
    draftUnchecked: '16.1 Чекбокс "Open in editor" выключен.',
    draftCreated: '17.1 Открывается модальное окно "PROFILE CREATED".',
  },
};
