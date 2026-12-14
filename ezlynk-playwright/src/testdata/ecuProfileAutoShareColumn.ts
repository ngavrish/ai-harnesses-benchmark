const CASE_ID = 'AA-900279-001';

/** Данные кейса AA-900279-001: столбец "Auto Share" есть только в public-папке Cal ID. */
export const ECU_PROFILE_AUTO_SHARE_COLUMN = {
  caseId: CASE_ID,
  title: 'Столбец "Auto Share" отображается только для public-папки Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  routes: {
    publicTab: '/wp/ecuProfile/list/public',
    draftTab: '/wp/ecuProfile/list/draft',
  },
  /** Подписи столбцов таблицы профилей папки Cal ID в порядке заголовка. */
  publicColumns: ['Name', 'Owner', 'Rate', 'Auto Share'],
  draftColumns: ['Name', 'Owner', 'Rate'],
  nameColumn: 'Name',
  autoShareColumn: 'Auto Share',
  /** Загрузка списков на стенде бывает дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicColumns: '1.1 Таблица содержит столбцы "Name", "Owner", "Rate" и "Auto Share".',
    draftColumns: '2.1 Таблица содержит столбцы "Name", "Owner" и "Rate".',
    noAutoShare: '2.2 Столбец "Auto Share" не отображается.',
  },
};
