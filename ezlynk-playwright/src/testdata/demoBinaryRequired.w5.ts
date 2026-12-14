import { readRunTag } from './runData.w5.js';
const CASE_ID = 'AA-900453-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900453-001: выбор baseline-профиля обязателен в визарде "View demo" строки Cal ID. */
export const DEMO_BINARY_REQUIRED = {
  caseId: CASE_ID,
  title: 'Выбор baseline-профиля обязателен для перехода к конфигурациям',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя baseline-профиля A с меткой прогона: варианты харнеса работают на одном стенде. */
  get baselineA(): string {
    return `AA-900453 A ${readRunTag()}`;
  },
  /** Имя baseline-профиля B с меткой прогона: варианты харнеса работают на одном стенде. */
  get baselineB(): string {
    return `AA-900453 B ${readRunTag()}`;
  },
  description: 'AA-900453 description',
  viewDemoOption: 'View demo',
  /** Заголовки шагов визарда в DOM; заглавные буквы рисует CSS. */
  stepTitles: {
    vehicles: '1. Review applicable vehicles',
    binary: '2. Select demo binary',
    configuration: '3. Select configuration',
  },
  /** Названия полей шага 1; поле "Year" кейса на стенде подписано "Years". */
  fieldLabels: {
    make: /^\s*Make\s*$/,
    year: /^\s*Years?\s*$/,
    model: /^\s*Model\s*$/,
    engine: /^\s*Engine\s*$/,
    transmission: /^\s*Transmission\s*$/,
    calId: /^\s*Cal ID\s*$/,
  },
  badges: { ecm: 'ECM', tcm: 'TCM' },
  missingBinaryError: 'Please select a demo binary',
  /** Голубая обводка выбранной плашки baseline-профиля. */
  selectedBorderColor: 'rgb(1, 179, 227)',
  routes: {
    public: '/wp/ecuProfile/list/public',
    draft: '/wp/ecuProfile/list/draft',
  },
  api: {
    /** Ответы "View demo", без тел которых визард игнорирует "Next" шага 1. */
    wizardLoads: [`/api/calIds/${CAL_ID}/myEcuMapConfigs`, `/api/ECUProfile/Baseline/${CAL_ID}`],
  },
  /** app-button теряет повторный клик раньше этой задержки после предыдущего. */
  buttonClickDelayMs: 300,
  /** Предел ожидания в странице ответов визарда после "View demo". */
  wizardLoadTimeoutMs: 60000,
  /** Подготовка: вход администратора, скачивание файлов техником, два профиля и две сессии техника. */
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicViewDemoOption: '1.1 Открывается дропдаун с опцией "View demo".',
    publicVehiclesStep:
      '2.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу, недоступны для редактирования и содержат значения Cal ID F_SUPERDUTY_1112_67LCA, записанные из столбцов "Cal ID" и "Applicable Vehicles".',
    binaryStep: '3.1 Открывается шаг "2. Select demo binary" со списком плашек baseline-профилей.',
    baselineA:
      '3.2 Плашка baseline-профиля "AA-900453 A" содержит название "AA-900453 A", дату создания (дата прогона), описание "AA-900453 description" и плашки "ECM" и "TCM" по загруженным BIN-файлам.',
    baselineB:
      '3.3 Плашка baseline-профиля "AA-900453 B" содержит название "AA-900453 B", дату создания (дата прогона) и плашку "ECM"; описание и плашка "TCM" не отображаются.',
    missingBinary:
      '4.1 Рядом с кнопкой "Next" отображается ошибка "Please select a demo binary"; остаётся открыт шаг "2. Select demo binary".',
    selectedOutline: '5.1 Выбранная плашка baseline-профиля получает голубую обводку.',
    configurationStep: '6.1 Открывается шаг "3. Select configuration".',
    draftViewDemoOption: '7.1 Открывается дропдаун с опцией "View demo".',
    draftVehiclesStep:
      '8.1 Открывается шаг "1. Review applicable vehicles"; все шесть полей отображаются сразу, недоступны для редактирования и содержат записанные значения Cal ID F_SUPERDUTY_1112_67LCA.',
  },
};
