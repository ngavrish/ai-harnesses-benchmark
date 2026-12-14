import { readRunTag } from './runData.js';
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

const CASE_ID = 'AA-900867-001';

/** Id профиля "AAT-REAL pub 5" (Cal ID F_SUPERDUTY_1112_67LCA) на стенде. */
const PROFILE_ID = 38298;

/** Данные кейса AA-900867-001: выбор тира не расшаренного профиля в "AVAILABLE FOR SHARING". */
export const SHARED_PROFILE_CUSTOM_TIER = {
  caseId: CASE_ID,
  title:
    'При добавлении профиля в шару в окне "MY SHARED ECU PROFILES" можно выбрать тир по умолчанию или кастомный тир',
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
          '+aa900867-techb[-N]-<метка прогона>; запись техника B создаёт техник A в Preconditions шарой ' +
          '"AAT-REAL ECMTCM 1" и "AAT-REAL ECMTCM public" через "New share". Кастомный тир ' +
          '"AA-900867 custom" профиля "AAT-REAL pub 5" (PREP-NEW-867) создаётся в ECU Editor ' +
          '("Manage tiers" → "+" → "Rename"), если его нет, и не удаляется.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900867-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900867-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900867 tech B', phone: '+12025550867' },
  /** Не расшаренный технику B профиль кейса в секции "AVAILABLE FOR SHARING". */
  profile: 'AAT-REAL pub 5',
  profileId: PROFILE_ID,
  /** Тиры по умолчанию и кастомный тир кейса. */
  basicTier: 'Basic access',
  fullTier: 'Full access',
  customTier: 'AA-900867 custom',
  menu: { manageTiers: 'Manage tiers', renameTier: 'Rename' },
  routes: { editor: `/wp/ecueditor/${PROFILE_ID}` },
  api: {
    /** Список шар записи техника: GET <путь>/<id компании техника>. */
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    /** Тиры профиля: [{ id, name, isDefault }]. */
    tiersList: `/api/ECUProfile/${PROFILE_ID}/ECUProfileTiers/listWithMap/`,
    /** Кнопка "+" экрана "Manage tiers": POST { name: "Tier #N" }, пустой ответ. */
    addTier: '/api/ECUProfileTiers/add',
    /**
     * Переименование тира: PUT /api/ECUProfileTiers/<tierId>/name { value }.
     * @param tierId — Id тира.
     * @returns Путь API.
     */
    buildRenameTier(tierId: number): string {
      return `/api/ECUProfileTiers/${tierId}/name`;
    },
  },
  /** Редактор загружает профиль, мапы и тиры дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 60_000,
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    options:
      '1.1 Доступны тиры по умолчанию "Basic access" и "Full access" и кастомный тир "AA-900867 custom".',
    selected: '2.1 У профиля "AAT-REAL pub 5" отображается выбранный тир "AA-900867 custom".',
  },
};
