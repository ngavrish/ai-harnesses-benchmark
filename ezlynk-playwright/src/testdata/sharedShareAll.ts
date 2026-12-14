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

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text — Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CASE_ID = 'AA-900871-001';

/**
 * Данные кейса AA-900871-001: "Share all" и "Unshare all" окна "MY SHARED ECU PROFILES"
 * расшаривают и отменяют шару для всех профилей всех подпапок списка.
 */
export const SHARED_SHARE_ALL = {
  caseId: CASE_ID,
  title:
    '"Share all" и "Unshare all" расшаривают и отменяют шару для всех профилей подпапок списка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'У общего техника B (TECH_B) расшарены все профили подпапок, поэтому в подпапках нет ' +
          'профилей, доступных для шаринга, а письма стенда на MAIL_DOMAIN не приходят в ящик IMAP: ' +
          'техник B регистрируется и подтверждается на адресе MAIL_IMAP_USER с меткой ' +
          '+aa900871-techb[-N]-<метка прогона>; техник A в Preconditions шарит ему только ' +
          '"AAT-REAL ECM only" (корень Cal ID, тир по умолчанию "Full access") через "New share". ' +
          'Cleanup кейса (повторное открытие записи Cal ID и шара записанных профилей) невозможен: ' +
          '"Unshare all" удаляет запись Cal ID у техника B, поэтому Cleanup удаляет шары технику B ' +
          '("Delete shares").',
      },
    ],
  },
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900871-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900871-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900871 tech B', phone: '+12025550871' },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Профиль шары Preconditions в корне Cal ID дерева "3. SELECT PROFILES". */
  preconditionProfile: 'AAT-REAL ECM only',
  /** Минимальное число подпапок с профилями "AVAILABLE FOR SHARING" до шага 1. */
  minAvailableSubfolders: 2,
  /** Тексты кнопок секций окна. */
  buttons: { shareAll: 'Share all', unshareAll: 'Unshare all' },
  /** Названия секций окна. */
  titles: { alreadyShared: 'ALREADY SHARED', availableForSharing: 'AVAILABLE FOR SHARING' },
  /**
   * Заголовок секции окна вида "TITLE (N)".
   * @param title — Название секции.
   * @param count — Число профилей секции.
   * @returns Регулярное выражение точного текста заголовка.
   */
  buildSectionTitle(title: string, count: number): RegExp {
    return new RegExp(`^\\s*${formatRegExpLiteral(title)} \\(${count}\\)\\s*$`);
  },
  /**
   * Текст кнопки секции окна.
   * @param text — Ожидаемый текст кнопки.
   * @returns Регулярное выражение точного текста кнопки.
   */
  buildButtonText(text: string): RegExp {
    return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`);
  },
  /**
   * Текст счётчика "N profiles" записи Cal ID.
   * @param count — Число профилей.
   * @returns Регулярное выражение точного текста счётчика ("1 profile", иначе "N profiles").
   */
  buildProfileCountText(count: number): RegExp {
    return new RegExp(`^\\s*${count} ${count === 1 ? 'profile' : 'profiles'}\\s*$`);
  },
  api: {
    /** Список шар записи техника: GET <путь>/<id компании техника>. */
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    /** Списки окна "My shared ECU profiles": POST {folderId, isShared, paging}. */
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
    /** Сохранение шары окна по "Done". */
    share: '/api/ecuProfileSharing/share',
  },
  /** Размер порции при чтении уровня дерева секции через API. */
  folderPageSize: 100,
  /** Порция чтения уровня дерева секции целиком (корень Cal ID длиннее окна в 100 строк). */
  levelTake: 1000,
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
  /**
   * Пункт 2.1 Expected results; номер пункта входит в название шага проверки.
   * Пункт 5.1 приходит фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    sharedAll: '2.1 Все профили во всех подпапках списка расшарены технику B.',
  },
};
