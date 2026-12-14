import { test, type Locator } from '@playwright/test';
import { EMPLOYEE_CCPA_MENU_LINK as data } from '../testdata/employeeCcpaMenuLink.js';
import { EmployeeLastPortalReloginPage } from './EmployeeLastPortalReloginPage.js';

type EmployeeCcpaMenuLinkFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeCcpaMenuLinkFixtures.js').test>[2]
>[0];

/** Положение ссылки CCPA относительно "Privacy Policy" в открытом меню пользователя. */
type CcpaLinkPosition = { itemAfterPrivacyPolicy: string; ccpaBelowPrivacyPolicy: boolean };

/**
 * Меню пользователя эмплои техника A (AA-901121-001). Preconditions: техник A приглашает эмплои с меткой
 * прогона, эмплои завершает регистрацию по письму, входит и открывает портал "Technician" в аккаунте эмплои.
 * Cleanup закрывает меню пользователя, выходит и удаляет своего эмплои у техника A и письма ему.
 */
export class EmployeeCcpaMenuLinkPage extends EmployeeLastPortalReloginPage {
  /**
   * Строит адрес эмплои кейса AA-901121 с меткой прогона и номером повтора.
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
   * Находит открытое меню пользователя.
   * @returns Локатор меню.
   */
  get userMenu(): Locator {
    return this.page.locator('app-user-profile-dropdown-menu .menu-list');
  }

  /**
   * Находит ссылки пунктов открытого меню пользователя в порядке отображения.
   * @returns Локатор ссылок меню.
   */
  get userMenuLinks(): Locator {
    return this.page.locator('app-user-profile-dropdown-menu li.menu-list-item a');
  }

  /**
   * Находит ссылку "Do not Sell or Share My Personal Information…" меню пользователя.
   * @returns Локатор ссылки.
   */
  get ccpaLink(): Locator {
    return this.page.locator('app-user-profile-dropdown-menu a.sell-and-share-link');
  }

  /** Шаг 1: открывает меню пользователя в правом верхнем углу. */
  async openUserMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.userMenuHeader);
    await this.waitFor(this.ccpaLink);
  }

  /**
   * Читает пункт, следующий за "Privacy Policy", и расположение ссылки CCPA ниже "Privacy Policy".
   * @returns Положение ссылки CCPA.
   */
  async readCcpaLinkPosition(): Promise<CcpaLinkPosition> {
    return test.step(`Прочитать пункты меню пользователя [локатор=${this.userMenuLinks}, после=${data.texts.privacyPolicy}]`, async () => {
      const items = await this.userMenuLinks.evaluateAll((links) =>
        links.map((link) => ({
          text: (link.textContent ?? '').replace(/\s+/g, ' ').trim(),
          top: link.getBoundingClientRect().top,
        })),
      );
      const index = items.findIndex((item) => item.text === data.texts.privacyPolicy);
      if (index < 0) throw new Error(`В меню нет "${data.texts.privacyPolicy}"`);
      const privacy = items[index];
      const next = items[index + 1];
      const ccpa = items.find((item) => item.text === data.texts.ccpa);
      return {
        itemAfterPrivacyPolicy: next?.text ?? '',
        ccpaBelowPrivacyPolicy: !!privacy && !!ccpa && ccpa.top > privacy.top,
      };
    });
  }

  /**
   * Cleanup: закрывает меню пользователя повторным нажатием на его шапку, затем выходит и удаляет
   * своего эмплои у техника A и письма ему.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      if (await this.userMenu.isVisible()) {
        await this.click(this.userMenuHeader);
        await this.waitFor(this.userMenu, 'hidden');
      }
    } finally {
      await super.cleanUpCase();
    }
  }

  /**
   * Сценарий AA-901121-001: эмплои открывает меню пользователя (шаг 1) и видит ссылку CCPA сразу
   * под "Privacy Policy" (1.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCcpaLinkBelowPrivacyPolicy({
    employeeCcpaMenuLinkPage: employee,
    expectedResult,
  }: EmployeeCcpaMenuLinkFixtures): Promise<void> {
    // Шаг 1: открыть меню пользователя в правом верхнем углу.
    await employee.openUserMenu();
    const position = await employee.readCcpaLinkPosition();
    await employee.checkDeepEqual(
      position,
      { itemAfterPrivacyPolicy: data.texts.ccpa, ccpaBelowPrivacyPolicy: true },
      'Ссылка CCPA под "Privacy Policy"',
      expectedResult,
    );
  }
}
