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

const CASE_ID = 'AA-900292-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900292-001: владелец добавляет описание рейт-тега "Rate B" для всех своих профилей. */
export const ECU_PROFILE_RATE_DESCRIPTION_ADD = {
  caseId: CASE_ID,
  title: 'Владелец добавляет описание рейт-тега для всех своих профилей',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника B — получателя шары; читаются только из окружения. */
  get recipientCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  calId: CAL_ID,
  /** Профиль, в дропдауне которого меняется описание, — первый в списке. */
  profileNames: ['AAT-REAL ECM only', 'AAT-REAL ECMTCM 1'],
  caseRate: 'Rate B',
  /** Исходный рейт-тег, если профиль уже на "Rate B" после прерванного прогона. */
  fallbackRate: 'Unrated',
  description: 'AA-900292-description-a',
  modalTitle: 'RATE SETTINGS',
  descriptionLabel: 'Description',
  rateLabel: 'Rate',
  confirmButton: 'Confirm',
  routes: {
    onboarding: '/wp/onboarding',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    rates: '/api/ecuProfileRates',
    profile: '/api/ECUProfile/',
    rateTag: '/RateTag',
  },
  viewport: { width: 1280, height: 720 },
  loginTimeoutMs: 60000,
  /** Ответы стенда (списки, PUT рейт-тега) бывают дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 5.4 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    dropdown: '1.1 Открывается дропдаун с тогглами рейт-тегов.',
    pencil: '2.1 Рядом с тогглом отображается кнопка с иконкой карандаша.',
    modal: '3.1 Открывается модальное окно "RATE SETTINGS" с полем "Description".',
    modalClosed: '5.1 Модальное окно закрывается.',
    allOwnProfiles:
      '5.2 Описание "AA-900292-description-a" отображается у всех собственных ECU-профилей с этим рейт-тегом.',
    everywhere:
      '5.3 Изменение отображается в дропдауне рейт-тегов, в списке профилей Cal ID и на вкладке "INFO".',
  },
};
