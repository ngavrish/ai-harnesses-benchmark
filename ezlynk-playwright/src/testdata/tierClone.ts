import { createRunName } from './runData.js';

const CASE_ID = 'AA-900703-001';

/**
 * Данные кейса AA-900703-001: тир, клонированный на экране "Manage tiers" ECU Editor, получает все
 * настройки доступа к мапам исходного тира и имя "Tier #N", как при создании нового тира.
 */
export const TIER_CLONE = {
  caseId: CASE_ID,
  title:
    'Клонированный тир содержит все настройки доступа к мапам, а имя выбирается как при создании нового тира',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1" и его тиры — общие данные стенда (на нём уже есть Tier #4..#7, а "Tier #3" ' +
          'пуст): кейс идёт на собственной draft-копии профиля с меткой прогона (копия сохраняет тиры); ' +
          'на копии остаются Tier #1 и Tier #3, в Tier #3 отмечаются "Vehicle Speed Limits" и ' +
          '"Traction Control". Пункт удаления в 3dot тира (Cleanup) на стенде называется "Remove" и ' +
          'подтверждается окном "REMOVE TIER".',
      },
    ],
  },
  /** Собственная draft-копия профиля кейса с меткой прогона. */
  profileName: createRunName('AAT-REAL ECMTCM 1 AA-900703'),
  /** Кастомные тиры профиля кейса. */
  keptTiers: ['Tier #1', 'Tier #3'],
  /** Клонируемый тир и мапы, отмеченные в нём в Preconditions. */
  sourceTier: 'Tier #3',
  tierMaps: ['Vehicle Speed Limits', 'Traction Control'],
  /** Корень дерева мап, в котором лежат мапы тира. */
  mapRoot: 'ECM MAPS',
  /** Узлы дерева экрана "Manage tiers": id `tiers_menu_<id каталога>_title`. */
  tierTreeTitles: '[id^="tiers_menu_"][id$="_title"].menu-item-name',
  menu: { clone: 'Clone' },
  api: {
    /** Клонирование тира: POST /api/ECUProfileTiers/clone {profileId, tierId, newTierName}. */
    cloneTier: /\/api\/ECUProfileTiers\/clone$/,
    /** Автосохранение доступа тира к мапе: PUT /api/ECUProfileTiers/<tierId>/addCatalogs. */
    addCatalogs: /\/api\/ECUProfileTiers\/\d+\/addCatalogs$/,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '2.1 Открывается меню профиля с опцией "Manage tiers".',
    screen: '3.1 Открывается экран "Manage tiers".',
    cloned: '5.1 Тир клонирован со всеми настройками доступа к мапам.',
    // Текст 5.2 — expectedResult фикстуры из uiExpectedResults.json.
  },
};
