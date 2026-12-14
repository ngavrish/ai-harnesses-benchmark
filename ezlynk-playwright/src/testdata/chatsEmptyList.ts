const CASE_ID = 'AA-900938-001';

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

/** Данные кейса AA-900938-001: пустая панель "CHATS" техника B показывает плейсхолдер. */
export const CHATS_EMPTY_LIST = {
  caseId: CASE_ID,
  title: 'Пустая панель "CHATS" показывает плейсхолдер "You don\'t have any chats yet"',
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
      baseUrl: readEnv('WEB_BASE_URL'),
      email: readEnv('TECH_B_EMAIL'),
      password: readEnv('TECH_B_PASSWORD'),
    };
  },
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
  },
  api: {
    contacts: '/api/Chat/Contacts',
  },
  emptyPlaceholder: "You don't have any chats yet",
  /** Ожидание входа и загрузки страниц портала техника. */
  pageLoadTimeoutMs: 60_000,
  /** Ожидание списка контактов охватывает весь вход: форму, выбор портала и перезагрузку. */
  contactsTimeoutMs: 180_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    placeholderShown: '1.1 Отображается плейсхолдер "You don\'t have any chats yet"',
  },
};
