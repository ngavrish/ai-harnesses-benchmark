const CASE_ID = 'AA-900843-001';

/** Ключ сортировки столбца: так его называют адрес страницы и API списка шар. */
export type ShareSortKey = 'calid' | 'ecuProfileCount';

/** Направление сортировки списка. */
export type ShareSortDirection = 'asc' | 'desc';

/** Столбец списка шар: видимый заголовок, ключ сортировки и пункт ожидаемого результата. */
export type ShareSortColumn = { name: string; sortBy: ShareSortKey; expected: string };

/** Данные кейса AA-900843-001: сортировка списка шар техника B по "Cal ID" и "Shared Profiles". */
export const SHARED_BY_ME_SORT = {
  caseId: CASE_ID,
  title: 'Список шар техника B сортируется по "Cal ID" и "Shared Profiles"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Шаг 1 кейса: заголовок "Cal ID". */
  calIdColumn: {
    name: 'Cal ID',
    sortBy: 'calid',
    expected: '1.1 Записи упорядочены по "Cal ID" в выбранном направлении.',
  } satisfies ShareSortColumn,
  /** Шаг 2 кейса; его пункт 2.1 — финальная проверка сценария. */
  sharedProfilesColumn: {
    name: 'Shared Profiles',
    sortBy: 'ecuProfileCount',
    expected: '2.1 Записи упорядочены по "Shared Profiles" в выбранном направлении.',
  } satisfies ShareSortColumn,
  /** Cal ID из Test Data, которыми техник A поделился с техником B (по алфавиту). */
  sharedCalIds: ['F_SUPERDUTY_1112_67LCA', 'R672350BCA'],
  /**
   * Сортировка списка перед шагом 1. На стенде порядок "Cal ID asc" совпадает с "Shared Profiles desc",
   * а из "Cal ID asc" шаг 1 даёт "Cal ID desc" с тем же порядком строк, что и "Shared Profiles asc" шага 2:
   * устаревшие строки прошли бы проверку 2.1. Из "Cal ID desc" шаг 1 даёт "Cal ID asc", шаг 2 —
   * "Shared Profiles asc", и каждый клик меняет порядок строк.
   */
  prepSort: { sortBy: 'calid', sortDir: 'desc' } satisfies {
    sortBy: ShareSortKey;
    sortDir: ShareSortDirection;
  },
  /** Текст счётчика профилей в строке Cal ID ("6 profiles", "1 profile"). */
  profileCountPattern: /^(\d+) profiles?$/u,
  /** Язык сравнения Cal ID: регистр и диакритика не различаются. */
  collatorLocale: 'en',
  routes: {
    sharedByMe: '/wp/sharing/byme',
  },
  api: {
    sharedByMeList: '/api/ecuProfileSharing/shareGroups/byme',
  },
  /** Минимум строк, на которых порядок различим. */
  minRows: 2,
  /** Максимум кликов по заголовку в Cleanup, чтобы вернуть исходную сортировку. */
  restoreClicksLimit: 3,
  loadTimeoutMs: 60000,
};
