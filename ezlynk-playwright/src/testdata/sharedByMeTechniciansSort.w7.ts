import { createRunEmail, createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900836-001';

/** Ключ сортировки столбца списка "SHARED BY ME": так его называют адрес страницы и API. */
export type TechniciansSortKey = 'email' | 'technician' | 'sharedCalIdsCount';

/** Направление сортировки списка. */
export type TechniciansSortDirection = 'asc' | 'desc';

/** Столбец списка "SHARED BY ME": видимый заголовок, ключ сортировки и пункт ожидаемого результата. */
export type TechniciansSortColumn = {
  name: string;
  sortBy: TechniciansSortKey;
  expected: string;
};

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-900836-001: список "SHARED BY ME" сортируется по "Email", "Technician" и "Cal ID". */
export const SHARED_BY_ME_TECHNICIANS_SORT = {
  caseId: CASE_ID,
  title: 'Список "SHARED BY ME" сортируется по "Email", "Technician" и "Cal ID"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник C регистрируется ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900836-tech[-N]-<метка прогона>; "Name displayed" — ' +
          '"AA-900836 tech C <метка прогона>". Столбец "Cal ID" на стенде называется "Shared Cal IDs".',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника C: {{MAIL_LOCAL}}+aa900836-tech[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника C.
   */
  buildRecipientEmail(attempt: number): string {
    return createRunEmail(attempt > 1 ? `aa900836-tech-${attempt}` : 'aa900836-tech');
  },
  /** Данные страницы "Fill in to complete the registration" техника C. */
  recipientForm: { name: createRunName('AA-900836 tech C'), phone: '+12025550836' },
  /** Имя техника B в списке "SHARED BY ME" (Test Data). */
  technicianBName: 'AAT-ECU Tech B',
  /** Шара технику C (Preconditions): Cal ID, профиль и uses. */
  share: { calId: 'R672350BCA', profileName: 'AAT-REAL RAM 4MB', uses: 1 },
  /** Шаг 1 кейса: заголовок "Email". */
  emailColumn: {
    name: 'Email',
    sortBy: 'email',
    expected: '1.1 Записи упорядочены по "Email" в выбранном направлении.',
  } satisfies TechniciansSortColumn,
  /** Шаг 2 кейса: заголовок "Technician". */
  technicianColumn: {
    name: 'Technician',
    sortBy: 'technician',
    expected: '2.1 Записи упорядочены по "Technician" в выбранном направлении.',
  } satisfies TechniciansSortColumn,
  /** Шаг 3 кейса: столбец "Cal ID" (на стенде "Shared Cal IDs"); его пункт 3.1 — финальная проверка. */
  calIdColumn: {
    name: 'Shared Cal IDs',
    sortBy: 'sharedCalIdsCount',
    expected: '3.1 Записи упорядочены по "Cal ID" в выбранном направлении.',
  } satisfies TechniciansSortColumn,
  /** Текст ячейки Cal ID ("2 Cal IDs", "1 Cal ID"). */
  calIdsCountPattern: /^(\d+) Cal IDs?$/u,
  /** Язык сравнения строк: регистр и диакритика не различаются. */
  collatorLocale: 'en',
  menuItem: 'Sharing To Techs',
  newShareButtonText: 'New share',
  routes: { sharedByMe: '/wp/sharing/byme', customers: '/wp/customers' },
  api: { sharedByMeList: '/api/ecuProfileSharing/shareGroups/byme' },
  /** Максимум кликов по заголовку, чтобы привести список к нужной сортировке. */
  restoreClicksLimit: 3,
  loadTimeoutMs: 60_000,
  /** Таймаут теста с учётом регистрации техника C, письма подтверждения и создания шары. */
  testTimeoutMs: 900_000,
};
