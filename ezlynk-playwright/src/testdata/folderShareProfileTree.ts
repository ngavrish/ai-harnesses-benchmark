import { createRunName } from './runData.js';
const CASE_ID = 'AA-900562-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (repeat-each); задаёт фикстура перед подготовкой, входит в имена данных. */
const runLabel = { repeat: 0 };

/**
 * Формирует имя сущности кейса с номером повтора и меткой прогона.
 * @param name Имя из кейса, например "AA-900562 Nested folder".
 * @returns Имя вида "AA-900562 Nested folder r0 <метка прогона>".
 */
function formatCaseName(name: string): string {
  return createRunName(`${name} r${runLabel.repeat}`);
}

/**
 * Читает Email техника B из окружения (плейсхолдер {{TECH_B_EMAIL}}).
 * @returns Email техника B.
 */
function readTechnicianBEmail(): string {
  const value = process.env.TECH_B_EMAIL;
  if (!value) throw new Error('Не задана переменная окружения TECH_B_EMAIL');
  return value;
}

/**
 * Данные кейса AA-900562-001: "Share with technician" в 3dot папки открывает визард "NEW SHARE",
 * шаг "3. SELECT PROFILES" которого показывает дерево папки с профилями для шаринга.
 */
export const FOLDER_SHARE_PROFILE_TREE = {
  caseId: CASE_ID,
  title:
    '"Share with technician" папки показывает на шаге выбора профилей дерево папок с профилями',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  readTechnicianBEmail,
  /** Общий префикс имён папки кейса в корне Cal ID (для Cleanup вместе с isRunName). */
  folderPrefix: 'AA-900562 Folder with content r',
  /** Своя папка "Folder with content" в корне Cal ID (вместо общей "AAT-REAL Folder with content"). */
  get folderName(): string {
    return formatCaseName('AA-900562 Folder with content');
  },
  /** Своя вложенная папка "Nested folder". */
  get nestedFolderName(): string {
    return formatCaseName('AA-900562 Nested folder');
  },
  /** Свой профиль "pub 3" в папке (копия "AAT-REAL pub 5"). */
  get pub3ProfileName(): string {
    return formatCaseName('AA-900562 pub 3');
  },
  /** Свой профиль "pub 4" во вложенной папке (копия "AAT-REAL pub 5"). */
  get pub4ProfileName(): string {
    return formatCaseName('AA-900562 pub 4');
  },
  shareOption: 'Share with technician',
  /** Последний пункт меню 3dot папки: его видимость означает, что меню отрисовано полностью. */
  lastMenuOption: 'Delete',
  wizardTitle: 'NEW SHARE',
  emailPlaceholder: 'Enter technician email',
  nextText: 'Next',
  confirmYesText: 'Yes',
  cancelSharingTitle: 'CANCEL SHARING',
  steps: {
    technician: '1. CHOOSE TECHNICIAN',
    calId: '2. CHOOSE CAL ID',
    profiles: '3. SELECT PROFILES',
  },
  /** Класс папки дерева шага 3, в которой нет профилей для шаринга. */
  noAvailableClass: '_no-available_ecu-profiles',
  api: {
    technicianEmails: '/api/ecuProfileSharing/shareGroups/byme/technicianEmails',
    companyId: '/api/Company/Id',
    availableCalIds: '/api/ecuProfileSharing/available/calIds',
    availableProfiles: '/api/ecuProfileSharing/available/ecuProfiles',
  },
  /** Ответы визарда и списков на стенде бывают дольше минуты. */
  slowRequestTimeoutMs: 150_000,
  testTimeoutMs: 600_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Share with technician".',
    wizard: '2.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    email: '3.1 Поле "Enter technician email" содержит Email техника B, а кнопка "Next" активна.',
    calIdStep: '4.1 Открывается шаг "2. CHOOSE CAL ID".',
    profilesTree:
      '5.1 Открывается шаг "3. SELECT PROFILES" с деревом папок, в котором находятся профили "AAT-REAL pub 3" и "AAT-REAL pub 4", доступные для шаринга.',
  },
};
