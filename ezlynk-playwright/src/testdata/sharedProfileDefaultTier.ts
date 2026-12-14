import { createRunEmail } from './runData.js';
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

const CASE_ID = 'AA-900865-001';

/** Данные кейса AA-900865-001: тир по умолчанию профилей секции "AVAILABLE FOR SHARING". */
export const SHARED_PROFILE_DEFAULT_TIER = {
  caseId: CASE_ID,
  title:
    'Для профилей секции "AVAILABLE FOR SHARING" окна "MY SHARED ECU PROFILES" по умолчанию выбран тир "Full access"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'У общего техника B (TECH_B) профиль "AAT-REAL pub 5" уже расшарен, что нарушает ' +
          'Preconditions, а письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B ' +
          'регистрируется и подтверждается на адресе MAIL_IMAP_USER с меткой ' +
          '+aa900865-techb[-N]-<метка прогона>; запись техника B создаёт техник A в Preconditions шарой ' +
          '"AAT-REAL ECMTCM 1" и "AAT-REAL ECMTCM public" через "New share".',
      },
      {
        type: 'data-scope',
        description:
          'Пункт 1.1 проверяется для каждого профиля общих данных стенда ("AAT-REAL …") секции ' +
          '"AVAILABLE FOR SHARING"; временные профили параллельных прогонов (номер кейса и метка прогона ' +
          'в имени) создаются и удаляются во время теста и в проверку не входят.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900865-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900865-techb${suffix}`);
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900865 tech B', phone: '+12025550865' },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Профиль, который по Preconditions не расшарен технику B и доступен для шаринга. */
  availableProfile: 'AAT-REAL pub 5',
  /**
   * Профиль общих данных стенда: имя "AAT-REAL …" без номера кейса AA-9xxxxx. Профили и копии, которые
   * создают параллельные прогоны (в имени номер кейса и метка прогона), появляются и удаляются во время
   * теста, поэтому проверка от них не зависит.
   * @param name Имя профиля секции "AVAILABLE FOR SHARING".
   * @returns true для профиля общих данных стенда.
   */
  isStandProfile(name: string): boolean {
    return name.startsWith('AAT-REAL ') && !/\bAA-9\d{5}\b/u.test(name);
  },
  /** Тир, выбранный по умолчанию у каждого профиля секции "AVAILABLE FOR SHARING". */
  defaultTier: 'Full access',
  /** Страница, на которую тест уходит перед повторным открытием "SHARED BY ME". */
  routes: { customers: '/wp/customers' },
  api: {
    /** Список шар записи техника: GET <путь>/<id компании техника>. */
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    /** Списки окна "My shared ECU profiles" (isShared: false — "AVAILABLE FOR SHARING"). */
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
  },
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
};
