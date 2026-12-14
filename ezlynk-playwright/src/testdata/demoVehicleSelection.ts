const CASE_ID = 'AA-900452-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900452-001: ручной выбор машины в визарде "View demo" страницы ECU Editor. */
export const DEMO_VEHICLE_SELECTION = {
  caseId: CASE_ID,
  title: 'Ручной выбор машины открывает выбор baseline-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  openProfileButton: 'Open ECU Profile',
  viewDemoOption: 'View demo',
  /** Текст пустой страницы ECU Editor: появляется после загрузки страницы. */
  emptyEditorText: 'Upload a new ECU Profile or open an existing one in ECU Editor',
  /** Заголовки шагов визарда в DOM; заглавные буквы рисует CSS. */
  stepTitles: {
    vehicles: '1. Choose applicable vehicles',
    binary: '2. Select demo binary',
  },
  /**
   * Поля шага 1 в порядке появления и значения машины Cal ID F_SUPERDUTY_1112_67LCA
   * (Ford Super Duty 2011–2012, 6.7L) на стенде.
   */
  vehicle: [
    { field: 'Make', value: 'Ford' },
    { field: 'Year', value: '2012' },
    { field: 'Model', value: 'Super Duty® F-250/F-550 Cab & Chassis' },
    { field: 'Engine', value: 'Power Stroke® 6.7L Diesel' },
    { field: 'Transmission', value: 'Automatic' },
  ] as const,
  calIdField: 'Cal ID',
  routes: {
    editor: '/wp/ecueditor',
  },
  api: {
    /** Ответы после выбора "Transmission", без тел которых визард игнорирует "Next" шага 1. */
    wizardLoads: [`/api/calIds/${CAL_ID}/myEcuMapConfigs`, `/api/ECUProfile/Baseline/${CAL_ID}`],
  },
  /** Предел ожидания в странице ответов визарда после выбора "Transmission". */
  wizardLoadTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    viewDemoOption: '1.1 Открывается дропдаун с опцией "View demo".',
    vehiclesStep:
      '2.1 Открывается визард создания demo ECU-профиля на шаге "1. Choose applicable vehicles"; отображается только поле "Make".',
    yearField: '3.1 После выбора "Make" появляется поле "Year".',
    modelField: '4.1 После выбора "Year" появляется поле "Model".',
    engineField: '5.1 После выбора "Model" появляется поле "Engine".',
    transmissionField: '6.1 После выбора "Engine" появляется поле "Transmission".',
    calId:
      '7.1 Появляется нередактируемое поле "Cal ID", предзаполненное значением F_SUPERDUTY_1112_67LCA.',
  },
};
