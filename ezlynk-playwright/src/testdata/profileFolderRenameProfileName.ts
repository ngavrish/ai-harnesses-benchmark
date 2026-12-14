import { createRunName } from './runData.js';
const CASE_ID = 'AA-900556-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (repeat-each); задаёт фикстура перед подготовкой, входит в имена данных. */
const runLabel = { repeat: 0 };

/**
 * Формирует имя сущности кейса с меткой прогона и номером повтора.
 * @param name Имя из кейса, например "AA-900556 old".
 * @returns Имя вида "AA-900556 old r0 <метка прогона>".
 */
function formatCaseName(name: string): string {
  return createRunName(`${name} r${runLabel.repeat}`);
}

/** Данные кейса AA-900556-001: переименование папки в имя существующего профиля той же папки. */
export const PROFILE_FOLDER_RENAME_PROFILE_NAME = {
  caseId: CASE_ID,
  title: 'Переименование папки в имя существующего профиля выполняется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Общий префикс имён папки и профиля кейса (для Cleanup вместе с isRunName). */
  namePrefix: 'AA-900556 ',
  /** Своя корневая папка "AA-900556 old" (вместо общей "AAT-REAL AA-900556 old"). */
  get oldFolderName(): string {
    return formatCaseName('AA-900556 old');
  },
  /** Свой профиль "AA-900556 pub 5" в корне Cal ID (копия "AAT-REAL pub 5"); его имя — новое имя папки. */
  get profileName(): string {
    return formatCaseName('AA-900556 pub 5');
  },
  /** Заголовок шага подтверждения визарда "Publish". */
  confirmPublishingTitle: /^\s*2\. Confirm publishing\s*$/i,
  deleteProfileTitle: /^\s*delete 1 item\s*$/i,
  deleteOption: 'Delete',
  api: {
    /** Список корня Cal ID на вкладке PUBLIC целиком, по имени (для поиска своего профиля в Cleanup). */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=1000&skip=0`,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Rename".',
    modal: '2.1 Открывается модальное окно "RENAME FOLDER".',
    input: '3.1 Поле содержит "AAT-REAL pub 5".',
    renamed:
      '4.1 Модальное окно закрывается, а папка сразу отображается в таблице под именем "AAT-REAL pub 5".',
  },
};
