import { createRunName } from './runData.js';

const CASE_ID = 'AA-900491-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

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

/** Данные кейса AA-900491-001: public OEM-профиль шарится технику B визардом "NEW SHARE" без выбора тира. */
export const ECU_PROFILE_OEM_SHARE = {
  caseId: CASE_ID,
  title: 'OEM ECU-профиль шарится технику B визардом "NEW SHARE" без выбора тира',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'При одном OEM-файле визард создания профиля пропускает шаги конфигурации и "6. Create as": ' +
          '"Create" нажимается на шаге "4. Add details", профиль сразу public. У техника B на странице ' +
          'Cal ID нет вкладок PUBLIC/DRAFT — открывается тот же маршрут public-папки.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  calId: CAL_ID,
  /** Имя public OEM-профиля кейса "AA-900491 OEM" с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900491 OEM');
  },
  /** Имя техника B в записи вкладки "TECH-TO-TECH SHARING". */
  recipientName: 'AAT-ECU Tech B',
  /** Компания техника A в столбце "Owner" у получателя. */
  senderCompanyName: 'autotester',
  creationSteps: {
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    details: '4. Add details',
  },
  oemYes: /^\s*Yes\s*$/,
  menu: {
    share: 'Share with technician',
    delete: 'Delete',
  },
  wizardTitle: /^\s*NEW SHARE\s*$/i,
  stepTitles: {
    technician: /^\s*1\. CHOOSE TECHNICIAN\s*$/i,
    calId: /^\s*2\. CHOOSE CAL ID\s*$/i,
    profiles: /^\s*3\. SELECT PROFILES\s*$/i,
    uses: /^\s*4\. ADD USES\s*$/i,
  },
  /** Уведомление о созданной шаре; Email получателя в отчёт не выводится, поэтому в шаблоне — любое слово. */
  shareCreatedText: /^\s*Share with \S+ was created successfully\s*$/,
  shareMailSubject: 'ECU Profiles were shared with you',
  /** Любая тема письма о шаре профилей: по ней и имени профиля ищется письмо прогона. */
  shareMailPattern: /shared with you$/i,
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  stopSharingModal: {
    title: /^\s*STOP SHARING ECU PROFILE\s*$/i,
    confirm: /^\s*Stop sharing\s*$/,
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    infoPage: new RegExp(`/wp/ecuProfile/list/public/${CAL_ID}/profile/(\\d+)/info`),
    /**
     * Формирует путь вкладки "TECH-TO-TECH SHARING" public-профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildSharing: (id: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/sharing`,
  },
  api: {
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь отмены шары профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildShares: (id: number): string => `/api/ECUProfile/list/${id}/shares`,
  },
  mail: {
    waitMs: 300_000,
    pollIntervalMs: 10_000,
    lookbackMs: 86_400_000,
  },
  /** Прокрутка колесом над последней строкой таблицы получателя для догрузки следующих 15 строк. */
  scrollStepPx: 3000,
  scrollWaitMs: 15_000,
  loadTimeoutMs: 120_000,
  /** Скачивание, проверка файла, создание и удаление профиля бывают дольше минуты. */
  fileTransferTimeoutMs: 150_000,
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Share with technician".',
    wizard: '2.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    email: '3.1 Поле содержит Email получателя {{TECH_B_EMAIL}}, а кнопка "Next" активна.',
    calIdStep: '4.1 Открывается шаг "2. CHOOSE CAL ID".',
    profilesStep:
      '5.1 Открывается шаг "3. SELECT PROFILES"; OEM-профиль "AA-900491 OEM" выбран, но контрол тира рядом с ним отсутствует.',
    usesStep: '6.1 Открывается шаг "4. ADD USES".',
    shared:
      '7.1 Визард закрывается, отображается уведомление о создании шары, а получателю приходит письмо "ECU Profiles were shared with you".',
    recipientRoot:
      '8.1 OEM ECU-профиль "AA-900491 OEM" отображается в корневой Public-папке получателя с компанией отправителя "autotester" в столбце "Owner".',
  },
};
