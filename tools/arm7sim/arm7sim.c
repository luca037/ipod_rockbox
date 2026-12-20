/* arm7sim: minimal ARM7TDMI (ARMv4, ARM state only) emulator with cycle counting.
 *
 * Runs real Rockbox codec binaries (build/lib/rbcodec/codecs/X.elf) together with a small stub
 * (stub.c) that plays the role of the Rockbox core. Made to answer "where do the cycles go?".
 *
 * Cycles: ARM7TDMI data sheet timings with 1-cycle memory, plus a cache model for DRAM
 * (8 KB unified, 16-byte lines, write-back); every line fill or write-back costs -m cycles.
 * IRAM (0x40000000) always costs 1 cycle. Contention between the cores is not modelled.
 *
 * Two cores: the stub can start one thread on the second core (swi 4-8). The cores are interleaved by
 * their cycle counts; every semaphore call costs -s cycles. The real caches are not coherent, so
 * any cached DRAM line written by one core and then touched by the other is reported as UNSAFE.
 *
 * Usage: arm7sim [-m miss] [-w ways] [-s semcost] [-o pcm.raw] [-i func,func,...] stub.elf codec.elf file.m4a
 */
#include <elf.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef uint32_t u32; typedef uint64_t u64; typedef int32_t s32; typedef int64_t s64;

#define DRAM_SIZE 0x4000000u
#define IRAM_BASE 0x40000000u
#define IRAM_SIZE 0x20000u
#define FILE_ADDR 0x00400000u
#define STACK_TOP 0x003f0000u
#define HALT_ADDR 0x003ffff0u

static uint8_t dram[DRAM_SIZE], iram[IRAM_SIZE];
typedef struct {
    u32 r_[16], pc_; int N_, Z_, C_, V_; u64 cyc_, idle;
    u32 tag_[512], lru_[512], lruclk_; uint8_t dirty_[512];
    int on; u32 waiting; u32 minsp;
} core_t;
static core_t cores[2], *K = cores;
#define r (K->r_)
#define pc (K->pc_)
#define N (K->N_)
#define Z (K->Z_)
#define C (K->C_)
#define V (K->V_)
#define cyc (K->cyc_)
#define tag (K->tag_)
#define lru (K->lru_)
#define lruclk (K->lruclk_)
#define dirty (K->dirty_)
static u64 ninsn, misses, wbacks;
static int semcost = 500, dual; static u64 nunsafe;
static uint8_t *owner; /* per DRAM line: core that wrote it + 1 since the thread started */
static int misscost = 0, ways = 4;

/* ---- symbols / profile ---- */
typedef struct { u32 addr; const char *name; u64 self, incl, calls, start[2]; u32 ret[2], sp[2]; int active[2], track; } sym_t;
static sym_t *syms; static int nsyms;
static uint16_t *symmap_d, *symmap_i; /* word address -> symbol index + 1 */
static uint8_t *isentry_d, *isentry_i;

static void die(const char *m, u32 x)
{
    fprintf(stderr, "arm7sim: %s: %08x at pc %08x after %llu insns\n", m, x, pc, (unsigned long long)ninsn);
    exit(1);
}

static inline uint8_t *ptr(u32 a)
{
    if (a < DRAM_SIZE) return dram + a;
    if (a - 0x10000000u < DRAM_SIZE) return dram + (a - 0x10000000u); /* uncached alias */
    if (a - IRAM_BASE < IRAM_SIZE) return iram + (a - IRAM_BASE);
    if (a == 0x60005010u) { static u32 usec; usec = cyc / 30; return (uint8_t *)&usec; } /* USEC_TIMER at 30 MHz */
    die("bad address", a); return 0;
}

/* ---- cache ---- */
/* IRAM contention estimate: accesses per core and bank, multiplied per time window. It assumes one access
 * per bank and cycle; whether the PP5022 works like that is NOT known. Estimate only, cycles are not changed. */
