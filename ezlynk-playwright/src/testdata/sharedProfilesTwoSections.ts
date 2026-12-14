const CASE_ID = 'AA-900869-001';

/** Данные кейса AA-900869-001: окно "MY SHARED ECU PROFILES" разделено на две части. */
export const SHARED_PROFILES_TWO_SECTIONS = {
  caseId: CASE_ID,
  title:
    'Окно "MY SHARED ECU PROFILES" разделено на две части: "ALREADY SHARED" и "AVAILABLE FOR SHARING"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Cal ID записи техника B, в которой нажимается "[N] profiles". */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Части окна в порядке отображения (верхний регистр задаёт CSS; в скобках — счётчик профилей). */
  sections: [
    { kind: '_shared', title: 'ALREADY SHARED' },
    { kind: '_to-share', title: 'AVAILABLE FOR SHARING' },
  ] as const,
  expected: '1.1 Окно разделено на две части: "ALREADY SHARED" и "AVAILABLE FOR SHARING".',
  testTimeoutMs: 240000,
};
