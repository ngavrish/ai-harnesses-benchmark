import { EmployeeGuestFleetAccountPage } from '../../../src/pages/EmployeeGuestFleetAccountPage.js';
import { EMPLOYEE_GUEST_FLEET_ACCOUNT } from '../../../src/testdata/employeeGuestFleetAccount.js';
import { test } from '../../../src/testdata/employeeGuestFleetAccountFixtures.js';

/**
 * AA-900829-001. Эмплои техника A без аккаунта на портале "Fleet Manager" из "Customers" портала техника
 * через 9dot выбирает "Fleet Manager" — на этом портале создаётся гостевой аккаунт main company.
 * Expected results: 2.1 — отдельные проверки в EmployeeGuestFleetAccountPage (адрес "Logs", заголовок портала,
 * роль сессии, "My Fleet Manager Account", гостевой аккаунт с владельцем-эмплои).
 * Preconditions (приглашение техником A и приём по письму IMAP) и Cleanup (9dot → Technician, выход,
 * удаление эмплои прогона и писем) — в фикстуре employeeGuestFleetAccountFixtures.
 */
test(
  EMPLOYEE_GUEST_FLEET_ACCOUNT.title,
  EMPLOYEE_GUEST_FLEET_ACCOUNT.metadata,
  EmployeeGuestFleetAccountPage.checkGuestFleetAccountCreated,
);
