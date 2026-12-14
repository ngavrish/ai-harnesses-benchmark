const CASE_ID = 'AA-900563-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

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

/**
 * Данные кейса AA-900563-001: в поле "Enter technician email" визарда "NEW SHARE", открытого из 3dot
 * папки, предлагаются Email техников, с которыми у техника A уже есть шары.
 */
export const SHARE_TECHNICIAN_EMAILS = {
  caseId: CASE_ID,
  title: 'В поле "Enter technician email" предлагаются Email техников, с которыми уже есть шары',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  folderName: 'AAT-REAL Target folder',
  shareOption: 'Share with technician',
  wizardTitle: 'NEW SHARE',
  technicianStep: '1. CHOOSE TECHNICIAN',
  /** Вводимый символ — первый символ Email техника B. */
  emailPrefix: 'g',
  cancelConfirmButton: 'Yes',
  readEnv: readRequiredEnv,
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    sharedByMe: '/wp/sharing/byme',
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    technicianEmails: '/api/ecuProfileSharing/shareGroups/byme/technicianEmails',
  },
  loadTimeoutMs: 90000,
  /** Списки ECU Profiles и "SHARED BY ME" стенд отдаёт порциями по 15. */
  listPortionSize: 15,
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12000,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько раз открывать корень Cal ID заново, если строка папки не догрузилась. */
  folderOpenAttempts: 2,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Share with technician".',
    wizard: '2.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    suggestions:
      '3.1 Примерно через 0,5 с после ввода отображается autocomplete-дропдаун с Email техников, с которыми у текущего техника есть расшаренные профили (записанные перед шагом 1 и начинающиеся на "g"), включая {{TECH_B_EMAIL}}.',
  },
};
