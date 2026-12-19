# Hoymiles (Modbus)

This integration reads your Hoymiles micro-inverters locally, from a
**DTU-Pro** or **DTU-Pro-S** connected over Ethernet, through Modbus TCP. No
Hoymiles account or cloud is needed.

## What you get

One device per micro-inverter managed by the DTU, with:

- the production power (sum of its PV inputs), in W;
- today's and total production, in kWh;
- the grid voltage and the micro-inverter temperature;
- for a micro-inverter with several inputs (HMS-xxxW-2T, -4T…): the power,
  voltage and current of each panel (PV1, PV2…).

## Before you start

1. Plug the DTU into your network with an Ethernet cable. The DTU's Modbus
   TCP server answers on that Ethernet port, on port 502.
2. Give the DTU a fixed IP address on your router (DHCP reservation).

## Configuration

1. Open the **Configuration** tab of the integration.
2. Enter the **DTU IP address**. The port (502) and the Modbus unit id (1)
   fit most installations.
3. Save, then click **Test the connection**: the message shows the DTU
   serial number, the number of micro-inverters and the current power.
4. Add the devices from the **Discovery** tab.

The **refresh interval** is one minute by default. The DTU does not receive
the micro-inverter data continuously: reading it more often rarely helps.

## At night

When the DTU has no link with a micro-inverter (at night, or out of range), it
keeps sending the last values it received, frozen. The integration does not
publish them: the power drops to 0 and the other values keep their last state
until the link comes back in the morning.

## Troubleshooting

- **"The DTU does not answer"**: check the IP address, and that the DTU is
  connected over Ethernet. The DTU accepts few Modbus connections at once:
  another program polling it can lock it out.
- **"The DTU has not mapped its micro-inverters yet"**: the DTU just
  restarted. Wait a few minutes, then test again.
