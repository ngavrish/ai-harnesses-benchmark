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

const CASE_ID = 'AA-901255-001';

/** Вкладка раздела Release Notes: видимое название и сегмент адреса (он же сегмент API списка). */
export type ReleaseNotesTab = { name: string; path: 'aa' | 'eld' | 'cloud' };

/** Данные кейса AA-901255-001: фильтр платформы Release Notes работает отдельно на каждой вкладке. */
export const RELEASE_NOTES_PLATFORM_FILTER = {
  caseId: CASE_ID,
  title:
    'Фильтр платформы Release Notes показывает только выбранную платформу и не переносится на другую вкладку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  timeoutMs: 60000,
  routes: { firmware: '/wp/firmware/', releaseNotes: '/wp/administration/release-notes' },
  api: { releaseNotesList: '/api/admin/release-notes/' },
  /** Заголовок раздела "Release Notes (What's New)" меню "General Settings". */
  sectionTitle: "Release Notes (What's New)",
  /** Вкладка шага 1, на которой выбирается платформа. */
  cloudTab: { name: 'CLOUD', path: 'cloud' } satisfies ReleaseNotesTab,
  /** Вкладка шага 2. */
  eldTab: { name: 'ELD APP', path: 'eld' } satisfies ReleaseNotesTab,
  /** Платформа, выбираемая на шаге 1. */
  platform: 'Technician portal',
  /** Текст фильтра без выбранной платформы. */
  allPlatforms: 'All platforms',
  /** Параметр запроса списка с выбранной платформой. */
  platformParam: 'platform',
  /** Индекс ячейки "Platform" в строке таблицы. */
  platformCellIndex: 1,
  /** "Несколько платформ" из Test Data кейса. */
  minPlatforms: 2,
  /** Шаг прокрутки колесом, после которого бесконечная прокрутка подгружает следующие 15 записей. */
  scrollStepPx: 5000,
  /** Пункт 1.1; текст 2.1 — итоговый, он в uiExpectedResults.json. */
  expected: {
    filteredCloud: '1.1 В списке остаются только записи платформы "Technician portal".',
  },
};
