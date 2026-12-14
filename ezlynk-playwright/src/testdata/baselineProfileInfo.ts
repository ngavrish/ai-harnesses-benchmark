import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';

const CASE_ID = 'AA-901178-001';

/** Данные кейса AA-901178-001: сведения на странице Baseline ECU-профиля. */
export const BASELINE_PROFILE_INFO = {
  caseId: CASE_ID,
  title:
    'Страница Baseline ECU-профиля отображает имя профиля, метку Baseline, Cal ID и описание машин Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: creation.calId,
  calIdKey: /^\s*Cal ID\s*$/,
  /** Заголовок раздела в DOM; заглавными буквами его показывает CSS. */
  infoSectionTitle: /^\s*Baseline profile info\s*$/i,
  baselineLabel: /\bBaseline\b/i,
  routes: {
    profile: new RegExp(`${creation.routes.calId}/\\d+$`),
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    profileName: '1.1 В заголовке отображается имя профиля.',
    calIdInfo:
      '1.2 В разделе "BASELINE PROFILE INFO" отображаются Cal ID и описание машин, определяющее Cal ID.',
    baselineLabel: '1.3 Метка Baseline отображается в заголовке раздела "BASELINE PROFILE INFO".',
  },
};
