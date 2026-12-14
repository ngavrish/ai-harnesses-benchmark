import { errors, test } from '@playwright/test';
import { ADMIN_BALANCE_HISTORY_RANGE as data } from '../testdata/adminBalanceHistoryRange.js';
import { ADMIN_VIEW_BALANCE_HISTORY as shared } from '../testdata/adminViewBalanceHistory.js';
import { AdminViewBalanceHistoryTechnician } from './AdminViewBalanceHistoryTechnician.js';

/**
 * Техник "Test Only Tech 1" кейса AA-901148-001 в отдельном браузерном контексте со своим адресом
 * +aa901148[-N]-<метка прогона> (Preconditions кейса).
 */
export class AdminBalanceHistoryRangeTechnician extends AdminViewBalanceHistoryTechnician {
  /**
   * Построитель адресов техника кейса AA-901148-001 по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника "Test Only Tech 1".
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.technicianForm;
  }

  /**
   * Открывает портал техника. Стенд иногда оставляет после "Access now" пустую страницу "/" дольше
   * таймаута загрузки; тогда страница перезагружается и портал ожидается ещё раз (подготовка кейса).
   */
  override async openTechnicianPortal(): Promise<void> {
    try {
      await super.openTechnicianPortal();
      return;
    } catch (error) {
      if (!(error instanceof errors.TimeoutError)) throw error;
    }
    await test.step(`Открыть заново пустую страницу портала [путь=${new URL(this.page.url()).pathname}]`, async () => {
      await this.page.reload({ timeout: shared.pageLoadTimeoutMs });
    });
    await super.openTechnicianPortal();
  }
}
