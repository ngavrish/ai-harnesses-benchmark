import { readRunTag } from './runData.js';
const CASE_ID = 'AA-901366-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит Email техника "Test Only Tech 1": адрес ящика IMAP с меткой +aa901366[-N]-<метка прогона>.
 * Письма на такие адреса приходят в ящик IMAP (context/README); суффикс -N (с 2) — запасные адреса,
 * если прежний остался в непригодном состоянии.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(attempt: number): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return `${local}+aa901366${suffix}-${readRunTag()}@${domain}`;
}

/** Имя техника из Test Data кейса. */
const TECHNICIAN_NAME = 'Test Only Tech 1';

/** Данные кейса AA-901366-001: сотрудник поддержки скачивает CSV-отчёт истории баланса техника. */
export const SUPPORT_BALANCE_HISTORY_CSV = {
  caseId: CASE_ID,
  title: 'Кнопка "Download CSV" скачивает отчёт истории баланса',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Аккаунта "Test Only Tech 1" на стенде нет (поиск по имени: "No users found"), поэтому техник ' +
          '"Test Only Tech 1" регистрируется на адресе MAIL_IMAP_USER с меткой +aa901366[-N]-<метка прогона> ' +
          'и ищется по этому адресу.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Таймаут теста: регистрация техника, письмо подтверждения, история баланса и скачивание. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц и скачивания на медленном стенде. */
  pageLoadTimeoutMs: 60_000,
  /** Данные страницы "Fill in to complete the registration" техника кейса. */
  technicianForm: { name: TECHNICIAN_NAME, phone: '+12025551366' },
  texts: { downloadCsv: 'Download CSV' },
  /** Префикс строки CSV с именем техника отчёта. */
  technicianLinePrefix: 'Technician,',
  /** Признаки CSV-отчёта истории баланса техника (пункт 1.1). */
  expectedReport: {
    extension: '.csv',
    fileNamePrefix: 'balance_history_',
    firstLine: 'Balance history report',
    technician: TECHNICIAN_NAME,
  },
};
