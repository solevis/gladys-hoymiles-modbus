# Agent Guidelines

Project rules for coding assistants and human contributors.

## What this is

A Gladys Assistant **external integration**: a Node.js service (Node 22+, ESM,
no build step) that runs in its own sandboxed Docker container and talks to
Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency. It reads Hoymiles micro-inverters from a
DTU-Pro / DTU-Pro-S over Modbus TCP. Its tooling (CI, release) comes from the
official template `GladysAssistant/integration-template-js`.

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/site.test.js             # one file
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
```

## Architecture

```
index.js                SDK wiring only: handlers registered before connect()
src/site.js             detection, polling loop, publication, connection status
src/devices.js          Gladys devices and states of a micro-inverter
src/hoymiles/decode.js  register map of the DTU, decoding of a port block
src/hoymiles/reader.js  reads the DTU serial and the port blocks
src/modbus/             minimal read-only Modbus TCP client and framing
src/actions.js          manifest actions (Configuration screen buttons)
src/config.js           DEFAULT_CONFIG (mirrors the manifest defaults)
src/store.js            JSON persistence under /data
test/helpers/fakeDtu.js in-memory DTU answering Modbus frames
```

## Rules

- **External ids are forever.** Devices are keyed on the micro-inverter
  serial number, features on fixed keys (`power`, `pv1-power`...). Never
  rename one: Gladys would create a new device and orphan the history.
- **Every feature carries `name`, `min`, `max`, `read_only` and
  `has_feedback`**: Gladys stores them NOT NULL.
- **The container rootfs is read-only.** Write only under `/data`.
- **Versions belong to the Release workflow.** Never edit `version` in
  `package.json` or the manifest, nor the `docker_image` tag, by hand.
- **Changelog.** Every user-visible change adds a line under
  `## [Unreleased]` in `CHANGELOG.md`.
- **User-facing text** is bilingual (English and French): manifest texts,
  action messages, `docs/en.md` / `docs/fr.md`, kept in sync.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network.
