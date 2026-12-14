const CASE_ID = 'AA-901189-001';

/**
 * Данные кейса AA-901189-001: "Yes" в поле подтверждения релинка и "Next" открывают
 * "Testing affected Baselines", затем "2. BASELINE PROCESSING DETAILS".
 */
export const CONFIGURATION_RELINK_YES = {
  caseId: CASE_ID,
  title:
    'Выбор "Yes" в подтверждении релинка открывает "Testing affected Baselines" и "Baseline processing details"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID другой конфигурации; её имя записывается в Preconditions из поля подтверждения. */
  calId: 'F_F150_1820_30LA',
  answer: 'Yes',
  testingModalTitle: 'Testing affected Baselines',
  steps: {
    link: /^\s*1\. Link Cal IDs\s*$/i,
    details: /^\s*2\. Baseline processing details\s*$/i,
    confirm: /^\s*3\. Confirm update\s*$/i,
  },
  api: {
    /** Проверка затронутых бейслайнов после "Next" (модалка видна, пока идёт запрос). */
    testBaselines: '/api/admin/ECUProfile/Configuration/Parsed/uploaded',
    /** Сохранение привязок кнопкой "Confirm" (только при восстановлении в Cleanup). */
    saveLinks: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/editlinks$/,
  },
  loadTimeoutMs: 90000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    testingModal: '2.1 Открывается модальное окно "Testing affected Baselines".',
    details:
      '2.2 Затем открывается окно "2. BASELINE PROCESSING DETAILS" со списком затронутых baseline-профилей.',
  },
};
