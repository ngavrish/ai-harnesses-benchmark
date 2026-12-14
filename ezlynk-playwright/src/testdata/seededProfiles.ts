/**
 * Засеянные профили стенда в папке Cal ID F_SUPERDUTY_1112_67LCA (только чтение): id постоянны,
 * поэтому тест открывает такой профиль по id, не читая весь список папки.
 */
const SEEDED_PROFILE_IDS: Readonly<Record<'public' | 'draft', Readonly<Record<string, number>>>> = {
  public: {
    'AAT-REAL ECMTCM 1': 38290,
    'AAT-REAL ECM only': 38294,
    'AAT-REAL pub 5': 38298,
    'AAT-REAL B rated': 38308,
    'AAT-REAL ECMTCM public': 39357,
    'AAT-REAL pub 3': 38296,
    'AAT-REAL pub 4': 38297,
    'AAT-REAL P1 copy A': 38312,
  },
  draft: {
    'AAT-REAL AA-900675 copy': 38292,
    'AAT-REAL AA-900676 copy': 38293,
  },
};

/**
 * Возвращает id засеянного профиля вкладки по точному имени.
 * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
 * @param name Имя профиля.
 * @returns Идентификатор профиля или undefined, если профиль не засеянный.
 */
export function readSeededProfileId(folder: 'public' | 'draft', name: string): number | undefined {
  return SEEDED_PROFILE_IDS[folder][name];
}

/**
 * Находит засеянный профиль по точному имени без чтения списка: стенд отдаёт список папки неполным,
 * а параллельные прогоны временно переносят засеянные профили в другие папки.
 * @param name Имя профиля.
 * @returns Профиль с постоянным id или undefined, если профиль не засеянный.
 */
export function findSeededProfile(name: string): { id: number; name: string } | undefined {
  const id = readSeededProfileId('public', name) ?? readSeededProfileId('draft', name);
  return id === undefined ? undefined : { id, name };
}

/**
 * Засеянные PUBLIC-папки стенда в Cal ID F_SUPERDUTY_1112_67LCA: id постоянны, поэтому тест открывает
 * такую папку по id, не читая дерево папок.
 */
const SEEDED_FOLDER_IDS: Readonly<Record<string, number>> = {
  'AAT-REAL Target folder': 2553,
  'AAT-REAL Folder with content': 2552,
  'AAT-REAL Nested folder': 2555,
  'AAT-REAL pub 5': 2554,
};

/**
 * Возвращает id засеянной PUBLIC-папки по точному имени.
 * @param name Имя папки.
 * @returns Идентификатор папки или undefined, если папка не засеянная.
 */
export function findSeededFolderId(name: string): number | undefined {
  return SEEDED_FOLDER_IDS[name];
}
