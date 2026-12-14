import { expect, test, type Locator } from '@playwright/test';
import { ECU_PROFILE_BINARY_DOWNLOAD } from '../testdata/ecuProfileBinaryDownload.js';
import { ECU_PROFILE_EMPTY_CAL_ID as data } from '../testdata/ecuProfileEmptyCalId.js';
import { ECU_PROFILE_TAB_COUNTERS as tabs } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.js';

type EmptyCalIdFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileEmptyCalIdFixtures.js').test>[2]
>[0];

type ProfileTab = 'public' | 'draft';

/** Строка таблицы Cal ID: название папки и текст столбца "ECU Profiles". */
type CalIdRow = { calId: string; profiles: string };

/** Содержимое папки Cal ID из ответа списка: вложенные папки и профили. */
type FolderContent = { folders?: unknown[]; profiles?: unknown[] };

/** Раздел "ECU Profiles": выбор и открытие пустой папки Cal ID и её плейсхолдер. */
export class EcuProfileEmptyCalIdPage extends EcuProfileTabCountersPage {
  private emptyCalIds?: Record<ProfileTab, string>;

  private publicTotal = 0;

  /**
   * Находит плейсхолдер пустой папки Cal ID.
   * @returns Локатор компонента плейсхолдера.
   */
  get placeholder(): Locator {
    return this.page.locator('app-ecu-profile-explorer-empty-placeholder');
  }

  /**
   * Находит текст-описание вкладки в плейсхолдере (первый абзац).
   * @returns Локатор первого абзаца плейсхолдера.
   */
  get placeholderParagraph(): Locator {
    return this.placeholder.locator('.block .paragraph').first();
  }

  /**
   * Находит заголовок инструкции по созданию ECU-профилей.
   * @returns Локатор заголовка "To create … profile …:".
   */
  get instructionTitle(): Locator {
    return this.placeholder.locator('.title').filter({ hasText: data.instructionTitle }).first();
  }

  /**
   * Находит строки инструкции по созданию ECU-профилей.
   * @returns Локатор строк блока инструкции.
   */
  get instructionLines(): Locator {
    return this.placeholder
      .locator('.block')
      .filter({ has: this.page.locator('.title').filter({ hasText: data.instructionTitle }) })
      .locator('.paragraph > div');
  }

  /**
   * Возвращает пустые папки Cal ID, выбранные при подготовке.
   * @returns Cal ID пустой папки для каждой вкладки.
   */
  get selectedCalIds(): Record<ProfileTab, string> {
    if (!this.emptyCalIds)
      throw new Error('Пустые папки Cal ID не выбраны: подготовка не выполнена');
    return this.emptyCalIds;
  }

  /**
   * Находит строку таблицы по названию папки Cal ID.
   * @param calId Название папки.
   * @returns Локатор строки таблицы.
   */
  getCalIdRow(calId: string): Locator {
    return this.calIdRows.filter({
      has: this.page.locator('.calid-name').getByText(calId, { exact: true }),
    });
  }

