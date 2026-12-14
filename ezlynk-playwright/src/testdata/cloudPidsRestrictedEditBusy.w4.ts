import {
  buildSevenZipArchiveOf,
  CLOUD_PIDS_RESTRICTED_SORT,
  formatPidsXml,
  type ArchiveFile,
} from './cloudPidsRestrictedSort.w4.js';

const CASE_ID = 'AA-901298-001';

/**
 * Возвращает метку варианта харнеса для имён конфигураций.
 * @returns Метка варианта.
 */
function getVariant(): string {
  return process.env.BENCH_VARIANT || 'local';
}

/**
 * Формирует имя тестовой Restricted-конфигурации кейса (оно же имя её архива).
 * @returns Имя вида "AA-901298-test-<вариант>.7z".
 */
function formatTestConfigurationName(): string {
  return `AA-901298-test-${getVariant()}.7z`;
}

/**
 * Формирует имя крупной конфигурации шага 1 (мастер берёт его из имени архива): метка прогона
 * делает его уникальным, чтобы Cleanup удалял только свою конфигурацию.
 * @returns Имя вида "AA-901298-large-<вариант>-<метка прогона>.7z".
 */
function formatLargeConfigurationName(): string {
  return `AA-901298-large-${getVariant()}-${Date.now().toString(36)}.7z`;
}

/**
 * Собирает архив 7z с заданным числом XML-файлов.
 * @param name Имя архива.
 * @param prefix Префикс имён XML-файлов.
 * @param count Число файлов.
 * @returns Архив конфигурации.
 */
function buildArchive(name: string, prefix: string, count: number): ArchiveFile {
  return {
    name,
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchiveOf(
      Array.from({ length: count }, (_, index) => ({
        name: `${prefix}-${index + 1}.xml`,
        content: formatPidsXml(index + 1),
      })),
    ),
  };
}

/**
 * Архив тестовой конфигурации (зафиксированное поле CONFIGURATION FILE).
 * @returns Архив из одного XML.
 */
function buildTestArchive(): ArchiveFile {
  return buildArchive(formatTestConfigurationName(), 'AA-901298-test', 1);
}

/**
 * Крупный действительный архив шага 1: тысячи XML-файлов, чтобы обработка длилась дольше
 * шагов 2–3 (3000 файлов обрабатываются около 25 с).
 * @returns Архив крупной конфигурации.
 */
function buildLargeArchive(): ArchiveFile {
  return buildArchive(formatLargeConfigurationName(), 'AA-901298-large', 6000);
}

/**
 * Новый архив для тестовой конфигурации (шаг 3).
 * @returns Архив из одного XML.
 */
function buildNewArchive(): ArchiveFile {
  return buildArchive(`AA-901298-new-${getVariant()}.7z`, 'AA-901298-new', 1);
}

/** Данные кейса AA-901298-001: Edit Restricted-конфигурации во время применения другой. */
export const CLOUD_PIDS_RESTRICTED_EDIT_BUSY = {
  caseId: CASE_ID,
  title:
    'Редактирование Restricted-конфигурации во время применения другой показывает окно "Configuration cannot be applied"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  formatTestConfigurationName,
  formatLargeConfigurationName,
  buildTestArchive,
  buildLargeArchive,
  buildNewArchive,
  /** Зафиксированные поля тестовой конфигурации (PRIVATE COMMENTS и AVAILABLE TO пустые). */
  testPrivateComments: '',
  /**
   * Адрес стенда и учётная запись администратора из окружения.
   * @returns Адрес, email и пароль.
   */
  get credentials(): { baseUrl: string; email: string; password: string } {
    return CLOUD_PIDS_RESTRICTED_SORT.credentials;
  },
  routes: CLOUD_PIDS_RESTRICTED_SORT.routes,
  portalUrl: CLOUD_PIDS_RESTRICTED_SORT.portalUrl,
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    login: '/api/account/login',
    restricted: '/api/admin/cloudpids/configurations/restricted',
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
  },
  texts: {
    logIn: 'Log in',
    delete: /^\s*Delete\s*$/u,
    edit: /^\s*Edit\s*$/u,
    save: /^\s*Save\s*$/u,
    submit: /^\s*Submit\s*$/u,
    ok: /^\s*OK\s*$/u,
    cannotApplyTitle: 'Configuration cannot be applied',
    searchPlaceholder: 'Search by configuration name or version',
  },
  expected: {
    cannotApply: '3.1 Отображается всплывающее окно "Configuration cannot be applied".',
  },
  pageLoadTimeoutMs: 60_000,
  /** Задержка app-button (300 мс) с запасом, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: CLOUD_PIDS_RESTRICTED_SORT.buttonClickDelayMs,
  /** Ожидание окончания применения конфигураций (своих и чужих), мс. */
  processingWaitMs: 180_000,
  /** Интервал повторного открытия вкладки при ожидании окончания применения, мс. */
  processingPollMs: 3_000,
  /** Ожидание строки в списке после поиска, мс. */
  rowWaitMs: 10_000,
  /** Попытки удалить свою конфигурацию (другой прогон мог начать применение), шт. */
  deleteAttempts: 3,
  /** Загрузка крупного архива на стенд, мс. */
  uploadTimeoutMs: 120_000,
  /** Дедлайн теста: ожидание чужой обработки и обработки крупного архива, мс. */
  testTimeoutMs: 480_000,
};
