const CASE_ID = 'AA-900456-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900456-001: "Open" на шаге "4. View demo" открывает demo-профиль в ECU Editor той же
 * вкладки с модальным окном "DISCLAIMER"; demo-профиль не попадает в папки Cal ID.
 */
export const DEMO_VIEW_OPEN = {
  caseId: CASE_ID,
  title: 'Открытие demo-профиля переводит в ECU Editor с "DISCLAIMER"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Страница запуска визарда (таблица Cal ID вкладки PUBLIC); её путь уходит в ecuProfileReturnUrl. */
  launchRoute: '/wp/ecuProfile/list/public',
  /** Общий стендовый baseline-профиль только с ECM: на шаге 3 одна секция конфигураций. Только читается. */
  baseline: 'test new baseline profile with only ECM file',
  stepTitles: {
    binary: '2. Select demo binary',
    configuration: '3. Select configuration',
    viewDemo: '4. View demo',
  },
  viewDemoText:
    "You are going to open Demo ECU Profile in ECU Editor. Please keep in mind that any changes won't be saved and Demo ECU Profile won't be available after you close the ECU Editor.",
  openButton: 'Open',
  /** Путь ECU Editor demo-профиля: /wp/ecueditor/{id}. */
  editorPathPattern: /\/wp\/ecueditor\/(\d+)$/,
  /** Заголовок портала ECU Editor в DOM; заглавные буквы рисует CSS. */
  editorTitle: 'ecu editor',
  disclaimer: {
    title: 'DISCLAIMER',
    text: 'You are opening an ECU Profile intended for Live Demo functionality. Live Demo ECU Profiles can be used for demonstration purposes only.',
    cancel: 'Cancel',
    accept: 'Accept',
  },
  /** Вкладки раздела "ECU Profiles", в корневых папках которых ищется demo-профиль. */
  folderKinds: ['public', 'draft'] as const,
  /** Корневая папка Cal ID в разделе "ECU Profiles". */
  folderRoute: `/wp/ecuProfile/list/public/${CAL_ID}`,
  /** API списка папки Cal ID: профили и подпапки страницами, всего — countTotal. */
  listApi: `/api/ECUProfile/list`,
  listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3',
  listPageSize: 50,
  /** Сколько папок читается одновременно: стенд отдаёт корень (~100 элементов) за десятки секунд. */
  listConcurrency: 6,
  listTimeoutMs: 180000,
  /** Ответ API на подпапку, удалённую параллельным прогоном после чтения родителя. */
  vanishedFolderStatuses: [400, 404],
  /** Страница профиля: для demo-профиля отдельной страницы нет — стенд уводит на notFound. */
  profileInfoRoute: `/wp/ecuProfile/list/public/${CAL_ID}/profile`,
  notFoundPattern: /\/wp\/notFound/,
  /** Предел ожидания создания demo-профиля и загрузки страниц. */
  openTimeoutMs: 120000,
  /** Вход, визард, создание demo-профиля и обход всех папок Cal ID. */
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    viewDemo:
      '1.1 Открывается шаг "4. View demo" с текстом "You are going to open Demo ECU Profile in ECU Editor. Please keep in mind that any changes won\'t be saved and Demo ECU Profile won\'t be available after you close the ECU Editor." и кнопкой "Open".',
    editor:
      '2.1 В той же вкладке браузера открывается страница "ECU EDITOR"; URL имеет вид "{URL сервера}/wp/ecueditor/{ID demo ECU-профиля}?ecuProfileReturnUrl={URL возврата}".',
    disclaimer:
      '2.2 Отображается модальное окно "DISCLAIMER" с текстом "You are opening an ECU Profile intended for Live Demo functionality. Live Demo ECU Profiles can be used for demonstration purposes only.".',
    buttons:
      '2.3 В модальном окне отображаются кнопки "Cancel", "Accept" и кнопка с иконкой крестика.',
    absent:
      '2.4 Для demo ECU-профиля не создаётся отдельная страница, и он не появляется в корневой папке Cal ID или её подпапках.',
  },
};
