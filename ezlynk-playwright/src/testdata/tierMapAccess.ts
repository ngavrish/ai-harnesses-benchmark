import { createRunName } from './runData.js';

const CASE_ID = 'AA-900704-001';

/**
 * Данные кейса AA-900704-001: доступ тира "Tier #4" к мапе "Vehicle Speed Limits", отмеченный на
 * экране "Manage tiers" ECU Editor, сохраняется сразу и виден после повторного открытия экрана.
 */
export const TIER_MAP_ACCESS = {
  caseId: CASE_ID,
  title: 'Сохранённые изменения доступа к мапам тира видны в настройках тира',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1" и его тиры — общие данные стенда (у него уже есть Tier #4..#7): кейс идёт ' +
          'на собственной draft-копии профиля с меткой прогона (копия сохраняет тиры); на копии остаются ' +
          'Tier #1 и Tier #3, затем "+" создаёт Tier #4. Пункт удаления в 3dot тира (Cleanup) на стенде ' +
          'называется "Remove" и подтверждается окном "REMOVE TIER".',
      },
    ],
  },
  /** Собственная draft-копия профиля кейса с меткой прогона. */
  profileName: createRunName('AAT-REAL ECMTCM 1 AA-900704'),
  /** Кастомные тиры профиля кейса до создания тестового тира. */
  keptTiers: ['Tier #1', 'Tier #3'],
  /** Тестовый тир, созданный кнопкой "+" перед кейсом. */
  testTierName: 'Tier #4',
  /** Мапа, доступ к которой отмечается в тестовом тире. */
  tierMap: 'Vehicle Speed Limits',
  /** Крестик закрытия экрана "Manage tiers" (ng-click="closeManageTiers()"). */
  closeManageTiers: '.manage-tiers-menu-close span',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '2.1 Открывается меню профиля с опцией "Manage tiers".',
    // Текст 6.1 — expectedResult фикстуры из uiExpectedResults.json.
  },
};
