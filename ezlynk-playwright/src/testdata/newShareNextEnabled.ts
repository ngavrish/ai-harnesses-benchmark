const CASE_ID = 'AA-900851-001';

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

/** Данные кейса AA-900851-001: "Next" визарда "NEW SHARE" активна после ввода Email техника B. */
export const NEW_SHARE_NEXT_ENABLED = {
  caseId: CASE_ID,
  title:
    'После ввода Email существующего техника кнопка "Next" визарда "NEW SHARE" становится активной',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Заголовок визарда. */
  wizardTitle: 'NEW SHARE',
  /** Активный шаг визарда после открытия. */
  chooseTechnicianStep: '1. CHOOSE TECHNICIAN',
  /** Placeholder поля Email техника на шаге 1. */
  emailPlaceholder: 'Enter technician email',
  nextText: 'Next',
  cancelText: 'Cancel',
  /** Заголовок окна подтверждения закрытия визарда (Cleanup). */
  cancelSharingTitle: 'CANCEL SHARING',
  confirmYesText: 'Yes',
  /**
   * Читает Email техника B из окружения.
   * @returns Адрес техника B.
   */
  readTechnicianBEmail: (): string => readEnv('TECH_B_EMAIL'),
  api: {
    /** Подсказки Email техника, которые стенд запрашивает при вводе в поле шага 1. */
    technicianEmails: /\/api\/ecuProfileSharing\/shareGroups\/byme\/technicianEmails(\?|$)/,
  },
  loadTimeoutMs: 60000,
  expected: {
    wizardOpened: '1.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    nextEnabled: '2.1 Кнопка "Next" активна.',
  },
};
