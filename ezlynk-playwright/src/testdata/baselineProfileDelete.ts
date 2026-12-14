import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901182-001';

/** Данные кейса AA-901182-001: удаление Baseline ECU-профиля после подтверждения. */
export const BASELINE_PROFILE_DELETE = {
  caseId: CASE_ID,
  title:
    'Удаление Baseline ECU-профиля выполняется только после подтверждения в окне "DELETE THIS ECU PROFILE?"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя профиля кейса с меткой прогона: прогоны и варианты харнеса работают на одном стенде. */
  get profileName(): string {
    return createRunName('AA-901182');
  },
  calId: creation.calId,
  deleteOption: /^\s*Delete baseline\s*$/,
  modalTitle: creation.deleteModalTitle,
  warning:
    /^\s*Deleting this baseline ECU Profile will remove it from all technicians\. This cannot be undone\.\s*$/,
  cancelButton: /^\s*Cancel\s*$/,
  deleteButton: /^\s*Delete\s*$/,
  routes: {
    calId: new RegExp(`${creation.routes.calId}$`),
  },
  api: {
    /** DELETE профиля: /api/admin/ECUProfile/Baseline/<id>?version=... */
    delete: creation.api.delete,
    list: creation.api.list,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Delete baseline".',
    modal:
      '2.1 Отображается окно "DELETE THIS ECU PROFILE?" с именем профиля, текстом "Deleting this baseline ECU Profile will remove it from all technicians. This cannot be undone." и кнопками "Cancel" и "Delete".',
    deleted: '3.1 Профиль удалён: он отсутствует в списке "BASELINE PROFILES" страницы Cal ID.',
  },
};
