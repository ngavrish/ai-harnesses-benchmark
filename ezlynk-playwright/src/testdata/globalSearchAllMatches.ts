import { createRunName } from './runData.js';

const CASE_ID = 'AA-901000-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Группа записи: подпись типа в первой ячейке строки результатов глобального поиска. */
export type MatchType = 'Customer' | 'ECU Profile' | 'Configuration' | 'In Auto Lynk Queue';

/** Запись с поисковым запросом, записанная перед шагом 1 (data-model.md RecordedMatch). */
export type RecordedMatch = { type: MatchType; name: string };

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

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
 * Формирует путь API списка вкладки папки Cal ID кейса.
 * @param tab — Вкладка "PUBLIC" или "DRAFT".
 * @returns Путь "/api/ECUProfile/list/<вкладка>/<Cal ID>".
 */
function buildProfilesListPath(tab: 'public' | 'draft'): string {
  return `/api/ECUProfile/list/${tab}/${CAL_ID}`;
}

/**
 * Формирует параметры страницы списка вкладки папки Cal ID (строки страницы — папки и профили).
 * @param skip — Смещение страницы.
 * @returns Строка параметров запроса.
 */
function buildProfilesQuery(skip: number): string {
  return `sortBy=name&sortDir=asc&skip=${skip}&take=50&owner=3&source=3`;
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
          '"AAT-REAL Custom ECM AA-901000 r<N> <метка прогона>", Cleanup удаляет её. Записи собираются со списков ' +
          'разделов (Customers, папка Cal ID на вкладках PUBLIC/DRAFT, Configurations, Auto Lynk QUEUE); ' +
          'копии других параллельных прогонов (имя оканчивается чужой меткой прогона) в набор не входят.',
      },
    ],
  },
  readEnv,
  buildCustomConfigName,
  formatMatchKey,
  buildProfilesListPath,
  buildProfilesQuery,
  query: 'AAT-REAL',
  calId: CAL_ID,
  /** Имя оканчивается меткой прогона другого варианта: "<вариант>-<время base36 + pid>[-rN]". */
  foreignRunNamePattern: /\s[a-z][a-z0-9-]*-[a-z0-9]{9,}(?:-r\d+)?$/u,
  routes: {
    customers: '/wp/customers',
    search: '/wp/search',
  },
  api: {
    customers: '/api/Customer/list',
    globalSearch: '/api/GlobalSearch',
    configurations: '/api/ecuMapConfigs',
    configurationsQuery: 'sortBy=version&sortDir=desc&skip=0&take=1000',
    customersQuery: 'sortBy=name&sortDir=asc&skip=0&take=1000',
    autoLynkQueue: '/api/AutoSharing',
    autoLynkQueueQuery: 'sortBy=value&sortDir=asc&skip=0&take=1000',
  },
  /** Ожидание входа, списков и догрузки результатов поиска. */
  loadTimeoutMs: 60_000,
  /** Ожидание одного запроса списка раздела (список профилей под нагрузкой отвечает десятки секунд). */
  listTimeoutMs: 120_000,
  /** Таймаут теста: вход, визард конфигурации, чтение списков, поиск и удаление конфигурации. */
  testTimeoutMs: 600_000,
  steps: {
    searchOpened: 'Шаг 1: поле поиска раскрыто',
  },
  expected:
    '2.1 Отображаются все записи, удовлетворяющие запросу "AAT-REAL" (записанные перед шагом 1).',
};
