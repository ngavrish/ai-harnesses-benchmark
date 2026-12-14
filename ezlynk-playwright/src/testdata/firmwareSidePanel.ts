const CASE_ID = 'AA-901158-001';

/** Данные кейса AA-901158-001: боковая панель прошивки вкладки "AUTO AGENT 3". */
export const FIRMWARE_SIDE_PANEL = {
  caseId: CASE_ID,
  title: 'Боковая панель прошивки отображает её сведения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Вкладка Preconditions: имя, как оно показано на экране (CSS переводит в верхний регистр). */
  tab: 'AUTO AGENT 3',
  /** Заголовки разделов боковой панели, как они показаны на экране. */
  sections: {
    firmwareInfo: 'FIRMWARE INFO',
    privateComments: 'PRIVATE COMMENTS',
    releaseNotes: 'RELEASE NOTES',
  },
  /** Поля раздела "FIRMWARE INFO" в порядке кейса. */
  fieldLabels: ['Version', 'Date created', 'Firmware key', 'Firmware type', 'Status'],
  /** Поле с номером версии прошивки. */
  versionLabel: 'Version',
  testTimeoutMs: 180_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    firmwareInfo:
      '1.1 В боковой панели в разделе "FIRMWARE INFO" отображаются "Version", "Date created", "Firmware key", "Firmware type" и "Status".',
    notes: '1.2 Отображаются разделы "PRIVATE COMMENTS" и "RELEASE NOTES".',
  },
};
