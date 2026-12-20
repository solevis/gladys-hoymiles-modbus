// -----------------------------------------------------------------------------
// Dashboard widget handlers for Hoymiles (Modbus) integration.
//
// These handlers generate the widget content at runtime using the widget
// content vocabulary. The Gladys core handles all rendering (cards, charts,
// gauges, etc.).
//
// Widget content vocabulary documentation:
// https://github.com/GladysAssistant/Gladys/blob/master/docs/specs/external-integrations/capabilities/dashboard-widgets.md
// -----------------------------------------------------------------------------

import { logger } from '@gladysassistant/integration-sdk';

const widgetLogger = logger.child({ name: 'widgets' });

/**
 * System Device external IDs helper
 * @param {object} gladys - GladysIntegration instance
 */
function getSystemDeviceIds(gladys) {
  return {
    device: gladys.externalIds('system', 'hoymiles-system').device,
    feature: (key) => gladys.externalIds('system', 'hoymiles-system').feature(key),
  };
}

/**
 * Hoymiles System Overview widget
 * Displays total power, daily yield, and efficiency in a card layout
 */
export function createSystemOverviewWidget(gladys) {
  return async ({ settings: _settings, language: _language, units: _units }) => {
    widgetLogger.debug('Generating system overview widget content');

    const ids = getSystemDeviceIds(gladys);

    return {
      ttl_seconds: 60,
      components: [
        {
          type: 'text',
          variant: 'heading',
          text: { en: 'Hoymiles System', fr: 'Système Hoymiles' },
        },
        {
          type: 'value',
          label: { en: 'Total Power', fr: 'Puissance Totale' },
          icon: 'zap',
          device_feature: ids.feature('total-power'),
          unit: 'W',
        },
        {
          type: 'value',
          label: { en: 'Daily Yield', fr: 'Production Journalière' },
          icon: 'sun',
          device_feature: ids.feature('total-daily-yield'),
          unit: 'kWh',
        },
        {
          type: 'gauge',
          label: { en: 'Efficiency', fr: 'Efficacité' },
          device_feature: ids.feature('efficiency'),
          min: 0,
          max: 100,
          unit: '%',
        },
      ],
    };
  };
}

/**
 * Power Production History widget
 * Displays a line chart of power production over time
 */
export function createPowerChartWidget(gladys) {
  return async ({ settings: _settings, language: _language, units: _units }) => {
    widgetLogger.debug('Generating power chart widget content');

    const ids = getSystemDeviceIds(gladys);

    return {
      ttl_seconds: 300,
      components: [
        {
          type: 'chart',
          chart_type: 'line',
          title: { en: 'Power Production', fr: 'Production de Puissance' },
          unit: 'W',
          device_features: [ids.feature('total-power')],
          interval: 'last-day',
          now_marker: true,
        },
      ],
    };
  };
}

/**
 * System Efficiency Gauge widget
 * Displays a large gauge showing current system efficiency
 */
export function createEfficiencyGaugeWidget(gladys) {
  return async ({ settings: _settings, language: _language, units: _units }) => {
    widgetLogger.debug('Generating efficiency gauge widget content');

    const ids = getSystemDeviceIds(gladys);

    return {
      ttl_seconds: 60,
      components: [
        {
          type: 'gauge',
          label: { en: 'System Efficiency', fr: 'Efficacité du Système' },
          device_feature: ids.feature('efficiency'),
          min: 0,
          max: 100,
          unit: '%',
        },
      ],
    };
  };
}

/**
 * Register all widget handlers with Gladys
 * @param {object} gladys - GladysIntegration instance
 */
export function registerWidgetHandlers(gladys) {
  gladys.onWidgetGet('hoymiles_system_overview', createSystemOverviewWidget(gladys));
  gladys.onWidgetGet('hoymiles_power_chart', createPowerChartWidget(gladys));
  gladys.onWidgetGet('hoymiles_efficiency_gauge', createEfficiencyGaugeWidget(gladys));

  widgetLogger.info(
    'Widget handlers registered: hoymiles_system_overview, hoymiles_power_chart, hoymiles_efficiency_gauge',
  );
}
