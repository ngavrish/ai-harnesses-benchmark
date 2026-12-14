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

const CASE_ID = 'AA-900337-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Техник кейса: A — владелец профилей, B — получатель расшаренного профиля. */
export type RateDescriptionTechnician = 'TECH_A' | 'TECH_B';

/** Данные кейса AA-900337-001: владелец добавляет описание рейт-тега со страницы профиля. */
export const ECU_PROFILE_RATE_DESCRIPTION_EDIT = {
  caseId: CASE_ID,
  title: 'Владелец добавляет описание рейт-тега со страницы профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Учётные данные техника кейса; значения читаются только из окружения.
   * @param technician Техник A или B.
   * @returns Адрес стенда, email и пароль техника.
   */
  readCredentials(technician: RateDescriptionTechnician) {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv(`${technician}_EMAIL`),
      password: readRequiredEnv(`${technician}_PASSWORD`),
    };
  },
  calId: CAL_ID,
  /** Подпись поля "Rate" вкладки INFO. */
  rateKey: 'Rate',
  profiles: {
    /** Собственный public-профиль техника A, расшаренный технику B; стартовая страница кейса. */
    shared: 'AAT-REAL ECM only',
    /** Второй собственный public-профиль техника A, не расшаренный. */
    second: 'AAT-REAL ECMTCM public',
  },
  /**
   * Рейт-тег кейса: у техника A описание пустое и тег не используется другими кейсами.
   * Preconditions назначают его обоим профилям, Cleanup возвращает исходный тег.
   */
  rateTag: 'Rate Q',
  /**
   * Рейт-тег для Cleanup, если профиль уже был с тегом кейса (остался после прерванного прогона);
   * иначе возвращается тег, прочитанный в Preconditions.
   */
  fallbackRateTag: 'Unrated',
  description: 'AA-900337-description-a',
  modalTitle: /^\s*rate settings\s*$/i,
  restrictMessage: 'You cannot change the rate tag because you are not the owner of the profile.',
  texts: {
    logIn: 'Log in',
    logOut: 'Log out',
    accessNow: 'Access now',
    confirm: 'Confirm',
    save: 'Save',
  },
  routes: {
    onboarding: '/wp/onboarding',
    login: '/account/login',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    listQuery: '?sortBy=name&sortDir=asc&skip=0&take=100&owner=3&source=3',
    rateTag: /^\/api\/ECUProfile\/\d+\/RateTag$/,
    rateDescription: /^\/api\/ecuProfileRates\/\d+$/,
  },
  loginTimeoutMs: 60000,
  /** Ожидание ответов API сохранения и окон подтверждения. */
  responseTimeoutMs: 60000,
  /** Ожидание медленной загрузки вкладки INFO на стенде. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с тогглами рейт-тегов.',
    pencil: '2.1 Рядом с тогглом отображается кнопка с иконкой карандаша.',
    modal: '3.1 Открывается модальное окно "RATE SETTINGS".',
    modalClosed: '5.1 Модальное окно закрывается.',
    ownDescription:
      '5.2 Описание "AA-900337-description-a" отображается рядом с рейт-тегом всех собственных профилей с этим тегом.',
    recipient:
      '5.3 Для техника-получателя описание не отображается и недоступно для редактирования.',
  },
};