  /**
   * Читает названия и значения "ECU Profiles" загруженных строк начиная с указанной.
   * @param from Индекс первой непрочитанной строки.
   * @returns Строки таблицы в порядке отображения.
   */
  async readRows(from: number): Promise<CalIdRow[]> {
    return test.step(`Прочитать строки Cal ID [начиная_с=${from}]`, async () => {
      const rows = await this.calIdRows.evaluateAll((elements) =>
        elements.map((element) => ({
          calId: element.querySelector('.calid-name')?.textContent?.trim() ?? '',
          profiles: (element.querySelector('.profiles-count')?.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim(),
        })),
      );
      return rows.slice(from);
    });
  }

  /**
   * Прокручивает таблицу на одну порцию бесконечной прокрутки.
   * @param loaded Число уже загруженных строк.
   */
  async scrollOnePortion(loaded: number): Promise<void> {
    await test.step(`Прокрутить список Cal ID [загружено=${loaded}]`, async () => {
      await expect(async () => {
        const lastRow = this.calIdRows.last();
        await lastRow.scrollIntoViewIfNeeded();
        const box = await lastRow.boundingBox();
        if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await this.page.mouse.wheel(0, tabs.scrollStepPx);
        await expect(this.calIdRows).not.toHaveCount(loaded, { timeout: tabs.scrollWaitMs });
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Проверяет по списку папки, что в папке Cal ID нет ни вложенных папок, ни профилей.
   * @param tab Вкладка папки.
   * @param calId Название папки.
   * @returns true, если папка пустая.
   */
  async readFolderEmptiness(tab: ProfileTab, calId: string): Promise<boolean> {
    return test.step(`Прочитать содержимое папки [вкладка=${tab}, CalId=${calId}]`, async () => {
      const url = new URL(
        `${tabs.api[tab]}/${encodeURIComponent(calId)}?${data.folderListQuery}`,
        ECU_PROFILE_BINARY_DOWNLOAD.credentials.baseUrl,
      );
      const response = await this.page.request.get(url.href, { timeout: data.loadTimeoutMs });
      if (!response.ok())
        throw new Error(`Содержимое папки ${calId} не загрузилось: ${response.status()}`);
      const body = (await response.json()) as FolderContent;
      return !body.folders?.length && !body.profiles?.length;
    });
  }

  /**
   * Находит первую по порядку таблицы папку Cal ID с 0 в столбце "ECU Profiles" без вложенных папок.
   * @param tab Открытая вкладка.
   * @param total Число папок вкладки (countTotal).
   * @returns Название найденной папки.
   */
  async findEmptyCalId(tab: ProfileTab, total: number): Promise<string> {
    for (let checked = 0; ;) {
      for (const row of await this.readRows(checked)) {
        if (
          data.zeroProfiles.test(row.profiles) &&
          (await this.readFolderEmptiness(tab, row.calId))
        )
          return row.calId;
        checked += 1;
      }
      if (checked >= total)
        throw new Error(
          `Подготовка: на вкладке ${tab} нет пустой папки Cal ID без вложенных папок`,
        );
      await this.scrollOnePortion(checked);
    }
  }

  /**
   * Прокручивает таблицу, пока строка папки не загрузится.
   * @param calId Название папки.
   * @param total Число папок вкладки (countTotal).
   */
  async scrollToCalId(calId: string, total: number): Promise<void> {
    for (
      let loaded = await this.calIdRows.count();
      !(await this.getCalIdRow(calId).count());
      loaded = await this.calIdRows.count()
    ) {
      if (loaded >= total) throw new Error(`Папка ${calId} не найдена среди ${total} строк`);
      await this.scrollOnePortion(loaded);
    }
  }

  /**
   * Открывает папку Cal ID на текущей вкладке нажатием на её название.
   * @param tab Открытая вкладка.
   * @param calId Название папки.
   * @param total Число папок вкладки (countTotal).
   */
  async openCalIdFolder(tab: ProfileTab, calId: string, total: number): Promise<void> {
    await this.scrollToCalId(calId, total);
    await this.click(this.getCalIdRow(calId).locator('.calid-name'));
    await test.step(`Дождаться открытия папки [вкладка=${tab}, CalId=${calId}]`, async () => {
      await this.page.waitForURL(
        (url) => decodeURIComponent(url.pathname) === `${data.routes.folder}/${tab}/${calId}`,
        { timeout: data.loadTimeoutMs },
      );
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, раздел "ECU Profiles", выбор первой пустой папки Cal ID
   * на вкладках PUBLIC и DRAFT и возврат на вкладку PUBLIC.
   */
  async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);

    const publicTotal = await this.openTab(this.getSidebarLink(tabs.routes.public), 'public');
    const publicCalId = await this.findEmptyCalId('public', publicTotal);
    const draftTotal = await this.openTab(this.getTab('draft'), 'draft');
    const draftCalId = await this.findEmptyCalId('draft', draftTotal);
    this.emptyCalIds = { public: publicCalId, draft: draftCalId };

    // Стартовая страница кейса — вкладка PUBLIC раздела "ECU Profiles".
    this.publicTotal = await this.openTab(this.getTab('public'), 'public');
  }

  /**
   * Проверяет блок инструкции по созданию ECU-профилей в плейсхолдере.
   * @param expectedResult Пункт Expected results, к которому относится проверка.
   */
  async checkInstruction(expectedResult: string): Promise<void> {
    await this.checkVisibility(this.instructionTitle, expectedResult);
    await this.checkMinimum(
      await this.instructionLines.count(),
      1,
      'строки инструкции по созданию ECU-профилей',
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900271-001: пустая папка Cal ID на вкладке PUBLIC, затем на вкладке DRAFT показывает
   * плейсхолдер своей вкладки и инструкцию по созданию ECU-профилей.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyCalIdPlaceholders({
    emptyCalIdPage: page,
    expectedResult,
  }: EmptyCalIdFixtures): Promise<void> {
    const { public: publicCalId, draft: draftCalId } = page.selectedCalIds;

    // Шаг 1: первая пустая папка Cal ID на вкладке "PUBLIC (N)".
    await page.openCalIdFolder('public', publicCalId, page.publicTotal);
    await page.checkText(
      page.placeholderParagraph,
      data.placeholderText.public,
      data.expected.publicPlaceholder,
    );
    await page.checkInstruction(data.expected.publicPlaceholder);

    // Шаг 2: первая пустая папка Cal ID на вкладке "DRAFT (M)".
    await page.openTab(page.getSidebarLink(tabs.routes.public), 'public');
    const draftTotal = await page.openTab(page.getTab('draft'), 'draft');
    await page.openCalIdFolder('draft', draftCalId, draftTotal);
    await page.checkInstruction(data.expected.draftPlaceholder);
    await page.checkText(page.placeholderParagraph, data.placeholderText.draft, expectedResult);
  }
}
