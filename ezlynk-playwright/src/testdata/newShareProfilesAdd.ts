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

const CASE_ID = 'AA-900863-001';

/** Данные кейса AA-900863-001: добавление профилей из визарда "NEW SHARE" увеличивает число профилей. */
export const NEW_SHARE_PROFILES_ADD = {
  caseId: CASE_ID,
  title: 'Добавление профилей из визарда "NEW SHARE" увеличивает число профилей техника B',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900863-techb[-N]-<метка прогона>.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900863-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900863-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900863 tech B', phone: '+12025550863' },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Профили шары из Preconditions (кнопка "New share"); все лежат в корне Cal ID. */
  preconditionProfiles: [
    'AAT-REAL ECMTCM 1',
    'AAT-REAL ECMTCM public',
    'AAT-REAL ECM only',
    'AAT-REAL pub 5',
  ],
  /**
   * Профили, добавляемые на шаге 3, и цепочка папок дерева "3. SELECT PROFILES" до каждого
   * (стенд: pub 3 — в "AAT-REAL Folder with content", pub 4 — в "AAT-REAL Nested folder" внутри неё).
   */
  addedProfiles: [
    {
      name: 'AAT-REAL pub 3',
      folders: ['AAT-REAL Target folder', 'AAT-REAL Folder with content'],
    },
    {
      name: 'AAT-REAL pub 4',
      folders: ['AAT-REAL Target folder', 'AAT-REAL Folder with content', 'AAT-REAL Nested folder'],
    },
  ],
  uses: 5,
  /**
   * Текст счётчика "N profiles" записи Cal ID.
   * @param count — Число профилей.
   * @returns Регулярное выражение точного текста счётчика ("1 profile", иначе "N profiles").
   */
  buildProfileCountText(count: number): RegExp {
    return new RegExp(`^\\s*${count} ${count === 1 ? 'profile' : 'profiles'}\\s*$`);
  },
  /** Страница, на которую тест уходит перед повторным открытием "SHARED BY ME". */
  routes: { customers: '/wp/customers' },
  api: {
    /** Список шар записи техника: GET <путь>/<id компании техника>. */
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
  },
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizard: '1.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    count: '3.1 Число профилей техника B увеличилось на 2.',
  },
};
