import { test, type BrowserType, type Locator, type Page } from '@playwright/test';
import { DEMO_RESTART_DISCLAIMER as data } from '../testdata/demoRestartDisclaimer.js';
import { DemoReloadDisclaimerPage } from './DemoReloadDisclaimerPage.js';

type DemoRestartDisclaimerFixtures = Parameters<
  Parameters<typeof import('../testdata/demoRestartDisclaimerFixtures.js').test>[2]
>[0];

/** Браузер с постоянным профилем пользователя: его можно закрыть полностью и открыть снова. */
export type DemoBrowserProfile = { browserType: BrowserType; profileDir: string };

/**
 * ECU Editor demo-профиля в отдельном браузере с постоянным профилем пользователя: дисклеймер, полное
 * закрытие браузера и повторное открытие ссылки в новом браузере с тем же профилем.
 */
export class DemoRestartDisclaimerPage extends DemoReloadDisclaimerPage {
  /** Страница браузера, открытого заново на шаге 3. */
  private reopened: DemoRestartDisclaimerPage | undefined;

  /**
   * Связывает страницу кейса со страницей браузера с постоянным профилем.
   * @param page Страница браузера.
   * @param profile Тип браузера и каталог профиля пользователя.
   */
  constructor(
    page: Page,
    private readonly profile: DemoBrowserProfile,
  ) {
    super(page);
  }

  /**
   * Запускает браузер с постоянным профилем пользователя и возвращает страницу кейса в его окне.
   * @param profile Тип браузера и каталог профиля пользователя.
   * @returns Страница кейса в новом браузере.
   */
  static async launchBrowser(profile: DemoBrowserProfile): Promise<DemoRestartDisclaimerPage> {
    return test.step(`Открыть браузер [профиль=${data.profileDirName}]`, async () => {
      const context = await profile.browserType.launchPersistentContext(profile.profileDir, {
        headless: true,
      });
      const page = context.pages()[0] ?? (await context.newPage());
      return new DemoRestartDisclaimerPage(page, profile);
    });
  }

  /**
   * Находит поле email формы входа.
   * @returns Локатор поля.
   */
  get loginEmailInput(): Locator {
    return this.page.locator(data.loginEmailSelector);
  }

  /**
   * Выполняет шаг 2: закрывает браузер полностью — все окна и сам процесс браузера.
   * @returns Закрыта ли страница с дисклеймером.
   */
  async closeBrowser(): Promise<boolean> {
    return test.step(`Закрыть браузер полностью [профиль=${data.profileDirName}]`, async () => {
      await this.page.context().close();
      return this.page.isClosed();
    });
  }

  /**
   * Выполняет шаг 3: открывает браузер снова с тем же профилем пользователя, при необходимости входит
   * техником A и открывает записанную прямую ссылку на demo-профиль.
   * @returns Страница кейса в открытом заново браузере.
   */
  async openRecordedLinkAfterRestart(): Promise<DemoRestartDisclaimerPage> {
    const reopened = await DemoRestartDisclaimerPage.launchBrowser(this.profile);
    this.reopened = reopened;
    reopened.record = this.record;
    await reopened.openRecordedLink();
    await reopened.waitFor(reopened.disclaimer.or(reopened.loginEmailInput));
    if (await reopened.loginEmailInput.isVisible()) {
      await reopened.logIn();
      await reopened.openRecordedLink();
    }
    return reopened;
  }

  /**
   * Выполняет Cleanup: закрывает дисклеймер кнопкой "Cancel" в открытом браузере и закрывает браузеры кейса.
   */
  async cleanUpBrowsers(): Promise<void> {
    try {
      const current = this.reopened ?? this;
      if (!current.page.isClosed()) await current.cleanUpCase();
    } finally {
      for (const pageObject of [this, this.reopened]) {
        if (pageObject && !pageObject.page.isClosed()) await pageObject.page.context().close();
      }
    }
  }

  /**
   * Сценарий AA-900752-001: прямая ссылка на demo-профиль показывает дисклеймер; после полного закрытия
   * и повторного открытия браузера дисклеймер по той же ссылке отображается снова.
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkDemoRestartDisclaimer({
    demoRestartDisclaimerPage: demoPage,
    expectedResult,
  }: DemoRestartDisclaimerFixtures): Promise<void> {
    // Шаг 1: записанная прямая ссылка, дисклеймер не закрывается.
    const record = await demoPage.openRecordedLink();
    await demoPage.checkUrl(demoPage.page, record.url, {}, data.expected.opened);
    await demoPage.checkDisclaimer(data.expected.opened);
    // Шаг 2: браузер закрывается полностью.
    const closed = await demoPage.closeBrowser();
    await demoPage.checkEqual(closed, true, 'окно браузера с дисклеймером закрыто');
    // Шаг 3: браузер открыт снова, при необходимости выполнен вход, открыта та же ссылка.
    const reopened = await demoPage.openRecordedLinkAfterRestart();
    await reopened.checkUrl(reopened.page, record.url, {}, data.expected.reopened);
    await reopened.checkDisclaimer(data.expected.reopened, expectedResult);
  }
}
