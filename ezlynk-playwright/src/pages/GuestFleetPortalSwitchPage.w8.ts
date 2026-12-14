import { GUEST_FLEET_PORTAL_SWITCH as data } from '../testdata/guestFleetPortalSwitch.js';
import { PortalSwitchPage } from './PortalSwitchPage.w8.js';

type GuestFleetPortalSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestFleetPortalSwitchFixtures.js').test>[2]
>[0];

/**
 * Порталы техника и флит-менеджера кейса AA-900035-002 глазами пользователя "AA-900035 tech" без своего
 * аккаунта флит-менеджера. Preconditions через web и IMAP регистрируют пользователя (новый адрес с меткой
 * прогона) и техника-работодателя "AA-900035 owner", который приглашает пользователя эмплои в обоих
 * порталах; приглашения принимаются по письмам. Сценарий переключает портал меню 9dot (создаётся гостевой
 * флит-менеджер) и роль боковым меню; Cleanup — как в AA-900035-001.
 */
export class GuestFleetPortalSwitchPage extends PortalSwitchPage {
  /**
   * Preconditions: пользователь кейса без своего флит-менеджера, с подтверждёнными ролями эмплои
   * "AA-900035 owner" в порталах техника и флит-менеджера, авторизован в портале техника со своим
   * аккаунтом; открыта страница "Customers".
   */
  override async prepareCase(): Promise<void> {
    // Окно "EZ LYNK ELD subscription not active" появляется в портале флит-менеджера с задержкой
    // и перекрывает боковое меню: перед действиями оно закрывается кнопкой "Close".
    await this.page.addLocatorHandler(this.subscriptionModalText, async () => {
      // app-button теряет клик раньше 300 мс после отрисовки.
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        shownAt + data.buttonClickDelayMs,
      );
      await this.click(this.subscriptionCloseButton);
    });
    this.party = data.guestUser;
    this.employeeEmail = await this.selectTechnicianEmail();
    const missing = this.findMissingEmployeeRoles(await this.readAccountInfo());
    if (missing.length > 0) {
      await this.registerEmployeeRoles(missing);
      this.party = data.guestUser;
      this.email = this.employeeEmail;
      const code = await this.submitLogin(this.employeeEmail);
      if (code !== data.loginCodes.ok)
        throw new Error(`Подготовка: вход пользователя кейса не удался: ${code}`);
      const left = this.findMissingEmployeeRoles(await this.readAccountInfo());
      if (left.length > 0)
        throw new Error(
          `Подготовка: роли эмплои не подтверждены после приглашений: ${left.join(', ')}`,
        );
    }
    this.email = this.employeeEmail;
    if (await this.hasOwnFleetManager())
      throw new Error('Подготовка: у пользователя кейса уже есть свой аккаунт флит-менеджера');
    await this.openTechnicianPortal();
    await this.selectOwnAccount(data.roles.technician);
    await this.openCustomers();
    await this.closeSwitchAppsHint();
  }

  /**
   * Проверяет, есть ли у авторизованного пользователя свой аккаунт флит-менеджера (активный или гостевой).
   * @returns true, если свой аккаунт флит-менеджера уже есть.
   */
  async hasOwnFleetManager(): Promise<boolean> {
    const roles = await this.readAccountRoles();
    return roles.includes(data.roles.fleetManager) || roles.includes(data.fleetManagerGuestRole);
  }

  /**
   * Сценарий AA-900035-002: из "Customers" портала техника меню 9dot открывает портал флит-менеджера
   * и создаёт гостевой аккаунт флит-менеджера; контрол своей компании открывает "Fleet Manager App
   * Information"; "Roles Shared with Me" → "Employee at AA-900035 owner" открывает "Logs" работодателя.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestPortalSwitch({
    guestFleetPortalSwitchPage: portal,
    expectedResult,
  }: GuestFleetPortalSwitchFixtures): Promise<void> {
    const technician = portal.getPortalItem(data.texts.technician);
    const fleetManager = portal.getPortalItem(data.texts.fleetManager);
    // Шаг 1: нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkVisibility([technician, fleetManager], data.expected.portalOptions);
    await portal.checkPortalHighlighted(technician, data.expected.currentPortalHighlighted);
    await portal.checkAttribute(
      fleetManager,
      'class',
      data.activePortalClass,
      { not: true },
      data.expected.currentPortalHighlighted,
    );
    // Шаг 2: выбрать "Fleet Manager".
    await portal.click(fleetManager);
    await portal.waitForPortal(portal.logsLink);
    await portal.checkUrl(portal.page, data.fleetPortalUrl, {}, data.expected.fleetPortalOpened);
    await portal.checkVisibility(portal.logsLink, data.expected.fleetPortalOpened);
    await portal.checkAccountRole(data.fleetManagerGuestRole, {}, data.expected.guestFleetAccount);
    await portal.checkCurrentRole(data.fleetManagerGuestRole, data.expected.guestFleetAccount);
    await portal.checkNotEmployeeTitle(data.expected.guestFleetAccount);
    // Шаг 3: повторно нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkPortalHighlighted(fleetManager, data.expected.fleetManagerHighlighted);
    await portal.checkAttribute(
      technician,
      'class',
      data.activePortalClass,
      { not: true },
      data.expected.fleetManagerHighlighted,
    );
    // Шаг 4: открыть левое боковое меню (меню 9dot закрывается повторным нажатием).
    await portal.closeSwitchPortalMenu();
    await portal.openSidebar();
    // Шаг 5: нажать аватарку (плейсхолдер) и название своей компании.
    await portal.click(portal.ownCompanyItem);
    await portal.waitForPortalUrl(data.companyUrl);
    await portal.checkUrl(portal.page, data.companyUrl, {}, data.expected.ownCompanyOpened);
    await portal.checkClass(
      portal.fleetManagerAppInformationLink,
      data.activeLinkClass,
      data.expected.ownCompanyOpened,
    );
    await portal.checkCurrentRole(data.fleetManagerGuestRole, data.expected.ownCompanyOpened);
    // Шаг 6: открыть "Roles Shared with Me".
    await portal.openSidebar();
    await portal.click(portal.rolesSharedWithMeToggle);
    // Шаг 7: выбрать "Employee at AA-900035 owner".
    await portal.click(portal.employeeAtOwnerItem);
    await portal.waitForPortalUrl(data.logsUrl);
    await portal.checkCurrentAccount(
      data.roles.fleetManagerEmployee,
      data.ownerCompany,
      data.expected.employeeAccount,
    );
    await portal.checkText(
      portal.portalTitle,
      data.employeeFleetPortalTitle,
      data.expected.employeeAccount,
    );
    await portal.checkUrl(portal.page, data.logsUrl, {}, data.expected.ownerLogs);
    await portal.checkVisibility(portal.logList, data.expected.ownerLogs);
    await portal.checkClass(portal.logsLink, data.activeLinkClass, expectedResult);
  }
}
