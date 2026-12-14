import type { Page } from '@playwright/test';
import { CUSTOMERS_EMPTY_LIST } from '../testdata/customersEmptyList.w5.js';
import { ECU_PROFILE_SHARE_DELETE } from '../testdata/ecuProfileShareDelete.w7.js';
import { PROFILE_UNSHARE_REVOKE as data } from '../testdata/profileUnshareRevoke.w7.js';
import {
  ShareDeleteRecipientTechnician,
  type CaseNames,
} from './ShareDeleteRecipientTechnician.w7.js';

/**
 * Техник B ("AAT-ECU Tech B", {{TECH_B_EMAIL}}) кейса AA-900884-001 в отдельной сессии браузера:
 * вход по паролю, копии профиля "AAT-REAL ECMTCM 1" и корневая папка Cal ID F_SUPERDUTY_1112_67LCA.
 */
export class ProfileUnshareRecipientTechnician extends ShareDeleteRecipientTechnician {
  /**
   * Связывает техника B с браузерной страницей и именами профиля и копий кейса.
   * @param page Браузерная страница отдельного контекста браузера.
   * @param caseNames Имена профиля и копий и пути Cal ID кейса, по умолчанию AA-900884-001.
   */
  constructor(page: Page, caseNames: CaseNames = data) {
    super(page, caseNames);
  }

  /**
   * Preconditions техника B: вход {{TECH_B_EMAIL}} / {{TECH_B_PASSWORD}} и портал техника.
   */
  override async prepareRecipient(): Promise<void> {
    const email = ECU_PROFILE_SHARE_DELETE.readEnv('TECH_B_EMAIL');
    const code = await this.submitLogin(email, ECU_PROFILE_SHARE_DELETE.readEnv('TECH_B_PASSWORD'));
    await this.checkEqual(code, CUSTOMERS_EMPTY_LIST.loginCodes.ok, 'код входа техника B');
    this.email = email;
    await this.openTechnicianPortal();
  }
}
