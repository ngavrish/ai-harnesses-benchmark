import { readRunTag } from './runData.w5.js';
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

const CASE_ID = 'AA-900854-001';

/** Данные кейса AA-900854-001: шара с положительным значением uses со страницы "SHARED BY ME". */
export const ECU_PROFILE_SHARE_USES = {
  caseId: CASE_ID,
  title: 'Шара с положительным значением uses создаётся и сразу видна на странице шаринга',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900854-techb[-N]-<метка прогона>.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900854-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900854-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900854 tech B', phone: '+12025550854' },
  calId: 'R672350BCA',
  profileName: 'AAT-REAL RAM 4MB',
  uses: 5,
  newShareButtonText: 'New share',
  routes: { customers: '/wp/customers' },
  /** Текст ячейки "Shared Cal IDs" строки техника B после шары одного Cal ID. */
  sharedCalIdsText: /\b1 Cal IDs?\b/,
  /** Таймаут теста с учётом регистрации техника B и письма подтверждения. */
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizard: '1.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    shareCreated:
      '6.1 Шара создана; в "SHARED BY ME" сразу отображается запись с введёнными значениями.',
  },
};
