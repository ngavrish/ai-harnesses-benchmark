const CASE_ID = 'AA-901187-001';

/** Данные кейса AA-901187-001: отдельное поле подтверждения релинка для каждого выбранного Cal ID. */
export const CONFIGURATION_MULTI_RELINK = {
  caseId: CASE_ID,
  title:
    'Для каждого выбранного Cal ID другой конфигурации отображается отдельное поле подтверждения релинка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Общая конфигурация стенда; тест только открывает мастер и закрывает его "Cancel". */
  configurationName: 'AAT-ADM Config A',
  linkedCalId: 'F_MUSTANG_1114_5LM',
  /** Cal ID других конфигураций и конфигурации, к которым они привязаны. */
  relinkCalIds: [
    { calId: 'F_SHELBY_1114_5LA', configuration: 'AAT-ADM Config B renamed' },
    {
      calId: 'F_SUPERDUTY_1112_67LCA',
      configuration: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
    },
  ] as const,
  linkOption: 'Link Cal IDs',
  linkStep: /^\s*1\. Link Cal IDs\s*$/i,
  relinkQuestion: 'Are you sure you want to relink this Cal ID from',
  relinkTarget: 'to this configuration?',
  relinkAnswers: ['Yes', 'No'],
  routes: {
    configuration: /\/wp\/administration\/ecuProfile\/configurations\/item\/\d+$/,
  },
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Link Cal IDs".',
    confirmations:
      '3.1 Для каждого выбранного Cal ID отображается отдельное поле подтверждения релинка.',
  },
};
