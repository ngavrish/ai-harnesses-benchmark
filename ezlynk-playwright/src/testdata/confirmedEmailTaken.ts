const CASE_ID = 'AA-900006-001';

/** Данные кейса AA-900006-001: регистрация с Email подтверждённого пользователя отклоняется. */
export const CONFIRMED_EMAIL_TAKEN = {
  caseId: CASE_ID,
  title:
    'Email подтверждённого пользователя отклоняется при регистрации с тултипом "This email is already taken"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Метка адреса кейса: +aa900006-<метка прогона>, при занятом адресе +aa900006-2-… и далее. */
  emailTag: 'aa900006',
  tooltip: 'This email is already taken',
  errorIconSource: /error-info-icon\.svg/,
  confirmWaitMs: 60000,
  confirmPollIntervalMs: 3000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    form: '1.1 На странице "Create a login" отображаются поля "Email", "Password" и "Confirm password"; поле "Email" содержит адрес кейса.',
    terms: '4.1 Открывается полноэкранное модальное окно "Please read and accept Terms of Use".',
    privacy:
      '5.1 Открывается полноэкранное модальное окно "Please read and accept Privacy Policy".',
    icon: '6.1 В поле "Email" отображается круглая иконка (!).',
    tooltip: '7.1 Отображается тултип "This email is already taken".',
  },
};
