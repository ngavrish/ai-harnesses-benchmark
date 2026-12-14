const CASE_ID = 'AA-900747-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const DEMO_ID = 38795;
const RETURN_URL = `/wp/ecuProfile/list/public/${CAL_ID}`;

/** Данные кейса AA-900747-001: переход из истории браузера на demo-профиль старше 48 часов показывает 404. */
export const DEMO_HISTORY_EXPIRED = {
  caseId: CASE_ID,
  title:
    'Переход из истории браузера на demo-профиль позже 48 часов после создания показывает плейсхолдер с ошибкой 404',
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
  /**
   * Запись Preconditions: demo-профиль техника A, созданный в корне Cal ID на вкладке PUBLIC через
   * "+ New" → "View demo" → первый baseline → первая конфигурация → "Open" (прогон claude-pw кейса
   * AA-900456-001, 2026-11-13). За 48 часов в одном прогоне такой профиль не получить.
   */
  recordedDemo: {
    demoId: DEMO_ID,
    returnUrl: RETURN_URL,
    /** Дата и время создания demo-профиля (UTC). */
    createdAt: '2026-11-13T12:38:00Z',
    /** Путь страницы "ECU EDITOR" demo-профиля: /wp/ecueditor/{ID}?ecuProfileReturnUrl={URL возврата}. */
    path: `/wp/ecueditor/${DEMO_ID}?ecuProfileReturnUrl=${encodeURIComponent(RETURN_URL)}`,
  },
  /** Минимальный возраст demo-профиля по кейсу: 48 часов. */
  minDemoAgeMs: 48 * 60 * 60 * 1000,
  /** Заголовок вкладки страницы "ECU EDITOR" (заголовок записи истории браузера). */
  editorTitle: 'ECU Editor',
  notFoundText: "Ooops, this page doesn't seem to exist",
  notFoundImage: /\/404_img\.png$/,
  /** Предел ожидания открытия страницы ECU Editor: под нагрузкой стенд отвечает до минуты. */
  pageTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    historyEntry: '1.1 В истории браузера отображается запись страницы "ECU EDITOR" demo-профиля.',
    placeholder: '2.1 Отображается плейсхолдер с ошибкой 404.',
  },
};
