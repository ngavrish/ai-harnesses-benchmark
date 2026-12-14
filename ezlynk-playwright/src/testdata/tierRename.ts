import { createRunName } from './runData.js';

const CASE_ID = 'AA-900702-001';

/**
 * Данные кейса AA-900702-001: тир переименовывается на экране "Manage tiers" ECU Editor, а имя,
 * уже занятое другим тиром, выбрать нельзя.
 */
export const TIER_RENAME = {
  caseId: CASE_ID,
  title: 'Тир переименовывается, а имя, уже занятое другим тиром, выбрать нельзя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1" и его тиры — общие данные стенда (на нём уже есть "AA-900702 tier" и ' +
          'Tier #4..#7): кейс идёт на собственной draft-копии профиля с меткой прогона (копия сохраняет ' +
          'тиры); на копии остаются Tier #1 и Tier #3, затем "+" создаёт Tier #4 и Tier #5. Пункт удаления ' +
          'в 3dot тира (Cleanup) на стенде называется "Remove" и подтверждается окном "REMOVE TIER".',
      },
    ],
  },
  /** Собственная draft-копия профиля кейса с меткой прогона. */
  profileName: createRunName('AAT-REAL ECMTCM 1 AA-900702'),
  /** Кастомные тиры профиля кейса до создания тестовых тиров. */
  keptTiers: ['Tier #1', 'Tier #3'],
  /** Тестовые тиры, созданные кнопкой "+" перед кейсом (в порядке создания). */
  testTierNames: ['Tier #4', 'Tier #5'] as const,
  /** Новое имя тира из кейса (живёт только внутри собственной копии профиля). */
  newTierName: 'AA-900702 tier',
  menu: { rename: 'Rename' },
  /** Окно стенда при попытке дать тиру занятое имя (MCP 2026-12-04). */
  renameError: {
    title: 'TIER CAN NOT BE RENAMED',
    message: 'The profile already has a tier with the same name',
    ok: 'OK',
  },
  api: {
    /** Переименование тира: PUT /api/ECUProfileTiers/<tierId>/name. */
    renamePath: (tierId: number): string => `/api/ECUProfileTiers/${tierId}/name`,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    editor: '1.1 Профиль открыт в ECU Editor.',
    menu: '2.1 Открывается меню профиля с опцией "Manage tiers".',
    screen: '3.1 Открывается экран "Manage tiers".',
    firstMenu: '4.1 Открывается меню тира с опцией "Rename".',
    firstEditable: '5.1 Имя тира становится доступно для редактирования.',
    renamed: '7.1 У первого тира отображается имя "AA-900702 tier".',
    secondMenu: '8.1 Открывается меню тира с опцией "Rename".',
    secondEditable: '9.1 Имя тира становится доступно для редактирования.',
    // Текст 11.1 — expectedResult фикстуры из uiExpectedResults.json.
  },
};
