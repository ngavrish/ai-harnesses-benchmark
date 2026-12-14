const CASE_ID = 'AA-901229-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const REMOVED_MODULE = 'ECM';

/**
 * Данные кейса AA-901229-001: после загрузки в блок "PERFORM FILE CORRECTIONS PARAMETER" копии файла, в которой
 * у Cal ID F_SUPERDUTY_1112_67LCA удалён модуль ECM, на странице профиля техника A "AAT-REAL ECMTCM 1" есть опция
 * "Perform file corrections". Файл конфигурации общий для стенда — тест помечен @serial, исходный файл
 * возвращается в Cleanup; профиль техника только читается.
 */
export const FILE_CORRECTIONS_ECM_REMOVED = {
  caseId: CASE_ID,
  title:
    'Для Cal ID с модулем ECM, удалённым из конфигурации, в профиле доступна опция "Perform file corrections" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя копии файла из кейса; к нему добавляется метка прогона и расширение исходного файла. */
  newFileBaseName: 'AA-901229 config',
  /** Префикс имени исходного файла, сохранённого для возврата. */
  originalFileBaseName: 'AA-901229-original',
  calId: CAL_ID,
  removedModule: REMOVED_MODULE,
  /**
   * Запись Cal ID в XML-файле конфигурации вместе с отступом и переводом строки; группа 1 — значение атрибута
   * modules (нет атрибута — запись относится ко всем модулям).
   */
  calIdRecordPattern: new RegExp(
    `[ \\t]*<calID(?:\\s+modules="([^"]*)")?\\s*>\\s*${CAL_ID}\\s*</calID>[ \\t]*(\\r?\\n)?`,
    'g',
  ),
  /** Запись Cal ID с модулем ECM (или без атрибута modules) в активной конфигурации — условие шага 3, не пункт кейса. */
  ecmRecordPattern: new RegExp(
    `<calID(?:\\s+modules="[^"]*\\b${REMOVED_MODULE}\\b[^"]*")?\\s*>\\s*${CAL_ID}\\s*</calID>`,
  ),
  /** Модули, которые остаются у записи без атрибута modules после удаления ECM. */
  remainingModulesByDefault: 'TCM',
  ecmCalibrationBlock: 'ECM CALIBRATION FILE',
  optionLabel: 'Perform file corrections',
  /** Пункт Expected results кейса; номер пункта входит в название шагов проверки. */
  expected: {
    option: '3.1 На странице профиля есть опция включения и выключения "Perform file corrections".',
  },
};
