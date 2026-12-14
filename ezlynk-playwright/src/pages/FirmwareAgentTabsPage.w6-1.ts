import { test, type Locator, type Page } from '@playwright/test';
import { FIRMWARE_AGENT_TABS as data } from '../testdata/firmwareAgentTabs.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type FirmwareAgentTabsFixtures = Parameters<
  Parameters<typeof import('../testdata/firmwareAgentTabsFixtures.w6-1.js').test>[2]
>[0];

/** Вкладка кейса: имя без счётчика и номер устройства. */
type AgentTab = { name: string; hardwareVersion: number };

/** Ответ списка прошивок вкладки (первая порция). */
type FirmwareList = { records: { versionNumber: number; hardwareVersion: number }[] };

/** Состояние раздела после выбора вкладки. */
export type AgentTabView = {
  activeTabs: string[];
  path: string;
  listDevices: number[];
  versions: string[];
};

/**
 * Убирает счётчик записей из видимой подписи вкладки: "AUTO AGENT 1 (90)" → "AUTO AGENT 1".
 * @param label Текст вкладки.
 * @returns Имя вкладки.
 */
function formatTabName(label: string): string {
  return label.replace(/\s*\(\d+\)\s*$/, '').trim();
}

/**
 * Экранирует спецсимволы для регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в RegExp.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Раздел "Firmware Versions" администратора AA: вкладки "AUTO AGENT 3/2/1" и список прошивок. */
export class FirmwareAgentTabsPage extends WebPageObject {
  /** Вкладка, выбранная до шагов кейса (Preconditions); её возвращает Cleanup. */
  private initialTab = '';

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит вкладки раздела.
   * @returns Локатор всех вкладок.
   */
  get tabLinks(): Locator {
    return this.page.locator('app-routed-tabs-group app-routed-tab a.tab');
  }

  /**
   * Находит выбранные вкладки раздела.
   * @returns Локатор вкладок с признаком выбора.
   */
  get activeTabLinks(): Locator {
    return this.page.locator('app-routed-tabs-group app-routed-tab a.tab.active');
  }

  /**
   * Находит номера версий в строках списка прошивок.
   * @returns Локатор номеров версий.
   */
  get versionNames(): Locator {
    return this.page.locator('app-table-body-row.firmware-row .firmware-number-name');
  }

  /**
   * Находит вкладку по имени без счётчика.
   * @param name Имя вкладки.
   * @param locator Набор вкладок для поиска.
   * @returns Локатор вкладки.
   */
  findTab(name: string, locator: Locator = this.tabLinks): Locator {
    return locator.filter({
      hasText: new RegExp(`^\\s*${formatRegExpLiteral(name)}(\\s*\\(\\d+\\))?\\s*$`, 'i'),
    });
  }

  /** Выполняет вход администратором AA и дожидается раздела "Firmware Versions". */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться раздела Firmware Versions [путь=${data.routes.firmware}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.firmware), {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Читает имена выбранных вкладок.
   * @returns Имена вкладок с признаком выбора, без счётчиков.
   */
  async readActiveTabs(): Promise<string[]> {
    return (await this.activeTabLinks.allInnerTexts()).map(formatTabName);
  }

  /**
   * Preconditions: вход администратором, раздел "Firmware Versions" со списком прошивок;
   * фиксирует исходную выбранную вкладку.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.waitFor(this.activeTabLinks.first());
    await this.waitFor(this.versionNames.first());
    const [initialTab] = await this.readActiveTabs();
    if (!initialTab) throw new Error('В разделе "Firmware Versions" нет выбранной вкладки');
    this.initialTab = initialTab;
    for (const tab of [data.tabs.agent1, data.tabs.agent2])
      await this.waitFor(this.findTab(tab.name));
  }

  /**
   * Открывает вкладку и дожидается её списка прошивок, затем читает состояние раздела.
   * @param tab Вкладка шага кейса.
   * @returns Выбранные вкладки, путь страницы, устройства и версии списка; эталон списка с сервера.
   */
  async openAgentTab(tab: AgentTab): Promise<{ view: AgentTabView; expected: AgentTabView }> {
    const listPath = `${data.api.list}${tab.hardwareVersion}`;
    const response = this.page.waitForResponse(
      (r) => {
        const url = new URL(r.url());
        return (
          r.request().method() === 'GET' &&
          url.pathname === listPath &&
          url.searchParams.get('skip') === '0'
        );
      },
      { timeout: data.loginTimeoutMs },
    );
    await this.click(this.findTab(tab.name));
    const list =
      await test.step(`Дождаться списка прошивок вкладки [запрос=${listPath}]`, async () =>
        (await (await response).json()) as FirmwareList);
    const apiVersions = list.records.map(({ versionNumber }) => String(versionNumber));
    const [firstVersion] = apiVersions;
    if (firstVersion)
      await this.waitFor(
        this.versionNames.filter({ hasText: new RegExp(`^\\s*${firstVersion}\\s*$`) }).first(),
      );
    return test.step(`Прочитать вкладку и список прошивок [вкладка=${tab.name}]`, async () => ({
      view: {
        activeTabs: await this.readActiveTabs(),
        path: new URL(this.page.url()).pathname,
        listDevices: [...new Set(list.records.map(({ hardwareVersion }) => hardwareVersion))],
        versions: (await this.versionNames.allInnerTexts()).map((v) => v.trim()),
      },
      expected: {
        activeTabs: [tab.name],
        path: `${data.routes.firmware}${tab.hardwareVersion}`,
        listDevices: [tab.hardwareVersion],
        versions: apiVersions,
      },
    }));
  }

  /** Cleanup: возвращает исходную выбранную вкладку. */
  async cleanCase(): Promise<void> {
    if (!this.initialTab) return;
    if ((await this.readActiveTabs()).includes(this.initialTab)) return;
    await this.click(this.findTab(this.initialTab));
    await this.waitFor(this.findTab(this.initialTab, this.activeTabLinks));
  }

  /**
   * Сценарий AA-901154-001: вкладки "AUTO AGENT 1" и "AUTO AGENT 2" выбираются и показывают
   * свой список прошивок.
   * @param fixtures Подготовленный раздел "Firmware Versions" и текст ожидаемого результата.
   */
  static async checkAgentTabsSwitch({
    firmwareAgentTabsPage: page,
    expectedResult,
  }: FirmwareAgentTabsFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "AUTO AGENT 1".
    const agent1 = await page.openAgentTab(data.tabs.agent1);
    // 1.1: выбрана "AUTO AGENT 1", отображается её список прошивок.
    await page.checkDeepEqual(agent1.view, agent1.expected, data.expected.agent1);
    // Шаг 2: открыть вкладку "AUTO AGENT 2".
    const agent2 = await page.openAgentTab(data.tabs.agent2);
    // 2.1: выбрана "AUTO AGENT 2", отображается её список прошивок.
    await page.checkDeepEqual(agent2.view, agent2.expected, data.expected.agent2, expectedResult);
  }
}
