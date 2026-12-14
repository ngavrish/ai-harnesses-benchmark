const CASE_ID = 'AA-900271-001';

/** Данные кейса AA-900271-001: плейсхолдер пустой папки Cal ID на вкладках "PUBLIC (N)" и "DRAFT (M)". */
export const ECU_PROFILE_EMPTY_CAL_ID = {
  caseId: CASE_ID,
  title: 'Пустая папка Cal ID показывает плейсхолдер своей вкладки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Текст плейсхолдера каждой вкладки — дословно из Expected results кейса. */
  placeholderText: {
    public:
      'Public ECU Profiles allow you to assign them to vehicles and share with other technicians. They could be the profiles shared with you by other technicians or your own profiles, created using the "Upload ECU Profile" and published.',
    draft:
      'You can create draft profiles, which are ECU Profiles, editable in ECU Editor tool, provided by EZ LYNK. Once finished editing draft profile, you can publish it in order to install on vehicles or share it with other technicians. You need to have your own binaries to create such profiles.',
  },
  /** Заголовок блока инструкции по созданию ECU-профилей ("To create a public profile …:"). */
  instructionTitle: /^\s*To create .*profiles?.*:\s*$/i,
  /** Значение 0 в столбце "ECU Profiles". */
  zeroProfiles: /^0 profiles?$/,
  routes: {
    folder: '/wp/ecuProfile/list',
  },
  /** Содержимое папки Cal ID: вложенные папки и профили. */
  folderListQuery: 'sortBy=name&sortDir=asc&skip=0&take=15&owner=3&source=3',
  loadTimeoutMs: 60000,
  /** Подготовка может прокручивать список Cal ID вкладок целиком. */
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicPlaceholder:
      '1.1 Отображается плейсхолдер "Public ECU Profiles allow you to assign them to vehicles and share with other technicians. They could be the profiles shared with you by other technicians or your own profiles, created using the \\"Upload ECU Profile\\" and published." и инструкция по созданию ECU-профилей.',
    draftPlaceholder:
      '2.1 Отображается плейсхолдер "You can create draft profiles, which are ECU Profiles, editable in ECU Editor tool, provided by EZ LYNK. Once finished editing draft profile, you can publish it in order to install on vehicles or share it with other technicians. You need to have your own binaries to create such profiles." и инструкция по созданию ECU-профилей.',
  },
};
