import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { DEMO_ACCEPT_LAYOUT as data } from '../testdata/demoAcceptLayout.w7.js';
import { DEMO_LINK_DISCLAIMER as demo } from '../testdata/demoLinkDisclaimer.js';
import { expect } from '../ui/failureEvidence.js';
import { DemoLinkDisclaimerPage } from './DemoLinkDisclaimerPage.w7.js';

type DemoAcceptLayoutFixtures = Parameters<
  Parameters<typeof import('../testdata/demoAcceptLayoutFixtures.w7.js').test>[2]
>[0];

/** Раскладка ECU Editor: области экрана с числом элементов и округлённым боксом [x, y, w, h]. */
export type EditorLayout = {
  regions: Record<string, { count: number; box: number[] }>;
  header: { exit: number[]; menu: number[]; exitLeftOfMenu: boolean };
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor demo-профиля после принятия дисклеймера и ECU Editor обычного профиля "AAT-REAL ECMTCM 1"
 * (вторая вкладка) для сравнения раскладки; подготовка и уборка кейса AA-900754-001.
 */
export class DemoAcceptLayoutPage extends DemoLinkDisclaimerPage {
  /** Вкладка ECU Editor обычного профиля. */
  private regularEditor: Page | undefined;

  /**
   * Возвращает вкладку ECU Editor обычного профиля.
   * @returns Браузерная страница редактора.
   */
  get regularEditorPage(): Page {
    if (!this.regularEditor) throw new Error('ECU Editor обычного профиля не открыт');
    return this.regularEditor;
  }

  /**
   * Находит кнопку "Accept" дисклеймера.
   * @returns Локатор кнопки.
   */
  get disclaimerAcceptButton(): Locator {
    return this.disclaimer
      .locator('.modal-footer button')
      .filter({ hasText: formatExactText(data.acceptButton) });
  }

  /**
   * Находит кнопку меню профиля в шапке ECU Editor.
   * @param page Вкладка редактора.
   * @returns Локатор кнопки с именем профиля.
   */
  findProfileMenuButton(page: Page): Locator {
    return page.locator(data.headerControls.menu);
  }

  /**
   * Находит видимые пункты меню профиля (скрытые Revision history / Comparison mode — ng-hide).
   * @param page Вкладка редактора.
   * @returns Локатор видимых пунктов меню.
   */
  findVisibleMenuItems(page: Page): Locator {
    return page.locator('.ecu-editor-main-menu .dropdown-menu li:visible');
  }

  /**
   * Находит пункт меню профиля по названию.
   * @param page Вкладка редактора.
   * @param name Название пункта.
   * @returns Локатор пункта меню.
   */
  findMenuItem(page: Page, name: string): Locator {
    return page
      .locator('.ecu-editor-main-menu .dropdown-menu li')
      .filter({ hasText: formatExactText(name) });
  }

  /**
   * Находит корни дерева мап редактора.
   * @param page Вкладка редактора.
   * @returns Локатор заголовков корней дерева.
   */
  findMapRoots(page: Page): Locator {
    return page.locator('.root-catalog .nav-menu-header-container');
  }

  /**
   * Дожидается элемента редактора с тайм-аутом загрузки редактора.
   * @param locator Локатор элемента.
   */
  async waitForEditorElement(locator: Locator): Promise<void> {
    await test.step(`Дождаться элемента редактора [локатор=${locator}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
  }

  /**
   * Находит строки таблицы папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки обычного профиля "AAT-REAL ECMTCM 1" по точному имени.
   * @returns Локатор строк таблицы.
   */
  get regularProfileRows(): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.regularProfileName),
      }),
    });
  }

  /**
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.tableRows;
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.rowPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает папку Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию и догружает порции
   * до строки профиля; если порция оборвалась и строки нет, папка открывается заново.
   * @param row Строка профиля.
   */
  async openFolderAtRow(row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(data.publicFolderRoute);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в папке ${data.calId} (public): ${row}`);
  }

  /**
   * Находит id обычного профиля "AAT-REAL ECMTCM 1": строка профиля в папке Cal ID вкладки PUBLIC,
   * id — из атрибута test-id строки.
   * @returns Идентификатор профиля.
   */
  async findRegularProfileId(): Promise<number> {
    const rows = this.regularProfileRows;
    await this.openFolderAtRow(rows);
    // Одноимённые профили сделали бы эталон случайным.
    await this.checkElementCount(rows, 1);
    const testId = await this.getAttribute(rows, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
  }

  /**
   * Открывает обычный профиль в ECU Editor во второй вкладке и дожидается дерева мап и меню профиля.
   */
  async openRegularProfileInEditor(): Promise<void> {
    const id = await this.findRegularProfileId();
    const editor = await this.page.context().newPage();
    this.regularEditor = editor;
    const url = new URL(`${data.editorRoute}${id}`, this.page.url()).href;
    await test.step(`Открыть ECU Editor обычного профиля [id=${id}]`, () =>
      editor.goto(url, { timeout: data.editorTimeoutMs }));
    await this.waitForEditorElement(this.findMapRoots(editor).first());
    await this.waitForEditorElement(
      this.findProfileMenuButton(editor).filter({
        hasText: formatExactText(data.regularProfileName),
      }),
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, demo-профиль создан и его адрес записан (дисклеймер
   * создания закрыт "Cancel"), обычный профиль "AAT-REAL ECMTCM 1" открыт в ECU Editor.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openRegularProfileInEditor();
  }

  /**
   * Читает раскладку ECU Editor: боксы областей экрана и положение кнопок шапки.
   * @param page Вкладка редактора.
   * @returns Раскладка редактора.
   */
  async readEditorLayout(page: Page): Promise<EditorLayout> {
    return test.step(`Прочитать раскладку редактора [адрес=${page.url()}]`, () =>
      page.evaluate(
        ({ regions, header }) => {
          /**
           * Читает округлённый бокс первого элемента по селектору.
           * @param selector CSS-селектор области.
           * @returns [x, y, w, h] или пустой массив, если элемента нет.
           */
          const getBox = (selector: string): number[] => {
            const rect = document.querySelector(selector)?.getBoundingClientRect();
            return rect ? [rect.x, rect.y, rect.width, rect.height].map(Math.round) : [];
          };
          const exit = getBox(header.exit);
          const menu = getBox(header.menu);
          return {
            regions: Object.fromEntries(
              regions.map((selector) => [
                selector,
                { count: document.querySelectorAll(selector).length, box: getBox(selector) },
              ]),
            ),
            header: {
              exit: [exit[1] ?? -1, exit[3] ?? -1],
              menu: [menu[1] ?? -1, menu[3] ?? -1, (menu[0] ?? 0) + (menu[2] ?? 0)],
              exitLeftOfMenu: (exit[0] ?? Infinity) < (menu[0] ?? -Infinity),
            },
          };
        },
        { regions: data.layoutRegions, header: data.headerControls },
      ));
  }

  /**
   * Выполняет шаг 2: нажимает "Accept" и дожидается закрытия дисклеймера и загрузки редактора.
   */
  async confirmDisclaimer(): Promise<void> {
    await this.click(this.disclaimerAcceptButton);
    await test.step(`Дождаться закрытия дисклеймера [кнопка=${data.acceptButton}]`, () =>
      this.disclaimer.waitFor({ state: 'detached', timeout: data.editorTimeoutMs }));
    await this.waitForEditorElement(this.findMapRoots(this.page).first());
    await this.waitForEditorElement(this.findProfileMenuButton(this.page));
  }

  /**
   * Открывает меню профиля: редактор после загрузки обрабатывает клики с задержкой, поэтому клик
   * повторяется, только пока меню закрыто (повторный клик по открытому меню закрыл бы его).
   * @param page Вкладка редактора.
   */
  async openProfileMenu(page: Page): Promise<void> {
    const button = this.findProfileMenuButton(page);
    const items = this.findVisibleMenuItems(page);
    await test.step(`Открыть меню профиля [локатор=${button}]`, () =>
      expect(async () => {
        if ((await items.count()) === 0) await button.click();
        await items.first().waitFor({ state: 'visible', timeout: data.menuAttemptMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Читает тексты видимых пунктов открытого меню профиля.
   * @param page Вкладка редактора.
   * @returns Названия пунктов меню.
   */
  async readMenuItems(page: Page): Promise<string[]> {
    const items = this.findVisibleMenuItems(page);
    return test.step(`Прочитать пункты меню профиля [локатор=${items}]`, async () =>
      (await items.allInnerTexts()).map((text) => text.trim()));
  }

  /**
   * Выходит из demo-профиля кнопкой "Exit", если demo-редактор открыт без дисклеймера.
   */
  async closeDemoWithExit(): Promise<void> {
    if (!new URL(this.page.url()).pathname.startsWith(demo.editorPathPrefix)) return;
    if (await this.disclaimer.isVisible()) return;
    const exit = this.page.locator(data.headerControls.exit);
    if (!(await exit.isVisible())) return;
    await this.click(exit);
    await test.step(`Дождаться выхода из редактора [путь=${demo.editorPathPrefix}]`, () =>
      this.page.waitForURL((url) => !url.pathname.startsWith(demo.editorPathPrefix), {
        timeout: data.editorTimeoutMs,
      }));
  }

  /**
   * Закрывает вкладку ECU Editor обычного профиля (профиль public — изменений нет).
   */
  async closeRegularEditor(): Promise<void> {
    const editor = this.regularEditor;
    this.regularEditor = undefined;
    if (editor && !editor.isClosed()) await editor.close();
  }

  /**
   * Выполняет Cleanup: выход из demo-профиля кнопкой "Exit" (или "Cancel" открытого дисклеймера) и
   * закрытие вкладки обычного профиля.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeDemoWithExit(),
      () => super.cleanUpCase(),
      () => this.closeRegularEditor(),
    ]);
  }

  /**
   * Сценарий AA-900754-001: записанная ссылка на demo-профиль, дисклеймер принят — открыт demo-профиль
   * с раскладкой обычного профиля; в меню профиля только "Release notes" и "Switch configuration",
   * на кнопке меню — "Demo ECU Profile".
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkDemoAcceptLayout({
    demoAcceptLayoutPage: demoPage,
    expectedResult,
  }: DemoAcceptLayoutFixtures): Promise<void> {
    const expected = data.expected.demoOpened;
    // Эталон раскладки — обычный профиль, открытый в Preconditions.
    const regularLayout = await demoPage.readEditorLayout(demoPage.regularEditorPage);

    // Шаг 1: записанная прямая ссылка на demo-профиль.
    const record = await demoPage.openRecordedLink();
    await demoPage.waitFor(demoPage.disclaimer);
    // Шаг 2: "Accept".
    await demoPage.confirmDisclaimer();

    // 2.1: открыт demo-профиль.
    await demoPage.checkElementCount(demoPage.disclaimer, 0, expected);
    await demoPage.checkUrl(demoPage.page, record.url, {}, expected);
    await demoPage.checkText(
      demoPage.findProfileMenuButton(demoPage.page),
      formatExactText(data.demoProfileTitle),
      expected,
    );
    // 2.1: раскладка такая же, как у обычного профиля.
    const demoLayout = await demoPage.readEditorLayout(demoPage.page);
    await demoPage.checkDeepEqual(
      demoLayout,
      regularLayout,
      `раскладка demo-профиля и "${data.regularProfileName}"`,
      expected,
    );
    // 2.1: в меню профиля нет пунктов обычного профиля, остаются только два пункта.
    await demoPage.openProfileMenu(demoPage.page);
    for (const name of data.absentMenuItems) {
      await demoPage.checkElementCount(demoPage.findMenuItem(demoPage.page, name), 0, expected);
    }
    await demoPage.checkDeepEqual(
      await demoPage.readMenuItems(demoPage.page),
      data.demoMenuItems,
      'видимые пункты меню demo-профиля',
      expectedResult,
    );
  }
}
