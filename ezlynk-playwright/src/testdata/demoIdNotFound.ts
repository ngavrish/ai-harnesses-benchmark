import { createRunName } from './runData.js';
const CASE_ID = 'AA-900458-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900458-001: ID demo ECU-профиля не открывает страницу обычного ECU-профиля. */
export const DEMO_ID_NOT_FOUND = {
  caseId: CASE_ID,
  title: 'ID demo-профиля не открывает страницу обычного ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Адрес сервера стенда из WEB_BASE_URL без завершающего "/". */
  get baseUrl(): string {
    const value = process.env.WEB_BASE_URL;
    if (!value) throw new Error('Не задан WEB_BASE_URL');
    return value.replace(/\/+$/, '');
  },
  /** Имя тестовой подпапки с меткой прогона: варианты харнеса и воркеры работают на одном стенде. */
  get folderName(): string {
    return createRunName('AA-900458 folder');
  },
  /** Обычный ECU-профиль стенда того же Cal ID ("AAT-REAL ECM only"); тест его только открывает. */
  regularProfileId: 38294,
  regularProfileName: 'AAT-REAL ECM only',
  /** Общий для стенда baseline-профиль Cal ID (только ECM: на шаге 3 нужна одна конфигурация). */
  baselineName: 'AAtool_test_1(22.01)',
  notFoundText: "Ooops, this page doesn't seem to exist",
  createFolderOption: 'Create folder',
  createButton: 'Create',
  deleteOption: 'Delete',
  acceptButton: 'Accept',
  folderNamePlaceholder: 'Folder name',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  stepTitles: {
    configuration: '3. Select configuration',
    viewDemo: '4. View demo',
  },
  routes: {
    calIdTable: '/wp/ecuProfile/list/public',
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    ecuEditor: '/wp/ecueditor/',
    notFound: '/wp/notFound',
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
    createDemo: '/api/ECUProfile/Demo',
  },
  /** Размер страницы при чтении всего корня Cal ID через API списка. */
  listPageSize: 50,
  /** Предел ожидания ответа списка папки: под нагрузкой стенд отвечает до минуты и дольше. */
  listTimeoutMs: 180000,
  /** Предел ожидания создания demo-профиля и открытия ECU Editor. */
  demoTimeoutMs: 120000,
  /** Подготовка (вход, подпапка, визард demo) и чтение корней PUBLIC и DRAFT целиком. */
  testTimeoutMs: 720000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    editorUrl:
      '1.1 ID извлекается из URL вида "{URL сервера}/wp/ecueditor/{ID demo ECU-профиля}?ecuProfileReturnUrl={URL возврата}".',
    infoUrl:
      '2.1 URL вкладки "INFO" имеет вид "{URL сервера}/wp/ecuProfile/list/public/{название Cal ID}/profile/{ID обычного ECU-профиля}/info".',
    notFound:
      '4.1 Отображается страница с плейсхолдером "Ooops, this page doesn\'t seem to exist".',
    rootAbsent: '5.1 Demo ECU-профиль отсутствует в корневой папке Cal ID.',
    folderAbsent: '6.1 Demo ECU-профиль отсутствует в тестовой подпапке Cal ID.',
  },
};
