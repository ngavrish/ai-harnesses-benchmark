import { createRunName } from './runData.js';

const CASE_ID = 'AA-900701-001';

/**
 * Данные кейса AA-900701-001: тир "Tier #4", удалённый через 3dot на экране "Manage tiers"
 * ECU Editor, исчезает из списка тиров.
 */
export const TIER_DELETE = {
  caseId: CASE_ID,
  title: 'Удалённый тир исчезает из списка тиров',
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
          'Tier #1 и Tier #3, затем "+" создаёт Tier #4. Пункт удаления в 3dot тира на стенде называется ' +
          '"Remove" (пункта "Delete" нет) и подтверждается окном "REMOVE TIER".',
      },
    ],
  },
  /** Собственная draft-копия профиля кейса с меткой прогона. */
  profileName: createRunName('AAT-REAL ECMTCM 1 AA-900701'),
  /** Кастомные тиры профиля кейса до создания тестового тира. */
  keptTiers: ['Tier #1', 'Tier #3'],
  /** Тестовый тир, созданный кнопкой "+" перед кейсом. */
  testTierName: 'Tier #4',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '2.1 Открывается меню профиля с опцией "Manage tiers".',
    // Текст 4.1 — expectedResult фикстуры из uiExpectedResults.json.
  },
};
