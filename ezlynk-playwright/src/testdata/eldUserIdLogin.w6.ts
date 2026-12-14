const CASE_ID = 'AA-900014-001';

/** Имя переменной окружения с ELD User ID логина кейса (значение показывает только приложение ELD). */
const ELD_USER_ID_ENV = 'ELD_USER_ID_AA900014';

/**
 * Читает ELD User ID логина кейса из окружения. В AA web ELD User ID нигде не показывается
 * (веб-клиента ELD нет), поэтому без переменной Preconditions невыполнимы.
 * @returns ELD User ID логина кейса.
 */
function readEldUserId(): string {
  const value = process.env[ELD_USER_ID_ENV];
  if (!value) {
    throw new Error(
      `Предусловие не выполнено: не задан ELD User ID логина кейса (${ELD_USER_ID_ENV}). ` +
        'ELD User ID отображается только в приложении ELD; в AA web его получить нельзя.',
    );
  }
  return value;
}

/**
 * Данные кейса AA-900014-001: первая авторизация подтверждённого пользователя по ELD User ID
 * в браузере открывает онбординг-страницу выбора портала.
 */
export const ELD_USER_ID_LOGIN = {
  caseId: CASE_ID,
  title:
    'Авторизация подтверждённого пользователя по ELD User ID впервые в браузере открывает онбординг-страницу',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  eldUserIdEnv: ELD_USER_ID_ENV,
  readEldUserId,
  /** Метка адреса кейса: +aa900014-<метка прогона>, при занятом адресе — с номером повтора. */
  emailTag: 'aa900014',
  /** Код входа подтверждённым аккаунтом. */
  confirmedLoginCode: 'ok',
  testTimeoutMs: 600_000,
  pageLoadTimeoutMs: 60_000,
  /** Задержка app-button после загрузки документа: более ранний клик теряется. */
  buttonClickDelayMs: 300,
  routes: {
    login: '/account/login',
    portal: '/wp/',
  },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  texts: {
    loginHeader: /log in to ez lynk/i,
    logIn: 'Log in',
    logOut: 'Log out',
  },
  /** Онбординг-страница выбора портала. */
  onboardingUrl: /\/wp\/onboarding(\?|$)/,
  onboardingTitle: 'Select Portal - EZ LYNK',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    onboarding: '3.1 Открывается онбординг-страница выбора портала.',
  },
};
