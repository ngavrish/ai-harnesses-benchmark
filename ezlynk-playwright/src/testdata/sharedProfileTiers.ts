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

const CASE_ID = 'AA-900864-001';

/** Данные кейса AA-900864-001: тиры расшаренных профилей в окне "MY SHARED ECU PROFILES". */
export const SHARED_PROFILE_TIERS = {
  caseId: CASE_ID,
  title:
    'Тиры расшаренных профилей в окне "MY SHARED ECU PROFILES" совпадают с выбранными при создании шары',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900864-techb[-N]-<метка прогона>; ' +
          'шару с тирами кейса техник A создаёт в Preconditions через "New share".',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900864-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900864-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900864 tech B', phone: '+12025550864' },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Профиль шары из Preconditions с тиром "Full access", выбранным при её создании. */
  fullAccessProfile: { name: 'AAT-REAL ECMTCM 1', tier: 'Full access' },
  /** Профиль шары из Preconditions с тиром "Basic access", выбранным при её создании. */
  basicAccessProfile: { name: 'AAT-REAL ECMTCM public', tier: 'Basic access' },
  /**
   * Профили шары из Preconditions в порядке выбора в визарде.
   * @returns Профили с тирами.
   */
  get sharedProfiles(): { name: string; tier: string }[] {
    return [this.fullAccessProfile, this.basicAccessProfile];
  },
  uses: 5,
  /** Страница, на которую тест уходит перед повторным открытием "SHARED BY ME". */
  routes: { customers: '/wp/customers' },
  api: {
    /** Список шар записи техника: GET <путь>/<id компании техника>. */
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    /** Списки окна "My shared ECU profiles" (isShared: true — "ALREADY SHARED"). */
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
  },
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
};
