import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_OWNER_FILTER as data } from '../testdata/ecuProfileOwnerFilter.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.js';
import { RUN_NAME_SUFFIX } from '../testdata/runData.js';

type OwnerFilterFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOwnerFilterFixtures.js').test>[2]
>[0];

/** Вкладка раздела ECU Profiles. */
type OwnerTab = 'public' | 'draft';

/** Пункт контрола "Owner". */
type OwnerOption = keyof typeof data.ownerOptions;

/** Содержимое папки Cal ID из ответа API списка. */
/** Имя профиля, созданного тестом: оканчивается меткой прогона (вариант-время-pid, у агентов ещё -rN). */
const RUN_PROFILE_NAME = RUN_NAME_SUFFIX;

/**
 * Проверяет, что папку создал другой прогон (кейсы называют данные "AA-<номер> …" с меткой прогона):
 * такие папки появляются и исчезают параллельно с тестом.
 * @param name Имя папки.
 * @returns true для папки другого прогона.
 */
function isOtherRunName(name: string): boolean {
  return /^AA-\d/u.test(name.trim()) || RUN_PROFILE_NAME.test(name.trim());
}

/**
 * Читает test-id строки из подписи строки таблицы.
 * @param label Подпись строки: test-id и, у профиля, признак владельца.
 * @returns test-id строки.
 */
function readRowId(label: string): string {
  return label.split(' ')[0] ?? label;
}

/** Сортировка папки по имени по убыванию в адресе страницы. */
const DESC_NAME_QUERY = '?sortBy=name&sortDir=desc';

type OwnerListBody = {
  countTotal?: number;
  folders?: Array<{ id: number; name: string }>;
  profiles?: Array<{ id: number; name: string; usesLeft?: number | null }>;
};

/** Таблица открытой папки Cal ID: ответ списка, который она показывает, и test-id её строк. */
type OwnerTable = {
  tab: OwnerTab;
  calId: string;
  owner: string;
  body: OwnerListBody;
  /** Подписи строк в формате readShownLabels. */
  shownRows: string[];
};

/** Фильтр "Owner" таблицы папки Cal ID (PUBLIC и DRAFT): фильтруются профили, папки остаются. */
export class EcuProfileOwnerFilterPage extends EcuProfileCanCommandPage {
  /** Последняя загруженная таблица: повторный выбор активного пункта запроса не отправляет. */
  private current: OwnerTable | undefined;
  /** Содержимое папок без фильтра из Preconditions (ключ — вкладка/Cal ID). */
  private readonly unfiltered = new Map<string, OwnerListBody>();

