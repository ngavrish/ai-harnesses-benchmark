const CASE_ID = 'AA-900486-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900486-001: "Rename" отклоняет пустое имя и имя другого своего профиля. */
export const ECU_PROFILE_RENAME_VALIDATION = {
  caseId: CASE_ID,
  title: '"Rename" отклоняет пустое и занятое другим профилем имя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Переименовываемый профиль: переименование в кейсе ни разу не проходит, поэтому он не меняется. */
  renamedProfileName: 'AAT-REAL pub 5',
  /** Второй свой public-профиль того же Cal ID (засеянный): его имя вводится в поле "Name". */
  secondProfileName: 'AAT-REAL pub 3',
  renameOption: 'Rename',
  modalTitle: /^\s*RENAME PROFILE\s*$/i,
  buttons: { save: 'Save', cancel: 'Cancel' },
  tips: {
    empty: /^\s*Please specify a name\s*$/,
    taken: /^\s*Name already exists\s*$/,
  },
  /** Скрытый тултип имеет класс "hide"; показанный — нет. */
  tipShownClass: /^(?![\s\S]*\bhide\b)/,
  emptyValue: /^$/,
  api: {
    profile: '/api/ECUProfile/',
    nameSuffix: '/Name',
  },
  routes: {
    /**
     * Формирует путь вкладки INFO public-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь страницы стенда.
     */
    buildPublicInfo: (id: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/info`,
  },
  loadTimeoutMs: 60000,
  /** Вход и загрузка вкладки INFO бывают дольше минуты. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 8.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    modal: '2.1 Открывается модальное окно "RENAME PROFILE".',
    cleared: '3.1 Поле "Name" остаётся пустым.',
    emptyRejected:
      '4.1 В поле "Name" появляется круглая иконка (!); модальное окно остаётся открытым, а имя профиля не изменяется.',
    emptyTip: '5.1 Отображается тултип "Please specify a name".',
    secondName: '6.1 Поле "Name" содержит имя второго ECU-профиля.',
    takenRejected:
      '7.1 В поле "Name" появляется круглая иконка (!); модальное окно остаётся открытым, а имя профиля не изменяется.',
  },
};
