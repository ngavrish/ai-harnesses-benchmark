import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900510-001';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Данные кейса AA-900510-001: список "Choose from existing profiles" пустой и длинный. */
export const ECU_PROFILE_REPLACE_PICKER = {
  caseId: CASE_ID,
  title: 'Выбор существующего профиля замены: пустой список и длинный список',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /**
   * Имя первого профиля: свой public-профиль прогона с рейт-тегом, которого нет у других профилей Cal ID.
   * Подходящими для замены стенд считает public-профили Cal ID с тем же рейт-тегом, поэтому засеянный
   * профиль не годится: любой остаток с его рейт-тегом на стенде даёт "1 profiles available".
   */
  get emptyName(): string {
    return `AA-900510 empty ${runLabel.suffix}`;
  },
  /** Рейт-тег первого профиля: не используется ни одним другим тестом. */
  emptyRateTag: 'Rate K',
  /** Подпись поля рейт-тега на вкладке INFO. */
  rateKey: 'Rate',
  /** Кнопка подтверждения смены рейт-тега. */
  confirmButton: 'Confirm',
  /** Путь сохранения рейт-тега профиля. */
  rateTagPath: /^\/api\/ECUProfile\/\d+\/RateTag$/,
  /** Имя второго (исходного) профиля с меткой прогона и номером повтора. */
  get sourceName(): string {
    return `AA-900510 source ${runLabel.suffix}`;
  },
  /**
   * Имена подходящих Unrated-профилей без release notes. Вместе с шаблоном и 7 Unrated-профилями
   * стенда список превышает 8 видимых строк (330 px по 40 px) и прокручивается.
   */
  get matchNames(): string[] {
    return [`AA-900510 match ${runLabel.suffix}`];
  },
  /** Имя подходящего профиля с release notes; буква Z ставит его в конец списка. */
  get notesProfileName(): string {
    return `Z AA-900510 notes ${runLabel.suffix}`;
  },
  replacementNotes: 'AA-900510 replacement notes',
  existingOptionLabel: /^\s*Choose from existing profiles \(0 profiles available\)\s*$/i,
  emptyPlaceholder: /^\s*There are no matching ECU Profiles for replacement\.\s*$/,
  missingSelectionError: /^\s*Please specify replacement profile\s*$/,
  unratedLabel: /^\s*U\s*$/,
  /** Фрагмент пути POST-запроса замены профиля. */
  replacementPath: '/Replacement/',
  buttons: { next: 'Next', finish: 'Finish' },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Replace profile".',
    optionStep:
      '2.1 Открывается шаг "1. Choose replacement option"; тоггл "Create a new profile" выбран по умолчанию, второй тоггл показывает 0 профилей.',
    existingSelected: '3.1 Тоггл "Choose from existing profiles" выбран.',
    emptySelectStep:
      '4.1 Открывается шаг "2. Select replacement profile" с плейсхолдером "There are no matching ECU Profiles for replacement." и кнопкой "Finish".',
    finished: '5.1 Визард закрывается, а первый профиль не заменяется.',
    sourceInfo: '6.1 Открывается вкладка "INFO" второго профиля.',
    secondMenu: '7.1 Открывается дропдаун с опцией "Replace profile".',
    secondOptionStep: '8.1 Открывается шаг "1. Choose replacement option".',
    secondExistingSelected: '9.1 Тоггл "Choose from existing profiles" выбран.',
    listSelectStep:
      '10.1 Открывается шаг "2. Select replacement profile"; Current profile содержит имя второго профиля, а Replace with содержит подходящие профили.',
    missingSelection:
      '11.1 Отображается ошибка "Please specify replacement profile", следующий шаг не открывается.',
    scrollable: '12.1 В длинном списке доступен вертикальный скролл.',
    picked: '13.1 Выбранный профиль отмечен иконкой галочки.',
    notesStep:
      '14.1 Открывается шаг "3. Add release notes"; поле Release notes предзаполнено значением выбранного профиля замены.',
  },
};
