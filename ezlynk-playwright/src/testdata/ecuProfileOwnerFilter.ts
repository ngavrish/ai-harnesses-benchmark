import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900281-001';

/**
 * Добавляет к имени папки метку прогона, чтобы параллельные варианты не пересекались.
 * @param name Имя папки кейса.
 * @returns Имя папки с меткой прогона.
 */
function formatVariantName(name: string): string {
  return `${name} ${readRunTag()}`;
}

/** Данные кейса AA-900281-001: фильтр "Owner" фильтрует только ECU-профили, папки остаются. */
export const ECU_PROFILE_OWNER_FILTER = {
  caseId: CASE_ID,
  title: 'Фильтр "Owner" оставляет все папки и фильтрует только ECU-профили на PUBLIC и DRAFT',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Папка Cal ID со своими и расшаренными профилями и вложенными папками. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  /** Вторая папка Cal ID без расшаренных профилей и без вложенных папок. */
  emptyCalId: 'R672350BCA',
  /** Папки, которые фикстура создаёт в корне DRAFT (на стенде там папок нет) и удаляет после теста. */
  get draftFolderNames(): string[] {
    return [formatVariantName('AA-900281 folder A'), formatVariantName('AA-900281 folder B')];
  },
  /** Пункты контрола "Owner" и значение параметра owner запроса списка. */
  ownerOptions: {
    shared: { label: 'Shared with me', param: '1' },
    created: { label: 'Created by me', param: '2' },
  },
  /** Признак строки профиля при сравнении: расшаренный (есть "Uses left") или собственный. */
  ownerMarks: { shared: 'shared', own: 'own' },
  /** Значение owner без фильтра (после сброса значком очистки). */
  ownerAllParam: '3',
  /** Подпись контрола без выбранного пункта. */
  ownerControlText: 'Owner',
  placeholderText: 'No ECU Profiles to display',
  /** Префиксы test-id строк таблицы папки. */
  rowTestIdPrefix: {
    folder: 'ecu_folder_id_',
    profile: 'ecu_profile_id_',
  },
  routePrefix: '/wp/ecuProfile/list/',
  apiPrefix: '/api/ECUProfile/list/',
  /** Подготовка папок DRAFT: "+ New" → "Create folder", удаление через 3dot → "Delete". */
  createFolderOption: 'Create folder',
  createButton: 'Create',
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  folderNamePlaceholder: 'Folder name',
  createFolderApi: '/api/ecuProfileFolder',
  deleteItemsApi: '/api/ecuProfileItems/delete',
  listTimeoutMs: 60000,
  /** Вход до 180 с, подготовка папок DRAFT и 8 загрузок списка; список бывает дольше 10 с. */
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    shared:
      '2.1 Таблица содержит только ECU-профили, расшаренные текущему технику, и все папки независимо от их содержимого.',
    created:
      '3.1 Таблица содержит только ECU-профили, созданные текущим техником, и все папки независимо от их содержимого.',
    empty: '4.1 Вместо таблицы отображается плейсхолдер "No ECU Profiles to display".',
    draft:
      '5.1 Фильтры "Shared with me" и "Created by me" применяют те же правила на второй вкладке.',
  },
};
