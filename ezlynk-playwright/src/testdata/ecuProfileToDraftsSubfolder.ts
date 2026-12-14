import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900473-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Параметры списка папки, с которыми его запрашивает интерфейс: без них стенд возвращает только папки. */
const LIST_QUERY = 'sortBy=name&sortDir=asc&owner=3&source=3&take=100&skip=0';

/** Данные кейса AA-900473-001: перевод public ECU-профиля во вложенную Draft-подпапку Cal ID через "To drafts". */
export const ECU_PROFILE_TO_DRAFTS_SUBFOLDER = {
  caseId: CASE_ID,
  title: 'Public ECU-профиль переводится в выбранную Draft-подпапку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Шаблон профиля кейса: PUBLIC-профиль того же Cal ID (сам он без "To drafts" — расшарен). */
  templateProfileName: 'AAT-REAL pub 5',
  /** Имя профиля кейса с меткой прогона и номером повтора: копия шаблона, опубликованная в исходную подпапку. */
  get profileName(): string {
    return `AA-900473 to drafts subfolder ${runLabel.suffix}`;
  },
  /** Имя исходной PUBLIC-подпапки профиля (кейс её не называет) с меткой прогона и номером повтора. */
  get folderName(): string {
    return `AA-900473 source ${runLabel.suffix}`;
  },
  /** Имя целевой Draft-подпапки корня Cal ID (кейс её не называет) с меткой прогона и номером повтора. */
  get draftFolderName(): string {
    return `AA-900473 draft ${runLabel.suffix}`;
  },
  options: {
    copy: 'Copy',
    publish: 'Publish',
    toDrafts: 'To drafts',
  },
  buttons: {
    create: 'Create',
    ok: 'OK',
    cancel: 'Cancel',
    confirm: 'Confirm',
    next: 'Next',
    publish: 'Publish',
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /**
     * Формирует путь страницы подпапки на вкладке PUBLIC.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы подпапки.
     */
    buildPublicSubfolder: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
    /**
     * Формирует путь страницы подпапки на вкладке DRAFT.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы подпапки.
     */
    buildDraftSubfolder: (folderId: number): string =>
      `/wp/ecuProfile/list/draft/${CAL_ID}/folder/${folderId}`,
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    createFolder: '/api/ecuProfileFolder',
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    /**
     * Формирует путь списка профилей корня Cal ID или его подпапки с параметрами интерфейса.
     * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
     * @param folderId Идентификатор подпапки; без него — корень Cal ID.
     * @returns Путь API списка.
     */
    buildList: (folder: 'public' | 'draft', folderId?: number): string => {
      const folderQuery = folderId === undefined ? '' : `folderId=${folderId}&`;
      return `/api/ECUProfile/list/${folder}/${CAL_ID}?${folderQuery}${LIST_QUERY}`;
    },
    /**
     * Формирует путь публикации draft-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь API публикации.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
    /**
     * Формирует путь перевода public-профиля в Draft.
     * @param id Идентификатор профиля.
     * @returns Путь API перевода в Draft.
     */
    buildReturnToDraft: (id: number): string => `/api/ECUProfile/${id}/ReturnToDraft`,
  },
  titles: {
    draftFolderModal: /^\s*SELECT A DRAFT FOLDER\s*$/i,
    publishSelectFolder: /^\s*1\. Select folder to publish\s*$/i,
    publishConfirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  draftRootBreadcrumb: /^\s*Draft ECU Profiles\s*$/,
  /** Копирование, публикация, перевод в Draft, списки папок и удаление на стенде бывают дольше тайм-аута метода. */
  apiTimeoutMs: 60000,
  /** Задержка app-button (clickDelay 300 мс) с запасом: более ранний повторный клик стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Нажатия "Publish" визарда: клик до готовности шага стенд молча отбрасывает, запрос не уходит. */
  publishClickAttempts: 3,
  /** Ожидание отправки запроса публикации после нажатия (не ответа: ответ ждётся apiTimeoutMs). */
  publishRequestTimeoutMs: 10000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "To drafts".',
    modal:
      '2.1 Открывается модальное окно "SELECT A DRAFT FOLDER" с выбранной корневой папкой Cal ID.',
    subfolderSelected:
      '3.1 Рядом с выбранной подпапкой появляется иконка галочки, а рядом с корневой папкой она исчезает.',
    modalClosed: '4.1 Модальное окно закрывается.',
    moved:
      '4.2 Профиль отсутствует в исходной Public-папке и отображается в выбранной подпапке на вкладке "DRAFT (M)".',
  },
};