  /**
   * Находит строки вложенных папок и ECU-профилей таблицы открытой папки Cal ID.
   * @returns Локатор строк с test-id ecu_folder_id_* и ecu_profile_id_*.
   */
  get contentRows(): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id^="${data.rowTestIdPrefix.folder}"], ` +
        `app-table-body app-table-body-row[test-id^="${data.rowTestIdPrefix.profile}"]`,
    );
  }

  /**
   * Находит видимый индикатор загрузки списка.
   * @returns Локатор первого видимого спиннера.
   */
  get loadingSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Находит кнопку "+ New" страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newItemButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create folder" открытого дропдауна "+ New".
   * @returns Локатор опции дропдауна.
   */
  get createFolderOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: new RegExp(`^\\s*${data.createFolderOption}\\s*$`) });
  }

  /**
   * Находит открытое модальное окно создания или удаления папки.
   * @returns Локатор содержимого модального окна.
   */
  get folderModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля имени папки.
   */
  get folderNameField(): Locator {
    return this.folderModal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит кнопку подвала модального окна папки по тексту.
   * @param text Текст кнопки ("Create", "Delete").
   * @returns Локатор кнопки.
   */
  getFolderModalButton(text: string): Locator {
    return this.getModalButton('.modal-adaptive-content-holder app-modal-footer', text);
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Удаляет папку текущей таблицы через 3dot → "Delete" → "Delete" в окне предупреждения.
   * @param name Имя папки.
   */
  async deleteFolder(name: string): Promise<void> {
    // Дубли от прерванных прогонов удаляются по одному: берём первую строку и ждём, пока строк станет меньше.
    const rows = this.getFolderRow(name);
    await this.waitFor(rows.first());
    const remaining = (await rows.count()) - 1;
    const row = rows.first();
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.folderModal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.deleteItemsApi &&
        response.ok(),
    );
    await this.click(this.getFolderModalButton(data.deleteOption));
    await deleted;
    await this.checkElementCount(rows, Math.max(remaining, 0));
  }

  /**
   * Создаёт папку в корне Cal ID кейса на вкладке DRAFT через "+ New" → "Create folder".
   * @param name Имя папки.
   */
  async createDraftFolder(name: string): Promise<void> {
    await this.click(this.newItemButton);
    await this.click(this.createFolderOption);
    await this.fill(this.folderNameField, name);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.createFolderApi &&
        response.ok(),
    );
    const listed = this.trackOwnerList('draft', data.calId);
    await this.click(this.getFolderModalButton(data.createButton));
    await created;
    const path = EcuProfileOwnerFilterPage.formatApiPath('draft', data.calId);
    await test.step(`Дождаться списка папки [путь=${path}]`, () => listed);
    await this.waitFor(this.folderModal, 'detached');
    await this.waitFor(this.getFolderRow(name));
  }

  /**
   * Находит контрол "Owner" панели фильтров по его пунктам (подпись меняется на выбранный пункт).
   * @returns Локатор компонента app-dropdown фильтра.
   */
  get ownerDropdown(): Locator {
    return this.page.locator('.filters-bar > app-dropdown').filter({
      has: this.page.locator('app-dropdown-item', { hasText: data.ownerOptions.shared.label }),
    });
  }

  /**
   * Находит кликабельную подпись контрола "Owner".
   * @returns Локатор app-dropdown-match-filter.
   */
  get ownerControl(): Locator {
    return this.ownerDropdown.locator('app-dropdown-match-filter');
  }

  /**
   * Находит пункт открытого дропдауна "Owner".
   * @param option Пункт фильтра.
   * @returns Локатор пункта.
   */
  getOwnerItem(option: OwnerOption): Locator {
    const label = data.ownerOptions[option].label;
    return this.ownerDropdown
      .locator('app-dropdown-items-container.open app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) });
  }

  /**
   * Находит значок сброса заполненного фильтра "Owner".
   * @returns Локатор значка очистки.
   */
  get ownerClearIcon(): Locator {
    return this.ownerDropdown.locator('app-dropdown-match-filter.filled img.clear-icon');
  }

  /**
   * Находит заголовок плейсхолдера пустой таблицы.
   * @returns Локатор заголовка h4.
   */
  get placeholderTitle(): Locator {
    return this.page.locator('.message-container h4');
  }

  /**
   * Формирует путь API списка папки Cal ID.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @returns Путь API без параметров.
   */
  static formatApiPath(tab: OwnerTab, calId: string): string {
    return `${data.apiPrefix}${tab}/${calId}`;
  }

  /**
   * Подключает ожидание первой порции списка папки до действия, которое его запрашивает.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param owner Ожидаемое значение owner; без него подходит любое.
   * @returns Ответ API со списком папки.
   */
  trackOwnerList(tab: OwnerTab, calId: string, owner?: string): Promise<Response> {
    const path = EcuProfileOwnerFilterPage.formatApiPath(tab, calId);
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        const skip = url.searchParams.get('skip');
        return (
          response.request().method() === 'GET' &&
          url.pathname === path &&
          (skip === null || skip === '0') &&
          (owner === undefined || url.searchParams.get('owner') === owner) &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Дожидается, пока строки таблицы совпадут с ответом списка и исчезнет спиннер, и читает их test-id.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param body Ответ API со списком папки.
   * @returns test-id строк таблицы в порядке отображения.
   */
  async readShownIds(tab: OwnerTab, calId: string, body: OwnerListBody): Promise<string[]> {
    const served = EcuProfileOwnerFilterPage.listRowIds(body).sort();
    return test.step(`Дождаться строк таблицы из ответа списка [вкладка=${tab}, calId=${calId}, строк=${served.length}]`, async () => {
      await this.loadingSpinner.waitFor({ state: 'detached', timeout: data.listTimeoutMs });
      let labels: string[] = [];
      // Таблица, отрисованная не по ответу, — не повод для тайм-аута: расхождение покажет мягкая
      // проверка строк под номером пункта Expected results.
      await expect(async () => {
        labels = await this.readShownLabels();
        const ids = labels.map((label) => label.split(' ')[0]).sort();
        expect(ids).toEqual(served);
      })
        .toPass({ timeout: data.listTimeoutMs })
        .catch(() => undefined);
      return labels;
    });
  }

  /**
   * Читает строки таблицы одним запросом к DOM: test-id папки или test-id профиля с признаком
   * расшаренности — значком "Uses left" в столбце "Owner".
   * @returns Подписи строк в порядке отображения.
   */
  async readShownLabels(): Promise<string[]> {
    const { folder, profile } = data.rowTestIdPrefix;
    const marks = data.ownerMarks;
    return this.contentRows.evaluateAll(
      (elements, args) =>
        elements.map((row) => {
          const testId = row.getAttribute('test-id') ?? '';
          if (testId.startsWith(args.folder) || !testId.startsWith(args.profile)) return testId;
          const shared = row.querySelector('app-ecu-profile-owner .uses-left') !== null;
          return `${testId} ${shared ? args.shared : args.own}`;
        }),
      { folder, profile, shared: marks.shared, own: marks.own },
    );
  }

  /**
   * Дожидается ответа списка и строк таблицы, которые он показал, и запоминает таблицу.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param listed Ожидание ответа API со списком папки.
   * @returns Загруженная таблица папки.
   */
  async readOwnerTable(
    tab: OwnerTab,
    calId: string,
    listed: Promise<Response>,
  ): Promise<OwnerTable> {
    const path = EcuProfileOwnerFilterPage.formatApiPath(tab, calId);
    const response = await test.step(`Дождаться списка папки [путь=${path}]`, () => listed);
    const owner = new URL(response.url()).searchParams.get('owner') ?? data.ownerAllParam;
    const body = (await response.json()) as OwnerListBody;
    const shownRows = await this.readShownIds(tab, calId, body);
    this.current = { tab, calId, owner, body, shownRows };
    return this.current;
  }

  /**
   * Открывает папку Cal ID на вкладке и дожидается её таблицы с сохранённым фильтром.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param query Строка запроса адреса папки (например, сортировка), по умолчанию пустая.
   * @returns Таблица папки.
   */
  async openOwnerFolder(tab: OwnerTab, calId: string, query = ''): Promise<OwnerTable> {
    const listed = this.trackOwnerList(tab, calId);
    await this.openRoute(`${data.routePrefix}${tab}/${calId}${query}`);
    const table = await this.readOwnerTable(tab, calId, listed);
    await this.waitFor(this.newItemButton);
    await this.waitFor(this.ownerControl);
    return table;
  }

  /**
   * Нажимает контрол "Owner" и выбирает пункт; если пункт уже активен, запроса нет и остаётся
   * таблица, загруженная последней.
   * @param tab Вкладка PUBLIC или DRAFT открытой папки.
   * @param calId Cal ID открытой папки.
   * @param option Пункт фильтра.
   * @returns Таблица папки с выбранным фильтром.
   */
  async selectOwnerOption(tab: OwnerTab, calId: string, option: OwnerOption): Promise<OwnerTable> {
    const { label, param } = data.ownerOptions[option];
    const shown =
      await test.step(`Прочитать подпись контрола Owner [локатор=${this.ownerControl}]`, async () =>
        (await this.ownerControl.innerText()).trim());
    const active = shown === label;
    const listed = active ? undefined : this.trackOwnerList(tab, calId, param);
    await this.click(this.ownerControl);
    await this.click(this.getOwnerItem(option));
    await this.waitFor(this.ownerDropdown.locator('app-dropdown-items-container.open'), 'detached');
    await this.checkText(this.ownerControl, new RegExp(`^\\s*${label}\\s*$`));
    if (listed) return this.readOwnerTable(tab, calId, listed);
    const previous = this.current;
    if (!previous || previous.tab !== tab || previous.calId !== calId || previous.owner !== param)
      throw new Error(
        `Пункт "${label}" уже активен, но загруженной таблицы ${tab}/${calId} с owner=${param} нет`,
      );
    return previous;
  }

  /**
   * Находит ссылку имени первого профиля таблицы: расшаренного (со значком "Uses left") или своего.
   * @param shared true — расшаренный профиль, false — собственный.
   * @returns Локатор ссылки имени профиля.
   */
  getOwnerProfileLink(shared: boolean): Locator {
    const usesLeft = this.page.locator('app-ecu-profile-owner .uses-left');
    return this.page
      .locator(`app-table-body-row[test-id^="${data.rowTestIdPrefix.profile}"]`)
      .filter(shared ? { has: usesLeft } : { hasNot: usesLeft })
      .locator('.profile-name-link');
  }

  /**
   * Открывает папку без фильтра "Owner" и прокруткой догружает все порции таблицы, собирая ответы
   * списка, которые запросила сама страница.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param targets Строки, до которых догрузить таблицу (папка открывается по имени по убыванию:
   *   засеянные профили "AAT-REAL …" и чужие расшаренные стоят в начале); без них — вся таблица.
   * @returns Содержимое папки, показанное в UI.
   */
  async readFullFolder(
    tab: OwnerTab,
    calId: string,
    targets: Locator[] = [],
  ): Promise<OwnerListBody> {
    const path = EcuProfileOwnerFilterPage.formatApiPath(tab, calId);
    const bodies: Array<Promise<OwnerListBody | undefined>> = [];
    /**
     * Запоминает тело ответа списка этой папки.
     * @param response Ответ страницы.
     */
    const collect = (response: Response) => {
      if (response.request().method() !== 'GET' || !response.ok()) return;
      if (new URL(response.url()).pathname !== path) return;
      bodies.push(
        response.json().then(
          (body) => body as OwnerListBody,
          () => undefined,
        ),
      );
    };
    this.page.on('response', collect);
    try {
      if (targets.length) {
        await this.openOwnerFolder(tab, calId, DESC_NAME_QUERY);
        for (const target of targets) await this.scrollToListRow(target);
      } else {
        await this.openOwnerFolder(tab, calId);
        // Строки с таким test-id нет: прокрутка догружает порции, пока список растёт.
        await this.scrollToListRow(
          this.page.locator(`app-table-body-row[test-id="${data.rowTestIdPrefix.profile}0"]`),
        );
      }
    } finally {
      this.page.off('response', collect);
    }
    const folders = new Map<number, { id: number; name: string }>();
    const profiles = new Map<number, { id: number; name: string; usesLeft?: number | null }>();
    for (const body of await Promise.all(bodies)) {
      for (const folder of body?.folders ?? []) folders.set(folder.id, folder);
      for (const profile of body?.profiles ?? []) profiles.set(profile.id, profile);
    }
    const full = { folders: [...folders.values()], profiles: [...profiles.values()] };
    this.unfiltered.set(`${tab}/${calId}`, full);
    return full;
  }

  /**
   * Формирует test-id строк папок и профилей списка.
   * @param body Ответ API со списком папки.
   * @returns test-id папок, затем профилей.
   */
  static listRowIds(body: OwnerListBody): string[] {
    return [
      ...(body.folders ?? []).map((folder) => `${data.rowTestIdPrefix.folder}${folder.id}`),
      ...(body.profiles ?? []).map((profile) => `${data.rowTestIdPrefix.profile}${profile.id}`),
    ];
  }

  /**
   * Формирует подписи строк списка в формате readShownLabels: test-id папки или test-id профиля
   * с признаком расшаренности (в ответе API у расшаренного профиля есть usesLeft).
   * @param body Ответ API со списком папки.
   * @returns Подписи папок, затем профилей.
   */
  static formatRowLabels(body: OwnerListBody): string[] {
    const marks = data.ownerMarks;
    return [
      ...(body.folders ?? []).map((folder) => `${data.rowTestIdPrefix.folder}${folder.id}`),
      ...(body.profiles ?? []).map(
        (profile) =>
          `${data.rowTestIdPrefix.profile}${profile.id} ${profile.usesLeft != null ? marks.shared : marks.own}`,
      ),
    ];
  }

  /**
   * Отбирает из полного списка то, что должен оставить фильтр: все папки и профили по владельцу.
   * @param body Полный список папки без фильтра.
   * @param option Пункт фильтра: расшаренные (есть usesLeft) или собственные (нет usesLeft).
   * @returns Отфильтрованный список.
   */
  static filterByOwner(body: OwnerListBody, option: OwnerOption): OwnerListBody {
    const shared = option === 'shared';
    return {
      folders: body.folders ?? [],
      profiles: (body.profiles ?? []).filter((profile) => (profile.usesLeft != null) === shared),
    };
  }

  /**
   * Мягко проверяет таблицу с фильтром по содержимому папки без фильтра, прочитанному в UI в
   * Preconditions: видны все папки (кроме папок других прогонов), профили только выбранного
   * владельца (значок "Uses left" в столбце "Owner"), и профили есть, если они есть у владельца.
   * @param table Таблица папки с фильтром.
   * @param option Пункт фильтра.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkOwnerRows(
    table: OwnerTable,
    option: OwnerOption,
    expectedResult: string,
  ): Promise<void> {
    const full = this.unfiltered.get(`${table.tab}/${table.calId}`);
    if (!full) throw new Error(`Нет содержимого ${table.tab}/${table.calId} без фильтра`);
    const { folder: folderPrefix, profile: profilePrefix } = data.rowTestIdPrefix;
    const ownFolders = new Set(data.draftFolderNames);
    const folders = (full.folders ?? [])
      .filter((item) => ownFolders.has(item.name) || !isOtherRunName(item.name))
      .map((item) => `${folderPrefix}${item.id}`);
    const ownerProfiles = (EcuProfileOwnerFilterPage.filterByOwner(full, option).profiles ?? [])
      .length;
    // Папки идут перед профилями и могут занять первые порции: догружаются порции до нужных папок
    // и первого профиля (ссылка имени — видимый элемент строки); без профилей — до конца таблицы.
    for (const id of folders)
      await this.scrollToListRow(
        this.page.locator(`app-table-body-row[test-id="${id}"]`).locator('.profile-name-link'),
      );
    await this.scrollToListRow(
      ownerProfiles > 0
        ? this.page
            .locator(`app-table-body-row[test-id^="${profilePrefix}"]`)
            .locator('.profile-name-link')
        : this.page.locator(`app-table-body-row[test-id="${profilePrefix}0"]`),
    );
    const rows = await this.readShownLabels();
    const shownIds = rows.map(readRowId);
    const mark = option === 'shared' ? data.ownerMarks.shared : data.ownerMarks.own;
    const profiles = rows.filter((label) => label.startsWith(profilePrefix));
    await this.recordCheck(
      `Проверить строки таблицы с фильтром Owner [вкладка=${table.tab}, calId=${table.calId}, фильтр=${option}]`,
      async () => {
        expect
          .soft(
            {
              missingFolders: folders.filter((id) => !shownIds.includes(id)),
              otherOwnerProfiles: profiles.filter((label) => !label.endsWith(` ${mark}`)),
              hasProfiles: profiles.length > 0,
            },
            `Строки ${table.tab}/${table.calId} с фильтром "${data.ownerOptions[option].label}"`,
          )
          .toEqual({ missingFolders: [], otherOwnerProfiles: [], hasProfiles: ownerProfiles > 0 });
      },
      expectedResult,
    );
  }

  /**
   * Мягко проверяет плейсхолдер пустой таблицы и отсутствие строк.
   * @param table Таблица папки с фильтром.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkEmptyPlaceholder(table: OwnerTable, expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить плейсхолдер пустой таблицы [вкладка=${table.tab}, calId=${table.calId}, ожидается=${data.placeholderText}]`,
      async () => {
        const where = `${table.tab}/${table.calId}`;
        await expect
          .soft(this.placeholderTitle, `Плейсхолдер ${where}`)
          .toHaveText(new RegExp(`^\\s*${data.placeholderText}\\s*$`));
        await expect.soft(this.contentRows, `Строки таблицы ${where}`).toHaveCount(0);
      },
      expectedResult,
    );
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и удаляет папки кейса этого варианта.
   */
  async deleteOwnerCaseFolders(): Promise<void> {
    const { body } = await this.openOwnerFolder('draft', data.calId);
    for (const name of data.draftFolderNames) {
      const count = (body.folders ?? []).filter((folder) => folder.name === name).length;
      for (let index = 0; index < count; index += 1) await this.deleteFolder(name);
    }
  }

  /**
   * Сбрасывает фильтр "Owner" значком очистки на вкладках PUBLIC и DRAFT папки Cal ID кейса.
   */
  async clearOwnerFilters(): Promise<void> {
    for (const tab of ['public', 'draft'] as const) {
      await this.openOwnerFolder(tab, data.calId);
      if ((await this.ownerClearIcon.count()) === 0) continue;
      const listed = this.trackOwnerList(tab, data.calId, data.ownerAllParam);
      await this.click(this.ownerClearIcon);
      await this.readOwnerTable(tab, data.calId, listed);
      await this.checkText(this.ownerControl, new RegExp(`^\\s*${data.ownerControlText}\\s*$`));
    }
  }

  /**
   * Проверяет в UI данные кейса: в папке кейса на PUBLIC есть папки, свои и расшаренные
   * профили, на DRAFT — папки и свои профили; во второй папке Cal ID нет
   * папок и расшаренных профилей ни на одной вкладке.
   */
  async assertOwnerCaseData(): Promise<void> {
    const problems: string[] = [];
    for (const tab of ['public', 'draft'] as const) {
      // Папки идут перед профилями: достаточно догрузить таблицу до своего и до расшаренного профиля.
      const body = await this.readFullFolder(
        tab,
        data.calId,
        tab === 'public'
          ? [this.getOwnerProfileLink(true), this.getOwnerProfileLink(false)]
          : [this.getOwnerProfileLink(false)],
      );
      const folders = (body.folders ?? []).length;
      const shared = EcuProfileOwnerFilterPage.filterByOwner(body, 'shared').profiles?.length ?? 0;
      const own = EcuProfileOwnerFilterPage.filterByOwner(body, 'created').profiles?.length ?? 0;
      if (folders < 1) problems.push(`${tab}/${data.calId}: нет вложенных папок`);
      if (tab === 'public' && (shared < 1 || own < 1))
        problems.push(`${tab}/${data.calId}: расшаренных профилей ${shared}, своих ${own}`);
      // Расшаренных черновиков через веб не создать (шаринг только публичных профилей), но свои
      // нужны, чтобы "Shared with me" на DRAFT было что скрыть.
      if (tab === 'draft' && own < 1) problems.push(`${tab}/${data.calId}: нет своих профилей`);
      const empty = await this.readFullFolder(tab, data.emptyCalId);
      const emptyFolders = (empty.folders ?? []).length;
      const emptyShared =
        EcuProfileOwnerFilterPage.filterByOwner(empty, 'shared').profiles?.length ?? 0;
      if (emptyFolders || emptyShared)
        problems.push(
          `${tab}/${data.emptyCalId}: папок ${emptyFolders}, расшаренных профилей ${emptyShared}`,
        );
    }
    if (problems.length) throw new Error(`Данные кейса ${data.caseId}: ${problems.join('; ')}`);
  }

  /**
   * Выполняет Preconditions: вход техником A, 2 папки кейса в корне DRAFT, проверка данных кейса
   * и открытая папка Cal ID на вкладке PUBLIC.
   */
  async prepareOwnerCase(): Promise<void> {
    await this.logIn();
    await this.deleteOwnerCaseFolders();
    for (const name of data.draftFolderNames) await this.createDraftFolder(name);
    await this.assertOwnerCaseData();
    await this.openOwnerFolder('public', data.calId);
  }

  /**
   * Сценарий AA-900281-001: "Shared with me" и "Created by me" фильтруют только ECU-профили,
   * папки остаются; во второй папке Cal ID без расшаренных профилей — плейсхолдер; то же на DRAFT.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnerFilter({
    ownerFilterPage: page,
    expectedResult,
  }: OwnerFilterFixtures): Promise<void> {
    const { calId, emptyCalId, expected } = data;
    // Шаги 1–2 на PUBLIC: "Owner" → "Shared with me" — проверка 2.1.
    await page.checkOwnerRows(
      await page.selectOwnerOption('public', calId, 'shared'),
      'shared',
      expected.shared,
    );
    // Шаг 3: "Created by me" — проверка 3.1.
    await page.checkOwnerRows(
      await page.selectOwnerOption('public', calId, 'created'),
      'created',
      expected.created,
    );
    // Шаг 4: вторая папка Cal ID, "Shared with me" — проверка 4.1.
    await page.openOwnerFolder('public', emptyCalId);
    await page.checkEmptyPlaceholder(
      await page.selectOwnerOption('public', emptyCalId, 'shared'),
      expected.empty,
    );

    // Шаг 5: шаги 1–4 на DRAFT — проверка 5.1 после каждого выбора. Фильтр общий для вкладок
    // (localStorage), поэтому "Shared with me" может быть уже активен: тогда остаётся загруженная таблица.
    await page.openOwnerFolder('draft', calId);
    await page.checkOwnerRows(
      await page.selectOwnerOption('draft', calId, 'shared'),
      'shared',
      expected.draft,
    );
    await page.checkOwnerRows(
      await page.selectOwnerOption('draft', calId, 'created'),
      'created',
      expected.draft,
    );
    await page.openOwnerFolder('draft', emptyCalId);
    await page.checkEmptyPlaceholder(
      await page.selectOwnerOption('draft', emptyCalId, 'shared'),
      expectedResult,
    );
  }
}
