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

const CASE_ID = 'AA-900866-001';

/** Данные кейса AA-900866-001: выбор тира ранее расшаренного профиля в "ALREADY SHARED". */
export const SHARED_PROFILE_TIER_CHOICE = {
  caseId: CASE_ID,
  title:
    'Для ранее расшаренного профиля в окне "MY SHARED ECU PROFILES" доступны тиры по умолчанию и кастомный тир',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Шары общего техника B (TECH_B) меняют другие кейсы и варианты, а письма стенда на ' +
          'MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется и подтверждается ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900866-techb[-N]-<метка прогона>; шару ' +
          '"AAT-REAL ECMTCM 1" (вместе с "AAT-REAL ECMTCM public") техник A создаёт в Preconditions ' +
          'через "New share".',
      },
      {
        type: 'data-scope',
        description:
          'Кастомные тиры профиля берутся из ответа, по которому окно построило список "ALREADY SHARED" ' +
          '(availableTiers профиля), без тиров по умолчанию (isDefault в списке тиров профиля): другие ' +
          'прогоны добавляют и удаляют тиры "Tier #N" у общего профиля во время теста.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900866-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return createRunEmail(`aa900866-techb${suffix}`);
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900866 tech B', phone: '+12025550866' },
  /** Ранее расшаренный профиль кейса с кастомными тирами. */
  profile: 'AAT-REAL ECMTCM 1',
  /** Тиры по умолчанию, которые должны быть в выборе тира. */
  basicTier: 'Basic access',
  fullTier: 'Full access',
  api: {
    /** Список шар записи техника: GET <путь>/<id компании техника>. */
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    /** Списки окна "My shared ECU profiles" (isShared: true — "ALREADY SHARED"). */
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    /**
     * Путь списка тиров профиля (isDefault: true — тир по умолчанию).
     * @param profileId — Id профиля.
     * @returns Путь API.
     */
    buildProfileTiersPath(profileId: number): string {
      return `/api/ECUProfile/${profileId}/ECUProfileTiers/listWithMap/`;
    },
  },
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
};
