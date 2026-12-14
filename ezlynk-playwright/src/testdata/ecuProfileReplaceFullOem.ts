import { createRunName } from './runData.js';

const CASE_ID = 'AA-900530-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900530-001: замена профиля новым профилем из OEM ECM и OEM TCM без шага конфигурации. */
export const ECU_PROFILE_REPLACE_FULL_OEM = {
  caseId: CASE_ID,
  title:
    'Полностью OEM-замена профиля пропускает "Select configuration" и создаёт Proprietary / OEM-профиль',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  templateProfileName: 'AAT-REAL ECMTCM public',
  /** Имя исходного public-профиля "AA-900530 source" с меткой прогона. */
  sourceName: createRunName('AA-900530 source'),
  /** Имена BIN-файлов кейса, под которыми скачанные OEM-файлы Cal ID загружаются в визард. */
  uploadNames: {
    ecm: 'AA-900530 ECM OEM.bin',
    tcm: 'AA-900530 TCM OEM.bin',
  },
  oemQuestion: /^\s*Is this file OEM\?\s*$/,
  options: {
    replace: 'Replace profile',
  },
  infoTab: /^\s*info\s*$/i,
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    adjust: /^\s*3\. Adjust profile info\s*$/i,
    releaseNotes: /^\s*4\. Add release notes\s*$/i,
    confirm: /^\s*5\. Confirm replacement\s*$/i,
  },
  placeholders: {
    description:
      'Public description of this ECU Profile for mobile app users. Viewable to all profile recipients.',
    privateComments: 'Private comments about this ECU Profile. Viewable by you only.',
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  proprietaryOem: /^\s*Proprietary\s*\/\s*OEM\s*$/,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  /** Сколько минут до открытия визарда допускается в метке времени имени (граница минуты). */
  nameClockSlackMinutes: 1,
  apiTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Replace profile".',
    optionStep: '2.1 Открывается шаг "1. Choose replacement option".',
    uploadStep: '3.1 Открывается шаг "2. Upload binary files".',
    ecmUploaded: '4.1 В ECM-блоке отображается имя загруженного файла и поле "Is this file OEM?".',
    ecmOem: '5.1 ECM-тоггл "Yes" выбран, а "Perform file corrections" выключен.',
    tcmUploaded: '6.1 В TCM-блоке отображается имя загруженного файла и поле "Is this file OEM?".',
    tcmOem: '7.1 TCM-тоггл "Yes" выбран, а "Perform file corrections" выключен.',
    adjustStep:
      '8.1 Открывается шаг "3. Adjust profile info"; шаг "Select configuration" не отображается.',
    profileName:
      '8.2 Поле "Profile name" содержит "AA-900530 source", символ подчёркивания и UTC-дату/время в формате YYYYMMDD_HHMM.',
    placeholders:
      '8.3 Поля описаний показывают плейсхолдеры "Public description of this ECU Profile for mobile app users. Viewable to all profile recipients." и "Private comments about this ECU Profile. Viewable by you only.".',
    notesStep: '9.1 Открывается шаг "4. Add release notes".',
    confirmStep: '10.1 Открывается шаг "5. Confirm replacement".',
    replacedModal: '11.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '12.1 Модальное окно закрывается.',
    profileType: '13.1 Поле "Profile type" содержит "Proprietary / OEM" для ECM и TCM.',
  },
};