static double clash[4]; static u32 cnt[4][2][32]; static u64 winend;
static const int bankshift[4] = { 17, 16, 15, 14 };
#define WINDOW 4096
static void iram_access(u32 a)
{
    int me = K - cores;
    if (cores[0].cyc_ >= winend) {
        for (int m = 0; m < 4; m++) for (int b = 0; b < (0x20000 >> bankshift[m]); b++) clash[m] += (double)cnt[m][0][b] * cnt[m][1][b] / WINDOW;
        memset(cnt, 0, sizeof cnt); winend = cores[0].cyc_ + WINDOW;
    }
    for (int m = 0; m < 4; m++) cnt[m][me][(a - IRAM_BASE) >> bankshift[m]]++;
}
static inline void cache(u32 a, int wr)
{
    if (dual && a - IRAM_BASE < IRAM_SIZE) iram_access(a);
    if (a >= DRAM_SIZE) { if (a < IRAM_BASE) cyc += misscost / 2; return; }
    if (dual) {
        int me = K - cores + 1; uint8_t *o = &owner[a >> 4];
        if (*o && *o != me && nunsafe++ < 10)
            fprintf(stderr, "UNSAFE: core %d %s cached line %08x written by the other core, pc %08x\n", me - 1, wr ? "writes" : "reads", a, pc);
        if (wr) *o = me;
    }
    u32 line = a >> 4, sets = 512 / ways, base = (line % sets) * ways, victim = base;
    for (u32 i = base; i < base + ways; i++) {
        if (tag[i] == line + 1) { lru[i] = ++lruclk; dirty[i] |= wr; return; }
        if (lru[i] < lru[victim]) victim = i;
    }
    misses++; cyc += misscost;
    if (dirty[victim]) { wbacks++; cyc += misscost; }
    tag[victim] = line + 1; lru[victim] = ++lruclk; dirty[victim] = wr;
}

static inline u32 rd32(u32 a) { cache(a, 0); u32 v; memcpy(&v, ptr(a & ~3u), 4); a = (a & 3) * 8; return a ? (v >> a) | (v << (32 - a)) : v; }
static inline u32 rd16(u32 a) { if (a & 1) die("unaligned halfword", a); cache(a, 0); uint16_t v; memcpy(&v, ptr(a), 2); return v; }
static inline u32 rd8(u32 a) { cache(a, 0); return *ptr(a); }
static inline void wr32(u32 a, u32 v) { cache(a, 1); memcpy(ptr(a & ~3u), &v, 4); }
static inline void wr16(u32 a, u32 v) { if (a & 1) die("unaligned halfword", a); cache(a, 1); uint16_t h = v; memcpy(ptr(a), &h, 2); }
static inline void wr8(u32 a, u32 v) { cache(a, 1); *ptr(a) = v; }

static inline int cond(u32 c)
{
    switch (c) {
    case 0: return Z; case 1: return !Z; case 2: return C; case 3: return !C;
    case 4: return N; case 5: return !N; case 6: return V; case 7: return !V;
    case 8: return C && !Z; case 9: return !C || Z; case 10: return N == V; case 11: return N != V;
    case 12: return !Z && N == V; case 13: return Z || N != V; case 14: return 1;
    }
    die("condition NV", c); return 0;
}

static int shc; /* shifter carry out */
static inline u32 shift(u32 v, int type, u32 n, int byreg)
{
    shc = C;
    if (byreg) {
        if (n == 0) return v;
        switch (type) {
        case 0: if (n < 32) { shc = (v >> (32 - n)) & 1; return v << n; } shc = n == 32 ? v & 1 : 0; return 0;
        case 1: if (n < 32) { shc = (v >> (n - 1)) & 1; return v >> n; } shc = n == 32 ? v >> 31 : 0; return 0;
        case 2: if (n < 32) { shc = (v >> (n - 1)) & 1; return (s32)v >> n; } shc = v >> 31; return (s32)v >> 31;
        default: n &= 31; if (!n) { shc = v >> 31; return v; } shc = (v >> (n - 1)) & 1; return (v >> n) | (v << (32 - n));
        }
    }
    switch (type) {
    case 0: if (!n) return v; shc = (v >> (32 - n)) & 1; return v << n;
    case 1: if (!n) { shc = v >> 31; return 0; } shc = (v >> (n - 1)) & 1; return v >> n;
    case 2: if (!n) { shc = v >> 31; return (s32)v >> 31; } shc = (v >> (n - 1)) & 1; return (s32)v >> n;
    default: if (!n) { shc = v & 1; return (v >> 1) | ((u32)C << 31); } shc = (v >> (n - 1)) & 1; return (v >> n) | (v << (32 - n));
    }
}

