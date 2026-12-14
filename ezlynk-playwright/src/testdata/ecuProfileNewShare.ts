import { readRunTag } from './runData.js';
/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Добавляет к имени метку прогона и номер повтора, чтобы прогоны не пересекались.
 * @param base — Основа имени.
 * @param repeatIndex — Номер повтора теста (repeatEachIndex).
 * @returns Уникальное для варианта и повтора имя.
 */
function formatRunName(base: string, repeatIndex: number): string {
  return `${base} ${readRunTag()}-r${repeatIndex}`;
}

/**
 * Строит адрес кейса с «+меткой» на домене ящика IMAP: письма стенда на MAIL_DOMAIN до ящика
 * не доходят, а адреса MAIL_IMAP_USER с меткой приходят в тот же ящик (подготовка, context/README).
 * @param tag — Метка после "+".
 * @returns Адрес <локальная часть MAIL_IMAP_USER>+<метка>@<домен MAIL_IMAP_USER>.
 */
function buildImapAddress(tag: string): string {
  const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
  return `${local}+${tag}@${domain}`;
}

const CASE_ID = 'AA-900488-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900488-001: визард "NEW SHARE" с кастомным тиром, папкой и числом uses. */
export const ECU_PROFILE_NEW_SHARE = {
  caseId: CASE_ID,
  title: '"NEW SHARE" создаёт шару редактируемых профилей с выбранным тиром и числом uses',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому получатель регистрируется ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900488-tech[-N]-<метка прогона>; первые символы для ' +
          'autocomplete — начало этого адреса.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника-получателя: {{MAIL_LOCAL}}+aa900488-tech[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес получателя.
   */
  buildRecipientEmail(attempt: number): string {
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return buildImapAddress(`aa900488-tech${suffix}-${readRunTag()}`);
  },
  /**
   * Первые символы Email получателя для autocomplete ("{{MAIL_LOCAL}}+aa900488-t").
   * @returns Начало адреса получателя.
   */
  buildAutocompletePrefix(): string {
    return `${readRequiredEnv('MAIL_IMAP_USER').split('@')[0]}+aa900488-t`;
  },
  /**
   * Корректный Email без техника: {{MAIL_LOCAL}}+aa900488-none@{{MAIL_DOMAIN}}.
   * @returns Адрес без техника.
   */
  buildNoneEmail(): string {
    return `${readRequiredEnv('MAIL_LOCAL')}+aa900488-none@${readRequiredEnv('MAIL_DOMAIN')}`;
  },
  /**
   * Имя папки кейса с профилем.
   * @param repeatIndex — Номер повтора теста.
   * @returns Имя папки с меткой прогона.
   */
  getFolderName(repeatIndex: number): string {
    return formatRunName('AA-900488 folder', repeatIndex);
  },
  /**
   * Имя пустой папки кейса.
   * @param repeatIndex — Номер повтора теста.
   * @returns Имя папки с меткой прогона.
   */
  getEmptyFolderName(repeatIndex: number): string {
    return formatRunName('AA-900488 empty folder', repeatIndex);
  },
  maxEmailAttempts: 10,
  calId: CAL_ID,
  otherCalId: 'R672350BCA',
  /** Исходный профиль: собственный public редактируемый "AAT-REAL ECMTCM 1". */
  sourceProfile: { id: 38290, name: 'AAT-REAL ECMTCM 1' },
  /** Профиль первой шары получателю (Preconditions). */
  previousShareProfile: { id: 38294, name: 'AAT-REAL ECM only' },
  /**
   * Профиль, перемещаемый в папку кейса (Preconditions). Стенд пересоздаёт его с новым id,
   * поэтому id ищется по имени в списке Cal ID.
   */
  folderProfileName: 'AAT-REAL ECMTCM public',
  /** Общее начало имён папок кейса всех вариантов. */
  caseFolderPrefix: 'AA-900488 ',
  /** Окна "Create folder", "MOVE 1 ITEM TO" и удаления папки. */
  folders: {
    createFolderOption: 'Create folder',
    deleteOption: 'Delete',
    /** Заголовки окон в DOM строчные или заглавные — заглавные буквы рисует CSS. */
    createModalTitle: /^\s*create folder\s*$/i,
    folderNamePlaceholder: 'Folder name',
    createButton: 'Create',
    deleteModalTitle: /^\s*delete 1 item\s*$/i,
    moveModalTitle: /move \d+ items? to/i,
    moveButton: 'Move',
    /** Параметры списка, как у UI: без owner/source стенд возвращает пустой список профилей. */
    listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0',
  },
  /** Чужой профиль Cal ID (владелец "AAT-ECU Tech B"). */
  foreignProfileName: 'AAT-REAL B rated',
  /** Имя компании техника-отправителя (столбец "Owner" у получателя). */
  senderCompanyName: 'autotester',
  rateTag: 'Unrated',
  customTier: 'Tier #1',
  defaultTier: 'Full access',
  basicTier: 'Basic access',
  invalidEmail: 'aa900488-invalid',
  /** Данные страницы "Fill in to complete the registration" получателя. */
  recipientForm: { name: 'AA-900488 tech', phone: '+12025550488' },
  previousShareUses: 1,
  finalAddUses: 2,
  menu: {
    share: 'Share with technician',
    move: 'Move',
    openInEditor: 'Open in Editor',
  },
  wizardTitle: 'NEW SHARE',
  stepTitles: {
    technician: '1. CHOOSE TECHNICIAN',
    calId: '2. CHOOSE CAL ID',
    profiles: '3. SELECT PROFILES',
    uses: '4. ADD USES',
  },
  emailPlaceholder: 'Enter technician email',
  tips: {
    format: 'Please check email format',
    self: 'You can not share profile to yourself',
    noTechnician: 'There is no technician with the entered email',
  },
  usesLeftLabel: 'Uses left:',
  addUsesLabel: 'Add uses:',
  negativeUsesError: 'Number of uses cannot be negative',
  /**
   * Формирует текст уведомления о созданной шаре.
   * @param email — Фактически введённый Email техника-получателя.
   * @returns Текст уведомления.
   */
  buildShareCreatedText: (email: string): string => `Share with ${email} was created successfully`,
  shareMailSubject: 'ECU Profiles were shared with you',
  /** Минимальный интервал между нажатиями одной app-button; более раннее нажатие стенд игнорирует. */
  buttonClickDelayMs: 300,
  routes: {
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    sharedByMe: '/wp/sharing/byme',
    /**
     * Формирует путь вкладки "INFO" public-профиля корневой папки Cal ID.
     * @param id — Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo: (id: number): string => `/wp/ecuProfile/list/public/${CAL_ID}/profile/${id}/info`,
  },
  api: {
    technicianEmails: '/api/ecuProfileSharing/shareGroups/byme/technicianEmails',
    companyId: '/api/Company/Id',
    availableCalIds: '/api/ecuProfileSharing/available/calIds',
    availableProfiles: '/api/ecuProfileSharing/available/ecuProfiles',
    share: '/api/ecuProfileSharing/share',
    uses: '/api/ecuProfileSharing/uses',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    sharingPrefix: '/api/ecuProfileSharing/',
    /**
     * Формирует начало пути перемещения профиля со вкладки "INFO" (дальше — id папки или null).
     * @param id — Идентификатор профиля.
     * @returns Начало пути запроса.
     */
    buildMoveToFolder: (id: number): string => `/api/ECUProfile/${id}/moveToFolder/`,
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
    list: `/api/ECUProfile/list/public/${CAL_ID}`,
    /**
     * Формирует путь загрузки профиля.
     * @param id — Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildProfile: (id: number): string => `/api/ECUProfile/${id}`,
    /**
     * Формирует путь списка тиров профиля с мапами.
     * @param id — Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildTiers: (id: number): string => `/api/ECUProfile/${id}/ECUProfileTiers/listWithMap/`,
  },
  mail: {
    waitMs: 240_000,
    /** Ожидание письма о первой шаре (Preconditions); без него кейс продолжается. */
    precondWaitMs: 180_000,
    pollIntervalMs: 10_000,
    lookbackMs: 86_400_000,
    /** Сколько повторять операцию IMAP при сетевых сбоях соединения. */
    imapRetryMs: 120_000,
  },
  /** Таймаут теста с учётом регистрации получателя, письма подтверждения и всех шагов кейса. */
  testTimeoutMs: 1_200_000,
  /** Ожидание ответов стенда: сохранение шары на всех профилях подпапок бывает дольше минуты. */
  pageLoadTimeoutMs: 180_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Share with technician".',
    wizard:
      '2.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN" с пустым полем "Enter technician email" и неактивной кнопкой "Next".',
    invalidIcon: '3.1 В поле появляется круглая иконка (!), а кнопка "Next" остаётся неактивной.',
    formatTip: '4.1 Отображается тултип "Please check email format".',
    selfIcon: '5.1 В поле появляется круглая иконка (!), а кнопка "Next" остаётся неактивной.',
    selfTip: '6.1 Отображается тултип "You can not share profile to yourself".',
    noneEnabled: '7.1 Кнопка "Next" становится активной; autocomplete-дропдаун не отображается.',
    noneRejected:
      '8.1 Переход не выполняется, кнопка "Next" снова становится неактивной, а в поле появляется круглая иконка (!).',
    noneTip: '9.1 Отображается тултип "There is no technician with the entered email".',
    autocomplete:
      '10.1 Отображается autocomplete-дропдаун с подходящим Email ранее использованного получателя.',
    autocompleteSelected:
      '11.1 Email получателя вставлен в поле, autocomplete-дропдаун закрыт, а кнопка "Next" активна.',
    calIdStep: '12.1 Открывается шаг "2. CHOOSE CAL ID".',
    calIdList:
      '12.2 Список содержит названия Cal ID и расшифровку года, модели и двигателя; исходный Cal ID отмечен иконкой галочки.',
    calIdScroll: '13.1 В длинном списке Cal ID доступен вертикальный скролл.',
    otherCalId: '14.1 Другой Cal ID отмечен иконкой галочки.',
    sourceCalId: '15.1 Исходный Cal ID снова отмечен иконкой галочки.',
    profilesStep: '16.1 Открывается шаг "3. SELECT PROFILES".',
    sourceChecked:
      '16.2 Исходный профиль присутствует и отмечен включённым чекбоксом независимо от предыдущих шар этому получателю.',
    profilesContent:
      '16.3 Список содержит нерасшаренные профили владельца и все папки; уже расшаренные и чужие профили отсутствуют.',
    profilesControls:
      '16.4 Пустая для шаринга папка имеет неактивный чекбокс; у редактируемых профилей есть контрол тира, у OEM-профилей такого контрола нет.',
    profilesScroll: '17.1 В длинном списке профилей и папок доступен вертикальный скролл.',
    tierOptions:
      '18.1 Дропдаун содержит "Basic access", выбранный по умолчанию "Full access" и доступный кастомный тир.',
    tierSelected: '19.1 Дропдаун закрывается, а в контроле отображается имя кастомного тира.',
    folderChecked:
      '20.1 Чекбоксы всех доступных ECU-профилей внутри папки включаются; чекбокс самой папки включён.',
    usesStep: '21.1 Открывается шаг "4. ADD USES".',
    usesRows:
      '21.2 Для каждого выбранного рейт-тега отображаются описание, точный счётчик "N profiles", нередактируемое поле "Uses left:" и поле "Add uses:" со значением 0.',
    negativeUsesLeft:
      '22.1 Значение "Uses left:" уменьшается в соответствии с введённым отрицательным числом.',
    negativeRejected:
      '23.1 Рядом с кнопкой отображается ошибка "Number of uses cannot be negative"; визард остаётся открытым и шара не создаётся.',
    positiveUsesLeft: '24.1 Значение "Uses left:" увеличивается на 2.',
    shareCreated:
      '25.1 Визард закрывается; уведомление состоит из текста "Share with ", фактически введённого Email техника-получателя и текста " was created successfully".',
    shareMail: '25.2 Технику-получателю приходит письмо "ECU Profiles were shared with you".',
    recipientRoot:
      '26.1 В корневой Public-папке получателя отображаются выбранные профили, а выбранная отправителем папка не создаётся.',
    recipientOwner:
      '26.2 В столбце "Owner" указана компания техника-отправителя, а "Uses left:" равно итоговому значению шага "4. ADD USES".',
    editorTier:
      '27.1 В левой части ECU Editor отображаются только мапы, включённые в выбранный кастомный тир.',
  },
};
