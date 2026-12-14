import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900511-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Данные кейса AA-900511-001: замена нерасшаренного профиля существующим с переносом Auto Share. */
export const ECU_PROFILE_REPLACE = {
  caseId: CASE_ID,
  title: 'Нерасшаренный профиль заменяется существующим профилем с переносом Auto Share',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  templateProfileName: 'AAT-REAL ECMTCM public',
  /** Имя исходного профиля с меткой прогона и номером повтора. */
  get sourceName(): string {
    return `AA-900511 source ${runLabel.suffix}`;
  },
  /** Имя профиля замены с меткой прогона и номером повтора. */
  get replacementName(): string {
    return `AA-900511 replacement ${runLabel.suffix}`;
  },
  sourceNotes: 'AA-900511 source notes',
  newNotes: 'AA-900511 release notes',
  options: {
    copy: 'Copy',
    publish: 'Publish',
    replace: 'Replace profile',
    delete: 'Delete',
  },
  autoShare: { on: /^\s*on\s*$/i, off: /^\s*off\s*$/i },
  infoTab: /^\s*info\s*$/i,
  stepTitles: {
    publishFolder: /^\s*1\. Select folder to publish\s*$/i,
    publishConfirm: /^\s*2\. Confirm publishing\s*$/i,
    option: /^\s*1\. Choose replacement option\s*$/i,
    selectProfile: /^\s*2\. Select replacement profile\s*$/i,
    releaseNotes: /^\s*3\. Add release notes\s*$/i,
    confirm: /^\s*4\. Confirm replacement\s*$/i,
  },
  confirmSections: {
    replacing: /^\s*Please confirm replacing\s*$/,
    with: /^\s*with\s*$/,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  deleteModalTitle: /^\s*DELETE 1 item\s*$/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  apiTimeoutMs: 60000,
  /** Задержка app-button (300 мс) с запасом: более ранний клик теряется. */
  buttonClickDelayMs: 400,
  testTimeoutMs: 360000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Replace profile".',
    optionStep: '2.1 Открывается шаг "1. Choose replacement option".',
    existingToggle: '3.1 Тоггл "Choose from existing profiles" выбран.',
    selectStep: '4.1 Открывается шаг "2. Select replacement profile".',
    tick: '5.1 Выбранный профиль отмечен иконкой галочки.',
    notesStep:
      '6.1 Открывается шаг "3. Add release notes" без шага назначения тиров; поле предзаполнено Release notes исходного профиля.',
    notesValue: '7.1 Поле Release notes содержит введённое значение.',
    confirmStep:
      '8.1 Открывается шаг "4. Confirm replacement"; "Please confirm replacing" содержит имя исходного профиля, "with" содержит имя профиля замены, оба чекбокса выключены.',
    replacedModal: '9.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '10.1 Модальное окно закрывается.',
    autoShare:
      '11.1 У исходного профиля "Auto Share with vehicles" имеет статус "OFF", а у профиля замены статус "ON".',
    replacementNotes:
      '11.2 Поле "RELEASE NOTES" профиля замены содержит значение, введённое на шаге "Add release notes".',
  },
};
