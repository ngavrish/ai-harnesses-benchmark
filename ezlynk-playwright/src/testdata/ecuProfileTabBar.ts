import { readRunTag } from './runData.js';
/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900329-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/**
 * Данные кейса AA-900329-001: панель вкладок страницы собственного public ECU-профиля,
 * расшаренного технику B, со счётчиками shares, CAN-команд и кастомеров.
 */
export const ECU_PROFILE_TAB_BAR = {
  caseId: CASE_ID,
  title: 'Страница ECU-профиля показывает вкладки со счётчиками shares, CAN-команд и кастомеров',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Профиль-шаблон, копия которого становится профилем кейса; сам шаблон не изменяется. */
  templateProfileName: 'AAT-REAL ECMTCM public',
  /** Имя профиля кейса с меткой прогона и номером повтора. */
  get profileName(): string {
    return `AA-900329 profile ${runLabel.suffix}`;
  },
  /**
   * Email техника B — получателя шары профиля кейса.
   * @returns Адрес техника B из окружения.
   */
  readRecipientEmail(): string {
    return readRequiredEnv('TECH_B_EMAIL');
  },
  /** Начало имён профилей кейса этого варианта при любом номере повтора — для уборки остатков. */
  get profileNamePrefix(): string {
    return `AA-900329 profile ${readRunTag()}-r`;
  },
  /**
   * Адрес стенда и учётная запись техника B для его отдельной сессии.
   * @returns Адрес стенда, Email и пароль техника B из окружения.
   */
  readRecipientCredentials(): { baseUrl: string; email: string; password: string } {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  /** X полученного от другого техника профиля (пункт 1.2). */
  receivedShares: 0,
  options: {
    copy: 'Copy',
    share: 'Share with technician',
    publish: 'Publish',
    delete: 'Delete',
  },
  /** Заголовки шагов визарда "Publish". */
  publishSteps: {
    folder: /^\s*1\. Select folder to publish\s*$/i,
    confirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  profileCreatedTitle: 'PROFILE CREATED',
  emailPlaceholder: 'Enter technician email',
  /** Активные шаги визарда "NEW SHARE" после каждого "Next". */
  shareSteps: {
    calId: /^\s*2\. choose cal id\s*$/i,
    profiles: /^\s*3\. select profiles\s*$/i,
    uses: /^\s*4\. add uses\s*$/i,
  },
  /**
   * Вкладки страницы профиля по порядку: окончание адреса ссылки и ожидаемая подпись.
   * В DOM подпись строчная, заглавной её делает CSS, поэтому сравнивается innerText.
   */
  tabs: [
    { route: 'info', label: 'INFO' },
    { route: 'files', label: 'BINARIES & CONFIGURATIONS' },
    { route: 'sharing', label: 'TECH-TO-TECH SHARING (1)' },
    { route: 'can-commands', label: 'CAN COMMANDS (0)' },
    { route: 'customers', label: 'CUSTOMERS (0)' },
  ],
  /** Ожидаемые значения счётчиков: X — техник B, Y — CAN-команд нет, Z — профиль не установлен. */
  counters: { shares: 1, canCommands: 0, customers: 0 },
  /** Минимальный интервал между нажатиями app-button; более раннее нажатие стенд игнорирует. */
  buttonClickDelayMs: 300,
  routes: {
    onboarding: '/wp/onboarding',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    listQuery: '?sortBy=name&sortDir=asc&skip=0&take=100&owner=3&source=3',
    publish: '/Publish',
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    profile: '/api/ECUProfile/',
    companyId: '/api/Company/Id',
    share: '/api/ecuProfileSharing/share',
    canCommands: '/api/ECUProfileCANCommands/',
    canCommandsQuery: '?sortBy=commandName&sortDir=asc&skip=0&take=15',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Ответы стенда на копирование, публикацию, шару и удаление бывают дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Шаг прокрутки таблицы папки и ожидание подгрузки строк после него. */
  scrollStepPx: 5000,
  scrollWaitMs: 5000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    tabs: '1.1 Отображаются вкладки "INFO", "BINARIES & CONFIGURATIONS", "TECH-TO-TECH SHARING (1)", "CAN COMMANDS (0)" и "CUSTOMERS (0)".',
    shares:
      '1.2 X равно числу других техников, которым текущий техник расшарил профиль; для полученного от другого техника профиля X равно 0.',
    canCommands: '1.3 Y равно числу добавленных профилю CAN-команд.',
    customers:
      '1.4 Z равно числу кастомеров текущего техника, на машинах которых установлен профиль.',
  },
};
