import { createRunEmail, createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900376-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/**
 * Строит Email собственного техника кейса: +aa900376-r<повтор>[-N]-<метка прогона>.
 * @param attempt Номер адреса, начиная с 1 (следующий — если адрес уже занят).
 * @returns Адрес на домене ящика IMAP.
 */
function buildEmail(attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900376-r${runLabel.repeat}${suffix}`);
}

/**
 * Данные кейса AA-900376-001: "Accept" с включённым "Don't show this again" закрывает "Disclaimer",
 * открывает "CAN COMMANDS (1)" и сохраняет CanCommandDisclaimerAccepted = 1.
 */
export const ECU_PROFILE_CAN_DISCLAIMER_REMEMBER = {
  caseId: CASE_ID,
  title: 'Принятие disclaimer с запоминанием сохраняет флаг компании',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Флаг CanCommandDisclaimerAccepted общий для компании техника A и через веб обратно в 0 не ' +
          'сбрасывается (есть только PUT принятия). Кейс идёт на собственном технике с меткой прогона ' +
          '(своя компания с флагом 0) и его профиле "AA-900376 CAN", созданном визардом с ECM-файлом ' +
          'профиля техника A.',
      },
    ],
  },
  calId: CAL_ID,
  runLabel,
  buildEmail,
  maxEmailAttempts: 5,
  /** "Name displayed" собственного техника кейса. */
  get technicianName(): string {
    return createRunName(`AA-900376 tech r${runLabel.repeat}`);
  },
  /** Имя профиля "AA-900376 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900376 CAN r${runLabel.repeat}`);
  },
  /** CAN-команда кейса "AA-900376 cmd" с пустым описанием (имя с меткой прогона). */
  get command(): { name: string; description: string } {
    return { name: createRunName('AA-900376 cmd'), description: '' };
  },
  ecmFileName: 'F1112C67E.bin',
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  newButton: 'New',
  createProfileOption: 'Create ECU Profile',
  gotItHint: 'Got it!',
  stepTitles: {
    review: '1. Review applicable vehicles',
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    configuration: '4. Select configuration',
    details: '5. Add details',
    createAs: '6. Create as',
  },
  canTabText: /^\s*can commands \(1\)\s*$/i,
  disclaimerTitle: /^\s*Disclaimer\s*$/,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    technicianCreate: '/wp/technician/create',
    onboarding: '/wp/onboarding',
    customers: '/wp/customers',
  },
  api: {
    createProfile: '/api/ECUProfile',
    validateEcm: '/api/File/ValidateEcmFile',
    confirmTechnician: '/api/web-application/operation/confirm-technician',
    acceptDisclaimer: '/api/Company/me/canCommandDisclaimer',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** CanCommandDisclaimerAccepted в ответе сессии: false = 0, true = 1. */
  flagNotAccepted: false,
  flagAccepted: true,
  /** Регистрация с письмом, скачивание и загрузка ECM-файла бывают дольше минуты. */
  slowResponseTimeoutMs: 150_000,
  /** Полный список корня Cal ID общего стенда под нагрузкой параллельных прогонов отвечает до пяти минут. */
  fullListTimeoutMs: 300_000,
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    checked: '1.1 Чекбокс "Don\'t show this again" отображается включённым.',
    tabOpened:
      '2.1 Модальное окно "Disclaimer" закрывается, и открывается вкладка "CAN COMMANDS (1)".',
    flagSet: '2.2 В [dbo].[Company] значение CanCommandDisclaimerAccepted становится равным 1.',
  },
};
