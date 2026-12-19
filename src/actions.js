// -----------------------------------------------------------------------------
// Manifest actions: buttons in the Configuration screen of the integration.
// Keys are forever, they are declared in the manifest `actions` field.
// -----------------------------------------------------------------------------

export const ACTION_KEYS = {
  TEST_CONNECTION: 'test_connection',
};

function describe({ dtu, inverters }) {
  const ports = inverters.reduce((count, inverter) => count + inverter.ports.length, 0);
  const power = inverters
    .flatMap((inverter) => inverter.ports)
    .filter((port) => port.linked)
    .reduce((total, port) => total + port.pvPower, 0);
  return {
    en: `DTU ${dtu}: ${inverters.length} micro-inverter(s), ${ports} PV input(s), ${Math.round(power)} W now.`,
    fr: `DTU ${dtu} : ${inverters.length} micro-onduleur(s), ${ports} entrée(s) PV, ${Math.round(power)} W actuellement.`,
  };
}

/**
 * @param {object} options
 * @param {import('./site.js').HoymilesSite} options.site
 * @param {Function} options.publishDevices publishes the discovered devices
 */
export function createActions({ site, publishDevices }) {
  return {
    // Read the DTU now, with the saved configuration, and publish what it
    // found in the Discovery tab. A failure is thrown: Gladys shows its
    // message under the button.
    async [ACTION_KEYS.TEST_CONNECTION]() {
      if (!site.configured) {
        throw new Error('Enter the address of the DTU first / Renseignez d’abord l’adresse du DTU');
      }
      const result = await site.detect();
      if (result.inverters.length === 0) {
        return {
          en: `DTU ${result.dtu} answers, but manages no micro-inverter yet.`,
          fr: `Le DTU ${result.dtu} répond, mais ne gère encore aucun micro-onduleur.`,
        };
      }
      await publishDevices();
      return describe(result);
    },
  };
}
