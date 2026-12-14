const CASE_ID = 'AA-900354-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900354-001: хлебные крошки вкладки "TECH-TO-TECH SHARING (X)" ECU-профиля. */
export const SHARING_TAB_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Хлебные крошки вкладки "TECH-TO-TECH SHARING (X)" возвращают к профилю и папкам',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Общий public-профиль техника A: только чтение. */
  profileName: 'AAT-REAL ECMTCM public',
  crumbs: {
    publicRoot: 'Public ECU Profiles',
  },
  routes: {
    public: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  /** Окончание адреса вкладки "TECH-TO-TECH SHARING (X)". */
  sharingTab: '/sharing',
  /** Текст вкладки в DOM (заглавными её делает CSS), X — счётчик вкладки. */
  sharingTabText: /^\s*tech-to-tech sharing \(\d+\)\s*$/i,
  /** Текст вкладки "PUBLIC (N)", N — число из счётчика вкладки. */
  publicTabText: /^\s*public \(\d+\)\s*$/i,
  /** Заголовок столбца имени в таблице папки Cal ID. */
  nameColumnText: /^\s*Name\s*$/,
  /** Адрес папки Cal ID после сортировки по имени по убыванию. */
  sortDescUrl: /[?&]sortBy=name&sortDir=desc(&|$)/,
  /** Адрес папки Cal ID после применения сохранённой сортировки. */
  sortedUrl: /[?&]sortBy=name&sortDir=(asc|desc)(&|$)/,
  /** Путь вкладки INFO профиля; группа 1 — идентификатор профиля. */
  infoPath: /\/profile\/(\d+)\/info$/,
  /** Шаг прокрутки колесом таблицы папки Cal ID. */
  scrollStepPx: 2000,
  /** Ожидание подгрузки следующей страницы таблицы после одного шага прокрутки. */
  scrollWaitMs: 5000,
  /** Шагов прокрутки без новых строк, после которых папка открывается заново. */
  stalledScrollSteps: 4,
  /** В корне Cal ID около сотни строк других прогонов: строка профиля подгружается долго. */
  scrollTimeoutMs: 150000,
  slowTimeoutMs: 60000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    profileCrumb:
      '1.1 Нажатие имени ECU-профиля в хлебных крошках оставляет открытой вкладку "TECH-TO-TECH SHARING (X)" этого профиля: имя профиля — последний элемент крошек без ссылки (решение заказчика от 07.12.2026: верно поведение стенда; в тексте кейса — открывается вкладка "INFO").',
    calIdRoot: '3.1 Открывается корневая public-папка выбранного Cal ID.',
    publicTab: '5.1 Открывается вкладка "PUBLIC (N)" страницы "ECU Profiles".',
  },
};