static inline int mulcyc(u32 rs, int sgn)
{
    if (sgn && (rs >> 31)) rs = ~rs;
    return rs < 0x100 ? 1 : rs < 0x10000 ? 2 : rs < 0x1000000 ? 3 : 4;
}

static FILE *pcmout; static u64 pcm_samples;
static u64 mark[16];

static struct { u32 addr; int count, max; u64 when; } sems[16]; static int nsems;
static int sem(u32 a) { for (int i = 0; i < nsems; i++) if (sems[i].addr == a) return i; die("unknown semaphore", a); return 0; }
#define THREAD_EXIT 0x003fffe0u
static u32 thread_dead; /* address used as "semaphore" for thread_wait */

static void sem_release(u32 a)
{
    int i = sem(a); core_t *o = &cores[K == cores];
    if (o->on && o->waiting == a) { /* hand over directly */
        o->waiting = 0;
        if (cyc > o->cyc_) { o->idle += cyc - o->cyc_; o->cyc_ = cyc; }
    } else if (sems[i].count < sems[i].max) { sems[i].count++; sems[i].when = cyc; }
}
static void sem_wait(u32 a)
{
    int i = sem(a);
    if (sems[i].count) { sems[i].count--; if (sems[i].when > cyc) { K->idle += sems[i].when - cyc; cyc = sems[i].when; } }
    else K->waiting = a;
}

static int swi(u32 n)
{
    switch (n) {
    case 4: if (nsems == 16) die("too many semaphores", 0);
        { int i; for (i = 0; i < nsems; i++) if (sems[i].addr == r[0]) break; if (i == nsems) nsems++;
          sems[i].addr = r[0]; sems[i].max = r[1]; sems[i].count = r[2]; } return 0;
    case 5: cyc += semcost; sem_wait(r[0]); return 0;
    case 6: cyc += semcost; sem_release(r[0]); return 0;
    case 7: { /* create thread: r0 = function, r1 = stack top */
        core_t *o = &cores[1]; memset(o, 0, sizeof *o);
        o->pc_ = r[0]; o->r_[13] = o->minsp = r[1]; o->r_[14] = THREAD_EXIT; o->cyc_ = cyc; o->on = 1; dual = 1;
        memset(owner, 0, DRAM_SIZE / 16);
        sems[nsems].addr = thread_dead = 1; sems[nsems].count = 0; sems[nsems++].max = 1; return 0; }
    case 8: sem_wait(thread_dead); return 0;
    case 0: return 1; /* exit */
    case 1: /* pcm: r0, r1 = channels, r2 = count */
        pcm_samples += r[2];
        if (pcmout) for (u32 i = 0; i < r[2]; i++) {
            fwrite(ptr(r[0] + 4 * i), 4, 1, pcmout); fwrite(ptr(r[1] + 4 * i), 4, 1, pcmout);
        }
        return 0;
    case 2: fprintf(stderr, "stub: %s (%d)\n", (char *)ptr(r[0]), (s32)r[1]); return 0;
    case 3: mark[r[0] & 15] = cyc; if (r[0] == 1 && cores[1].on) { mark[2] = cores[1].idle; mark[3] = cores[1].cyc_; } return 0;
    }
    die("unknown swi", n); return 0;
}

