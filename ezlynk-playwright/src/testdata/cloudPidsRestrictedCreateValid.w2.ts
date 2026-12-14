import { buildSevenZipArchive, type EditArchiveFile } from './cloudPidsRestrictedEditValid.w2.js';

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
 * Собирает имя тестового архива кейса с меткой варианта харнеса и попытки: повторы теста в одном
 * воркере и параллельные варианты не путают свои конфигурации.
 * @returns Имя файла архива.
 */
function getArchiveName(): string {
  const attempt = Date.now().toString(36);
  return `AA-901278-${process.env.BENCH_VARIANT || 'local'}-${attempt}.7z`;
}

const CASE_ID = 'AA-901278-001';

/** Данные кейса AA-901278-001: создание Restricted-конфигурации с действительным архивом. */
export const CLOUD_PIDS_RESTRICTED_CREATE_VALID = {
  caseId: CASE_ID,
  title:
    'Создание Restricted-конфигурации с действительным архивом предзаполняет версию и имя и запускает обработку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Действительный тестовый архив .7z: 500 XML-файлов (много меньше 300 MB и 1 300 000 файлов),
   * стенд обрабатывает его несколько секунд — начало обработки наблюдаемо. Имя с меткой попытки:
   * страница кейса создаёт архив один раз и держит его весь тест.
   * @returns Архив (только в памяти).
   */
  createArchive(): EditArchiveFile {
    return {
      name: getArchiveName(),
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(500, 'AA-901278'),
    };
  },
  /**
   * Email тестового пользователя "Available to": {{MAIL_LOCAL}}+aa901278@{{MAIL_DOMAIN}}.
   * @returns Email.
   */
  get availableTo(): string {
    return `${readRequiredEnv('MAIL_LOCAL')}+aa901278@${readRequiredEnv('MAIL_DOMAIN')}`;
  },
  privateComments: 'AA-901278 private comments',
  /** Параметры вкладки "RESTRICTED": новые версии (и конфигурации в обработке) сверху. */
  newestFirst: '?sortBy=version&sortDir=desc',
  texts: {
    /** Заголовки окон визарда создания: в DOM строчные, заглавными их делает CSS. */
    addStep1: /1\.\s*ADD RESTRICTED CONFIGURATION/i,
    addStep2: /2\.\s*SPECIFY CONFIGURATION DETAILS/i,
    delete: /^\s*Delete\s*$/,
    proceed: /^\s*Proceed\s*$/,
    searchPlaceholder: 'Search by configuration name or version',
  },
  testTimeoutMs: 600_000,
  /** Общее время открытия вкладки с повторами при сетевом сбое, мс. */
  tabOpenTimeoutMs: 150_000,
  expectedVersion:
    '2.1 Поле "VERSION" предзаполнено номером, на 1 большим последней версии Restricted-конфигураций (0, если Restricted-конфигураций ещё нет).',
  expectedName: '2.2 Пустое поле "CONFIGURATION NAME" предзаполняется именем загруженного файла.',
  expectedProcessing: '5.1 Новая конфигурация поступает в обработку.',
  expected:
    '5.2 "Available to" и "Private comments" равны значениям, указанным в визарде создания.',
};
