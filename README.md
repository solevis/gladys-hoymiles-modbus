[![CI](https://github.com/solevis/gladys-hoymiles-modbus/actions/workflows/ci.yml/badge.svg)](https://github.com/solevis/gladys-hoymiles-modbus/actions/workflows/ci.yml)

![Hoymiles Modbus](/cover.png)

# Hoymiles (Modbus) for Gladys Assistant

External integration for [Gladys Assistant](https://gladysassistant.com): reads
Hoymiles micro-inverters locally from a **DTU-Pro / DTU-Pro-S** over **Modbus
TCP**, without the Hoymiles cloud.

User documentation: [English](docs/en.md) · [Français](docs/fr.md).

## How it works

The DTU exposes its data as holding registers (Modbus TCP, port 502, unit id 1):

- `0x2000`, 3 registers: the DTU serial number;
- from `0x1000`, one block of 20 registers per PV input of every
  micro-inverter, every 40 registers, until the first block with an empty
  serial number.

Every cycle opens one connection, reads the blocks, closes it, and publishes
the values that changed. The register map comes from the
[hoymiles_modbus](https://github.com/wasilukm/hoymiles_modbus) Python library
(MIT). Like it, the integration tolerates the wrong byte count some DTUs send
in their responses.

## Development

```bash
npm install
npm test               # node --test, against a fake DTU and the SDK's fake Gladys
npm run lint
npm run format:check
```

Run it against a real DTU and Gladys outside Docker:

```bash
GLADYS_HOST_API_URL=...
GLADYS_INTEGRATION_TOKEN=...
GLADYS_INTEGRATION_SELECTOR=...
DATA_DIR=./data LOG_LEVEL=debug node index.js
```

## Releases

The image is built and pushed to `ghcr.io` by the GitHub workflows
(`.github/workflows`), for `linux/amd64` and `linux/arm64`. Run the **Release**
workflow (Actions → Release) to bump the version, tag it and publish the image.

## License

[MIT](LICENSE)