#define OP(x) ((x) == 15 ? pc + 8 : r[x])
static void run(void)
{
    for (;;) {
        /* run the core that is behind; a waiting core does not run */
        core_t *a = &cores[0], *b = &cores[1];
        if (!b->on || b->waiting) { if (a->waiting) { K = a; die("deadlock, core 0 waits for", a->waiting); } K = a; }
        else K = a->waiting || b->cyc_ < a->cyc_ ? b : a;
        int me = K - cores;
        if (me && pc == THREAD_EXIT) { sem_release(thread_dead); b->on = 0; dual = 0; continue; }
        if (me && r[13] < K->minsp) K->minsp = r[13];
        int inI = pc >= IRAM_BASE;
        u32 w = (inI ? pc - IRAM_BASE : pc) >> 2;
        u32 sidx = inI ? symmap_i[w] : symmap_d[w];
        if (inI ? isentry_i[w] : isentry_d[w]) {
            sym_t *s = &syms[sidx - 1];
            if (s->track && !s->active[me]) { s->active[me] = 1; s->start[me] = cyc; s->ret[me] = r[14]; s->sp[me] = r[13]; s->calls++; }
        }
        u64 c0 = cyc;
        cache(pc, 0);
        u32 in; memcpy(&in, ptr(pc), 4);
        u32 next = pc + 4;
        cyc++; ninsn++;
        if (cond(in >> 28)) {
            u32 rn = (in >> 16) & 15, rd = (in >> 12) & 15;
            if ((in & 0x0ffffff0) == 0x012fff10) { /* bx */
                next = OP(in & 15); cyc += 2;
                if (next & 1) die("thumb", next);
            } else if ((in & 0x0fc000f0) == 0x00000090) { /* mul, mla */
                u32 rs = r[(in >> 8) & 15], v = r[in & 15] * rs;
                cyc += mulcyc(rs, 1);
                if (in & (1 << 21)) { v += r[rd]; cyc++; }
                r[rn] = v; if (in & (1 << 20)) { N = v >> 31; Z = !v; }
            } else if ((in & 0x0f8000f0) == 0x00800090) { /* long multiplies */
                u32 rs = r[(in >> 8) & 15], rm = r[in & 15]; int sg = (in >> 22) & 1;
                u64 v = sg ? (u64)((s64)(s32)rs * (s32)rm) : (u64)rs * rm;
                cyc += mulcyc(rs, sg) + 1;
                if (in & (1 << 21)) { v += ((u64)r[rn] << 32) | r[rd]; cyc++; }
                r[rn] = v >> 32; r[rd] = (u32)v;
                if (in & (1 << 20)) { N = v >> 63; Z = !v; }
            } else if ((in & 0x0fb00ff0) == 0x01000090) { /* swp */
                u32 a = r[rn], v;
                if (in & (1 << 22)) { v = rd8(a); wr8(a, r[in & 15]); } else { v = rd32(a); wr32(a, r[in & 15]); }
                r[rd] = v; cyc += 3;
            } else if ((in & 0x0e000090) == 0x00000090) { /* halfword / signed */
                u32 off = in & (1 << 22) ? ((in >> 4) & 0xf0) | (in & 15) : r[in & 15];
                u32 a = OP(rn), b = in & (1 << 23) ? a + off : a - off, ea = in & (1 << 24) ? b : a, v = 0;
                int op = (in >> 5) & 3;
                if (in & (1 << 20)) {
                    v = op == 1 ? rd16(ea) : op == 2 ? (u32)(s32)(int8_t)rd8(ea) : (u32)(s32)(int16_t)rd16(ea);
                    cyc += 2;
                } else { if (op != 1) die("ldrd/strd", in); wr16(ea, r[rd]); cyc++; }
                if (!(in & (1 << 24)) || (in & (1 << 21))) r[rn] = b;
                if (in & (1 << 20)) r[rd] = v;
            } else if ((in & 0x0fbf0fff) == 0x010f0000) { /* mrs */
                r[rd] = ((u32)N << 31) | ((u32)Z << 30) | ((u32)C << 29) | ((u32)V << 28) | 0x1f;
            } else if ((in & 0x0db0f000) == 0x0120f000) { /* msr: only flags matter here */
                u32 v = in & (1 << 25) ? shift(in & 0xff, 3, (in >> 7) & 30, 1) : r[in & 15];
                if (in & (1 << 19)) { N = v >> 31; Z = (v >> 30) & 1; C = (v >> 29) & 1; V = (v >> 28) & 1; }
            } else if ((in & 0x0c000000) == 0) { /* data processing */
                u32 op2, a; int byreg = 0;
                if (in & (1 << 25)) { u32 rot = (in >> 7) & 30; op2 = in & 0xff; shc = C; if (rot) { op2 = (op2 >> rot) | (op2 << (32 - rot)); shc = op2 >> 31; } a = OP(rn); }
                else if (in & 0x10) { byreg = 1; cyc++; op2 = (in & 15) == 15 ? pc + 12 : r[in & 15]; op2 = shift(op2, (in >> 5) & 3, r[(in >> 8) & 15] & 0xff, 1); a = rn == 15 ? pc + 12 : r[rn]; }
                else { op2 = shift(OP(in & 15), (in >> 5) & 3, (in >> 7) & 31, 0); a = OP(rn); }
                (void)byreg;
                int op = (in >> 21) & 15, S = (in >> 20) & 1, c = shc, v = V, wr = 1; u32 res;
#define ADDC(x, y, ci) do { u32 X = (x), Y = (y); u64 t = (u64)X + Y + (ci); res = (u32)t; c = t >> 32; v = ((~(X ^ Y) & (X ^ res)) >> 31) & 1; } while (0)
                switch (op) {
                case 0: res = a & op2; break; case 1: res = a ^ op2; break;
                case 2: ADDC(a, ~op2, 1); break; case 3: ADDC(op2, ~a, 1); break;
                case 4: ADDC(a, op2, 0); break; case 5: ADDC(a, op2, C); break;
                case 6: ADDC(a, ~op2, C); break; case 7: ADDC(op2, ~a, C); break;
                case 8: res = a & op2; wr = 0; break; case 9: res = a ^ op2; wr = 0; break;
                case 10: ADDC(a, ~op2, 1); wr = 0; break; case 11: ADDC(a, op2, 0); wr = 0; break;
                case 12: res = a | op2; break; case 13: res = op2; break;
                case 14: res = a & ~op2; break; default: res = ~op2; break;
                }
                if (S) { N = res >> 31; Z = !res; C = c; V = v; }
                if (wr) { if (rd == 15) { next = res; cyc += 2; } else r[rd] = res; }
            } else if ((in & 0x0c000000) == 0x04000000) { /* ldr/str */
                if ((in & 0x02000010) == 0x02000010) die("undefined", in);
                u32 off = in & (1 << 25) ? shift(r[in & 15], (in >> 5) & 3, (in >> 7) & 31, 0) : in & 0xfff;
                u32 a = OP(rn), b = in & (1 << 23) ? a + off : a - off, ea = in & (1 << 24) ? b : a, v = 0;
                int ld = (in >> 20) & 1;
                if (ld) { v = in & (1 << 22) ? rd8(ea) : rd32(ea); cyc += 2; }
                else { u32 s = rd == 15 ? pc + 12 : r[rd]; if (in & (1 << 22)) wr8(ea, s); else wr32(ea, s); cyc++; }
                if (!(in & (1 << 24)) || (in & (1 << 21))) r[rn] = b;
                if (ld) { if (rd == 15) { next = v; cyc += 2; } else r[rd] = v; }
            } else if ((in & 0x0e000000) == 0x08000000) { /* ldm/stm */
                if (in & (1 << 22)) die("ldm/stm ^", in);
                u32 list = in & 0xffff, n = __builtin_popcount(list), base = r[rn];
                int up = (in >> 23) & 1, pre = (in >> 24) & 1, ld = (in >> 20) & 1, first = 1;
                u32 nb = up ? base + 4 * n : base - 4 * n, a = up ? base + (pre ? 4 : 0) : nb + (pre ? 0 : 4);
                if (ld) {
                    if (in & (1 << 21)) r[rn] = nb;
                    for (int i = 0; i < 16; i++) if (list >> i & 1) { u32 v = rd32(a); a += 4; if (i == 15) { next = v; cyc += 2; } else r[i] = v; }
                    cyc += n + 1;
                } else {
                    for (int i = 0; i < 16; i++) if (list >> i & 1) {
                        wr32(a, i == 15 ? pc + 12 : r[i]); a += 4;
                        if (first && (in & (1 << 21))) r[rn] = nb;
                        first = 0;
                    }
                    cyc += n;
                }
            } else if ((in & 0x0e000000) == 0x0a000000) { /* b, bl */
                if (in & (1 << 24)) r[14] = pc + 4;
                next = pc + 8 + ((s32)(in << 8) >> 6); cyc += 2;
            } else if ((in & 0x0f000000) == 0x0f000000) {
                { core_t *self = K; cyc--; pc = next; if (swi(in & 0xffffff)) return; next = self->pc_; }
            } else die("undefined", in);
        }
        if (sidx) syms[sidx - 1].self += cyc - c0;
        if (next != pc + 4) /* leaving a tracked function? */
            for (int i = 0; i < nsyms && syms[i].track; i++)
                if (syms[i].active[me] && next == syms[i].ret[me] && r[13] == syms[i].sp[me]) { syms[i].active[me] = 0; syms[i].incl += cyc - syms[i].start[me]; }
        pc = next;
        if (pc & 3) die("bad pc", pc);
    }
}

