/* Stand-in for the Rockbox core: just enough of codec_api to run one file through a codec.
 * With -DSINGLE_CORE create_thread fails. Built by run.sh with the target's flags. */
#include "config.h"
#include "codecs.h"
#include "metadata.h"
#include <string.h>

#define CODEC_HDR ((struct codec_header *)0x03e80000)

static struct codec_api api;
static struct mp3entry id3;
static const unsigned char *file;
static unsigned char heap[0x80000] __attribute__((aligned(16)));

static void host_log(const char *s, int v)
{ register const char *a asm("r0") = s; register int b asm("r1") = v; asm volatile("swi 2" : : "r"(a), "r"(b) : "memory"); }
static void host_mark(int n)
{ register int a asm("r0") = n; asm volatile("swi 3" : : "r"(a) : "memory"); }

static void *get_buffer(size_t *size) { *size = sizeof heap; return heap; }
static void pcm(const void *ch1, const void *ch2, int count)
{
#ifdef SLOW_PCM /* stand-in for the DSP: n loops of 4 cycles before the samples are read */
    { int n_ = SLOW_PCM; asm volatile("1: subs %0, %0, #1\n bne 1b" : "+r"(n_) : : "cc"); }
#endif

    register const void *a asm("r0") = ch1; register const void *b asm("r1") = ch2; register int c asm("r2") = count;
    asm volatile("swi 1" : : "r"(a), "r"(b), "r"(c) : "memory");
}
static size_t avail(size_t n) { size_t l = api.filesize - api.curpos; return n < l ? n : l; }
static size_t rdbuf(void *p, size_t n) { n = avail(n); memcpy(p, file + api.curpos, n); api.curpos += n; return n; }
static void *reqbuf(size_t *real, size_t n) { *real = avail(n); return (void *)(file + api.curpos); }
static void advance(size_t n) { api.curpos += avail(n); }
static bool seek(size_t p) { if (p > (size_t)api.filesize) return false; api.curpos = p; return true; }
static void ignore_ul(unsigned long v) { (void)v; }
#ifdef AAC_DIAG /* print the diagnostic codec's results */
#include "aac_diag.h"
static void ignore_sz(size_t v)
{
    static const char * const n[] = { "frames", "period", "parse", "output", "wait", "job", "job_max", "wake_cop", "waited", "wake_main" };
    const uint32_t *w = (const uint32_t *)v; int m, i;
    if (*w++ != AAC_DIAG_MAGIC) return;
    for (m = 0; m < DIAG_MODES; m++) for (i = 0; i < 10; i++) host_log(n[i], *w++);
}
#else
static void ignore_sz(size_t v) { (void)v; }
#endif
static void do_nothing(void) { }
static unsigned int create_thread_(void (*fn)(void), void *stack, size_t size, unsigned flags, const char *name
                                   IF_PRIO(, int priority) IF_COP(, unsigned int core))
{
#ifdef SINGLE_CORE
    return 0;
#else
    register void *a asm("r0") = (void *)fn; register void *b asm("r1") = (char *)stack + size;
    asm volatile("swi 7" : : "r"(a), "r"(b) : "memory");
    return 1;
#endif
}
static void thread_wait_(unsigned int id) { (void)id; asm volatile("swi 8" : : : "memory"); }
static void sem_init_(struct semaphore *s, int max, int start)
{ register void *a asm("r0") = s; register int b asm("r1") = max; register int c asm("r2") = start; asm volatile("swi 4" : : "r"(a), "r"(b), "r"(c) : "memory"); }
static int sem_wait_(struct semaphore *s, int timeout)
{ register void *a asm("r0") = s; (void)timeout; asm volatile("swi 5" : : "r"(a) : "memory"); return 0; }
static void sem_release_(struct semaphore *s)
{ register void *a asm("r0") = s; asm volatile("swi 6" : : "r"(a) : "memory"); }
static void configure(int s, intptr_t v) { (void)s; (void)v; }
static long command(intptr_t *p)
{
#ifdef SEEK_AT /* seek test: at frame SEEK_AT, seek to SEEK_MS (possibly backwards), twice */
    static int n;
    if (++n == SEEK_AT || n == 2 * SEEK_AT) { *p = SEEK_MS; return CODEC_ACTION_SEEK_TIME; }
#endif
#ifdef HALT_AT
    static int h;
    if (++h == HALT_AT) return CODEC_ACTION_HALT;
#endif
    (void)p; return CODEC_ACTION_NULL;
}

void _start(const unsigned char *f, size_t len, int rate)
{
    int ret;
    memset(&api, 0, sizeof api); memset(&id3, 0, sizeof id3);
    file = f; api.filesize = len; api.id3 = &id3;
    id3.frequency = rate; id3.filesize = len; id3.codectype = AFMT_MP4_AAC; id3.length = 1000;
#ifdef LEAD_TRIM
    id3.lead_trim = LEAD_TRIM; id3.tail_trim = TAIL_TRIM;
#endif
    api.codec_get_buffer = get_buffer; api.pcmbuf_insert = pcm; api.set_elapsed = ignore_ul;
    api.read_filebuf = rdbuf; api.request_buffer = reqbuf; api.advance_buffer = advance; api.seek_buffer = seek;
    api.seek_complete = do_nothing; api.set_offset = ignore_sz; api.configure = configure; api.get_command = command;
    api.yield = do_nothing; api.commit_dcache = do_nothing; api.commit_discard_dcache = do_nothing; api.commit_discard_idcache = do_nothing;
    api.create_thread = create_thread_; api.thread_wait = thread_wait_;
    api.semaphore_init = sem_init_; api.semaphore_wait = sem_wait_; api.semaphore_release = sem_release_;
    api.memset = memset; api.memcpy = memcpy; api.memmove = memmove;

    *CODEC_HDR->api = &api;
    ret = CODEC_HDR->entry_point(CODEC_LOAD);
    if (ret) host_log("codec load failed", ret);
    host_mark(0);
    ret = CODEC_HDR->run_proc();
    host_mark(1);
    if (ret) { host_log("codec_run returned", ret); host_log("file position", api.curpos); host_log("file size", api.filesize); }
    ret = CODEC_HDR->entry_point(CODEC_UNLOAD);
    if (ret) host_log("codec unload failed", ret);
    asm volatile("swi 0");
}
