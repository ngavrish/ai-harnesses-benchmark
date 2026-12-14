const CASE_ID = 'AA-901167-001';

/** Данные кейса AA-901167-001: боковая панель лога на странице "Mobile and AA Logs". */
export const SUPPORT_LOG_DETAILS = {
  caseId: CASE_ID,
  title: 'Боковая панель лога отображает сведения о пользователе и устройстве',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Раздел "USER INFO" (1.1): поле "Phone" на стенде подписано "Contact phone". */
  userInfo: {
    title: 'USER INFO',
    fields: [
      { title: 'Name', pattern: /^Name$/ },
      { title: 'Email', pattern: /^Email$/ },
      { title: 'Phone', pattern: /^(Contact )?phone$/i },
      { title: 'Technician', pattern: /^Technicians?$/ },
    ],
  },
  /** Поле техников: "—", одно имя или до трёх имён через запятую и ссылка "and N more". */
  technicianField: 'Technician',
  technicianValuePattern: /^(—|[^,]+(, [^,]+){0,2}(,? and \d+ more)?)$/,
  /** Раздел "APP INFO" (1.2). */
  appInfo: {
    title: 'APP INFO',
    fields: [
      { title: 'OS version', pattern: /^OS version$/ },
      { title: 'Device model', pattern: /^Device model$/ },
      { title: 'App', pattern: /^App$/ },
      { title: 'App version', pattern: /^App version$/ },
      { title: 'AA firmware version', pattern: /^AA firmware version$/ },
    ],
  },
  /** Разделы без пар "поле — значение" (1.3). */
  textSections: ['SUBMISSION TYPE', 'REF # / NOTES'],
  /** Позиции ячеек "Log Date" и "User Email" в строке таблицы (ячейка 0 — служебная). */
  cellIndex: { logDate: 1, userEmail: 2 },
  testTimeoutMs: 180000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    userInfo:
      '1.1 В боковой панели в разделе "USER INFO" отображаются "Name", "Email", "Phone" и "Technician" (при нескольких техниках — "Technicians": до трёх имён через запятую и ссылка "and N more", раскрывающая полный список; при отсутствии техников — "—").',
    appInfo:
      '1.2 В разделе "APP INFO" отображаются "OS version", "Device model", "App", "App version" и "AA firmware version".',
    textSections: '1.3 Отображаются "SUBMISSION TYPE" и "REF # / NOTES".',
  },
};
