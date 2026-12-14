import { test, type Locator } from '@playwright/test';
import { FIRMWARE_SIDE_PANEL as data } from '../testdata/firmwareSidePanel.js';
import { FirmwareAgentTabsPage } from './FirmwareAgentTabsPage.js';

type FirmwareSidePanelFixtures = Parameters<
  Parameters<typeof import('../testdata/firmwareSidePanelFixtures.js').test>[2]
>[0];

/** Раздел "FIRMWARE INFO" боковой панели (1.1). */
export type FirmwareInfoView = {
  title: string;
  labels: string[];
  version: string;
  emptyFields: string[];
};

/**
 * Боковая панель прошивки раздела "Firmware Versions" администратора AA:
 * "FIRMWARE INFO", "PRIVATE COMMENTS", "RELEASE NOTES". Вход и вкладки — от FirmwareAgentTabsPage.
 */
export class FirmwareSidePanelPage extends FirmwareAgentTabsPage {
  /**
   * Находит строки списка прошивок.
   * @returns Локатор строк таблицы.
   */
  get firmwareRows(): Locator {
    return this.page.locator('app-table-body-row.firmware-row');
  }

  /**
   * Находит выбранную строку (её прошивка открыта в боковой панели).
   * @returns Локатор выбранной строки.
   */
  get selectedRow(): Locator {
    return this.page.locator('app-table-body-row.firmware-row.selected');
  }

  /**
   * Находит боковую панель со сведениями прошивки.
   * @returns Локатор панели.
   */
  get sidePanel(): Locator {
    return this.page
      .locator('app-table-view-details')
      .filter({ has: this.page.locator('app-firmware-details') });
  }

  /**
   * Находит пары "поле — значение" раздела "FIRMWARE INFO".
   * @returns Локатор пар.
   */
  get infoPairs(): Locator {
    return this.sidePanel.locator('app-firmware-details app-pair');
  }

  /**
   * Находит заголовок раздела "FIRMWARE INFO".
   * @returns Локатор заголовка.
   */
  get infoTitle(): Locator {
    return this.sidePanel.locator('app-panel-header .title').first();
  }

  /**
   * Находит заголовки разделов заметок: "PRIVATE COMMENTS" и "RELEASE NOTES".
   * @returns Локатор заголовков в порядке на экране.
   */
  get notesTitles(): Locator {
    return this.sidePanel.locator(
      '.firmware-details__panel-private-comments app-panel-header .title, ' +
        '.firmware-details__panel-release-notes app-panel-header .title',
    );
  }

  /**
   * Preconditions: вход администратором, раздел "Firmware Versions", выбрана вкладка
   * "AUTO AGENT 3", список прошивок загружен.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.waitFor(this.activeTabLinks.first());
    if (!(await this.readActiveTabs()).includes(data.tab)) await this.click(this.findTab(data.tab));
    await this.waitFor(this.findTab(data.tab, this.activeTabLinks));
    await this.waitFor(this.firmwareRows.first());
  }

  /**
   * Шаг 1: нажимает первую строку таблицы и дожидается боковой панели.
   * @returns Номер версии нажатой строки.
   */
  async openFirstFirmware(): Promise<string> {
    const firstRow = this.firmwareRows.first();
    const version =
      await test.step(`Прочитать версию первой строки [вкладка=${data.tab}]`, async () =>
        (await firstRow.locator('.firmware-number-name').innerText()).trim());
    await this.click(firstRow.locator('app-table-body-cell').first());
    await this.waitFor(this.infoPairs.first());
    return version;
  }

  /**
   * Читает раздел "FIRMWARE INFO" боковой панели.
   * @returns Заголовок, поля, значение "Version" и поля без значения.
   */
  async readFirmwareInfo(): Promise<FirmwareInfoView> {
    return test.step(`Прочитать раздел боковой панели [раздел=${data.sections.firmwareInfo}]`, async () => {
      const pairs = await this.infoPairs.evaluateAll((nodes) =>
        nodes.map((node) => ({
          label: (node.querySelector('app-pair-key') as HTMLElement | null)?.innerText.trim() ?? '',
          value:
            (node.querySelector('app-pair-content') as HTMLElement | null)?.innerText.trim() ?? '',
        })),
      );
      return {
        title: (await this.infoTitle.innerText()).trim(),
        labels: pairs.map(({ label }) => label),
        version: pairs.find(({ label }) => label === data.versionLabel)?.value ?? '',
        emptyFields: pairs.filter(({ value }) => !value).map(({ label }) => label),
      };
    });
  }

  /**
   * Читает заголовки разделов заметок боковой панели.
   * @returns Заголовки в порядке на экране.
   */
  async readNotesSections(): Promise<string[]> {
    return test.step(`Прочитать разделы заметок [локатор=${this.notesTitles}]`, async () =>
      (await this.notesTitles.allInnerTexts()).map((title) => title.trim()));
  }

  /** Cleanup: закрывает боковую панель повторным нажатием выбранной строки. */
  override async cleanCase(): Promise<void> {
    if ((await this.selectedRow.count()) === 0) return;
    await this.click(this.selectedRow.locator('app-table-body-cell').first());
    await this.waitFor(this.sidePanel, 'detached');
  }

  /**
   * Сценарий AA-901158-001: первая строка вкладки "AUTO AGENT 3" открывает боковую панель
   * со сведениями прошивки.
   * @param fixtures Подготовленный раздел "Firmware Versions" и текст ожидаемого результата.
   */
  static async checkFirmwareSidePanel({
    firmwareSidePanelPage: page,
    expectedResult,
  }: FirmwareSidePanelFixtures): Promise<void> {
    // Шаг 1: нажать первую строку таблицы на вкладке "AUTO AGENT 3".
    const version = await page.openFirstFirmware();
    // 1.1: раздел "FIRMWARE INFO" показывает Version, Date created, Firmware key, Firmware type, Status.
    await page.checkDeepEqual(
      await page.readFirmwareInfo(),
      {
        title: data.sections.firmwareInfo,
        labels: data.fieldLabels,
        version,
        emptyFields: [],
      },
      data.expected.firmwareInfo,
    );
    // 1.2: отображаются разделы "PRIVATE COMMENTS" и "RELEASE NOTES".
    await page.checkDeepEqual(
      await page.readNotesSections(),
      [data.sections.privateComments, data.sections.releaseNotes],
      data.expected.notes,
      expectedResult,
    );
  }
}
