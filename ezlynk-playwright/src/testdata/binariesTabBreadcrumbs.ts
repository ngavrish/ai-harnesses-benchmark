const CASE_ID = 'AA-900344-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900344-001: хлебные крошки вкладки "BINARIES & CONFIGURATIONS" ECU-профиля. */
export const BINARIES_TAB_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Хлебные крошки вкладки "BINARIES & CONFIGURATIONS" возвращают к профилю и папкам',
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
  /** Тексты активных вкладок в DOM; заглавными их делает CSS. */
  filesTabText: /^\s*binaries & configurations\s*$/i,
  routes: {
    public: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  /** Параметры списка папки Cal ID, как у таблицы стенда, но без постраничной разбивки. */
  listQuery: 'sortBy=name&sortDir=asc&skip=0&take=500&owner=3&source=3',
  /** Шаг прокрутки колесом таблицы папки Cal ID. */
  scrollStepPx: 2000,
  /** Ожидание подгрузки следующей страницы таблицы после одного шага прокрутки. */
  scrollWaitMs: 5000,
  /** В корне Cal ID около сотни строк других прогонов: строка профиля подгружается до минуты. */
  scrollTimeoutMs: 150000,
  slowTimeoutMs: 60000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    profileCrumb:
      '1.1 Нажатие имени ECU-профиля в хлебных крошках оставляет открытой вкладку "BINARIES & CONFIGURATIONS" этого профиля: имя профиля — последний элемент крошек без ссылки (решение заказчика от 07.12.2026: верно поведение стенда; в тексте кейса — открывается вкладка "INFO").',
    calIdRoot: '3.1 Открывается корневая папка выбранного Cal ID.',
    publicTab: '5.1 Открывается вкладка "PUBLIC (N)" страницы "ECU Profiles".',
  },
};
