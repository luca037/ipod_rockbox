#!/bin/bash
# Test the experimental core voltage code on the PC: compiles the real functions from rockbox/ against a
# simulated I2C controller and power chip. Usage: tools/core_voltage_test/run.sh [DIR]
set -e
cd "$(dirname "$0")"; R=${1:-../../rockbox/firmware/target/arm/pp}; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
# the I2C functions, up to i2c_init(), without the register definitions
sed -n '/^\/\* Local functions definitions/,/^void i2c_init/p' $R/i2c-pp.c | sed '$d' > $T/i2c.inc
# the voltage logic
sed -n '/^\/\* EXPERIMENT: core voltage (PCF50605/,/^#endif \/\* CUSTOM_CORE_VOLTAGE/p' $R/system-pp502x.c | sed '$d' > $T/volt.inc
grep -q pp_i2c_send_now $T/i2c.inc && grep -q core_voltage_hold $T/volt.inc
gcc -std=gnu99 -O1 -Wall -Wno-unused-function -I$T sim.c -o $T/sim && $T/sim
