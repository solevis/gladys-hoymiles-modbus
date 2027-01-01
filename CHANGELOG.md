# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [0.2.0] - 2027-01-01

## [0.1.3] - 2026-12-21

## [0.1.2] - 2026-12-20

## [0.1.1] - 2026-12-20

### Added

- Hoymiles micro-inverters read from a DTU-Pro / DTU-Pro-S over Modbus TCP:
  one Gladys device per micro-inverter, with its production power, today and
  total production, grid voltage and temperature, and the power, voltage and
  current of each PV input.
- Tolerates the wrong byte count some DTUs send in their Modbus responses.
- Stale readings (no link between the DTU and a micro-inverter, at night) are
  not published: the power drops to 0, the other values keep their last state.
- "Test the connection" button in the Configuration screen.
- System device that aggregates all micro-inverters: total power, total daily
  yield, and efficiency (configurable nominal power for precise efficiency
  calculation).
- Dashboard widgets: system overview card, power production chart, and efficiency
  gauge for easy monitoring.

[Unreleased]: https://github.com/solevis/gladys-hoymiles-modbus/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/solevis/gladys-hoymiles-modbus/compare/v0.1.3...v0.2.0
[0.1.3]: https://github.com/solevis/gladys-hoymiles-modbus/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/solevis/gladys-hoymiles-modbus/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/solevis/gladys-hoymiles-modbus/releases/tag/v0.1.1
