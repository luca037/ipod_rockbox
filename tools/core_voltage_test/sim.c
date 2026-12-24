/* PC test for the core voltage experiment, see run.sh */
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>
#define CUSTOM_CORE_VOLTAGE
#define SHAREDBSS_ATTR
#define HZ 100
#define MIN(a,b) ((a)<(b)?(a):(b))
#define MAX(a,b) ((a)>(b)?(a):(b))
#define TIME_BEFORE(a,b) ((long)((a)-(b)) < 0)
#define CPUFREQ_NORMAL 24000000
#define CPUFREQ_MAX    80000000
#define PCF5060X_DCDC1 0x1b
#define CORE_MV_FULL 1200
#define CORE_MV_MIN  1000
#define CORE_MV_STEP 25
#define CHECK(c) do { if (!(c)) { printf("FAILED line %d: %s\n", __LINE__, #c); exit(1); } } while (0)
struct mutex { int locked; };

/* ---- simulated controller + power chip: 256 registers, one register pointer ---- */
static unsigned char ctrl, addr_reg, data_reg[4], chip[256], ptr;
static int busy; static bool dead; static unsigned long now_us; static long current_tick;
static long cpu_frequency = CPUFREQ_NORMAL; static bool storage_on = true, irq_off, spin;
static unsigned long raised_at, written_at; static bool jump_ok; static int writes, cut_ins; static bool in_yield, allow_cut;
static void check_state(void);
#define USEC_TIMER (now_us += 3)
#define I2C_SEND 0x80
#define I2C_BUSY 0x40
#define I2C_CTRL ctrl
#define I2C_ADDR addr_reg
#define I2C_DATA(n) data_reg[n]
static int chip_mv(void) { return 900 + (chip[PCF5060X_DCDC1] & 0x1f) * 25; }
static void transfer(void)
{
    int n = ((ctrl >> 1) & 3) + 1;
    if (addr_reg & 1)
        for (int i = 0; i < n; i++) data_reg[i] = chip[ptr++];
    else {
        ptr = data_reg[0];
        for (int i = 1; i < n; i++) {
            if (ptr == PCF5060X_DCDC1) {
                int old = chip_mv();
                CHECK((data_reg[i] & 0xe0) == 0xe0);
                chip[ptr] = data_reg[i]; writes++;
                CHECK(chip_mv() >= CORE_MV_MIN && chip_mv() <= CORE_MV_FULL);
                CHECK(jump_ok || abs(chip_mv() - old) == CORE_MV_STEP);      /* small steps only */
                CHECK(jump_ok || !written_at || now_us - written_at >= 500); /* with a wait in between */
                written_at = now_us;
                if (chip_mv() > old) raised_at = now_us;
                ptr++;
            } else chip[ptr++] = data_reg[i];
        }
    }
}
static int status(void)
{
    if (dead) return I2C_BUSY;
    if (ctrl & I2C_SEND) { ctrl &= ~I2C_SEND; busy = 1 + rand() % 5; transfer(); }
    if (busy) { busy--; now_us += 50; return I2C_BUSY; }
    return 0;
}
#define I2C_STATUS status()
static int disable_irq_save(void) { int o = irq_off; irq_off = true; return o; }
static void restore_irq(int o) { irq_off = o; }
static void udelay(unsigned us) { now_us += us; }
static void mutex_lock(struct mutex *m) { CHECK(!spin); CHECK(!m->locked); m->locked = 1; }
static void mutex_unlock(struct mutex *m) { m->locked = 0; }
static void set_cpu_frequency__lock(void) { CHECK(!spin); spin = true; }
static void set_cpu_frequency__unlock(void) { CHECK(spin); spin = false; }
static void yield(void);
#include "i2c.inc"
#include "volt.inc"

static void set_freq(long f)             /* same order as set_cpu_frequency() */
{
    set_cpu_frequency__lock();
    if (f == CPUFREQ_MAX) {
        core_voltage_update(f);
        CHECK(chip_mv() == CORE_MV_FULL);            /* before the clock goes up */
        CHECK(now_us - raised_at >= CORE_SETTLE_US); /* and settled */
    }
    cpu_frequency = f;
    if (f != CPUFREQ_MAX) core_voltage_update(f);
    set_cpu_frequency__unlock();
}
static void check_state(void)
{
    int want = (cpu_frequency == CPUFREQ_MAX || storage_on) ? CORE_MV_FULL : core_voltage_get_low();
    CHECK(chip_mv() == want); CHECK(core_voltage_now() == want);
}
static void random_action(void)
{
    switch (rand() % 5) {
    case 0: case 1: set_freq(cpu_frequency == CPUFREQ_MAX ? CPUFREQ_NORMAL : CPUFREQ_MAX); break;
    case 2: if (storage_on) { storage_on = false; core_voltage_hold(false); }
            else { core_voltage_hold(true); storage_on = true; CHECK(chip_mv() == CORE_MV_FULL); } break;
    case 3: core_voltage_set_low(900 + rand() % 500); break;   /* also out of range */
    case 4: break;
    }
    check_state();
}
static void yield(void)                  /* another thread runs in the middle of a transfer */
{
    CHECK(!spin); CHECK(!irq_off);
    current_tick += rand() % 50 == 0;
    if (allow_cut && !in_yield && rand() % 4 == 0) {
        int w = writes; in_yield = true; random_action(); in_yield = false; cut_ins += writes != w;
    }
}
int main(void)
{
    srand(1);
    for (int i = 0; i < 256; i++) chip[i] = i ^ 0x5a;
    /* a reset that left the chip at 1.0 V: init must repair it before the first boost */
    chip[PCF5060X_DCDC1] = 0xe4; jump_ok = true; core_voltage_init(); jump_ok = false; check_state(); set_freq(CPUFREQ_MAX); set_freq(CPUFREQ_NORMAL);
    allow_cut = true;
    int reads = 0;
    for (int n = 0; n < 300000; n++) {
        random_action();
        int a = 0x30 + rand() % 0x40, len = 1 + rand() % 9; unsigned char b[9];
        CHECK(i2c_readbyte(0x8, a) == (a ^ 0x5a));
        CHECK(i2c_readbytes(0x8, a, len, b) == len);
        for (int i = 0; i < len; i++) CHECK(b[i] == ((a + i) ^ 0x5a));
        CHECK(pp_i2c_send(0x8, 0x2f, n & 0xff) == 0);
        reads += 2; check_state();
    }
    for (int i = 0; i < 256; i++) if (i != 0x2f && i != PCF5060X_DCDC1) CHECK(chip[i] == (i ^ 0x5a));
    /* a stuck bus must not hang us */
    allow_cut = false; set_freq(CPUFREQ_NORMAL); core_voltage_set_low(1000); if (storage_on) core_voltage_hold(false);
    CHECK(chip_mv() == 1000); dead = true; core_voltage_set_low(1200); CHECK(core_voltage_now() == 1000);
    printf("OK: %d reads correct, %d voltage writes, %d of them in the middle of a read\n", reads, writes, cut_ins);
    return 0;
}
