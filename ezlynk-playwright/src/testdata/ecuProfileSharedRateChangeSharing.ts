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

const CASE_ID = 'AA-900363-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const PUBLIC_FOLDER = `/wp/ecuProfile/list/public/${CAL_ID}`;

/** Данные кейса AA-900363-001: смена рейт-тега расшаренного профиля на вкладке sharing. */
export const ECU_PROFILE_SHARED_RATE_CHANGE_SHARING = {
  caseId: CASE_ID,
  title: 'Смена рейт-тега расшаренного владельцем профиля на вкладке sharing требует подтверждения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Профиль "AAT-REAL ECMTCM public" — общие данные стенда (расшарен нескольким техникам): ' +
          'кейс идёт на собственной public-копии с меткой прогона, расшаренной технику B.',
      },
    ],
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
  profileName: createRunName('AA-900363-001 shared'),
  /** Название компании техника B на плашке блока sharing. */
  recipientName: 'AAT-ECU Tech B',
  /** Новый рейт-тег: "Rate A", если исходный не "Rate A", иначе "Rate B". */
  rateA: 'Rate A',
  rateB: 'Rate B',
  confirmTitle: /^\s*Confirm CHANGING RATE\s*$/i,
  texts: {
    stopSharing: 'Stop sharing',
  },
  routes: {
    publicFolder: PUBLIC_FOLDER,
    /**
     * Путь вкладки "TECH-TO-TECH SHARING (X)" профиля.
     * @param id Идентификатор профиля PUBLIC.
     * @returns Путь вкладки.
     */
    buildSharing: (id: number): string => `${PUBLIC_FOLDER}/profile/${id}/sharing`,
  },
  api: {
    /** Список корня PUBLIC папки Cal ID: чужие "AA-9…" копии стоят раньше "AAT-REAL…". */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0`,
    /**
     * Путь API шар профиля (DELETE снимает шару).
     * @param id Идентификатор профиля.
     * @returns Путь API.
     */
    buildProfileShares: (id: number): string => `/api/ECUProfile/list/${id}/shares`,
  },
  /** Ожидание ответов стенда: копирование, публикация и шары бывают дольше минуты. */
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
      '2.1 Открывается модальное окно "Confirm CHANGING RATE" с иконками исходного и нового рейт-тегов.',
    modalClosed: '3.1 Модальное окно закрывается.',
  },
};
