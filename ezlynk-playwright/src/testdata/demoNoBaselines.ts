import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900454-001';
const CAL_ID = 'AC_600_2327';

/** Данные кейса AA-900454-001: визард "View demo" без baseline-профилей закрывается кнопкой "Finish". */
export const DEMO_NO_BASELINES = {
  caseId: CASE_ID,
  title: 'Отсутствие baseline-профилей закрывает визард через "Finish"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя тестовой подпапки DRAFT с меткой прогона: варианты харнеса работают на одном стенде. */
  get folderName(): string {
    return `AA-900454 ${readRunTag()}`;
  },
  viewDemoOption: 'View demo',
  createFolderOption: 'Create folder',
  deleteOption: 'Delete',
  createButton: 'Create',
  folderNamePlaceholder: 'Folder name',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  /** Заголовки шагов визарда в DOM; заглавные буквы рисует CSS. */
  stepTitles: {
    vehicles: '1. Review applicable vehicles',
    binary: '2. Select demo binary',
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
  binaryPlaceholder: 'No matching default profiles available',
  finishButton: 'Finish',
  nextButton: 'Next',
  /** Тексты хлебных крошек стартовых страниц. */
  breadcrumbs: {
    publicRoot: 'Public ECU Profiles',
    draftRoot: 'Draft ECU Profiles',
  },
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    ecuEditor: '/wp/ecueditor/',
  },
  api: {
    calId: `/api/calIds/${CAL_ID}`,
    baselines: `/api/ECUProfile/Baseline/${CAL_ID}`,
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
    createDemo: '/api/ECUProfile/Demo',
    /** Ответы "View demo", без тел которых визард игнорирует "Next" шага 1. */
    wizardLoads: [`/api/calIds/${CAL_ID}/myEcuMapConfigs`, `/api/ECUProfile/Baseline/${CAL_ID}`],
  },
  /** Предел ожидания в странице ответов визарда после "View demo". */
  wizardLoadTimeoutMs: 60000,
  /** Предел ожидания списка папки. */
  listTimeoutMs: 60000,
  /** Подготовка: вход, удаление и создание подпапки, две вкладки. */
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicViewDemoOption: '1.1 Открывается дропдаун с опцией "View demo".',
    publicVehiclesStep:
      '2.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу, недоступны для редактирования и содержат значения тестового Cal ID.',
    publicBinaryStep:
      '3.1 На шаге "2. Select demo binary" вместо списка отображаются плейсхолдер "No matching default profiles available" и кнопка "Finish".',
    publicFinished:
      '4.1 Визард закрывается без создания demo ECU-профиля: страница "ECU EDITOR" не открывается; в первой вкладке остаётся открыта корневая папка тестового Cal ID на вкладке "PUBLIC (N)".',
    draftViewDemoOption: '5.1 Открывается дропдаун с опцией "View demo".',
    draftVehiclesStep:
      '6.1 Открывается шаг "1. Review applicable vehicles" с нередактируемыми значениями тестового Cal ID.',
    draftBinaryStep:
      '7.1 На шаге "2. Select demo binary" вместо списка отображаются плейсхолдер "No matching default profiles available" и кнопка "Finish".',
    draftFinished:
      '8.1 Визард закрывается без создания demo ECU-профиля: страница "ECU EDITOR" не открывается; во второй вкладке остаётся открыта тестовая подпапка на вкладке "DRAFT (M)".',
  },
};
