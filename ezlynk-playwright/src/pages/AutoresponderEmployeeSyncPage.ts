import { type BrowserContext, type Page } from '@playwright/test';
import { AUTORESPONDER_EMPLOYEE_SYNC as data } from '../testdata/autoresponderEmployeeSync.js';
import { AUTORESPONDER_TECH_SYNC } from '../testdata/autoresponderTechSync.js';
import { expect } from '../uiFixtures.js';
import { AutoresponderTechSyncPage } from './AutoresponderTechSyncPage.js';

type AutoresponderEmployeeSyncFixtures = Parameters<
  Parameters<typeof import('../testdata/autoresponderEmployeeSyncFixtures.js').test>[2]
>[0];

/**
 * Окно "AUTORESPONDER" панели "CHATS" в трёх браузерных сессиях: техник A и два его эмплои.
 * Локаторы, вход, открытие и сохранение окна — из {@link AutoresponderTechSyncPage}.
 */
export class AutoresponderEmployeeSyncPage extends AutoresponderTechSyncPage {
  /** Контекст браузера второго эмплои. */
  private secondEmployeeContext: BrowserContext | undefined;
  /** Страница второго эмплои. */
  private secondEmployeePage: Page | undefined;

  /**
   * Возвращает страницу второго эмплои.
   * @returns Страница сессии второго эмплои техника A.
   */
  get secondEmployee(): Page {
    if (!this.secondEmployeePage) throw new Error('Сессия второго эмплои не открыта');
    return this.secondEmployeePage;
  }

  /**
   * Выполняет Preconditions: техник A входит и сбрасывает автоответчик (пустое "MESSAGE", выключен),
   * затем оба эмплои входят в отдельных браузерах; во всех сессиях открыта панель "CHATS".
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    this.secondEmployeeContext = await this.browser.newContext({ viewport: data.viewport });
    this.secondEmployeePage = await this.secondEmployeeContext.newPage();
    await this.logIn(this.secondEmployeePage, data.secondEmployee);
  }

  /**
   * Закрывает браузеры обоих эмплои.
   */
  override async closeSession(): Promise<void> {
    const context = this.secondEmployeeContext;
    this.secondEmployeeContext = undefined;
    this.secondEmployeePage = undefined;
    try {
      if (context) await context.close();
    } finally {
      await super.closeSession();
    }
  }

  /**
   * Проверяет без остановки сценария текст "MESSAGE" кейса в открытом окне сессии.
   * @param page Страница сессии.
   * @param expectedResult Пункт Expected results кейса.
   */
  override async checkMessage(page: Page, expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить поле "MESSAGE" [ожидается=${data.message}]`,
      () => expect.soft(this.findMessageInput(page), expectedResult).toHaveValue(data.message),
      expectedResult,
    );
  }

  /**
   * Перезагружает страницу сессии и открывает окно "AUTORESPONDER" (шаги 5, 6, 9, 10 кейса).
   * @param page Страница сессии.
   */
  async openAutoresponderAfterReload(page: Page): Promise<void> {
    await this.openChatsAfterReload(page);
    await this.openAutoresponder(page);
  }

  /**
   * Открывает окно в сессии, проверяет сохранённые текст и включённое состояние и закрывает окно.
   * @param page Страница сессии.
   * @param expectedResult Пункт Expected results кейса.
   * @param reload Перезагрузить страницу сессии перед открытием окна.
   */
  async checkSavedStateInSession(
    page: Page,
    expectedResult: string,
    reload = false,
  ): Promise<void> {
    if (reload) await this.openChatsAfterReload(page);
    await this.openAutoresponder(page);
    await this.checkSavedState(page, expectedResult);
    await this.closeAutoresponder(page);
  }

  /**
   * Сценарий AA-900985-001: эмплои сохраняет и выключает автоответчик, техник и второй эмплои видят изменения.
   * @param fixtures Подготовленные сессии кейса и текст ожидаемого результата.
   */
  static async checkAutoresponderEmployeeSync({
    autoresponderPage: page,
    expectedResult,
  }: AutoresponderEmployeeSyncFixtures): Promise<void> {
    const { employee, secondEmployee, page: technician } = page;
    // Шаг 1: первый эмплои открывает окно "AUTORESPONDER".
    await page.openAutoresponder(employee);
    await page.checkVisibility(page.findModal(employee));
    await page.checkText(
      page.findModalTitle(employee),
      AUTORESPONDER_TECH_SYNC.modalTitle,
      data.expected.modalOpened,
    );
    // Шаги 2–4: текст, "Enable autoresponder", "Save". Окно закрывается при сохранении,
    // поэтому сохранённое состояние смотрим, открыв окно снова.
    await page.fill(page.findMessageInput(employee), data.message);
    await page.setAutoresponderEnabled(employee, true);
    await page.saveAutoresponder(employee);
    await page.checkSavedStateInSession(employee, data.expected.employeeSaved);
    // Шаг 5: техник перезагружает страницу и открывает окно "AUTORESPONDER" (правка кейса 04.12.2026, F.22).
    await page.checkSavedStateInSession(technician, data.expected.technicianSaved, true);
    // Шаг 6: второй эмплои перезагружает страницу и открывает окно "AUTORESPONDER".
    await page.checkSavedStateInSession(secondEmployee, data.expected.secondEmployeeSaved, true);
    // Шаги 7–8: первый эмплои выключает "Enable autoresponder" и нажимает "Save".
    await page.openAutoresponder(employee);
    await page.setAutoresponderEnabled(employee, false);
    await page.saveAutoresponder(employee);
    await page.openAutoresponder(employee);
    await page.checkEnabled(employee, false, data.expected.employeeDisabled);
    await page.closeAutoresponder(employee);
    // Шаг 9: техник перезагружает страницу и открывает окно "AUTORESPONDER".
    await page.openAutoresponderAfterReload(technician);
    await page.checkEnabled(technician, false, data.expected.technicianDisabled);
    await page.closeAutoresponder(technician);
    // Шаг 10: второй эмплои перезагружает страницу и открывает окно "AUTORESPONDER".
    await page.openAutoresponderAfterReload(secondEmployee);
    await page.checkEnabled(secondEmployee, false, expectedResult);
  }
}
