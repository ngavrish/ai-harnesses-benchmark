const CASE_ID = 'AA-900254-001';

/** Данные кейса AA-900254-001: счётчики вкладок "PUBLIC (N)" и "DRAFT (M)" раздела "ECU Profiles". */
export const ECU_PROFILE_TAB_COUNTERS = {
  caseId: CASE_ID,
  title: 'Раздел "ECU Profiles" открывает "PUBLIC (N)", счётчики вкладок равны суммам профилей',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID, которые по данным кейса должны быть среди записанных папок вкладки PUBLIC. */
  requiredPublicCalIds: ['F_SUPERDUTY_1112_67LCA', 'R672350BCA'],
  /** Столбцы таблицы Cal ID на обеих вкладках. */
  headers: ['Cal ID', 'Applicable Vehicles', 'ECU Profiles'],
  /** В DOM текст вкладки строчный ("public (9)"), заглавным его делает CSS. */
  tabText: {
    public: /^\s*public \((\d+)\)\s*$/i,
    draft: /^\s*draft \((\d+)\)\s*$/i,
  },
  /** Значение столбца "ECU Profiles": "8 profiles" или "1 profile". */
  profilesCount: /^(\d+) profiles?$/,
  routes: {
    customers: '/wp/customers',
    public: '/wp/ecuProfile/list/public',
    draft: '/wp/ecuProfile/list/draft',
  },
  api: {
    customerList: '/api/Customer/list',
    public: '/api/ECUProfile/list/public',
    draft: '/api/ECUProfile/list/draft',
  },
  loadTimeoutMs: 60000,
  customerListTimeoutMs: 180000,
  /** Сколько ждать подгрузки следующей порции строк после одной прокрутки. */
  scrollWaitMs: 5000,
  scrollStepPx: 5000,
  /** Подготовка прокручивает обе вкладки по 475 папок. */
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicOpened: '1.1 Открывается вкладка "PUBLIC (N)".',
    publicCount:
      '1.2 N равно количеству всех public ECU-профилей техника во всех Cal ID — записанной сумме для вкладки "PUBLIC (N)".',
    publicTable:
      '1.3 Таблица содержит все поддерживаемые Cal ID в виде папок и столбцы "Cal ID", "Applicable Vehicles", "ECU Profiles".',
    draftOpened:
      '2.1 Открывается вкладка "DRAFT (M)", где M равно количеству всех draft ECU-профилей техника во всех Cal ID — записанной сумме для вкладки "DRAFT (M)".',
    draftTable:
      '2.2 На вкладке отображается таблица со столбцами "Cal ID", "Applicable Vehicles", "ECU Profiles".',
    publicAgain: '3.1 Снова открывается вкладка "PUBLIC (N)" с исходным значением N.',
  },
};
