import { FleetToTechnicianSwitchPage } from '../../../src/pages/FleetToTechnicianSwitchPage.js';
import { FLEET_TO_TECHNICIAN_SWITCH } from '../../../src/testdata/fleetToTechnicianSwitch.js';
import { test } from '../../../src/testdata/fleetToTechnicianSwitchFixtures.js';

/**
 * AA-900035-003. Из "Logs" портала флит-менеджера меню 9dot открывает свой аккаунт техника, текущий
 * портал выделен синим; контрол своей компании открывает "Technician App Information";
 * "Roles Shared with Me" → "Employee at AA-900035 owner" открывает "Customers" компании-работодателя.
 * Expected results: 1.1, 1.2, 2.1, 2.2, 3.1, 5.1, 7.1, 7.2 — проверки в FleetToTechnicianSwitchPage.
 * Preconditions и Cleanup — в фикстуре fleetToTechnicianSwitchFixtures; адреса пользователя и работодателя
 * кейса берутся на домене ящика IMAP с меткой варианта (письма стенда на MAIL_DOMAIN в ящик не приходят).
 */
test(
  FLEET_TO_TECHNICIAN_SWITCH.title,
  FLEET_TO_TECHNICIAN_SWITCH.metadata,
  FleetToTechnicianSwitchPage.checkFleetToTechnicianSwitch,
);
