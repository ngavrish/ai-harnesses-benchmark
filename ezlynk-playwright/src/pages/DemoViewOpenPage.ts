import { test, type Locator, type Page } from '@playwright/test';
import { DEMO_VIEW_OPEN as data } from '../testdata/demoViewOpen.js';
import { DemoLinkDisclaimerPage } from './DemoLinkDisclaimerPage.js';

type DemoViewOpenFixtures = Parameters<
  Parameters<typeof import('../testdata/demoViewOpenFixtures.js').test>[2]
>[0];

type FolderKind = (typeof data.folderKinds)[number];

/** Ответ API списка папки Cal ID. */
type FolderList = {
  countTotal: number;
  profiles: { id: number }[];
  folders: { id: number }[];
};

/** Содержимое корневых папок Cal ID и всех подпапок. */
export type FolderTree = { folderCount: number; profileIds: number[] };

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения: 'i' — без учёта регистра (заглавные буквы рисует CSS).
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`, flags);
}

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Визард "View demo" строки Cal ID (шаги 3–4), ECU Editor demo-профиля с дисклеймером и папки Cal ID
 * в новой вкладке.
 */
export class DemoViewOpenPage extends DemoLinkDisclaimerPage {
  /** Путь страницы, с которой запущен визард (URL возврата). */
  private launchPath = '';

  /** Вкладка с папками Cal ID (шаг 2). */
  private folderPage: Page | undefined;

  /**
   * Находит текст активного шага визарда.
   * @returns Локатор тела шага.
   */
  get wizardBody(): Locator {
    return this.wizardStep.locator('app-modal-body');
  }

  /**
   * Находит заголовок портала ECU Editor.
   * @returns Локатор заголовка страницы.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title .single-title');
  }

  /**
   * Находит кнопку подвала дисклеймера по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  findDisclaimerButton(text: string): Locator {
    return this.disclaimer
      .locator('.modal-footer button')
      .filter({ hasText: buildExactPattern(text) });
  }

  /**
   * Находит кнопку-крестик дисклеймера.
   * @returns Локатор иконки закрытия в шапке окна.
   */
  get disclaimerCloseIcon(): Locator {
    return this.disclaimer.locator('.modal-header img');
  }

  /**
   * Выполняет Preconditions: вход техником A; на вкладке PUBLIC 3dot строки Cal ID → "View demo";
   * визард пройден до шага "3. Select configuration" с выбранным baseline-профилем и конфигурацией ECM
   * Default; путь страницы запуска записан как URL возврата.
   */
  async prepareCase(): Promise<void> {
    await this.prepareSession('public');
    this.launchPath = new URL(this.page.url()).pathname;
    await this.click(this.calIdMenuButton);
    await this.clickViewDemo();
    await this.waitForWizardLoaded();
    await this.clickNext();
    await this.waitForStep(data.stepTitles.binary);
    await this.click(this.findBinaryItem(data.baseline));
    await this.clickNext();
    await this.waitForStep(data.stepTitles.configuration);
    await this.click(this.defaultConfig);
    await this.waitFor(this.defaultConfig.and(this.page.locator('.check')));
  }

  /**
   * Выполняет шаг 2 (первая часть): нажимает "Open" и дожидается ECU Editor demo-профиля.
   * @returns Число вкладок браузера до нажатия "Open".
   */
  async openDemo(): Promise<number> {
    const tabsBefore = this.page.context().pages().length;
    await this.click(this.findWizardButton(data.openButton));
    await test.step(`Дождаться открытия demo-профиля [путь=${data.editorPathPattern}]`, () =>
      this.page.waitForURL((url) => data.editorPathPattern.test(url.pathname), {
        timeout: data.openTimeoutMs,
      }));
    await this.waitFor(this.disclaimer);
    return tabsBefore;
  }

  /**
   * Читает ID demo-профиля из адреса ECU Editor.
   * @returns ID demo ECU-профиля.
   */
  readDemoId(): number {
    const match = data.editorPathPattern.exec(new URL(this.page.url()).pathname);
    if (!match) throw new Error(`Адрес не ECU Editor demo-профиля: ${this.page.url()}`);
    return Number(match[1]);
  }

  /**
   * Формирует ожидаемый адрес ECU Editor: {сервер}/wp/ecueditor/{ID}?ecuProfileReturnUrl={путь запуска}.
   * @param demoId ID demo ECU-профиля.
   * @returns Регулярное выражение точного адреса.
   */
  buildEditorUrlPattern(demoId: number): RegExp {
    const origin = new URL(this.page.url()).origin;
    const returnUrl = encodeURIComponent(this.launchPath);
    return new RegExp(
      `^${formatRegExpLiteral(`${origin}/wp/ecueditor/${demoId}?ecuProfileReturnUrl=${returnUrl}`)}$`,
    );
  }

  /**
   * Открывает в новой вкладке корневую папку Cal ID на вкладках PUBLIC и DRAFT раздела "ECU Profiles".
   * @returns Новая вкладка браузера.
   */
  async openFolderTab(): Promise<Page> {
    const folderPage = await test.step(`Открыть новую вкладку [CalId=${data.calId}]`, () =>
      this.page.context().newPage());
    this.folderPage = folderPage;
    const origin = new URL(this.page.url()).origin;
    for (const kind of data.folderKinds) {
      const route = `/wp/ecuProfile/list/${kind}/${data.calId}`;
      await test.step(`Открыть корневую папку Cal ID [путь=${route}]`, async () => {
        const listed = folderPage.waitForResponse(
          (response) =>
            response.url().includes(`${data.listApi}/${kind}/${data.calId}?`) && response.ok(),
          { timeout: data.listTimeoutMs },
        );
        await folderPage.goto(new URL(route, origin).href, { timeout: data.openTimeoutMs });
        await listed;
      });
    }
    return folderPage;
  }

  /**
   * Читает одну папку Cal ID целиком (все страницы списка).
   * @param folderPage Вкладка с сессией техника.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param folderId ID подпапки; null — корневая папка Cal ID.
   * @returns ID профилей и подпапок папки.
   */
  async readFolder(
    folderPage: Page,
    kind: FolderKind,
    folderId: number | null,
  ): Promise<{ profileIds: number[]; folderIds: number[] }> {
    const origin = new URL(this.page.url()).origin;
    const profileIds: number[] = [];
    const folderIds: number[] = [];
    let skip = 0;
    for (;;) {
      const folderQuery = folderId === null ? '' : `&folderId=${folderId}`;
      const url = `${origin}${data.listApi}/${kind}/${data.calId}?${data.listQuery}&skip=${skip}&take=${data.listPageSize}${folderQuery}`;
      const response = await folderPage.request.get(url, { timeout: data.listTimeoutMs });
      // Чужие прогоны удаляют свои подпапки параллельно: удалённая подпапка отвечает 400/404 и
      // demo-профиль содержать не может. Корневая папка Cal ID обязана читаться.
      if (folderId !== null && data.vanishedFolderStatuses.includes(response.status())) {
        return { profileIds, folderIds };
      }
      if (!response.ok()) throw new Error(`Список папки не получен: ${response.status()} ${url}`);
      const list = (await response.json()) as FolderList;
      profileIds.push(...list.profiles.map((profile) => profile.id));
      folderIds.push(...list.folders.map((folder) => folder.id));
      const received = list.profiles.length + list.folders.length;
      skip += received;
      if (received === 0 || skip >= list.countTotal) break;
    }
    return { profileIds, folderIds };
  }

  /**
   * Обходит корневые папки Cal ID (PUBLIC и DRAFT) и все их подпапки в новой вкладке.
   * @param folderPage Вкладка с сессией техника.
   * @returns Число прочитанных папок и ID всех профилей в них.
   */
  async walkCalIdFolders(folderPage: Page): Promise<FolderTree> {
    return test.step(`Прочитать папки Cal ID [CalId=${data.calId}, вкладки=${data.folderKinds.join(', ')}]`, async () => {
      const queue: { kind: FolderKind; folderId: number | null }[] = data.folderKinds.map(
        (kind) => ({ kind, folderId: null }),
      );
      const seen = new Set<string>();
      const profileIds = new Set<number>();
      let folderCount = 0;
      while (queue.length > 0) {
        const batch = queue.splice(0, data.listConcurrency);
        const results = await Promise.all(
          batch.map(async (item) => ({
            kind: item.kind,
            ...(await this.readFolder(folderPage, item.kind, item.folderId)),
          })),
        );
        for (const result of results) {
          folderCount += 1;
          result.profileIds.forEach((id) => profileIds.add(id));
          for (const folderId of result.folderIds) {
            const key = `${result.kind}:${folderId}`;
            if (seen.has(key)) continue;
            seen.add(key);
            queue.push({ kind: result.kind, folderId });
          }
        }
      }
      return { folderCount, profileIds: [...profileIds] };
    });
  }

  /**
   * Открывает в новой вкладке адрес страницы профиля по ID demo-профиля.
   * @param folderPage Вкладка с сессией техника.
   * @param demoId ID demo ECU-профиля.
   */
  async openProfilePage(folderPage: Page, demoId: number): Promise<void> {
    const route = `${data.profileInfoRoute}/${demoId}/info`;
    await test.step(`Открыть страницу профиля [путь=${route}]`, async () => {
      await folderPage.goto(new URL(route, this.page.url()).href, { timeout: data.openTimeoutMs });
      await folderPage
        .waitForURL(data.notFoundPattern, { timeout: data.openTimeoutMs })
        .catch(() => undefined);
    });
  }

  /**
   * Выполняет Cleanup: закрывает вкладку папок; закрывает ECU Editor кнопкой "Cancel" дисклеймера,
   * а если редактор не открыт — визард.
   */
  async cleanUpCase(): Promise<void> {
    const folderPage = this.folderPage;
    if (folderPage && !folderPage.isClosed()) {
      await test.step(`Закрыть вкладку папок [CalId=${data.calId}]`, () => folderPage.close());
    }
    if (await this.disclaimer.isVisible()) {
      await this.closeDisclaimer();
      return;
    }
    await this.closeWizard();
  }

  /**
   * Сценарий AA-900456-001: "Next" на шаге 3 открывает шаг "4. View demo"; "Open" открывает demo-профиль
   * в ECU Editor той же вкладки с дисклеймером; demo-профиль не появляется в папках Cal ID.
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkDemoViewOpen({
    demoViewOpenPage: demoPage,
    expectedResult,
  }: DemoViewOpenFixtures): Promise<void> {
    // Шаг 1: "Next".
    await demoPage.clickNext();
    await demoPage.checkText(
      demoPage.wizardStepTitle,
      buildExactPattern(data.stepTitles.viewDemo, 'i'),
      data.expected.viewDemo,
    );
    await demoPage.checkText(
      demoPage.wizardBody,
      buildExactPattern(data.viewDemoText),
      data.expected.viewDemo,
    );
    await demoPage.checkVisibility(
      demoPage.findWizardButton(data.openButton),
      data.expected.viewDemo,
    );

    // Шаг 2: "Open".
    const tabsBefore = await demoPage.openDemo();
    const demoId = demoPage.readDemoId();
    await demoPage.checkUrl(
      demoPage.page,
      demoPage.buildEditorUrlPattern(demoId),
      {},
      data.expected.editor,
    );
    await demoPage.checkEqual(
      demoPage.page.context().pages().length,
      tabsBefore,
      'число вкладок браузера после "Open"',
      data.expected.editor,
    );
    await demoPage.checkText(
      demoPage.portalTitle,
      buildExactPattern(data.editorTitle, 'i'),
      data.expected.editor,
    );
    await demoPage.checkVisibility(demoPage.disclaimer, data.expected.disclaimer);
    await demoPage.checkText(
      demoPage.disclaimerTitle,
      buildExactPattern(data.disclaimer.title),
      data.expected.disclaimer,
    );
    await demoPage.checkText(
      demoPage.disclaimerContent,
      buildExactPattern(data.disclaimer.text),
      data.expected.disclaimer,
    );
    await demoPage.checkVisibility(
      [
        demoPage.findDisclaimerButton(data.disclaimer.cancel),
        demoPage.findDisclaimerButton(data.disclaimer.accept),
        demoPage.disclaimerCloseIcon,
      ],
      data.expected.buttons,
    );

    // Шаг 2: новая вкладка — корневая папка Cal ID и её подпапки.
    const folderPage = await demoPage.openFolderTab();
    const tree = await demoPage.walkCalIdFolders(folderPage);
    await demoPage.checkMinimum(
      tree.folderCount,
      data.folderKinds.length,
      'число прочитанных папок Cal ID',
      data.expected.absent,
    );
    await demoPage.checkEqual(
      tree.profileIds.includes(demoId),
      false,
      `demo-профиль ${demoId} среди профилей корневых папок Cal ID и подпапок`,
      data.expected.absent,
    );
    await demoPage.openProfilePage(folderPage, demoId);
    await demoPage.checkUrl(folderPage, data.notFoundPattern, {}, expectedResult);
  }
}
