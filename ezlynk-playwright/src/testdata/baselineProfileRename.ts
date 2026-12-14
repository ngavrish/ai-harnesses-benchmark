import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901180-001';

/** Данные кейса AA-901180-001: переименование Baseline ECU-профиля. */
export const BASELINE_PROFILE_RENAME = {
  caseId: CASE_ID,
  title: 'Переименованный Baseline ECU-профиль сразу отображается с новым именем',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Исходное имя профиля кейса с меткой прогона: прогоны и варианты харнеса работают на одном стенде. */
  get profileName(): string {
    return createRunName('AA-901180');
  },
  /** Новое имя профиля кейса с меткой прогона. */
  get renamedName(): string {
    return createRunName('AA-901180 renamed');
  },
  calId: creation.calId,
  editNameOption: /^\s*Edit name\s*$/,
  editNameModalTitle: /^\s*Edit baseline profile name\s*$/i,
  routes: {
    calId: new RegExp(`${creation.routes.calId}$`),
  },
  api: {
    /** PUT имени профиля: /api/admin/ECUProfile/Baseline/<id>/... */
    profile: '/api/admin/ECUProfile/Baseline/',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Edit name".',
    renamed:
      '4.1 Новое имя "AA-901180 renamed" отображается в заголовке страницы и в списке "BASELINE PROFILES" страницы Cal ID.',
  },
};
