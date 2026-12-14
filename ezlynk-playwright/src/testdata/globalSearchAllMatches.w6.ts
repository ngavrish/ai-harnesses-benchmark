import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901000-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Группа записи: подпись типа в первой ячейке строки результатов глобального поиска. */
export type MatchType = 'Customer' | 'ECU Profile' | 'Configuration' | 'In Auto Lynk Queue';

/** Запись с поисковым запросом, записанная перед шагом 1 (data-model.md RecordedMatch). */
export type RecordedMatch = { type: MatchType; name: string };

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AAT-REAL Custom ECM AA-901000 r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AAT-REAL Custom ECM AA-901000 r${attempt}`);
}

/**
 * Формирует ключ сравнения записи: тип и имя.
 * @param match — Запись или строка результатов.
 * @returns Строка "<тип>: <имя>".
 */
function formatMatchKey(match: RecordedMatch | { type: string; name: string }): string {
  return `${match.type}: ${match.name.trim()}`;
}

/**
 * Формирует путь вкладки папки Cal ID кейса с сортировкой по имени по убыванию: записи "AAT-REAL …"
 * стоят сразу за папками, и их видно в первых порциях списка.
 * @param tab — Вкладка "PUBLIC" или "DRAFT".
 * @returns Путь страницы "/wp/ecuProfile/list/<вкладка>/<Cal ID>?sortBy=name&sortDir=desc".
 */
function buildProfilesRoute(tab: 'public' | 'draft'): string {
  return `/wp/ecuProfile/list/${tab}/${CAL_ID}?sortBy=name&sortDir=desc`;
}

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра.
 * @param text — Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/** Данные кейса AA-901000-001: глобальный поиск "AAT-REAL" выводит все записанные записи. */
export const GLOBAL_SEARCH_ALL_MATCHES = {
  caseId: CASE_ID,
  title: 'Поиск выводит все данные, удовлетворяющие введённому запросу',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет конфигурации "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM ' +
          '"AAT-REAL Custom ECM AA-901000 r<N> <метка прогона>" визардом "Add configuration", Cleanup удаляет ' +
          'её по id через UI. Записи читаются с экрана разделов (Customers, папка Cal ID на вкладках PUBLIC/DRAFT ' +
          'по имени по убыванию — подряд идущие строки "AAT-REAL …", Configurations, Auto Lynk QUEUE); копии ' +
          'других параллельных прогонов (имя оканчивается чужой меткой прогона) в набор не входят.',
      },
    ],
  },
  buildCustomConfigName,
  formatMatchKey,
  buildProfilesRoute,
  buildExactPattern,
  query: 'AAT-REAL',
  calId: CAL_ID,
  /** Имя оканчивается меткой прогона другого варианта: "<вариант>-<время base36 + pid>[-rN]". */
  foreignRunNamePattern: /\s[a-z][a-z0-9-]*-[a-z0-9]{9,}(?:-r\d+)?$/u,
  routes: {
    customers: '/wp/customers',
    configurations: '/wp/ecuMapConfigs',
    autoLynkQueue: '/wp/autosharing/queue',
    /**
     * Формирует путь страницы конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь вкладки "MAIN INFO" конфигурации.
     */
    buildConfigInfo: (id: number): string => `/wp/ecuMapConfigs/${id}/info`,
  },
  /** Запросы, которые отправляет само приложение (только для ожидания ответов). */
  api: {
    customers: '/api/Customer/list',
    globalSearch: '/api/GlobalSearch',
    configurations: '/api/ecuMapConfigs',
    validateConfigFile: '/api/ecuMapConfigs/validateFile',
    autoLynkQueue: '/api/AutoSharing',
    /** Порция списка вкладки папки Cal ID кейса. */
    profilesList: new RegExp(`^/api/ecuprofile/list/(public|draft)/${CAL_ID}$`, 'i'),
    /**
     * Формирует путь конфигурации.
     * @param id — Идентификатор конфигурации.
     * @returns Путь API конфигурации.
     */
    buildConfig: (id: number): string => `/api/ecuMapConfigs/${id}`,
  },
  /** Строки списков разделов, с которых записываются имена. */
  lists: {
    customerRows: 'app-customers-list app-table-body-row',
    profileRows: 'app-table-body-row',
    profileNameLinks: 'app-table-body-row[test-id^="ecu_profile_id_"] .profile-name-link',
    configurationRows: 'app-table-body-row',
    queueRows: 'app-auto-lynk-queue app-table-body-row',
  },
  /** Визард "Add configuration": своя Custom ECM-конфигурация для Cal ID кейса. */
  configWizard: {
    calId: CAL_ID,
    sampleFileName: 'sample_config.csv',
    titles: {
      upload: /^\s*2\. Upload configuration file\s*$/i,
      name: /^\s*3\. Enter configuration name\s*$/i,
      calIds: /^\s*4\. Link Cal IDs\s*$/i,
      comments: /^\s*5\. Add private comments\s*$/i,
      notes: /^\s*6\. Add release notes\s*$/i,
    },
    buttons: { create: 'Create', delete: 'Delete' },
  },
  /** Задержка app-button (clickDelay 300 мс) с запасом: более раннее нажатие стенд отбрасывает. */
  buttonClickDelayMs: 400,
  /** Ответы стенда при создании и удалении конфигурации и порции списков бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  wheelPx: 2000,
  /** Сколько ждать новой порции строк после прокрутки. */
  portionTimeoutMs: 12_000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  scrollAttempts: 3,
  /** Сколько порций списка раздела догружать при записи имён. */
  maxPortions: 40,
  /** Ожидание входа, списков и догрузки результатов поиска. */
  loadTimeoutMs: 60_000,
  /** Таймаут теста: вход, визард конфигурации, чтение списков, поиск и удаление конфигурации. */
  testTimeoutMs: 600_000,
  steps: {
    searchOpened: 'Шаг 1: поле поиска раскрыто',
  },
  expected:
    '2.1 Отображаются все записи, удовлетворяющие запросу "AAT-REAL" (записанные перед шагом 1).',
};
