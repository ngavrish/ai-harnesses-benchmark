const CASE_ID = 'AA-900918-001';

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

/** Данные кейса AA-900918-001: пустая вкладка "HISTORY" раздела "Auto Lynk" техника B. */
export const AUTO_LYNK_HISTORY_EMPTY = {
  caseId: CASE_ID,
  title: 'Пустая история Auto Lynk показывает плейсхолдер "No items to display"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Интервал HISTORY по умолчанию на стенде — 1 неделя (в кейсе — 2 недели); список проверяется ' +
          'в интервале по умолчанию, как в шаге кейса.',
      },
    ],
  },
  readEnv,
  /** Учётные данные техника B и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readEnv('WEB_BASE_URL'),
      email: readEnv('TECH_B_EMAIL'),
      password: readEnv('TECH_B_PASSWORD'),
    };
  },
  /** Ожидание входа и загрузки страниц портала техника. */
  pageLoadTimeoutMs: 60_000,
  menuItem: 'Auto Lynk',
  routes: {
    onboarding: '/wp/onboarding',
    queue: '/wp/autosharing/queue',
    history: '/wp/autosharing/history',
  },
  historyListRequest: { path: '/api/AutoSharing/history', method: 'GET' },
  texts: {
    placeholderTitle: 'No items to display',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    placeholder: '1.1 Вместо таблицы отображается плейсхолдер "No items to display"',
  },
};
