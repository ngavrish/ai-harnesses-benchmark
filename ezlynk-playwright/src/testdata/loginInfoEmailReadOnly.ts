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

const CASE_ID = 'AA-900783-001';

/** Данные кейса AA-900783-001: поле "Email" блока OVERVIEW страницы "Login Information" не редактируется. */
export const LOGIN_INFO_EMAIL_READ_ONLY = {
  caseId: CASE_ID,
  title: 'Поле "Email" на странице Login Information не редактируется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Email техника A ({{TECH_A_EMAIL}}) — исходное значение поля. */
  get techEmail(): string {
    return readRequiredEnv('TECH_A_EMAIL');
  },
  /** Новое значение для попытки изменения: {{MAIL_LOCAL}}+aa900783@{{MAIL_DOMAIN}}. */
  get attemptEmail(): string {
    return `${readRequiredEnv('MAIL_LOCAL')}+aa900783@${readRequiredEnv('MAIL_DOMAIN')}`;
  },
  texts: {
    loginInfo: /^\s*Login info\s*$/,
    overview: /^\s*Overview\s*$/i,
    emailKey: /^\s*Email\s*$/,
  },
  routes: { loginInfo: /\/wp\/loginInfo/ },
  pageTitle: 'Login information - EZ LYNK',
  /** Элементы, через которые значение поля можно было бы отредактировать. */
  editableSelector: 'input, textarea, select, [contenteditable=""], [contenteditable="true"]',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    notEditable: '1.1 Поле "Email" недоступно для редактирования; его значение не изменяется.',
  },
};
