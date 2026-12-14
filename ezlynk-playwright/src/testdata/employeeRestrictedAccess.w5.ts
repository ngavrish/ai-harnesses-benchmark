import { createRunEmail } from './runData.w5.js';
const CASE_ID = 'AA-900831-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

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
 * Строит адрес эмплои прогона {{MAIL_LOCAL}}+aa900831-emp-<время>-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP; время в метке нужно, потому что метка прогона
 * одна на воркер, а повторы (--repeat-each) приглашают эмплои заново.
 * @returns Адрес эмплои прогона.
 */
function buildEmployeeEmail(): string {
  return createRunEmail(`aa900831-emp-${Date.now().toString(36)}`);
}

/** Данные кейса AA-900831-001: эмплои техника A не имеет доступа к ограниченным функциям компании. */
export const EMPLOYEE_RESTRICTED_ACCESS = {
  caseId: CASE_ID,
  title: 'Эмплои не имеет доступа к ограниченным функциям компании',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои прогона приглашается на адрес ' +
          'MAIL_IMAP_USER с меткой +aa900831-emp-<время>-<метка прогона> и удаляется в Cleanup. Профили ' +
          '"AAT-REAL AA-900675 copy" и "AAT-REAL AA-900676 copy" на стенде лежат в DRAFT, "AAT-REAL ECMTCM 1" — в PUBLIC.',
      },
      {
        type: 'data-gap',
        description:
          'У техника A нет кастомеров (создаются только из мобильного приложения), поэтому переключатели ' +
          'автошары машин в 2.6 наблюдать нельзя; проверяются переключатели папок, профилей и автолинков.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  calId: CAL_ID,
  /** Имя и фамилия эмплои прогона в окне "INVITE EMPLOYEE" техника A. */
  invitee: { firstName: 'AA-900831', lastName: 'emp' },
  /** Таймаут теста: приглашение с письмом по IMAP, приём приглашения, demo-профиль, 13 проверок, уборка. */
  testTimeoutMs: 900_000,
  pageLoadTimeoutMs: 90_000,
  /** Первая порция списка корня Cal ID под нагрузкой стенда приходит до нескольких минут. */
  listTimeoutMs: 240_000,
  /** Ожидание открытия ECU Editor после "Open" визарда demo (POST /api/ECUProfile/Demo — до десятков секунд). */
  demoTimeoutMs: 120_000,
  routes: {
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
    ecuEditor: '/wp/ecueditor/',
    calIdList: '/wp/ecuProfile/list/public',
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    publicProfile: `/wp/ecuProfile/list/public/${CAL_ID}/profile/`,
    draftProfile: `/wp/ecuProfile/list/draft/${CAL_ID}/profile/`,
    draftCalId: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    accessRestriction: '/account/accessRestriction',
    companyInformation: '/wp/settings/company-information',
    /** Очередь Auto Lynk за широкий период: автолинки прошлых дат попадают в таблицу. */
    autoLynkQueue:
      '/wp/autosharing/queue?sortBy=value&sortDir=asc&startDate=2015-01-01T00:00:00Z&endDate=2030-12-31T22:59:59Z',
  },
  /** Корень Cal ID с сортировкой по имени по убыванию: "AAT-REAL …" стоят сразу за папками. */
  folderQuery: '?sortBy=name&sortDir=desc',
  /** Запрос порции списка ECU Profiles, который отправляет приложение при открытии папки и прокрутке. */
  listPortionPath: /\/api\/ecuprofile\/list\//i,
  /** Префикс test-id строки профиля: "ecu_profile_id_<id>". */
  profileRowIdPrefix: 'ecu_profile_id_',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 30_000,
  /** Сколько раз открывать папку заново, если строки нет (оборванная порция). */
  folderOpenAttempts: 3,
  profiles: {
    /** Draft-профиль кейса (на стенде — в PUBLIC). */
    editable: 'AAT-REAL ECMTCM 1',
    /** Профили с custom- и extended-конфигурацией (на стенде — в DRAFT). */
    custom: 'AAT-REAL AA-900675 copy',
    extended: 'AAT-REAL AA-900676 copy',
  },
  /** Компания техника B в списке шар профиля. */
  techBCompany: 'AAT-ECU Tech B',
  texts: {
    settings: 'Settings',
    companyInformation: 'Company Information',
    autoLynk: 'Auto Lynk',
    ecuProfiles: 'ECU Profiles',
    /** Подпись фильтров очереди; заглавные буквы рисует CSS. */
    quickFilters: /^\s*quick filters\s*$/i,
    addLynk: /^\s*add lynk\s*$/i,
    companyFields: ['Name displayed', 'Contact phone', 'Send replies to'],
    createOptions: ['Create ECU Profile', 'Create folder'],
    viewDemo: 'View demo',
    openInEditor: 'Open in Editor',
    replace: /^\s*Replace/,
    download: /^\s*Download/,
    sharingTab: /tech-to-tech sharing/i,
    addUses: 'Add uses',
    restrictedTitle: 'Option is restricted',
    ok: 'OK',
    draftTab: /^\s*draft\b/i,
    accessDenied: /^\s*access denied\s*$/i,
    /** Пункты бокового меню, недоступные эмплои ("Tech-to-Tech ECU Profile Sharing" на стенде — "Sharing To Techs"). */
    configurationsMenu: 'Configurations',
    techSharingMenu: 'Sharing To Techs',
    manageEmployees: 'Manage Employees',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (2.13 — в uiExpectedResults.json). */
  expected: {
    companyInformation:
      '2.1 Недоступно редактирование информации о компании ("Company Information": поля "Name displayed", "Contact phone", "Send replies to" только для чтения).',
    tokens: '2.2 Недоступен расход токенов.',
    profileCreation: '2.3 Недоступно создание ECU Profiles.',
    profileEditing: '2.4 Недоступно редактирование ECU Profiles.',
    replaceDownload:
      '2.5 Недоступны "Replace" и "Download" для профилей с custom/extended-конфигурацией (для устаревших конфигураций).',
    autoShare:
      '2.6 Кнопки включения автошары для машин, профилей, папок и автолинков отображаются, но отключены.',
    addUses: '2.7 Недоступен "Add uses" для расшаренных профилей.',
    configurations: '2.8 Недоступен экран "Configurations" (пункт бокового меню).',
    techSharing: '2.9 Недоступен экран "Tech-to-Tech ECU Profile Sharing".',
    manageEmployees: '2.10 Недоступна опция "Manage Employees" в "Settings".',
    drafts: '2.11 Недоступна работа с Draft-профилями и папками.',
    demoCreation:
      '2.12 Недоступно создание Demo-профилей: элементы создания не отображаются в списке Cal ID и внутри Cal ID.',
    demoLink:
      '2.13 При переходе по прямой ссылке на Demo-профиль отображается плейсхолдер с ошибкой доступа.',
  },
};
