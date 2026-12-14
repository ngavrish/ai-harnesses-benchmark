const CASE_ID = 'AA-901230-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const ADDED_MODULE = 'ECM';

/**
 * Данные кейса AA-901230-001: после загрузки в блок "PERFORM FILE CORRECTIONS PARAMETER" файла "AA-901230 config"
 * (копия исходного файла без записей Cal ID F_SUPERDUTY_1112_67LCA с добавленной записью этого Cal ID с модулем ECM)
 * проверяется опция "Perform file corrections" на странице профиля техника A "AAT-REAL ECMTCM 1". По решению заказчика
 * (07.12.2026) верно поведение стенда: файл не принимается (400 Incorrect Cal ID), Cal ID не попадает в конфигурацию,
 * опция в блоках ECM и TCM остаётся. Файл конфигурации общий для стенда — тест помечен @serial, исходный файл
 * возвращается в Cleanup, если стенд принял файл теста; профиль техника только читается.
 */
export const FILE_CORRECTIONS_ADDED_CAL_ID = {
  caseId: CASE_ID,
  title:
    'Для Cal ID, добавленного в конфигурацию, стенд отклоняет файл, и опция "Perform file corrections" остаётся @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя файла шага 1 из кейса; к нему добавляется метка прогона и расширение исходного файла. */
  newFileBaseName: 'AA-901230 config',
  /** Имя копии исходного файла без записей Cal ID (загружается в Preconditions, только если записи есть). */
  withoutCalIdFileBaseName: 'AA-901230 without Cal ID',
  /** Префикс имени исходного файла, сохранённого для возврата. */
  originalFileBaseName: 'AA-901230-original',
  calId: CAL_ID,
  addedModule: ADDED_MODULE,
  /** Записи Cal ID в XML-файле конфигурации вместе с отступом и переводом строки. */
  calIdRecordPattern: new RegExp(
    `[ \\t]*<calID\\b[^>]*>\\s*${CAL_ID}\\s*</calID>[ \\t]*(\\r?\\n)?`,
    'g',
  ),
  /** Закрывающий тег списка Cal ID, перед которым добавляется запись. */
  calIdsClosingTag: '</calIDs>',
  /** Добавляемая запись Cal ID с модулем ECM (отступ и перевод строки — как в файле стенда). */
  addedRecord: `\t<calID modules="${ADDED_MODULE}">${CAL_ID}</calID>\r\n\t`,
  /** Блоки калибровочных файлов профиля, в которых проверяется опция. */
  calibrationBlocks: ['ECM CALIBRATION FILE', 'TCM CALIBRATION FILE'],
  /** Запись Cal ID в активной конфигурации блока (с любым набором модулей). */
  calIdPresencePattern: new RegExp(`<calID\\b[^>]*>\\s*${CAL_ID}\\s*</calID>`),
  optionLabel: 'Perform file corrections',
  /**
   * Пункт Expected results кейса; номер пункта входит в название шагов проверки. По решению заказчика (07.12.2026)
   * проверяется поведение стенда: файл с добавленным Cal ID не принят, опция на странице профиля осталась.
   */
  expected: {
    option:
      '3.1 На странице профиля нет опции включения и выключения "Perform file corrections" ' +
      '(стенд: файл с Cal ID не принят, Cal ID нет в конфигурации, опция в блоках ECM и TCM остаётся).',
  },
};
