const CASE_ID = 'AA-900332-001';

/** Профиль кейса: имя, компания владельца, вкладка папки Cal ID и опции меню 3dot по матрице стенда. */
export type InfoMenuProfile = {
  name: string;
  owner: string;
  folder: 'public' | 'draft';
  options: string[];
};

/** Данные кейса AA-900332-001: меню 3dot на вкладке "INFO" повторяет действия профиля в таблице папки Cal ID. */
export const ECU_PROFILE_INFO_MENU = {
  caseId: CASE_ID,
  title: 'Меню 3dot на вкладке "INFO" повторяет действия профиля в таблице папки Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Собственный редактируемый public-профиль техника A, расшаренный технику B; стартовая вкладка "INFO". */
  ownPublicProfile: {
    name: 'AAT-REAL ECMTCM 1',
    owner: 'autotester',
    folder: 'public',
    options: [
      'Open in Editor',
      'Share with technician',
      'Replace profile',
      'Switch configuration',
      'Move',
      'Copy',
      'Rename',
      'Delete',
    ],
  } satisfies InfoMenuProfile,
  /** Минимум получателей шаринга "AAT-REAL ECMTCM 1": от шаринга зависит отсутствие "To drafts" в матрице. */
  ownPublicMinSharedWithCount: 1,
  /** Собственный draft-профиль (ECM+TCM, Unrated) корня той же папки Cal ID вкладки DRAFT. */
  draftProfile: {
    name: 'AAT-REAL AA-900675 copy',
    owner: 'autotester',
    folder: 'draft',
    options: [
      'Open in Editor',
      'Publish',
      'Switch configuration',
      'Move',
      'Copy',
      'Rename',
      'Delete',
    ],
  } satisfies InfoMenuProfile,
  /** Public-профиль техника B "AAT-ECU Tech B", расшаренный технику A. */
  foreignPublicProfile: {
    name: 'AAT-REAL B rated',
    owner: 'AAT-ECU Tech B',
    folder: 'public',
    options: ['Open in Editor', 'Replace profile', 'Move', 'Copy', 'Delete'],
  } satisfies InfoMenuProfile,
  /** Опции, ограничения которых перечислены в пункте 2.1 Expected results. */
  restrictedOptions: [
    'Open in Editor',
    'Publish',
    'To drafts',
    'Share with technician',
    'Replace profile',
    'Switch configuration',
    'Move',
    'Copy',
    'Rename',
    'Delete',
  ],
  /** Последний пункт меню 3dot любого профиля: после его появления дропдаун дорисован. */
  lastMenuItem: 'Delete',
  /** Маршрут списков ECU-профилей; дальше вкладка, Cal ID, id профиля и "info". */
  routes: { profileList: '/wp/ecuProfile/list' },
  /** Карточка профиля: GET /api/ECUProfile/<id>. */
  api: { profile: '/api/ECUProfile/' },
  loadTimeoutMs: 60000,
  /** Вход, две папки Cal ID и три вкладки "INFO" открываются до минуты каждая. */
  testTimeoutMs: 300000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    infoMenu:
      '1.1 Открывается дропдаун с тем же набором доступных опций, что у этого профиля в таблице папки Cal ID.',
  },
};
