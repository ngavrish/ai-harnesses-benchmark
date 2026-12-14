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

const CASE_ID = 'AA-901017-001';

/** Данные кейса AA-901017-001: пустой "Recovery phone" — ссылка добавления и повторяющееся уведомление. */
export const RECOVERY_PHONE_NOTIFICATION = {
  caseId: CASE_ID,
  /** Кейс только читает учётку TECH_A и ничего не меняет — без @serial. */
  title:
    'При пустом "Recovery phone" отображаются ссылка добавления и уведомление, которое повторяется через 7 дней',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  /** Три входа на медленном стенде: каждый занимает до минуты. */
  testTimeoutMs: 360000,
  loginTimeoutMs: 60000,
  routes: { onboarding: '/wp/onboarding', login: '/account/login', customers: '/wp/customers' },
  /** Данные пользователя: поле phoneNumber — recovery phone учётки. */
  applicationInfoPath: '/api/web-application/operation/info',
  texts: {
    addRecoveryPhone: 'Add recovery phone',
    logOut: 'Log out',
    logIn: 'Log in',
    accessNow: 'Access now',
    notificationTitle: 'Recovery phone number',
    /** Фрагмент текста уведомления о том, что recovery phone не заполнен. */
    notificationMessage: 'You can now add a recovery phone number',
  },
  /** Интервал повторного показа уведомления из кейса. */
  repeatDays: 7,
  expected: {
    addLink: '1.1 В строке "Recovery phone" есть ссылка "Add recovery phone".',
    notification:
      '4.1 После входа и выбора портала показывается уведомление о том, что поле "Recovery phone" не заполнено.',
    repeated: '5.1 Уведомление показывается повторно.',
  },
};
