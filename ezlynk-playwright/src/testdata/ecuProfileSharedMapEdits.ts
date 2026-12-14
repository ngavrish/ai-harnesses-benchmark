import { ECU_PROFILE_MAP_EDITS } from './ecuProfileMapEdits.js';
import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-900762-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900762-001: изменения мап "Vehicle Speed Limits" и "Torque to Fuel Qty (EOM0)",
 * сделанные техником A в профиле 1, видны технику B после шаринга профиля с "Full access".
 */
export const ECU_PROFILE_SHARED_MAP_EDITS = {
  caseId: CASE_ID,
  title: 'Изменения мап 1 и 2, сделанные техником A, видны технику B после шаринга профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1" — общий публичный профиль с изменёнными прежними прогонами данными: ' +
          'профиль 1 — собственная draft-копия "AAT-REAL pub 5" с меткой прогона. Опубликованный ' +
          'профиль открывается в ECU Editor только для чтения, а у draft нет "Share with technician", ' +
          'поэтому после правок и "Exit" профиль 1 публикуется (Publish) и затем расшаривается.',
      },
      {
        type: 'prep-substitution',
        description:
          'Техник B регистрируется на прогон на plus-адресе MAIL_IMAP_USER с меткой ' +
          '+aa900762-techb-<метка прогона> (письма на MAIL_DOMAIN не приходят в ящик IMAP).',
      },
    ],
  },
  calId: CAL_ID,
  /** Профиль 1: собственная draft-копия "AAT-REAL pub 5" с меткой прогона. */
  profileName: createRunName('AA-900762 profile1'),
  /**
   * Email техника B: <ящик IMAP>+aa900762-techb[-N]-<метка прогона>@<домен ящика>.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    return createRunEmail(attempt > 1 ? `aa900762-techb-${attempt}` : 'aa900762-techb');
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: createRunName('AA-900762 tech B'), phone: '+12025550762' },
  speedLimits: ECU_PROFILE_MAP_EDITS.speedLimits,
  fuelQuantity: ECU_PROFILE_MAP_EDITS.fuelQuantity,
  fullAccessTier: 'Full access',
  menu: { openInEditor: 'Open in Editor', delete: 'Delete' },
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    editor: '/wp/ecueditor/',
  },
  api: {
    deleteItems: '/api/ecuProfileItems/delete',
  },
  editorTimeoutMs: 120_000,
  apiTimeoutMs: 120_000,
  /** Регистрация техника B по письму, копия, три открытия ECU Editor, публикация и шара. */
  testTimeoutMs: 1_200_000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    techBSees:
      '3.1 Техник B видит сохранённые изменения в мапе 1 ("Vehicle Speed Limits": 85 и 110) и мапе 2 ("Torque to Fuel Qty (EOM0)": строка 600 RPM = 15.0).',
    techASees:
      '3.1 Техник A видит сохранённые изменения в мапе 1 ("Vehicle Speed Limits": 85 и 110) и мапе 2 ("Torque to Fuel Qty (EOM0)": строка 600 RPM = 15.0).',
  },
};
