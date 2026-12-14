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

const CASE_ID = 'AA-900855-001';

/** Cal ID и профиль одной шары кейса. */
export interface ShareItem {
  calId: string;
  profileName: string;
}

/** Данные кейса AA-900855-001: счётчик "Shared Cal IDs" записи техника B после двух шар. */
export const SHARED_CAL_IDS_COUNT = {
  caseId: CASE_ID,
  title:
    'После создания шары секция "Shared Cal IDs" техника B увеличивается на число расшаренных Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900855-techb[-N]-<метка прогона>.',
      },
    ],
  },
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900855-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900855-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900855 tech B', phone: '+12025550855' },
  /** Шаги 1 и 2: шары технику B. */
  shares: [
    { calId: 'F_SUPERDUTY_1112_67LCA', profileName: 'AAT-REAL ECMTCM 1' },
    { calId: 'R672350BCA', profileName: 'AAT-REAL RAM 4MB' },
  ] satisfies ShareItem[],
  uses: 5,
  /** Прокрутка колесом дерева шага "3. SELECT PROFILES", пикселей за шаг. */
  treeWheelStepPx: 600,
  /** Ожидание порции строк дерева после одного шага прокрутки. */
  treeScrollWaitMs: 5_000,
  /** Общий таймаут догрузки дерева до строки профиля. */
  treeLoadTimeoutMs: 120_000,
  /** Ячейка "Shared Cal IDs" строки техника B. */
  sharedCalIdsCell: /\bCal IDs?\b/,
  /** Ожидаемое значение "Shared Cal IDs" после двух шар. */
  sharedCalIdsText: /^\s*2 Cal IDs\s*$/,
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
  expected: {
    sharedCalIds:
      '3.1 В записи техника B секция "Shared Cal IDs" показывает 2 — по числу расшаренных с ним Cal ID.',
  },
};
