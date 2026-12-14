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

const CASE_ID = 'AA-900490-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900490-001: повторный шаринг меняет тир у получателя без дубликата. */
export const RESHARE_TIER_CHANGE = {
  caseId: CASE_ID,
  title: 'Повторный шаринг меняет тир существующего профиля без создания дубликата',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Тир "AAT-REAL ECMTCM public" у общего техника B (TECH_B) меняют параллельные прогоны, ' +
          'поэтому получатель кейса — свой техник B: регистрируется и подтверждается на адресе ' +
          'MAIL_IMAP_USER с меткой +aa900490-techb[-N]-<метка прогона>. Cleanup удаляет его шары ' +
          '("Delete shares") вместо возврата записанного тира.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /** Учётные данные техника-получателя B и адрес стенда читаются только из окружения. */
  get recipientCredentials(): { baseUrl: string; email: string; password: string } {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900490-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900490-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900490 tech B', phone: '+12025550490' },
  calId: CAL_ID,
  /** Исходный public редактируемый профиль техника A; id ищется по имени. */
  profileName: 'AAT-REAL ECMTCM public',
  basicTier: 'Basic access',
  fullTier: 'Full access',
  /** Значение "Add uses:" в Preconditions, шаге 11 и Cleanup. */
  addUses: 0,
  placeholderText:
    'No maps are available to you. If you have any questions, please contact the profile owner.',
  /** Начало текста плейсхолдера: по нему плейсхолдер отличается от остальных подсказок панели. */
  placeholderMarker: 'No maps are available to you',
  menu: { openInEditor: 'Open in Editor' },
  routes: {
    onboarding: '/wp/onboarding',
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь ECU Editor профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь страницы редактора.
     */
    buildEditor: (id: number): string => `/wp/ecueditor/${id}`,
  },
  api: {
    list: `/api/ECUProfile/list/public/${CAL_ID}`,
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0',
  },
  loginTimeoutMs: 60_000,
  /** Интервал опроса числа пунктов дерева ECU Editor при ожидании его стабилизации. */
  treePollingMs: 1_000,
  pageLoadTimeoutMs: 60_000,
  /** Таймаут теста: две сессии, три шаринга и три открытия ECU Editor. */
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    placeholder:
      '1.1 Вместо списка мап отображается плейсхолдер "No maps are available to you. If you have any questions, please contact the profile owner.".',
    info: '2.1 Открывается вкладка "INFO" исходного профиля.',
    menu: '3.1 Открывается дропдаун с опцией "Share with technician".',
    wizard: '4.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    email: '5.1 Поле "Enter technician email" содержит Email получателя, а кнопка "Next" активна.',
    calIdStep: '6.1 Открывается шаг "2. CHOOSE CAL ID".',
    profilesStep:
      '7.1 Открывается шаг "3. SELECT PROFILES"; исходный профиль присутствует и выбран.',
    tierOptions: '8.1 Дропдаун содержит доступные тиры; текущий тир отмечен галочкой.',
    tierSelected: '9.1 В контроле тира отображается "Full access".',
    usesStep: '10.1 Открывается шаг "4. ADD USES".',
    shared:
      '11.1 Визард закрывается; остаток uses не изменяется, а количество профилей у получателя не увеличивается.',
    fullMaps:
      '12.1 В левой части ECU Editor отображаются все мапы профиля и отсутствует плейсхолдер Basic access.',
  },
};
