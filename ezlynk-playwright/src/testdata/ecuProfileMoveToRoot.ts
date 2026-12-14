const CASE_ID = 'AA-900475-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900475-001: public ECU-профиль "AAT-REAL pub 3" перемещается из подпапки
 * "AAT-REAL Folder with content" в корень того же Cal ID через 3dot → "Move".
 */
export const ECU_PROFILE_MOVE_TO_ROOT = {
  caseId: CASE_ID,
  title: 'Public ECU-профиль перемещается из подпапки в корень того же Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  profileName: 'AAT-REAL pub 3',
  subfolderName: 'AAT-REAL Folder with content',
  /** Родительская папка подпапки: в дереве окна из корня она свёрнута. */
  subfolderParentName: 'AAT-REAL Target folder',
  /** Первая хлебная крошка папок вкладки PUBLIC. */
  publicBreadcrumb: /^\s*Public ECU Profiles\s*$/,
  routes: {
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /** Адрес корня Cal ID на вкладке PUBLIC с параметрами сортировки. */
    publicRootUrl: new RegExp(`/wp/ecuProfile/list/public/${CAL_ID}(\\?.*)?$`),
    /**
     * Формирует путь страницы Public-подпапки Cal ID.
     * @param folderId Идентификатор подпапки.
     * @returns Путь страницы стенда.
     */
    buildPublicFolder: (folderId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/folder/${folderId}`,
    /**
     * Формирует путь вкладки INFO public-профиля.
     * @param profileId Идентификатор профиля.
     * @returns Путь страницы стенда.
     */
    buildPublicInfo: (profileId: number): string =>
      `/wp/ecuProfile/list/public/${CAL_ID}/profile/${profileId}/info`,
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    /**
     * Формирует начало пути перемещения профиля в нижнем регистре: POST .../moveToFolder/<id | null>.
     * @param profileId Идентификатор профиля.
     * @returns Начало пути API.
     */
    buildMoveToFolderPath: (profileId: number): string =>
      `/api/ecuprofile/${profileId}/movetofolder/`,
  },
  /** Ответы перемещения и загрузки списков на стенде бывают дольше минуты. */
  apiTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Move".',
    modal:
      '2.1 Открывается модальное окно "MOVE 1 ITEM TO"; исходная подпапка выбрана, а кнопка "Move" неактивна.',
    rootSelected:
      '3.1 Корневая папка Cal ID отмечена иконкой галочки, и кнопка "Move" становится активной.',
    closed: '4.1 Модальное окно закрывается.',
  },
};
