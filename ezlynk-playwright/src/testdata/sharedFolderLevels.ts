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

const CASE_ID = 'AA-900870-001';

/** Папки стенда на пути к расшаренному профилю "AAT-REAL pub 3" и профилю "AAT-REAL pub 4". */
const FOLDERS = {
  target: 'AAT-REAL Target folder',
  content: 'AAT-REAL Folder with content',
  nested: 'AAT-REAL Nested folder',
};

/**
 * Данные кейса AA-900870-001: "ALREADY SHARED" и "AVAILABLE FOR SHARING" окна
 * "MY SHARED ECU PROFILES" показывают подпапки до нужного уровня.
 */
export const SHARED_FOLDER_LEVELS = {
  caseId: CASE_ID,
  title:
    '"ALREADY SHARED" и "AVAILABLE FOR SHARING" окна "MY SHARED ECU PROFILES" показывают подпапки до нужного уровня',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'У общего техника B (TECH_B) расшарены все профили подпапок, поэтому доступного для ' +
          'шаринга профиля в них нет, а письма стенда на MAIL_DOMAIN не приходят в ящик IMAP: ' +
          'техник B регистрируется и подтверждается на адресе MAIL_IMAP_USER с меткой ' +
          '+aa900870-techb[-N]-<метка прогона>; техник A в Preconditions шарит ему только "AAT-REAL pub 3" ' +
          '(AAT-REAL Target folder / AAT-REAL Folder with content) через "New share", а Cleanup ' +
          'удаляет эту шару ("Delete shares").',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900870-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900870-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900870 tech B', phone: '+12025550870' },
  calId: 'F_SUPERDUTY_1112_67LCA',
  folders: FOLDERS,
  /** Профиль шары Preconditions и цепочка папок дерева "3. SELECT PROFILES" до него. */
  sharedProfile: {
    name: 'AAT-REAL pub 3',
    folders: [FOLDERS.target, FOLDERS.content],
  },
  /** Профиль "AVAILABLE FOR SHARING" в "AAT-REAL Nested folder" с тем же рейт-тегом, что у pub 3. */
  availableProfile: 'AAT-REAL pub 4',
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
    /** Списки окна "My shared ECU profiles": POST {folderId, isShared}. */
    sharedByMeProfiles: '/api/ecuProfileSharing/byme/ecuProfiles',
  },
  /** Размер порции при чтении содержимого папки через API. */
  folderPageSize: 100,
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
  /**
   * Пункт 1.1 Expected results; номер пункта входит в название шага проверки.
   * Пункт 1.2 приходит фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    alreadyShared:
      '1.1 В "ALREADY SHARED" подпапки отображаются только до уровня расшаренного профиля.',
  },
};
