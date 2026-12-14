const CASE_ID = 'AA-900014-001';

/** Имя переменной окружения с ELD User ID, записанным в ELD для Email кейса. */
const ELD_USER_ID_ENV = 'ELD_USER_ID_AA900014';

/**
 * Данные кейса AA-900014-001: первая авторизация подтверждённого пользователя по ELD User ID.
 * Регистрация, подтверждение и Cleanup общие с AA-900013-001 (FIRST_LOGIN_ONBOARDING).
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
      {
        type: 'prep-substitution',
        description:
          'Вместо {{MAIL_LOCAL}}+aa900014@{{MAIL_DOMAIN}} каждый прогон регистрирует и подтверждает ' +
          'новый адрес {{MAIL_LOCAL}}+aa900014-<метка прогона> на домене ящика IMAP. ELD User ID ' +
          `берётся из переменной окружения ${ELD_USER_ID_ENV}: ELD на стенде только мобильный.`,
      },
    ],
  },
  eldUserIdEnv: ELD_USER_ID_ENV,
  /**
   * ELD User ID показывается только в мобильном приложении ELD; AA web его не отображает,
   * поэтому значение, записанное в ELD, передаётся через окружение.
   * @returns ELD User ID или пустая строка, если переменная не задана.
   */
  get eldUserId(): string {
    return process.env[ELD_USER_ID_ENV] ?? '';
  },
  missingEldUserIdMessage:
    `Не задана переменная окружения ${ELD_USER_ID_ENV}: ELD User ID Email кейса отображается ` +
    'только в мобильном приложении ELD, AA web его не показывает. Кейс заблокирован, ' +
    'см. artifacts/benchmark/AA-900014-001-mismatch.md',
  /** Метка кейса в Email: {{MAIL_LOCAL}}+aa900014[-N]-<метка прогона>. */
  emailTag: 'aa900014',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    onboarding: '3.1 Открывается онбординг-страница выбора портала.',
  },
};
