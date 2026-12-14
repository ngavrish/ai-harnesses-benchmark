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

const CASE_ID = 'AA-900290-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900290-001: смена рейт-тега расшаренного профиля требует подтверждения. */
export const ECU_PROFILE_SHARED_RATE_CHANGE = {
  caseId: CASE_ID,
  title: 'Смена рейт-тега расшаренного владельцем профиля требует подтверждения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Email техника B — получателя шары профиля кейса.
   * @returns Адрес техника B из окружения.
   */
  readRecipientEmail(): string {
    return readRequiredEnv('TECH_B_EMAIL');
  },
  calId: CAL_ID,
  profileName: 'AAT-REAL ECMTCM public',
  initialRate: 'Unrated',
  newRate: 'Rate A',
  /** Иконки рейт-тегов окна подтверждения: буква и CSS-класс цвета. */
  icons: {
    initial: { text: /^\s*U\s*$/, colorClass: /(^|\s)color-u(\s|$)/ },
    next: { text: /^\s*A\s*$/, colorClass: /(^|\s)color-a(\s|$)/ },
  },
  confirmTitle: /^\s*Confirm CHANGING RATE\s*$/,
  confirmButton: 'Confirm',
  routes: {
    customers: '/wp/customers',
    sharedByMe: '/wp/sharing/byme',
  },
  api: {
    rates: '/api/ecuProfileRates',
    profile: '/api/ECUProfile/',
    rateTag: '/RateTag',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    share: '/api/ecuProfileSharing/share',
  },
  /** Ответы стенда (списки шар, PUT рейт-тега) бывают дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 3.2 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    dropdown: '1.1 Открывается дропдаун со всеми рейт-тегами.',
    confirmModal:
      '2.1 Открывается модальное окно "Confirm CHANGING RATE" с иконками рейт-тегов "Unrated" и "Rate A".',
    modalClosed: '3.1 Модальное окно закрывается.',
  },
};