/* ---- loading ---- */
static u32 load_elf(const char *fn)
{
    FILE *f = fopen(fn, "rb"); if (!f) { perror(fn); exit(1); }
    fseek(f, 0, SEEK_END); long n = ftell(f); rewind(f);
    uint8_t *d = malloc(n); if (fread(d, 1, n, f) != (size_t)n) exit(1); fclose(f);
    Elf32_Ehdr *e = (void *)d; Elf32_Phdr *p = (void *)(d + e->e_phoff); Elf32_Shdr *s = (void *)(d + e->e_shoff);
    /* load at the physical address (IRAM parts are copied by the codec's own start code), except
     * segments whose load address already is IRAM (the stub) */
    for (int i = 0; i < e->e_phnum; i++) if (p[i].p_type == PT_LOAD && p[i].p_filesz) memcpy(ptr(p[i].p_paddr), d + p[i].p_offset, p[i].p_filesz);
    for (int i = 0; i < e->e_shnum; i++) if (s[i].sh_type == SHT_SYMTAB) {
        Elf32_Sym *t = (void *)(d + s[i].sh_offset); char *str = (char *)d + s[s[i].sh_link].sh_offset;
        int cnt = s[i].sh_size / sizeof *t; syms = realloc(syms, (nsyms + cnt) * sizeof *syms);
        for (int k = 0; k < cnt; k++) {
            const char *nm = str + t[k].st_name; int ty = ELF32_ST_TYPE(t[k].st_info);
            if (!*nm || *nm == '$' || *nm == '.' || t[k].st_shndx == 0 || t[k].st_shndx >= SHN_LORESERVE) continue;
            if (!(s[t[k].st_shndx].sh_flags & SHF_EXECINSTR) || ty == STT_SECTION || ty == STT_OBJECT || ty == STT_FILE) continue;
            syms[nsyms++] = (sym_t){ .addr = t[k].st_value & ~1u, .name = nm };
        }
    }
    return e->e_entry;
}
static int bytrack(const void *a, const void *b) { const sym_t *x = a, *y = b; return x->track != y->track ? y->track - x->track : x->addr < y->addr ? -1 : x->addr > y->addr; }
static int byself(const void *a, const void *b) { const sym_t *x = a, *y = b; return x->self < y->self ? 1 : x->self > y->self ? -1 : 0; }
static int byaddr(const void *a, const void *b) { u32 x = syms[*(int *)a].addr, y = syms[*(int *)b].addr; return x < y ? -1 : x > y; }

