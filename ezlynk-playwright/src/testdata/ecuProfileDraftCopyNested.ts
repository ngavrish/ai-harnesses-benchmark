import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900483-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Параметры списка папки, с которыми его запрашивает интерфейс: без них стенд возвращает только папки. */
const LIST_QUERY = 'sortBy=name&sortDir=asc&owner=3&source=3&take=100&skip=0';

/** Данные кейса AA-900483-001: копия draft-профиля из вложенной Draft-подпапки создаётся в той же подпапке. */
export const ECU_PROFILE_DRAFT_COPY_NESTED = {
  caseId: CASE_ID,
  title: 'Копия draft-профиля создаётся в его исходной вложенной Draft-подпапке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Шаблон исходного профиля: PUBLIC-профиль того же Cal ID; его копия ложится в корень DRAFT. */
  templateProfileName: 'AAT-REAL pub 5',
  /** Имя исходного draft-профиля кейса (копия шаблона) с меткой прогона и номером повтора. */
  get sourceProfileName(): string {
    return `AA-900483 source ${runLabel.suffix}`;
  },
  /** Имя копии по умолчанию, которое предлагает окно "Create a copy": имя исходного профиля + "-copy". */
  get copyProfileName(): string {
    return `AA-900483 source ${runLabel.suffix}-copy`;
  },
  /** Имя родительской Draft-папки корня Cal ID (кейс её не называет) с меткой прогона и номером повтора. */
  get parentFolderName(): string {
    return `AA-900483 parent ${runLabel.suffix}`;
  },
  /** Имя вложенной Draft-подпапки внутри родительской с меткой прогона и номером повтора. */
  get nestedFolderName(): string {
    return `AA-900483 nested ${runLabel.suffix}`;
  },
  options: {
    copy: 'Copy',
    move: 'Move',
  },
  buttons: {
    create: 'Create',
    ok: 'OK',
    move: 'Move',
    delete: 'Delete',
  },
  /** Заголовок окна удаления папки в DOM. */
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  copyModal: 'app-copy-ecu-profile-modal',
  infoModal: 'app-info-modal',
  /** Текст заголовка в DOM — "Create a copy"; заглавными его делает CSS. */
  copyModalTitle: /^\s*Create a copy\s*$/,
  /** Текст заголовка информационного окна в DOM (textContent). */
  createdModalTitle: /^\s*PROFILE CREATED\s*$/,
  moveModalTitle: /^\s*MOVE 1 ITEM TO\s*$/,
  /** Класс выбранного узла дерева. */
  selectedClass: /\bselected\b/,
  /** Класс без "disabled": кнопка активна. */
  enabledClass: /^(?![\s\S]*\bdisabled\b)[\s\S]*$/,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /**
     * Формирует путь страницы подпапки на вкладке DRAFT.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы подпапки.
     */
    buildDraftSubfolder: (folderId: number): string =>
      `/wp/ecuProfile/list/draft/${CAL_ID}/folder/${folderId}`,
    /**
     * Формирует шаблон адреса страницы подпапки на вкладке DRAFT (допускаются параметры сортировки).
     * @param folderId Идентификатор подпапки.
     * @returns Регулярное выражение адреса.
     */
    buildDraftSubfolderUrl: (folderId: number): RegExp =>
      new RegExp(`/wp/ecuProfile/list/draft/${CAL_ID}/folder/${folderId}(\\?.*)?$`),
  },
  api: {
    hierarchy: '/api/ecuProfileItems/hierarchy',
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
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
     * Формирует путь перемещения профиля в папку.
     * @param id Идентификатор профиля.
     * @param folderId Папка назначения.
     * @returns Путь API перемещения.
     */
    buildMoveToFolder: (id: number, folderId: number): string =>
      `/api/ECUProfile/${id}/moveToFolder/${folderId}`,
  },
  /** Копирование, перемещение, списки папок и удаление на стенде бывают дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Copy".',
    copyModal: '2.1 Открывается модальное окно "Create a copy".',
    unchecked: '3.1 Чекбокс "Open in editor" выключен.',
    created: '4.1 Открывается модальное окно "PROFILE CREATED".',
    copied:
      '5.1 Модальное окно закрывается, а копия отображается в той же Draft-подпапке, что и исходный профиль.',
  },
};
