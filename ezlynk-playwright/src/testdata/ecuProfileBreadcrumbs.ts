const CASE_ID = 'AA-900328-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900328-001: хлебные крошки ECU-профиля на всех вкладках и возврат к предыдущим страницам. */
export const ECU_PROFILE_BREADCRUMBS = {
  caseId: CASE_ID,
  title:
    'Хлебные крошки ECU-профиля сохраняются на всех вкладках и возвращают к предыдущим страницам',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  publicProfileName: 'AAT-REAL ECMTCM public',
  draftProfileName: 'AAT-REAL AA-900675 copy',
  /** Суффиксы ссылок вкладок страницы ECU-профиля в порядке отображения. */
  profileTabs: ['/info', '/files', '/sharing', '/can-commands', '/customers'],
  /** Вкладка, на которой вместо перехода сначала появляется окно Disclaimer. */
  disclaimerTab: '/can-commands',
  crumbs: {
    publicRoot: 'Public ECU Profiles',
    draftRoot: 'Draft ECU Profiles',
  },
  /** Текст вкладки "DRAFT (M)": заглавными его делает CSS, M — число draft-профилей. */
  draftTabText: /^\s*draft \(\d+\)\s*$/i,
  routes: {
    public: '/wp/ecuProfile/list/public',
    draft: '/wp/ecuProfile/list/draft',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  /** Списки папок и перезагрузка приложения на стенде бывают дольше тайм-аута метода. */
  slowTimeoutMs: 60000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicCrumbs:
      '1.1 На каждой вкладке хлебные крошки содержат "Public ECU Profiles", "F_SUPERDUTY_1112_67LCA" и "AAT-REAL ECMTCM public" в этом порядке.',
    calIdRoot:
      '2.1 Открывается корневая public-папка Cal ID F_SUPERDUTY_1112_67LCA; хлебные крошки обновляются и содержат "Public ECU Profiles" и "F_SUPERDUTY_1112_67LCA" в этом порядке, без "AAT-REAL ECMTCM public".',
    draftCrumbs:
      '3.1 На каждой вкладке хлебные крошки содержат "Draft ECU Profiles", "F_SUPERDUTY_1112_67LCA" и "AAT-REAL AA-900675 copy" в этом порядке.',
    draftTabOpened:
      '4.1 Открывается вкладка "DRAFT (M)" страницы "ECU Profiles" со всеми папками Cal ID.',
  },
};