int main(int argc, char **argv)
{
    const char *incl = "", *out = 0; int i, rate = 44100;
    for (i = 1; i < argc && argv[i][0] == '-'; i += 2) switch (argv[i][1]) {
        case 'm': misscost = atoi(argv[i + 1]); break; case 'w': ways = atoi(argv[i + 1]); break;
        case 's': semcost = atoi(argv[i + 1]); break; case 'o': out = argv[i + 1]; break; case 'i': incl = argv[i + 1]; break; case 'r': rate = atoi(argv[i + 1]); break;
        default: return 2;
    }
    if (argc - i != 3) { fprintf(stderr, "usage: arm7sim [-m miss] [-w ways] [-o pcm.raw] [-i funcs] stub.elf codec.elf file.m4a\n"); return 2; }
    if (out && !(pcmout = fopen(out, "wb"))) { perror(out); return 1; }
    owner = calloc(DRAM_SIZE / 16, 1); cores[0].on = 1;
    pc = load_elf(argv[i]); load_elf(argv[i + 1]);
    FILE *f = fopen(argv[i + 2], "rb"); if (!f) { perror(argv[i + 2]); return 1; }
    u32 len = fread(dram + FILE_ADDR, 1, 0x3000000, f); fclose(f);

    char l[4096]; snprintf(l, sizeof l, ",%s,", incl);
    for (int k = 0; k < nsyms; k++) { char q[256]; snprintf(q, sizeof q, ",%s,", syms[k].name); syms[k].track = strstr(l, q) != 0; }
    qsort(syms, nsyms, sizeof *syms, bytrack);
    symmap_d = calloc(DRAM_SIZE / 4, 2); symmap_i = calloc(IRAM_SIZE / 4, 2); isentry_d = calloc(DRAM_SIZE / 4, 1); isentry_i = calloc(IRAM_SIZE / 4, 1);
    int *o = malloc(nsyms * sizeof *o); for (int k = 0; k < nsyms; k++) o[k] = k;
    qsort(o, nsyms, sizeof *o, byaddr);
    for (int k = 0; k < nsyms; k++) {
        u32 a = syms[o[k]].addr, e = k + 1 < nsyms ? syms[o[k + 1]].addr : a + 0x1000; if (e - a > 0x20000) e = a + 0x20000;
        int inI = a >= IRAM_BASE; u32 b = inI ? IRAM_BASE : 0, lim = inI ? IRAM_SIZE : DRAM_SIZE;
        if (e > a && a - b < lim) (inI ? isentry_i : isentry_d)[(a - b) / 4] = 1;
        for (; a < e && a - b < lim; a += 4) (inI ? symmap_i : symmap_d)[(a - b) / 4] = o[k] + 1;
    }
    K = cores; memset(r, 0, sizeof r); r[0] = FILE_ADDR; r[1] = len; r[2] = rate; r[13] = STACK_TOP; r[14] = HALT_ADDR;
    run();
    double secs = (double)pcm_samples / rate, dec = (double)(mark[1] - mark[0]);
    printf("audio %.2f s, decode %.2f M cycles/s of audio (%.1f M insns/s, CPI %.2f), line fills %.0f k/s, write-backs %.0f k/s\n",
           secs, dec / secs / 1e6, ninsn / secs / 1e6, (double)cyc / ninsn, misses / secs / 1e3, wbacks / secs / 1e3);
    if (mark[3]) {
        u64 idle0 = cores[0].idle, busy1 = mark[3] > mark[0] ? mark[3] - mark[0] - mark[2] : 0;
        printf("two cores: main core busy %.2f M/s, second core busy %.2f M/s, second core's stack use %d bytes, unsafe accesses %llu\n",
               (dec - idle0) / secs / 1e6, busy1 / secs / 1e6, (int)(cores[1].r_[13] - cores[1].minsp), (unsigned long long)nunsafe);
    }
    if (mark[3]) for (int m = 0; m < 4; m++)
        printf("IRAM clashes if it has %d bank(s) of %3d KB: %.2f M/s of audio\n", 0x20000 >> bankshift[m], 1 << (bankshift[m] - 10), clash[m] / secs / 1e6);
    printf("inclusive:\n");
    for (int k = 0; k < nsyms && syms[k].track; k++) printf("  %-28s %7.3f M/s  %5.1f %%  %8llu calls\n", syms[k].name, syms[k].incl / secs / 1e6, 100 * syms[k].incl / dec, (unsigned long long)syms[k].calls);
    printf("self:\n"); qsort(syms, nsyms, sizeof *syms, byself);
    for (int k = 0; k < 30 && k < nsyms && syms[k].self; k++) printf("  %-28s %7.3f M/s  %5.1f %%\n", syms[k].name, syms[k].self / secs / 1e6, 100 * syms[k].self / dec);
    return 0;
}
