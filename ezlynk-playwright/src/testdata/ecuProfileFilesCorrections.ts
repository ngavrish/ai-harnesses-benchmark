import { createRunName } from './runData.js';

const CASE_ID = 'AA-900346-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900346-001: "Perform file corrections" на вкладке файлов сохраняет выбранное состояние. */
export const ECU_PROFILE_FILES_CORRECTIONS = {
  caseId: CASE_ID,
  title: 'Чекбокс "Perform file corrections" сохраняет выбранное состояние',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный draft-профиль техника A, создаваемый в Preconditions, с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900346 profile');
  },
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  /** Вкладка профиля; заглавные буквы рисует CSS. */
  filesTab: /^\s*binaries & configurations\s*$/i,
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  correctionsLabel: /^\s*Perform file corrections\s*$/,
  routes: { draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}` },
  api: { createProfile: '/api/ECUProfile' },
  testTimeoutMs: 600000,
  fileTransferTimeoutMs: 120000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    switchOn: '1.1 Чекбокс отображается установленным.',
    switchOff: '2.1 Чекбокс отображается снятым.',
  },
};
