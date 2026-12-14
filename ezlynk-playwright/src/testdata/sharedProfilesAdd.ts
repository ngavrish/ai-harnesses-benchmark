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

const CASE_ID = 'AA-900862-001';

/** Данные кейса AA-900862-001: шаринг из окна "My shared ECU profiles" увеличивает число профилей. */
export const SHARED_PROFILES_ADD = {
  caseId: CASE_ID,
  title:
    'Добавление профилей из окна "MY SHARED ECU PROFILES" увеличивает число профилей техника B',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900862-techb[-N]-<метка прогона>.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900862-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900862-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900862 tech B', phone: '+12025550862' },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Профили шары из Preconditions (кнопка "New share"). */
  preconditionProfiles: ['AAT-REAL ECMTCM 1', 'AAT-REAL ECMTCM public'],
  /** Профили, добавляемые кнопкой "Share" в секции "AVAILABLE FOR SHARING" (шаг 3). */
  addedProfiles: ['AAT-REAL ECM only', 'AAT-REAL pub 5'],
  uses: 5,
  /**
   * Заголовок окна, открываемого ссылкой "[N] profiles": стенд пишет его буквально
   * "My shared ECU profiles" (уточнение 76 в context/clarifications.md — названия стенда верны).
   */
  modalTitle: /^\s*My shared ECU profiles\s*$/,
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
    /** Списки окна "My shared ECU profiles". */
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    /** Сохранение изменений окна кнопкой "Done". */
    share: '/api/ecuProfileSharing/share',
  },
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modal: '2.1 Открывается окно "MY SHARED ECU PROFILES".',
    count:
      '4.1 В столбце "Shared Profiles" записи Cal ID у техника B число профилей увеличилось на 2.',
  },
};
