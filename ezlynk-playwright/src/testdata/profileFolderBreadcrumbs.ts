import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900313-001';

/** Вкладка раздела "ECU Profiles", на которой лежит папка кейса. */
export type BreadcrumbsTab = 'public' | 'draft';

/**
 * Добавляет к имени папки метку прогона, чтобы параллельные варианты не пересекались.
 * @param name Имя папки из кейса.
 * @returns Имя папки с меткой прогона.
 */
function formatVariantName(name: string): string {
  return `${name} ${readRunTag()}`;
}

/** Данные кейса AA-900313-001: хлебные крошки вложенных public- и draft-папок Cal ID. */
export const PROFILE_FOLDER_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Хлебные крошки вложенной папки возвращают в её корневую папку Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Папки кейса по вкладкам в порядке шагов: сначала PUBLIC, затем DRAFT. */
  get folders(): Record<BreadcrumbsTab, string> {
    return {
      public: formatVariantName('AA-900313 public folder'),
      draft: formatVariantName('AA-900313 draft folder'),
    };
  },
  /** Первая крошка страницы папки по вкладке. */
  sections: { public: 'Public ECU Profiles', draft: 'Draft ECU Profiles' } satisfies Record<
    BreadcrumbsTab,
    string
  >,
  /**
   * Возвращает путь списка Cal ID вкладки или корня папки Cal ID.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID; без него — таблица Cal ID вкладки.
   * @returns Путь страницы.
   */
  buildRoute(tab: BreadcrumbsTab, calId?: string): string {
    return calId ? `/wp/ecuProfile/list/${tab}/${calId}` : `/wp/ecuProfile/list/${tab}`;
  },
  /**
   * Возвращает путь API списка Cal ID вкладки или корня папки Cal ID.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID; без него — таблица Cal ID вкладки.
   * @returns Путь API.
   */
  buildListApi(tab: BreadcrumbsTab, calId?: string): string {
    return calId ? `/api/ECUProfile/list/${tab}/${calId}` : `/api/ECUProfile/list/${tab}`;
  },
  createFolderApi: '/api/ecuProfileFolder',
  listTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicCrumbs:
      '1.1 Хлебные крошки содержат "Public ECU Profiles", фактическое название выбранного Cal ID и фактическое имя открытой папки в этом порядке.',
    publicRoot: '2.1 Открывается корневая public-папка выбранного Cal ID.',
    draftCrumbs:
      '3.1 Хлебные крошки содержат "Draft ECU Profiles", фактическое название выбранного Cal ID и фактическое имя открытой папки в этом порядке.',
    draftRoot: '4.1 Открывается корневая draft-папка выбранного Cal ID.',
  },
};
