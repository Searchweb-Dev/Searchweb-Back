package com.web.SearchWeb.admin.access;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.AbstractExecutorService;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/** 접속 기록 메모리 확인·실패 격리·오류 로그 (기술 설계 4.3·4.4·11.1절). */
class AccessRecorderTest {

    static final long MEMBER = 777_001L;

    /** 같은 스레드에서 바로 실행하는 실행기. */
    static class DirectExecutor extends AbstractExecutorService {
        boolean reject;

        @Override public void execute(Runnable command) {
            if (reject) {
                throw new RejectedExecutionException("queue full");
            }
            command.run();
        }
        @Override public void shutdown() { }
        @Override public List<Runnable> shutdownNow() { return List.of(); }
        @Override public boolean isShutdown() { return false; }
        @Override public boolean isTerminated() { return false; }
        @Override public boolean awaitTermination(long timeout, TimeUnit unit) { return true; }
    }

    static class MutableClock extends Clock {
        Instant now;
        MutableClock(Instant now) { this.now = now; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    AccessLogWriter writer;
    MutableClock clock;
    DirectExecutor executor;
    AccessRecorder recorder;
    ListAppender<ILoggingEvent> logs;
    Logger logger;

    @BeforeEach
    void setUp() {
        writer = mock(AccessLogWriter.class);
        clock = new MutableClock(Instant.parse("2027-01-08T05:32:05Z")); // 14:32:05 KST
        executor = new DirectExecutor();
        recorder = new AccessRecorder(writer, clock, null, executor, false);
        logger = (Logger) LoggerFactory.getLogger(AccessRecorder.class);
        logs = new ListAppender<>();
        logs.start();
        logger.addAppender(logs);
    }

    @AfterEach
    void tearDown() {
        logger.detachAppender(logs);
    }

    @Test
    void secondRequestSameDayDoesNotWrite() {
        recorder.record(MEMBER);
        recorder.record(MEMBER);
        recorder.record(MEMBER);
        verify(writer, times(1)).write(eq(MEMBER), eq(LocalDate.of(2027, 1, 8)),
                eq(OffsetDateTime.parse("2027-01-08T05:32:05Z")));
    }

    @Test
    void newKstDayWritesAgain() {
        recorder.record(MEMBER);
        clock.now = Instant.parse("2027-01-08T14:59:59Z"); // 23:59:59 KST 같은 날
        recorder.record(MEMBER);
        clock.now = Instant.parse("2027-01-08T15:00:00Z"); // 다음날 00:00 KST
        recorder.record(MEMBER);
        verify(writer).write(eq(MEMBER), eq(LocalDate.of(2027, 1, 8)), any());
        verify(writer).write(eq(MEMBER), eq(LocalDate.of(2027, 1, 9)), any());
        verify(writer, times(2)).write(anyLong(), any(), any());
    }

    @Test
    void nullMemberIgnored() {
        recorder.record(null);
        verify(writer, never()).write(anyLong(), any(), any());
    }

    @Test
    void writeFailureNeverThrowsLogsOneLineWithoutPersonalDataAndRetriesNextRequest() {
        doThrow(new IllegalStateException("insert failed for member 777001 email a@b.test"))
                .when(writer).write(anyLong(), any(), any());
        assertThatCode(() -> recorder.record(MEMBER)).doesNotThrowAnyException();
        assertThat(logs.list).hasSize(1);
        ILoggingEvent e = logs.list.get(0);
        assertThat(e.getLevel()).isEqualTo(Level.ERROR);
        String line = e.getFormattedMessage();
        assertThat(line).contains("date=2027-01-08").contains("kind=WRITE_ERROR")
                .contains("exception=java.lang.IllegalStateException");
        assertThat(line).doesNotContain("777001").doesNotContain("a@b.test").doesNotContain("insert failed");
        assertThat(e.getThrowableProxy()).isNull();

        // 메모리 표시가 지워져 같은 날 다음 요청이 다시 시도한다
        reset(writer);
        recorder.record(MEMBER);
        verify(writer, times(1)).write(eq(MEMBER), any(), any());
    }

    @Test
    void queueFullLogsOneLineAndRetriesLater() {
        executor.reject = true;
        assertThatCode(() -> recorder.record(MEMBER)).doesNotThrowAnyException();
        assertThat(logs.list).hasSize(1);
        assertThat(logs.list.get(0).getFormattedMessage()).contains("kind=QUEUE_FULL").doesNotContain("777001");
        executor.reject = false;
        recorder.record(MEMBER);
        verify(writer, times(1)).write(eq(MEMBER), any(), any());
    }

    @Test
    void realSingleWorkerQueueDrainsOnShutdown() throws Exception {
        ExecutorService real = java.util.concurrent.Executors.newSingleThreadExecutor();
        AccessRecorder r = new AccessRecorder(writer, clock, null, real, true);
        for (long id = 1; id <= 30; id++) {
            r.record(id);
        }
        r.shutdown();
        verify(writer, times(30)).write(anyLong(), any(), any());
    }

    @Test
    void recordAccessTokenNeverThrowsOnBadToken() {
        AccessRecorder r = new AccessRecorder(writer, clock,
                new com.web.SearchWeb.config.jwt.JwtUtils(new com.web.SearchWeb.config.jwt.JwtProperties(
                        "cGctaXQtb25seS10ZXN0LXNlY3JldC1rZXktMzItYnl0ZXMtbWluIQ==", 600000, 600000, "/api/auth")),
                executor, false);
        assertThatCode(() -> r.recordAccessToken("not.a.token")).doesNotThrowAnyException();
        verify(writer, never()).write(anyLong(), any(), any());
        assertThat(logs.list).hasSize(1);
        assertThat(logs.list.get(0).getFormattedMessage()).contains("kind=TOKEN_PARSE");
    }

    /** 표시 교체 직전에 다른 요청이 표시를 바꾸는 경쟁을 흉내 내는 저장소: 첫 교체 때 먼저 competing 값으로 바꿔 둔다. */
    static ConcurrentHashMap<Long, LocalDate> racingMarks(LocalDate competing) {
        return new ConcurrentHashMap<>() {
            boolean raced;

            @Override
            public boolean replace(Long key, LocalDate oldValue, LocalDate newValue) {
                if (!raced) {
                    raced = true;
                    super.put(key, competing);
                }
                return super.replace(key, oldValue, newValue);
            }
        };
    }

    @Test
    void midnightRaceRereadsMarkAndStillRecordsNewDay() {
        LocalDate d0 = LocalDate.of(2027, 1, 7);
        LocalDate d1 = LocalDate.of(2027, 1, 8);
        LocalDate d2 = LocalDate.of(2027, 1, 9);
        ConcurrentHashMap<Long, LocalDate> marks = racingMarks(d1);
        marks.put(MEMBER, d0);
        AccessRecorder r = new AccessRecorder(writer, clock, null, executor, false, marks);
        // 자정 직후 요청 B 가 D0 을 읽은 뒤, 자정 직전 요청 A 가 표시를 D1 로 바꾼 상황
        clock.now = Instant.parse("2027-01-08T15:00:00Z"); // 2027-01-09 00:00 KST
        r.record(MEMBER);
        verify(writer).write(eq(MEMBER), eq(d2), eq(OffsetDateTime.parse("2027-01-08T15:00:00Z")));
        assertThat(marks.get(MEMBER)).isEqualTo(d2);
        assertThat(logs.list).isEmpty();
    }

    @Test
    void sameDayRaceStillWritesOnce() {
        LocalDate d0 = LocalDate.of(2027, 1, 7);
        LocalDate today = LocalDate.of(2027, 1, 8);
        ConcurrentHashMap<Long, LocalDate> marks = racingMarks(today);
        marks.put(MEMBER, d0);
        AccessRecorder r = new AccessRecorder(writer, clock, null, executor, false, marks);
        // 다른 요청이 같은 날 기록을 먼저 맡으면 이 요청은 쓰지 않는다(같은 날 중복 억제 유지)
        r.record(MEMBER);
        verify(writer, never()).write(anyLong(), any(), any());
        assertThat(marks.get(MEMBER)).isEqualTo(today);
    }
}
