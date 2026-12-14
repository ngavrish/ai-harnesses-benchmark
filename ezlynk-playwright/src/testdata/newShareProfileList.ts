import { createRunName } from './runData.js';

const CASE_ID = 'AA-900853-001';

/**
 * Данные кейса AA-900853-001: выбор профилей в визарде "NEW SHARE" показывает все доступные для
 * шаринга профили выбранного Cal ID.
 */
export const NEW_SHARE_PROFILE_LIST = {
  caseId: CASE_ID,
  title:
    'В визарде "NEW SHARE" выбор профилей открывает список всех доступных профилей выбранного Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Профили кейса Cal ID F_SUPERDUTY_1112_67LCA на стенде уже расшарены технику B, а визард ' +
          'показывает только ещё не расшаренные public-профили. Подготовка создаёт собственную ' +
          'public-копию "AA-900853 copy <метка прогона>" профиля "AAT-REAL pub 5" (3dot Copy → DRAFT → ' +
          'Publish), Cleanup её удаляет; существующие шары не изменяются.',
      },
    ],
  },
  /** Cal ID кейса. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Public-профиль техника A — источник копии ("AAT-REAL ECMTCM 1" с повреждёнными картами не копируется). */
  baseProfile: 'AAT-REAL pub 5',
  /** Профили техника A Cal ID кейса из Preconditions. */
  caseProfiles: [
    'AAT-REAL ECMTCM 1',
    'AAT-REAL ECMTCM public',
    'AAT-REAL ECM only',
    'AAT-REAL pub 3',
    'AAT-REAL pub 4',
    'AAT-REAL pub 5',
  ],
  /**
   * Формирует имя public-копии кейса с меткой прогона.
   * @returns Имя копии.
   */
  buildCopyName: (): string => createRunName('AA-900853 copy'),
  /** Активный шаг визарда после "Next" на шаге выбора Cal ID. */
  selectProfilesStep: '3. SELECT PROFILES',
  /** Класс выбранной строки Cal ID. */
  selectedRowSelector: '.wizard-row_selected',
  /** Класс свёрнутой иконки папки дерева профилей. */
  collapsedClass: /(^|\s)_collapsed(\s|$)/,
  api: {
    /** Профили и папки, доступные для шаринга (корень Cal ID или папка). */
    availableProfiles: '/api/ecuProfileSharing/available/ecuProfiles',
    /**
     * Формирует путь шар Cal ID техника B на вкладке "SHARED BY ME".
     * @param companyId — Id компании техника B.
     * @returns Путь запроса.
     */
    buildShares: (companyId: number): string =>
      `/api/ecuProfileSharing/shareGroups/byme/${companyId}/calId`,
    /** Тип шары Cal ID в параметре type запроса шар. */
    shareType: '1',
  },
  /** Шаг прокрутки колесом таблицы папки для подгрузки следующих строк. */
  scrollStepPx: 2_000,
  /** Ожидание подгрузки строки после одного шага прокрутки. */
  scrollWaitMs: 3_000,
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardOpened: '1.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    profilesListed: '5.1 Открывается список всех доступных профилей выбранного Cal ID.',
  },
};
