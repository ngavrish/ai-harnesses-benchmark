import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901177-001';

/** Данные кейса AA-901177-001: хлебные крошки страницы Baseline ECU-профиля. */
export const BASELINE_PROFILE_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Хлебные крошки страницы Baseline ECU-профиля отображаются и ведут на предыдущие страницы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя профиля кейса с меткой прогона: прогоны и варианты харнеса работают на одном стенде. */
  get profileName(): string {
    return createRunName('AA-901177');
  },
  calId: creation.calId,
  rootCrumb: 'Baselines',
  baselinesTab: /^\s*BASELINES\s*$/i,
  calIdColumn: /^\s*Cal ID\s*$/,
  routes: {
    calId: new RegExp(`${creation.routes.calId}$`),
    profile: new RegExp(`${creation.routes.calId}/\\d+$`),
    baselines: /\/wp\/administration\/ecuProfile\/baselines(\?[^/]*)?$/,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    chain: '1.1 Отображается цепочка "Baselines › F_SUPERDUTY_1112_67LCA › AA-901177".',
    calIdPage: '2.1 Открывается страница Cal ID F_SUPERDUTY_1112_67LCA.',
    baselinesTab: '3.1 Открывается вкладка "BASELINES" со списком Cal ID.',
  },
};
