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

const CASE_ID = 'AA-900342-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Техник кейса: A — владелец профиля, B — получатель шары. */
export type SharedRateChangeInfoTechnician = 'TECH_A' | 'TECH_B';

/** Данные кейса AA-900342-001: смена рейт-тега расшаренного профиля на вкладке INFO. */
export const ECU_PROFILE_SHARED_RATE_CHANGE_INFO = {
  caseId: CASE_ID,
  title: 'Смена рейт-тега расшаренного владельцем профиля на вкладке INFO требует подтверждения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Профиль "AAT-REAL ECMTCM public" — общие данные стенда: кейс идёт на собственной ' +
          'public-копии с меткой прогона, расшаренной технику B.',
      },
    ],
  },
  /**
   * Учётные данные техника кейса; значения читаются только из окружения.
   * @param technician Техник A или B.
   * @returns Адрес стенда, email и пароль техника.
   */
  readCredentials(technician: SharedRateChangeInfoTechnician) {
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
  /** Общий профиль стенда: только источник копии, сам не меняется. */
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Собственная public-копия, расшаренная технику B; стартовая страница кейса. */
  profileName: createRunName('AA-900342-001 shared'),
  /** Подпись поля "Rate" вкладки INFO. */
  rateKey: 'Rate',
  initialRate: 'Unrated',
  newRate: 'Rate B',
  /** Иконки рейт-тегов окна подтверждения: буква и CSS-класс цвета. */
  icons: {
    initial: { text: /^\s*U\s*$/, colorClass: /(^|\s)color-u(\s|$)/ },
    next: { text: /^\s*B\s*$/, colorClass: /(^|\s)color-b(\s|$)/ },
  },
  confirmTitle: /^\s*Confirm CHANGING RATE\s*$/,
  texts: {
    logIn: 'Log in',
    accessNow: 'Access now',
    confirm: 'Confirm',
    delete: 'Delete',
  },
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    sharedByMe: '/wp/sharing/byme',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    /** Список корня PUBLIC папки Cal ID с параметрами UI. */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0`,
    rates: '/api/ecuProfileRates',
    rateTag: /^\/api\/ECUProfile\/\d+\/RateTag$/,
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
  /** Копия с публикацией, шара, смена тега и Cleanup. */
  testTimeoutMs: 600_000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 3.2 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    dropdown: '1.1 Открывается дропдаун со всеми рейт-тегами.',
    confirmModal:
      '2.1 Открывается модальное окно "Confirm CHANGING RATE" с иконками рейт-тегов "Unrated" и "Rate B".',
    modalClosed: '3.1 Модальное окно закрывается.',
  },
};
