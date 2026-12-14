const CASE_ID = 'AA-900344-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900344-001: хлебные крошки вкладки "BINARIES & CONFIGURATIONS" возвращают к профилю и папкам. */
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
  profileName: 'AAT-REAL ECMTCM public',
  publicRootCrumb: 'Public ECU Profiles',
  /** Суффикс адреса вкладки "BINARIES & CONFIGURATIONS". */
  filesTab: '/files',
  /** Текст активной вкладки профиля: заглавными его делает CSS. */
  filesTabText: /^\s*binaries & configurations\s*$/i,
  /** Текст вкладки "PUBLIC (N)": N меняется чужими прогонами, поэтому проверяется формат. */
  publicTabText: /^\s*public \(\d+\)\s*$/i,
  routes: {
    public: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  /** Шаг прокрутки колесом мыши в корне Cal ID. */
  wheelStepPx: 2000,
  /** Ожидание появления строки после одного шага прокрутки. */
  rowWaitMs: 3000,
  /** Корень Cal ID содержит ≈150 строк чужих прогонов; порции догружаются медленно (до ~100 с). */
  revealTimeoutMs: 180000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    infoTab:
      '1.1 Открывается вкладка "INFO" этого ECU-профиля. (Решение заказчика 07.12.2026 — верно поведение стенда: имя профиля — последняя крошка без ссылки, остаётся открытой вкладка "BINARIES & CONFIGURATIONS" этого профиля.)',
    calIdRoot: '3.1 Открывается корневая папка выбранного Cal ID.',
    publicTab: '5.1 Открывается вкладка "PUBLIC (N)" страницы "ECU Profiles".',
  },
};
