import { expect, test, type Locator } from '@playwright/test';
import { ECU_PROFILE_EMPTY_CAL_ID as data } from '../testdata/ecuProfileEmptyCalId.w5.js';
import { ECU_PROFILE_TAB_COUNTERS as tabs } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.w5-1.js';

type EmptyCalIdFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileEmptyCalIdFixtures.w5.js').test>[2]
>[0];

type ProfileTab = 'public' | 'draft';

/** Строка таблицы Cal ID: название папки и текст столбца "ECU Profiles". */
type CalIdRow = { calId: string; profiles: string };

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
   * Находит строки содержимого открытой папки Cal ID: вложенные папки и профили.
   * @returns Локатор строк таблицы, кроме строк списка Cal ID.
   */
  get folderContentRows(): Locator {
    return this.page.locator('app-table-body-row:not([test-id^="cal_id_"])');
  }

  /**
   * Открывает папку Cal ID нажатием на её название и читает с экрана, есть ли в ней вложенные папки
   * или профили.
   * @param tab Открытая вкладка.
   * @param calId Название папки.
   * @param total Число папок вкладки (countTotal).
   * @returns true, если папка пустая.
   */
  async readFolderEmptiness(tab: ProfileTab, calId: string, total: number): Promise<boolean> {
    await this.openCalIdFolder(tab, calId, total);
    return test.step(`Прочитать содержимое папки [вкладка=${tab}, CalId=${calId}]`, async () => {
      // Папка отрисована, когда показана первая строка содержимого или плейсхолдер пустой папки.
      await this.folderContentRows
        .first()
        .or(this.placeholder)
        .first()
        .waitFor({ timeout: data.loadTimeoutMs });
      return (await this.folderContentRows.count()) === 0;
    });
  }

  /**
   * Возвращается из папки на вкладку и догружает прокруткой строки Cal ID до указанного числа.
   * @param tab Вкладка, на которую нужно вернуться.
   * @param loaded Сколько строк Cal ID должно быть загружено.
   */
  async openTabAgain(tab: ProfileTab, loaded: number): Promise<void> {
    await this.openTab(this.getSidebarLink(tabs.routes.public), 'public');
    if (tab === 'draft') await this.openTab(this.getTab('draft'), 'draft');
    for (let shown = await this.calIdRows.count(); shown < loaded;) {
      await this.scrollOnePortion(shown);
      shown = await this.calIdRows.count();
    }
  }

  /**
   * Находит первую по порядку таблицы папку Cal ID с 0 в столбце "ECU Profiles" без вложенных папок:
   * папки с 0 открываются по очереди, содержимое читается с экрана.
   * @param tab Открытая вкладка.
   * @param total Число папок вкладки (countTotal).
   * @returns Название найденной папки.
   */
  async findEmptyCalId(tab: ProfileTab, total: number): Promise<string> {
    for (let checked = 0; ;) {
      let reopened = false;
      for (const row of await this.readRows(checked)) {
        checked += 1;
        if (!data.zeroProfiles.test(row.profiles)) continue;
        if (await this.readFolderEmptiness(tab, row.calId, total)) return row.calId;
        // В папке есть вложенные папки: вернуться к списку и продолжить со следующей строки.
        await this.openTabAgain(tab, Math.min(checked + 1, total));
        reopened = true;
        break;
      }
      if (checked >= total)
        throw new Error(
          `Подготовка: на вкладке ${tab} нет пустой папки Cal ID без вложенных папок`,
        );
      if (!reopened) await this.scrollOnePortion(checked);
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
    // Пустая папка открыта при выборе, а вкладок внутри папки нет: возврат через боковое меню.
    await this.openTab(this.getSidebarLink(tabs.routes.public), 'public');
    const draftTotal = await this.openTab(this.getTab('draft'), 'draft');
    const draftCalId = await this.findEmptyCalId('draft', draftTotal);
    this.emptyCalIds = { public: publicCalId, draft: draftCalId };

    // Стартовая страница кейса — вкладка PUBLIC раздела "ECU Profiles".
    this.publicTotal = await this.openTab(this.getSidebarLink(tabs.routes.public), 'public');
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
