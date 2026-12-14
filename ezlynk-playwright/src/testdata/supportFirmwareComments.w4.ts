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

const CASE_ID = 'AA-901372-001';

/** Данные кейса AA-901372-001: эмплои администратора работает со списком прошивок так же, как администратор. */
export const SUPPORT_FIRMWARE_COMMENTS = {
  caseId: CASE_ID,
  title:
    'Эмплои администратора просматривает и редактирует список прошивок так же, как администратор',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  readEnv: readRequiredEnv,
  /** Учётные записи: имена переменных окружения сотрудника поддержки и администратора. */
  accounts: {
    support: { emailEnv: 'SUPPORT_EMAIL', passwordEnv: 'SUPPORT_PASSWORD' },
    admin: { emailEnv: 'ADMIN_EMAIL', passwordEnv: 'ADMIN_PASSWORD' },
  },
  /** Стартовая страница после входа — раздел "Firmware Versions". */
  startPath: '/wp/firmware',
  /** Путь вкладки "AUTO AGENT N". */
  buildTabPath: (hardwareVersion: number) => `/wp/firmware/history/version/${hardwareVersion}`,
  /** API списка прошивок вкладки. */
  listApiPath: (hardwareVersion: number) => `/api/admin/Firmware/list/${hardwareVersion}`,
  /** API сохранения PRIVATE COMMENTS. */
  buildPrivateCommentsApiPath: (firmwareId: number) =>
    `/api/admin/Firmware/${firmwareId}/PrivateComments`,
  /** Вкладки шага 1 в порядке кейса: AUTO AGENT 3/2/1. */
  hardwareVersions: [3, 2, 1],
  /** Вкладка тестовой прошивки. */
  testHardwareVersion: 3,
  /**
   * Кандидаты в тестовую прошивку — самые старые записи вкладки AUTO AGENT 3: новые прошивки
   * добавляются сверху, поэтому старые записи стабильны; вариант харнеса выбирает свою запись.
   */
  candidatesSort: { sortBy: 'versionNumber', sortDir: 'asc' },
  /** Подписи заголовков списка по ключу сортировки. */
  sortColumnNames: {
    versionNumber: 'Version',
    creationTime: 'Date Created',
    type: 'Firmware Type',
    status: 'Status',
  } as Record<string, string>,
  /** Сколько раз нажимать заголовок, чтобы получить нужное направление сортировки. */
  sortClicksLimit: 3,
  /** Метка варианта харнеса для выбора своей тестовой прошивки. */
  get variant(): string {
    return process.env.BENCH_VARIANT ?? 'unknown';
  },
  searchPlaceholder: "Search by version, customers's email or Agent SN",
  /** Новое значение PRIVATE COMMENTS (шаг 2). */
  newComment: 'AA-901372 comment',
  /** Подпись поля в отчёте. */
  commentField: 'PRIVATE COMMENTS',
  loginTimeoutMs: 60000,
  testTimeoutMs: 240000,
  /** Пункт 1.1. */
  expected11: '1.1 Список и боковая панель отображаются так же, как у администратора.',
  /** Пункт 3.1 — финальная проверка сценария. */
  expected: '3.1 Изменения сохраняются и отображаются так же, как у администратора.',
};
