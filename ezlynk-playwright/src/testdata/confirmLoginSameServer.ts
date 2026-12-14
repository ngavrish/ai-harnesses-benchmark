const CASE_ID = 'AA-900010-001';

/**
 * Данные кейса AA-900010-001: "Confirm login" в исходном письме открывает
 * "WELCOME TO EZ LYNK!" на том же сервере, где выполнена регистрация.
 */
export const CONFIRM_LOGIN_SAME_SERVER = {
  caseId: CASE_ID,
  title:
    'Кнопка "Confirm login" открывает "WELCOME TO EZ LYNK!" на сервере регистрации (исходное письмо)',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Метка адреса кейса: +aa900010-<метка прогона>, при занятом адресе — с номером повтора. */
  emailTag: 'aa900010',
  /** В Preconditions в ящике одно исходное письмо регистрации. */
  originalMails: 1,
  /** Подтверждение на стенде применяется не мгновенно: вход опрашивается до кода "ok". */
  confirmedLoginCode: 'ok',
  confirmWaitMs: 60000,
  confirmPollIntervalsMs: [2000, 5000],
  pageTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmButton: '1.1 В письме отображается кнопка "Confirm login".',
    welcome: '2.1 Открывается страница "WELCOME TO EZ LYNK!".',
    sameServer:
      '2.2 Сервер в URL открытой страницы совпадает с сервером, на котором была выполнена регистрация.',
  },
};
