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

const CASE_ID = 'AA-900891-001';

/** Данные кейса AA-900891-001: плейсхолдер пустой очереди "QUEUE" раздела "Auto Lynk". */
export const AUTO_LYNK_QUEUE_EMPTY = {
  caseId: CASE_ID,
  title: 'Пустая очередь Auto Lynk показывает плейсхолдер',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника B и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  menuItem: 'Auto Lynk',
  queueTab: 'QUEUE',
  routes: {
    queue: '/wp/autosharing/queue',
    onboarding: '/wp/onboarding',
  },
  api: {
    queueList: '/api/AutoSharing',
  },
  texts: {
    placeholderTitle: /^\s*No items to display\s*$/,
  },
  /** Ожидание входа и загрузки страниц портала техника. */
  pageLoadTimeoutMs: 60_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    placeholder:
      '1.1 Вместо таблицы отображается плейсхолдер "No items to display" — очередь линков пуста.',
  },
};
