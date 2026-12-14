import { createRunName } from './runData.js';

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

const CASE_ID = 'AA-900337-003';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Техник кейса: A — владелец профилей, B — получатель расшаренного профиля. */
export type RateDescriptionTechnician = 'TECH_A' | 'TECH_B';

/** Данные кейса AA-900337-003: владелец удаляет описание рейт-тега со страницы профиля. */
export const ECU_PROFILE_RATE_DESCRIPTION_REMOVE_INFO = {
  caseId: CASE_ID,
  /** Описание рейт-тега общее для аккаунта техника A: тест восстанавливает его и идёт отдельно. */
  title: 'Владелец удаляет описание рейт-тега со страницы профиля @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Профили "AAT-REAL*" — общие данные стенда: кейс идёт на двух собственных копиях ' +
          '"AAT-REAL ECMTCM 1" с меткой прогона (public-копия расшарена технику B, вторая — draft).',
      },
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
  /**
   * Адрес стенда из окружения.
   * @returns Базовый адрес AA web.
   */
  readBaseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  calId: CAL_ID,
  /** Общий профиль стенда: только источник копий, сам не меняется. */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  profiles: {
    /** Собственная public-копия, расшаренная технику B; стартовая страница кейса. */
    shared: createRunName('AA-900337-003 shared'),
    /** Вторая собственная копия (DRAFT) с тем же рейт-тегом. */
    second: createRunName('AA-900337-003 second'),
  },
  /** Подпись поля "Rate" вкладки INFO. */
  rateKey: 'Rate',
  /**
   * Рейт-тег кейса: у техника A описание пустое, соседние кейсы и другие варианты его не используют
   * ("Rate S" занят кейсом AA-900337-002 — описание общее для аккаунта).
   */
  rateTag: 'Rate T',
  /** Описание из Preconditions, которое удаляется на шаге 4. */
  originalDescription: 'AA-900337-description-b',
  modalTitle: /^\s*rate settings\s*$/i,
  restrictMessage: 'You cannot change the rate tag because you are not the owner of the profile.',
  texts: {
    logIn: 'Log in',
    logOut: 'Log out',
    accessNow: 'Access now',
    confirm: 'Confirm',
    save: 'Save',
    delete: 'Delete',
  },
  routes: {
    onboarding: '/wp/onboarding',
    login: '/account/login',
    customers: '/wp/customers',
    sharedByMe: '/wp/sharing/byme',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    /** Начало пути списка папки: дальше `<public|draft>/<Cal ID>`. */
    listBase: '/api/ECUProfile/list/',
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0',
    rates: '/api/ecuProfileRates',
    rateTag: /^\/api\/ECUProfile\/\d+\/RateTag$/,
    rateDescription: /^\/api\/ecuProfileRates\/\d+$/,
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    share: '/api/ecuProfileSharing/share',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Одна попытка выбора портала (клик "Access now" или переход с транзитной страницы). */
  portalAttemptMs: 30_000,
  /** Выбор портала целиком: стенд под нагрузкой обрабатывает клик дольше минуты. */
  portalTimeoutMs: 180_000,
  /** Ожидание ответов API сохранения и окон подтверждения. */
  responseTimeoutMs: 60_000,
  /** Копирование, публикация, шаринг и загрузка вкладки INFO на стенде бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Две копии с публикацией, шара, смена тегов, две сессии техников и Cleanup. */
  testTimeoutMs: 900_000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 5.3 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    dropdown: '1.1 Открывается дропдаун с тогглами рейт-тегов.',
    pencil: '2.1 Рядом с тогглом отображается кнопка с иконкой карандаша.',
    modal: '3.1 Открывается модальное окно "RATE SETTINGS".',
    modalClosed: '5.1 Модальное окно закрывается.',
    ownDescription: '5.2 Описание отсутствует у всех собственных профилей с этим тегом.',
    recipient:
      '5.3 Для техника-получателя описание не отображается и недоступно для редактирования.',
  },
};
