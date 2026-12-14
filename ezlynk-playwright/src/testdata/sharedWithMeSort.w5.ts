import { createRunEmail, createRunName } from './runData.w5.js';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900840-001';

/** Ключ сортировки столбца списка "SHARED WITH ME": так его называют адрес страницы и API. */
export type WithMeSortKey = 'email' | 'technician' | 'sharedCalIdsCount';

/** Направление сортировки списка. */
export type WithMeSortDirection = 'asc' | 'desc';

/** Столбец списка: видимый заголовок, ключ сортировки и пункт ожидаемого результата. */
export type WithMeSortColumn = { name: string; sortBy: WithMeSortKey; expected: string };

/** Файл калибровки, который техник A скачивает с профиля стенда для профилей отправителей. */
export type CalibrationSource = {
  calId: string;
  /** Профиль техника A, с вкладки "BINARIES & CONFIGURATIONS" которого скачивается файл. */
  profileName: string;
  fileName: string;
};

/** Техник-отправитель кейса: метка адреса, "Name displayed" и Cal ID, которые он шарит технику A. */
export type WithMeSender = {
  key: 's1' | 's2';
  /** Буква в имени: порядок имён отправителей обратен порядку их Email. */
  nameLetter: string;
  calIds: string[];
};

const F_SUPERDUTY: CalibrationSource = {
  calId: 'F_SUPERDUTY_1112_67LCA',
  profileName: 'AAT-REAL ECMTCM 1',
  fileName: 'F1112C67E.bin',
};

const R672350BCA: CalibrationSource = {
  calId: 'R672350BCA',
  profileName: 'AAT-REAL RAM 4MB',
  fileName: 'R672350BCA.bin',
};

