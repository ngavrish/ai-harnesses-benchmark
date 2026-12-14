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

const CASE_ID = 'AA-900095-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Один прогон кейса: расшариваемые профили и тема письма. */
export type ShareMailRun = {
  /** Название прогона в отчёте. */
  label: string;
  /** Имена расшариваемых профилей. */
  profiles: string[];
  /** Ожидаемая тема письма (пункт 1.1). */
  subject: string;
};

/** Данные кейса AA-900095-001: письмо технику B о расшаренных ему профилях. */
export const SHARE_MAIL_PROFILES = {
  caseId: CASE_ID,
  title: 'Шаринг профилей технику B отправляет ему письмо со списком расшаренных профилей',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900095-2[-N]-<метка прогона>.',
      },
      {
        type: 'prep-substitution',
        description:
          'Строки "Support email" на странице Technician App Information нет: support email ' +
          'техника A — подтверждённое значение supportEmail из данных этой страницы ' +
          '(строка "Send replies to" может показывать ещё не подтверждённый адрес).',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900095-2[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900095-2${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900095 tech B', phone: '+12025550295' },
  calId: CAL_ID,
  /** Стартовый профиль кейса (вкладка "INFO"), он же расшаривается в обоих прогонах. */
  startProfile: { id: 38294, name: 'AAT-REAL ECM only' },
  /** Второй профиль второго прогона; id ищется по имени в корне Cal ID. */
  secondProfileName: 'AAT-REAL ECMTCM public',
  /** Прогоны кейса: первый — один профиль, второй — два профиля. */
  runs: {
    first: {
      label: 'Прогон 1',
      profiles: ['AAT-REAL ECM only'],
      subject: 'ECU Profile was shared with you',
    },
    second: {
      label: 'Прогон 2',
      profiles: ['AAT-REAL ECM only', 'AAT-REAL ECMTCM public'],
      subject: 'ECU Profiles were shared with you',
    },
  } satisfies Record<'first' | 'second', ShareMailRun>,
  /** Телефон техника A на время кейса: код страны и номер поля "Contact phone". */
  contactPhone: { full: '+12025550195', countryCode: '+1', national: '2025550195' },
  appInformation: {
    route: '/wp/settings/technician-app-information',
    api: '/api/company/technicianAppInformation',
    /** Путь переключателя "Display phone in emails" (стенд сохраняет его сразу при нажатии). */
    displayPhoneApi: 'displayPhoneInEmails',
    overviewTitle: /^\s*Overview\s*$/i,
    editInformationOption: 'Edit information',
    labels: {
      name: 'Name displayed',
      phone: 'Contact phone',
      displayPhone: 'Display phone in emails',
    },
  },
  /** Начало фразы контактов техника A в письме. */
  contactsLead: 'If you have questions, please contact',
  /** Подпись строки списка профилей в письме. */
  profileNameLabel: 'ECU Profile name:',
  mail: {
    waitMs: 300_000,
    pollIntervalMs: 10_000,
    lookbackMs: 86_400_000,
    imapRetryMs: 120_000,
  },
  /** Таймаут теста: регистрация техника B, два прогона с ожиданием письма и Cleanup. */
  testTimeoutMs: 1_500_000,
  pageLoadTimeoutMs: 60_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    subject:
      '1.1 При одном профиле тема письма "ECU Profile was shared with you"; при нескольких — "ECU Profiles were shared with you".',
    replyTo:
      '2.1 В "Reply-To" письма указан support email техника A (значение строки "Support email", записанное перед шагом 1).',
    profileNames:
      '2.2 В письме перечислены имена расшаренных профилей ("AAT-REAL ECM only"; во втором прогоне — "AAT-REAL ECM only" и "AAT-REAL ECMTCM public").',
    contacts:
      '2.3 В контактах техника A указан support email; указан телефон техника A (+12025550195), так как включён переключатель "Display phone in emails".',
    profileLinks:
      '3.1 Каждое имя профиля открывает страницу профиля с этим именем ("AAT-REAL ECM only" или "AAT-REAL ECMTCM public").',
  },
};
