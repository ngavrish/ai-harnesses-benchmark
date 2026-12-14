import { test, type Page } from '@playwright/test';
import { EMPLOYEE_CCPA_LINK_OPENS as data } from '../testdata/employeeCcpaLinkOpens.js';
import { EmployeeCcpaMenuLinkPage } from './EmployeeCcpaMenuLinkPage.js';

type EmployeeCcpaLinkOpensFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeCcpaLinkOpensFixtures.js').test>[2]
>[0];

/** Куда привела ссылка CCPA: открылась ли новая вкладка и путь её адреса. */
type CcpaLinkTarget = { openedInNewTab: boolean; path: string };

/**
 * Ссылка CCPA меню пользователя эмплои техника A (AA-901124-001). Preconditions — как в AA-901121: техник A
 * приглашает эмплои с меткой прогона, эмплои завершает регистрацию по письму, входит и открывает портал
 * "Technician". Cleanup закрывает вкладку CCPA (исходная вкладка остаётся на стартовой странице), затем выходит
 * и удаляет своего эмплои у техника A и письма ему.
 */
export class EmployeeCcpaLinkOpensPage extends EmployeeCcpaMenuLinkPage {
  /** Вкладка, открытая ссылкой CCPA (закрывается в Cleanup). */
  ccpaTab?: Page;

  /**
   * Строит адрес эмплои кейса AA-901124 с меткой прогона и номером повтора.
   * @returns Адрес эмплои кейса.
   */
  override get caseEmployeeEmail(): string {
    return data.buildEmployeeEmail(this.attempt);
  }

  /**
   * Находит имя и фамилию эмплои кейса для окна "INVITE EMPLOYEE".
   * @returns Имя и фамилия эмплои.
   */
  override get inviteeName(): { firstName: string; lastName: string } {
    return data.invitee;
  }

  /**
   * Шаг 2: нажимает ссылку CCPA и ждёт новую вкладку; читает путь её адреса после загрузки.
   * Если новая вкладка не открылась, возвращает путь исходной вкладки.
   * @returns Куда привела ссылка.
   */
  async openCcpaLink(): Promise<CcpaLinkTarget> {
    const opened = this.page
      .context()
      .waitForEvent('page', { timeout: data.newTabTimeoutMs })
      .catch(() => undefined);
    await this.click(this.ccpaLink);
    return test.step(`Дождаться вкладки CCPA [путь=${data.ccpaPath}]`, async () => {
      this.ccpaTab = await opened;
      if (!this.ccpaTab) return { openedInNewTab: false, path: new URL(this.page.url()).pathname };
      await this.ccpaTab.waitForLoadState('domcontentloaded');
      return { openedInNewTab: true, path: new URL(this.ccpaTab.url()).pathname };
    });
  }

  /**
   * Cleanup: возвращает на стартовую страницу — закрывает вкладку CCPA (у новой вкладки нет истории для
   * кнопки "Назад"), затем выходит и удаляет своего эмплои у техника A и письма ему.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      if (this.ccpaTab && !this.ccpaTab.isClosed()) {
        await test.step(`Закрыть вкладку CCPA [путь=${data.ccpaPath}]`, async () => {
          await this.ccpaTab?.close();
          await this.page.bringToFront();
        });
      }
    } finally {
      await super.cleanUpCase();
    }
  }

  /**
   * Сценарий AA-901124-001: эмплои открывает меню пользователя (шаг 1), выбирает ссылку CCPA (шаг 2) и
   * попадает в новой вкладке на /ccpa/doNotSellMyPersonalInformation (2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCcpaLinkOpensPage({
    employeeCcpaLinkOpensPage: employee,
    expectedResult,
  }: EmployeeCcpaLinkOpensFixtures): Promise<void> {
    // Шаг 1: открыть меню пользователя в правом верхнем углу.
    await employee.openUserMenu();
    // Шаг 2: выбрать ссылку "Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information".
    const target = await employee.openCcpaLink();
    await employee.checkDeepEqual(
      target,
      { openedInNewTab: true, path: data.ccpaPath },
      '2.1 Страница CCPA в новой вкладке',
      expectedResult,
    );
  }
}