/** Данные кейса AA-900840-001: сортировка вкладки "SHARED WITH ME" по "Email", "Technician" и "Cal ID". */
export const SHARED_WITH_ME_SORT = {
  caseId: CASE_ID,
  title: 'Список "SHARED WITH ME" сортируется по "Email", "Technician" и "Cal ID"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'У техника A в "SHARED WITH ME" только одна чужая шара (техник B), поэтому Test Data создаются: два техника ' +
          '{{MAIL_LOCAL}}+aa900840-s1/-s2-<метка прогона> регистрируются, создают public-профили из файлов, скачанных ' +
          'техником A, и шарят их технику A (S1 — 1 Cal ID, S2 — 2 Cal ID). Столбец "Cal ID" на стенде — "Shared Cal IDs".',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /** Файлы калибровки по Cal ID. */
  sources: [F_SUPERDUTY, R672350BCA] satisfies CalibrationSource[],
  /**
   * Отправители: Email S1 < S2, имя S2 < S1, Cal ID S1 (1) < S2 (2). Первый клик по новому столбцу — asc,
   * поэтому каждый шаг меняет порядок своих строк и неперерисованный список не пройдёт проверку.
   */
  senders: [
    { key: 's1', nameLetter: 'B', calIds: [F_SUPERDUTY.calId] },
    { key: 's2', nameLetter: 'A', calIds: [F_SUPERDUTY.calId, R672350BCA.calId] },
  ] satisfies WithMeSender[],
  /**
   * Email отправителя: {{MAIL_LOCAL}}+aa900840-<s1|s2>[-N]-<метка прогона> на домене ящика IMAP.
   * @param sender — Отправитель.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес отправителя.
   */
  buildSenderEmail(sender: WithMeSender, attempt: number): string {
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900840-${sender.key}${suffix}`);
  },
  /**
   * "Name displayed" отправителя (столбец "Technician").
   * @param sender — Отправитель.
   * @returns Имя с меткой прогона.
   */
  buildSenderName(sender: WithMeSender): string {
    return createRunName(`AA-900840 ${sender.nameLetter} sender`);
  },
  /**
   * Имя public-профиля отправителя в папке Cal ID.
   * @param sender — Отправитель.
   * @param calId — Cal ID профиля.
   * @returns Имя с меткой прогона.
   */
  buildProfileName(sender: WithMeSender, calId: string): string {
    return createRunName(`AA-900840 ${sender.key} ${calId}`);
  },
  uses: 5,
  /** Шаг 1 кейса. */
  emailColumn: {
    name: 'Email',
    sortBy: 'email',
    expected: '1.1 Записи упорядочены по "Email" в выбранном направлении.',
  } satisfies WithMeSortColumn,
  /** Шаг 2 кейса. */
  technicianColumn: {
    name: 'Technician',
    sortBy: 'technician',
    expected: '2.1 Записи упорядочены по "Technician" в выбранном направлении.',
  } satisfies WithMeSortColumn,
  /** Шаг 3 кейса ("Cal ID" — на стенде "Shared Cal IDs"); его пункт 3.1 — финальная проверка сценария. */
  calIdColumn: {
    name: 'Shared Cal IDs',
    sortBy: 'sharedCalIdsCount',
    expected: '3.1 Записи упорядочены по "Cal ID" в выбранном направлении.',
  } satisfies WithMeSortColumn,
  /** Текст ячейки "Shared Cal IDs" ("1 Cal ID", "2 Cal IDs"). */
  calIdCountPattern: /^(\d+) Cal IDs?$/u,
  /** Язык сравнения строк: регистр и диакритика не различаются. */
  collatorLocale: 'en',
  texts: {
    createProfile: 'Create ECU Profile',
    stepTitles: {
      review: /^\s*1\. Review applicable vehicles\s*$/i,
      name: /^\s*2\. Enter ecu profile name\s*$/i,
      upload: /^\s*3\. Upload binary files\s*$/i,
      configuration: /^\s*4\. Select configuration\s*$/i,
      details: /^\s*5\. Add details\s*$/i,
      createAs: /^\s*6\. Create as\s*$/i,
    },
  },
  /** Пункт бокового меню страницы шар. */
  menuItem: 'Sharing To Techs',
  newShareButtonText: 'New share',
  routes: {
    sharedWithMe: '/wp/sharing/withme',
    sharedByMe: '/wp/sharing/byme',
    /**
     * Корневая папка Cal ID на вкладке PUBLIC.
     * @param calId Cal ID.
     * @returns Путь папки.
     */
    buildCalIdRoot: (calId: string): string => `/wp/ecuProfile/list/public/${calId}`,
    /**
     * Корневая папка Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию.
     * @param calId Cal ID.
     * @returns Путь папки с параметрами сортировки.
     */
    buildCalIdRootByNameDesc: (calId: string): string =>
      `/wp/ecuProfile/list/public/${calId}?sortBy=name&sortDir=desc`,
    /**
     * Вкладка "BINARIES & CONFIGURATIONS" профиля.
     * @param calId Cal ID профиля.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildFiles: (calId: string, id: number): string =>
      `/wp/ecuProfile/list/public/${calId}/profile/${id}/files`,
    /**
     * Вкладка "INFO" public-профиля.
     * @param calId Cal ID профиля.
     * @param id Идентификатор профиля.
     * @returns Путь вкладки.
     */
    buildInfo: (calId: string, id: number): string =>
      `/wp/ecuProfile/list/public/${calId}/profile/${id}/info`,
  },
  api: {
    sharedWithMe: '/api/ecuProfileSharing/shareGroups/withme',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    /**
     * Путь запроса порции списка корневой папки Cal ID, который отправляет приложение.
     * @param calId Cal ID.
     * @returns Путь запроса.
     */
    buildListPath: (calId: string): string => `/api/ECUProfile/list/public/${calId}`,
    deleteItems: '/api/ecuProfileItems/delete',
    /**
     * Конфигурации карт Cal ID: шаг 1 визарда игнорирует "Next", пока они не загружены.
     * @param calId Cal ID.
     * @returns Путь запроса.
     */
    buildMapConfigs: (calId: string): string => `/api/calIds/${calId}/myEcuMapConfigs`,
    validateEcm: '/api/File/ValidateEcmFile',
    createProfile: '/api/ECUProfile',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Догрузка порций списка папки Cal ID прокруткой. */
  list: {
    /** Сколько порций догружать в поисках строки. */
    maxPortions: 20,
    /** Сколько раз прокручивать, если следующая порция не пришла. */
    scrollAttempts: 3,
    /** Сколько ждать новой порции после прокрутки. */
    portionTimeoutMs: 12_000,
    /** Прокрутка колёсиком над последней строкой. */
    wheelPx: 2000,
    /** Сколько раз открывать папку заново, если строка не догрузилась. */
    folderOpenAttempts: 2,
  },
  /** Максимум кликов по заголовку в Cleanup, чтобы вернуть исходную сортировку. */
  restoreClicksLimit: 3,
  pageLoadTimeoutMs: 60_000,
  /** Скачивание, проверка файла, создание и удаление профиля на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150_000,
  /** Таймаут теста: две регистрации по письму, три профиля, три шары, шаги и Cleanup. */
  testTimeoutMs: 2_700_000,
};
