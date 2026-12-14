import { createRunEmail, createRunName } from './runData.js';
const CASE_ID = 'AA-900377-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/**
 * Строит Email собственного техника кейса: +aa900377-r<повтор>[-N]-<метка прогона>.
 * @param attempt Номер адреса, начиная с 1 (следующий — если адрес уже занят).
 * @returns Адрес на домене ящика IMAP.
 */
function buildEmail(attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900377-r${runLabel.repeat}${suffix}`);
}

/**
 * Данные кейса AA-900377-001: при сохранённом принятии disclaimer (CanCommandDisclaimerAccepted = 1)
 * вкладка "CAN COMMANDS (1)" открывается без модального окна "Disclaimer".
 */
export const ECU_PROFILE_CAN_DISCLAIMER_SAVED = {
  caseId: CASE_ID,
  title: 'Сохранённый disclaimer больше не блокирует вкладку CAN-команд',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Флаг CanCommandDisclaimerAccepted общий для компании техника A и через веб обратно в 0 не ' +
          'сбрасывается (есть только PUT принятия), а у техника A он равен 0 и нужен кейсам 900373–900375. ' +
          'Поэтому кейс идёт на собственном технике с меткой прогона: флаг = 1 ставится в его компании ' +
          '("Don\'t show this again" + "Accept"), профиль "AA-900377 CAN" создаётся визардом с ECM-файлом ' +
          'профиля "AAT-REAL ECMTCM public" техника A.',
      },
    ],
  },
  calId: CAL_ID,
  runLabel,
  buildEmail,
  maxEmailAttempts: 5,
  /** "Name displayed" собственного техника кейса. */
  get technicianName(): string {
    return createRunName(`AA-900377 tech r${runLabel.repeat}`);
  },
  /** Имя профиля "AA-900377 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900377 CAN r${runLabel.repeat}`);
  },
  /** CAN-команда кейса "AA-900377 cmd" с пустым описанием (имя с меткой прогона). */
  get command(): { name: string; description: string } {
    return { name: createRunName('AA-900377 cmd'), description: '' };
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
  /** CanCommandDisclaimerAccepted в ответе сессии: true = 1. */
  flagAccepted: true,
  /** Регистрация с письмом, скачивание и загрузка ECM-файла бывают дольше минуты. */
  slowResponseTimeoutMs: 150_000,
  /** Пауза между повторными входами, пока стенд применяет подтверждение логина. */
  loginRetryIntervalMs: 5_000,
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    tabOpened: '1.1 Вкладка "CAN COMMANDS (1)" открывается.',
    noDisclaimer: '1.2 Модальное окно "Disclaimer" не отображается.',
  },
};
