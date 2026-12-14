import { test } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.w5-2.js';
import { ECU_PROFILE_CAN_DISCLAIMER_CANCEL as data } from '../testdata/ecuProfileCanDisclaimerCancel.w5.js';
import { EcuProfileCanDisclaimerPage } from './EcuProfileCanDisclaimerPage.w5-1.js';

type CanDisclaimerCancelFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanDisclaimerCancelFixtures.w5-1.js').test>[2]
>[0];

/**
 * Кнопка "Cancel" окна "Disclaimer" (AA-900374-001): собственная копия "AA-900374 CAN", открытый
 * "Disclaimer" поверх вкладки INFO и чтение флага CanCommandDisclaimerAccepted компании техника.
 */
export class EcuProfileCanDisclaimerCancelPage extends EcuProfileCanDisclaimerPage {
  /**
   * Читает флаг CanCommandDisclaimerAccepted компании техника, не трогая основную вкладку: открывает
   * текущую страницу в новой вкладке той же сессии и берёт поле из ответа GET operation/info, который
   * при загрузке отправляет само приложение. Тело читается внутри предиката, пока ответ ещё доступен.
   * @returns Значение company.canCommandDisclaimerAccepted.
   */
  async readDisclaimerAcceptedFlag(): Promise<unknown> {
    const path = data.sessionInfoPath;
    const url = this.page.url();
    return test.step(`Прочитать флаг CanCommandDisclaimerAccepted [путь=${path}]`, async () => {
      const tab = await this.page.context().newPage();
      try {
        let flag: unknown;
        let status = 0;
        const loaded = tab.waitForResponse(
          async (response) => {
            if (response.request().method() !== 'GET') return false;
            if (new URL(response.url()).pathname !== path) return false;
            status = response.status();
            if (!response.ok()) return true;
            const info = (await response.json()) as {
              company?: { canCommandDisclaimerAccepted?: unknown };
            };
            flag = info.company?.canCommandDisclaimerAccepted;
            return true;
          },
          { timeout: table.slowResponseTimeoutMs },
        );
        loaded.catch(() => undefined);
        await tab.goto(url, { timeout: table.slowResponseTimeoutMs });
        await loaded;
        if (status < 200 || status >= 300) throw new Error(`GET ${path}: HTTP ${status}`);
        return flag;
      } finally {
        await tab.close();
      }
    });
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900374 CAN" в DRAFT, флаг компании равен 0, вкладка INFO
   * копии и открытое окно "Disclaimer" после попытки перейти к CAN-командам.
   */
  async prepareCanDisclaimerCancelCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копия AA-900374 CAN';
    this.caseProfileCopyId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'вкладка INFO копии';
    await this.openDraftProfileInfo(this.caseProfileCopyId);
    this.preparationStage = 'флаг CanCommandDisclaimerAccepted = 0';
    await this.checkEqual(
      await this.readDisclaimerAcceptedFlag(),
      data.flagNotAccepted,
      'CanCommandDisclaimerAccepted компании до шага',
    );
    this.preparationStage = 'окно Disclaimer';
    await this.click(this.canCommandsTab);
    await this.checkVisibility(this.disclaimerTitle);
    await this.checkText(this.disclaimerTitle, /^\s*Disclaimer\s*$/);
  }

  /**
   * Сценарий AA-900374-001: нажать "Cancel" в окне "Disclaimer".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanDisclaimerCancel({
    canDisclaimerCancelPage: page,
    expectedResult,
  }: CanDisclaimerCancelFixtures): Promise<void> {
    // Шаг 1: нажать кнопку "Cancel".
    await page.click(page.disclaimerCancelButton);

    // Проверка 1.1: модальное окно "Disclaimer" закрывается.
    await page.checkElementCount(page.disclaimerTitle, 0, data.expected.closed);
    await page.checkElementCount(page.disclaimerCancelButton, 0, data.expected.closed);

    // Проверка 1.2: техник остаётся на вкладке INFO страницы профиля, CAN-команды не открыты.
    await page.checkText(page.activeProfileTab, table.infoTabText, data.expected.staysOnInfo);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.caseProfileCopyId}/info(\\?.*)?$`),
      {},
      data.expected.staysOnInfo,
    );
    await page.checkElementCount(page.addCommandButton, 0, data.expected.staysOnInfo);

    // Проверка 1.3: CanCommandDisclaimerAccepted компании остаётся равным 0.
    const flag = await page.readDisclaimerAcceptedFlag();
    await page.checkEqual(
      flag,
      data.flagNotAccepted,
      'CanCommandDisclaimerAccepted компании после Cancel',
      expectedResult,
    );
  }
}
