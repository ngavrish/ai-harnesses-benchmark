import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  DEMO_REPEAT_CREATION as data,
  type DemoRepeatTechnician,
} from '../testdata/demoRepeatCreation.js';
import { DemoLinkDisclaimerPage } from './DemoLinkDisclaimerPage.js';

type DemoRepeatCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/demoRepeatCreationFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения: 'i' — без учёта регистра (заглавные буквы рисует CSS).
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Сессия техника в корневой папке Cal ID: визард "+ New" > "View demo" с выбором baseline-профиля и
 * конфигурации по названию и страница "ECU EDITOR" demo-профиля с окном "DISCLAIMER".
 */
export class DemoRepeatCreationPage extends DemoLinkDisclaimerPage {
  /**
   * Связывает страницу кейса с браузерной страницей сессии техника.
   * @param page Браузерная страница сессии.
   * @param technician Техник сессии: A или B.
   */
  constructor(
    page: Page,
    readonly technician: DemoRepeatTechnician,
  ) {
    super(page);
  }

  /**
   * Находит кнопку "+ New" корневой папки Cal ID.
   * @returns Локатор кнопки добавления.
   */
  get addButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит заголовок портала страницы.
   * @returns Локатор заголовка ("ECU EDITOR" в редакторе; заглавные рисует CSS).
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title .single-title');
  }

  /**
   * Находит конфигурацию активного шага по названию.
   * @param name Название конфигурации.
   * @returns Локатор строки; выбранная строка получает класс check.
   */
  findConfigItem(name: string): Locator {
    return this.wizardStep.locator('.list-item._config').filter({
      has: this.page.locator('.list-item__config-name', { hasText: buildExactPattern(name) }),
    });
  }

  /**
   * Выполняет вход техником сессии и выбирает портал TECHNICIAN.
   */
  async logInTechnician(): Promise<void> {
    const { baseUrl } = data.credentials;
    const { email, password } = data.credentials[this.technician];
    await test.step(`Открыть форму входа [учётная_запись=${this.technician}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [учётная_запись=${this.technician}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Находит показанное всплывающее уведомление стенда (например, "ECU Profile shared").
   * @returns Локатор уведомления в правом верхнем углу.
   */
  get notificationPopup(): Locator {
    return this.page.locator('app-notification-info.showed');
  }

  /**
   * Регистрирует закрытие всплывающих уведомлений: их присылают действия других тестов на общих
   * учётках, и уведомление перекрывает дропдаун "+ New".
   */
  async registerNotificationClosing(): Promise<void> {
    const popup = this.notificationPopup;
    await test.step(`Включить закрытие всплывающих уведомлений [локатор=${popup}]`, () =>
      this.page.addLocatorHandler(popup, async (shown) => {
        await this.click(shown.locator('.notification__close'));
      }));
  }

  /**
   * Выполняет Preconditions сессии: вход техником и корневая папка тестового Cal ID.
   */
  async prepareSession(): Promise<void> {
    await this.registerNotificationClosing();
    await this.logInTechnician();
    await this.openRoute(data.routes.calIdRoot);
    // "+ New" имеет нулевой размер, пока папка загружается (на стенде 5 с и дольше).
    await test.step(`Дождаться кнопки добавления [локатор=${this.addButton}]`, () =>
      this.addButton.waitFor({ state: 'visible', timeout: data.loginTimeoutMs }));
  }

  /**
   * Нажимает "+ New", выбирает "View demo" и дожидается данных визарда, без которых "Next" шага 1
   * игнорируется.
   */
  async openViewDemo(): Promise<void> {
    await this.click(this.addButton);
    await this.clickViewDemo();
    await this.waitForStep(data.stepTitles.vehicles);
    await this.waitForWizardLoaded();
  }

  /**
   * Выбирает baseline-профиль на шаге "2. Select demo binary".
   * @param name Название baseline-профиля.
   */
  async selectBinary(name: string): Promise<void> {
    const item = this.findBinaryItem(name);
    await this.click(item);
    await this.waitFor(item.and(this.page.locator('.selected')));
  }

  /**
   * Выбирает конфигурацию на шаге "3. Select configuration".
   * @param name Название конфигурации.
   */
  async selectConfig(name: string): Promise<void> {
    const item = this.findConfigItem(name);
    await this.click(item);
    await this.waitFor(item.and(this.page.locator('.check')));
  }

  /**
   * Нажимает "Open" шага "4. View demo" и дожидается адреса ECU Editor demo-профиля.
   */
  async openDemo(): Promise<void> {
    await this.waitForStep(data.stepTitles.viewDemo);
    await this.click(this.findWizardButton('Open'));
    await test.step(`Дождаться открытия demo-профиля [адрес=${data.editorUrlPattern}]`, () =>
      this.page.waitForURL(data.editorUrlPattern, { timeout: data.openTimeoutMs }));
  }

  /**
   * Читает ID demo-профиля из адреса ECU Editor.
   * @returns ID demo-профиля либо NaN, если адрес не ECU Editor.
   */
  readDemoProfileId(): number {
    const match = data.editorUrlPattern.exec(this.page.url());
    return match ? Number(match[1]) : Number.NaN;
  }

  /**
   * Выполняет Preconditions первой сессии: demo-профиль из baseline-профиля A и конфигурации A.
   * @returns Сохранённый адрес ECU Editor и ID demo-профиля.
   */
  async createFirstDemo(): Promise<{ url: string; id: number }> {
    await this.openViewDemo();
    await this.clickNext();
    await this.waitForStep(data.stepTitles.binary);
    await this.selectBinary(data.baselines.a);
    await this.clickNext();
    await this.waitForStep(data.stepTitles.configuration);
    await this.selectConfig(data.configs.a);
    await this.clickNext();
    await this.openDemo();
    await this.waitFor(this.disclaimer);
    return { url: this.page.url(), id: this.readDemoProfileId() };
  }

  /**
   * Уводит сессию на пустую вкладку браузера (стартовая страница первой сессии).
   */
  async openBlankPage(): Promise<void> {
    await test.step(`Открыть пустую вкладку [адрес=${data.routes.blank}]`, async () => {
      await this.page.goto(data.routes.blank);
    });
  }

  /**
   * Переходит по сохранённому адресу ECU Editor demo-профиля.
   * @param url Сохранённый адрес ECU Editor.
   */
  async openSavedEditor(url: string): Promise<void> {
    await test.step(`Открыть сохранённый адрес ECU Editor [адрес=${url}]`, async () => {
      await this.page.goto(url, { timeout: data.openTimeoutMs });
    });
  }

  /**
   * Проверяет, что пункт списка шага визарда доступен: он один и отображается.
   * @param item Локатор плашки baseline-профиля или строки конфигурации.
   * @param expectedResult Пункт Expected results.
   */
  async checkListed(item: Locator, expectedResult: string): Promise<void> {
    await this.checkElementCount(item, 1, expectedResult);
    await this.checkVisibility(item, expectedResult);
  }

  /**
   * Проверяет "ECU EDITOR" нового demo-профиля с окном "DISCLAIMER", открытый в той же вкладке.
   * @param otherIds ID ранее созданных demo-профилей, от которых должен отличаться новый.
   * @param expectedResult Пункт Expected results.
   * @param finalExpectedResult Текст итогового шага теста для последней проверки пункта.
   * @returns ID открытого demo-профиля.
   */
  async checkNewDemoOpened(
    otherIds: number[],
    expectedResult: string,
    finalExpectedResult = expectedResult,
  ): Promise<number> {
    await this.checkUrl(this.page, data.editorUrlPattern, {}, expectedResult);
    await this.checkEqual(
      this.page.context().pages().length,
      1,
      'число вкладок сессии после "Open"',
      expectedResult,
    );
    const demoId = this.readDemoProfileId();
    await this.checkPattern(
      String(demoId),
      /^[1-9]\d*$/,
      'ID demo-профиля в адресе',
      expectedResult,
    );
    for (const otherId of otherIds) {
      await this.checkEqual(
        demoId === otherId,
        false,
        `совпадение ID demo-профиля ${demoId} с ранее созданным ${otherId}`,
        expectedResult,
      );
    }
    await this.checkTitle(this.page, data.documentTitle, 'заголовок документа', expectedResult);
    await this.checkText(
      this.portalTitle,
      buildExactPattern(data.editorTitle, 'i'),
      expectedResult,
    );
    await this.checkText(
      this.disclaimerTitle,
      buildExactPattern(data.disclaimerTitle, 'i'),
      finalExpectedResult,
    );
    return demoId;
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor во всех сессиях ("Cancel" дисклеймера); пустые вкладки и
   * закрытые страницы пропускаются.
   * @param sessions Сессии техников кейса.
   */
  static async closeAllEditors(sessions: DemoRepeatCreationPage[]): Promise<void> {
    await cleanUpAll(
      sessions.map((session) => async () => {
        if (session.page.isClosed()) return;
        await session.cleanUpCase();
      }),
    );
  }

  /**
   * Сценарий AA-900459-001: сохранённый адрес demo-профиля снова открывает ECU Editor с "DISCLAIMER";
   * техник A создаёт второй demo-профиль из baseline-профиля B и конфигурации B, техник B независимо
   * создаёт demo-профиль из baseline-профиля A и конфигурации A.
   * @param fixtures Три подготовленные сессии, сохранённый адрес и текст ожидаемого результата.
   */
  static async checkRepeatDemoCreation({
    demoRepeatSessions: { firstA, secondA, techB, savedUrl, firstDemoId },
    expectedResult,
  }: DemoRepeatCreationFixtures): Promise<void> {
    // Шаг 1: первая сессия техника A переходит по сохранённому адресу.
    await firstA.openSavedEditor(savedUrl);
    await firstA.checkUrl(firstA.page, savedUrl, {}, data.expected.savedUrl);
    await firstA.checkTitle(
      firstA.page,
      data.documentTitle,
      'заголовок документа',
      data.expected.savedUrl,
    );
    await firstA.checkText(
      firstA.portalTitle,
      buildExactPattern(data.editorTitle, 'i'),
      data.expected.savedUrl,
    );
    await firstA.checkText(
      firstA.disclaimerTitle,
      buildExactPattern(data.disclaimerTitle, 'i'),
      data.expected.savedUrl,
    );

    // Шаги 2–4: вторая сессия техника A — "+ New", "View demo", "Next".
    await secondA.openViewDemo();
    await secondA.clickNext();
    await secondA.checkText(
      secondA.wizardStepTitle,
      buildExactPattern(data.stepTitles.binary, 'i'),
      data.expected.firstBinaries,
    );
    await secondA.checkListed(
      secondA.findBinaryItem(data.baselines.a),
      data.expected.firstBinaries,
    );
    await secondA.checkListed(
      secondA.findBinaryItem(data.baselines.b),
      data.expected.firstBinaries,
    );

    // Шаги 5–6: baseline-профиль B, "Next".
    await secondA.selectBinary(data.baselines.b);
    await secondA.clickNext();
    await secondA.checkText(
      secondA.wizardStepTitle,
      buildExactPattern(data.stepTitles.configuration, 'i'),
      data.expected.firstConfigs,
    );
    await secondA.checkListed(secondA.findConfigItem(data.configs.a), data.expected.firstConfigs);
    await secondA.checkListed(secondA.findConfigItem(data.configs.b), data.expected.firstConfigs);

    // Шаги 7–9: конфигурация B, "Next", "Open".
    await secondA.selectConfig(data.configs.b);
    await secondA.clickNext();
    await secondA.openDemo();
    const secondDemoId = await secondA.checkNewDemoOpened(
      [firstDemoId],
      data.expected.firstSecondDemo,
    );

    // Шаги 10–12: сессия техника B — "+ New", "View demo", "Next".
    await techB.openViewDemo();
    await techB.clickNext();
    await techB.checkText(
      techB.wizardStepTitle,
      buildExactPattern(data.stepTitles.binary, 'i'),
      data.expected.secondBinary,
    );
    await techB.checkListed(techB.findBinaryItem(data.baselines.a), data.expected.secondBinary);

    // Шаги 13–14: baseline-профиль A, "Next".
    await techB.selectBinary(data.baselines.a);
    await techB.clickNext();
    await techB.checkText(
      techB.wizardStepTitle,
      buildExactPattern(data.stepTitles.configuration, 'i'),
      data.expected.secondConfig,
    );
    await techB.checkListed(techB.findConfigItem(data.configs.a), data.expected.secondConfig);

    // Шаги 15–17: конфигурация A, "Next", "Open".
    await techB.selectConfig(data.configs.a);
    await techB.clickNext();
    await techB.openDemo();
    await techB.checkNewDemoOpened(
      [firstDemoId, secondDemoId],
      data.expected.secondDemo,
      expectedResult,
    );
  }
}
