const CASE_ID = 'AA-900262-001';

/** Данные кейса AA-900262-001: "+ New" открывает выбор машины с автозаполнением "Cal ID". */
export const ECU_PROFILE_NEW_BUTTON = {
  caseId: CASE_ID,
  title: 'Кнопка "+ New" открывает выбор машины с автоматическим заполнением "Cal ID"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID папки кейса на вкладке PUBLIC. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Текст кнопки "+ New" панели фильтров (в DOM " New "). */
  newButtonText: 'New',
  /** Заголовок шага 1 визарда в DOM; заглавные буквы рисует CSS. */
  vehiclesStepTitle: '1. Choose applicable vehicles',
  /** Названия полей шага 1; на стенде "Year", в кейсе "Years". */
  fields: {
    make: /^\s*Make\s*$/,
    year: /^\s*Years?\s*$/,
    model: /^\s*Model\s*$/,
    engine: /^\s*Engine\s*$/,
    transmission: /^\s*Transmission\s*$/,
  },
  /** Значение "Make" по данным кейса. */
  make: 'Ford',
  /** Подсказка пустого поля "Make". */
  makePlaceholder: /^\s*Select make\s*$/,
  /** Класс содержимого дропдауна без выбранного значения. */
  placeholderClass: /(^|\s)placeholder(\s|$)/,
  /** "Applicable Vehicles": диапазон лет, затем модель и двигатель. */
  applicableVehicles: /^(\d{4})-(\d{4}) (.+)$/,
  api: {
    /** Список Cal ID с машинами: визард запрашивает его по "+ New" и строит из него дропдауны. */
    calIds: '/api/calIds',
  },
  loadTimeoutMs: 60000,
  /** Вход ждёт список клиентов до 180 с. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    vehiclesStep:
      '1.1 Открывается визард создания ECU-профиля на шаге "1. Choose applicable vehicles".',
    emptyFields: '1.2 Поля "Make", "Years", "Model", "Engine" и "Transmission" не предзаполнены.',
  },
};
