package com.web.SearchWeb.admin.access;

import com.web.SearchWeb.common.time.KstDates;
import com.web.SearchWeb.config.jwt.JwtUtils;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * AccessRecorder
 * - 접속 기록(회원·KST 날짜 1행)을 요청 흐름과 분리해 비동기로 남긴다 (기술 설계 4.2~4.4절).
 * - 요청 스레드: 메모리 확인("그날 기록 중/완료") + 대기열 넣기만. DB 쓰기는 전용 작업 스레드 1개(대기열 1,000).
 * - 어떤 경우에도 예외를 밖으로 던지지 않는다(로그인·갱신·API 응답은 기록 성공 여부와 무관).
 * - 실패(쓰기 예외·대기열 넘침)는 서버 오류 로그 한 줄만: KST 날짜·실패 종류·예외 클래스 이름.
 *   회원 ID·이메일·검색어·요청 경로·예외 메시지 원문은 남기지 않는다. DB 에 실패를 저장하지 않는다.
 * - 쓰기 실패 시 메모리 표시를 지워 같은 회원의 다음 요청이 다시 시도한다.
 */
@Slf4j
@Component
public class AccessRecorder {

    static final int QUEUE_CAPACITY = 1_000;

    private final AccessLogWriter writer;
    private final Clock clock;
    private final JwtUtils jwtUtils;
    private final ExecutorService executor;
    private final boolean ownsExecutor;
    /** 회원별 "그날 기록 중/완료" 표시(인스턴스별). */
    private final ConcurrentHashMap<Long, LocalDate> marks;

    @Autowired
    public AccessRecorder(AccessLogWriter writer, Clock clock, JwtUtils jwtUtils) {
        this(writer, clock, jwtUtils, newSingleWorker(), true);
    }

    /** 시험용: 실행기를 바꿔 끼운다. */
    AccessRecorder(AccessLogWriter writer, Clock clock, JwtUtils jwtUtils, ExecutorService executor,
                   boolean ownsExecutor) {
        this(writer, clock, jwtUtils, executor, ownsExecutor, new ConcurrentHashMap<>());
    }

    /** 시험용: 표시 저장소도 바꿔 끼운다(동시 교체 경쟁 재현). */
    AccessRecorder(AccessLogWriter writer, Clock clock, JwtUtils jwtUtils, ExecutorService executor,
                   boolean ownsExecutor, ConcurrentHashMap<Long, LocalDate> marks) {
        this.writer = writer;
        this.clock = clock;
        this.jwtUtils = jwtUtils;
        this.executor = executor;
        this.ownsExecutor = ownsExecutor;
        this.marks = marks;
    }

    private static ExecutorService newSingleWorker() {
        ThreadPoolExecutor ex = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(QUEUE_CAPACITY), r -> {
            Thread t = new Thread(r, "access-log-writer");
            t.setDaemon(true);
            return t;
        }, new ThreadPoolExecutor.AbortPolicy());
        return ex;
    }

    /** 인증 주체 회원의 오늘 접속을 기록한다(그날 처음 한 번만 DB 쓰기). */
    public void record(Long memberId) {
        LocalDate date = null;
        try {
            if (memberId == null) {
                return;
            }
            Instant now = clock.instant();
            date = KstDates.dateOf(now);
            // 표시 교체에 실패하면 다시 읽는다: 다른 요청이 같은 날로 바꿨으면 끝, 다른 날(자정 경계)로 바꿨으면 다시 시도
            while (true) {
                LocalDate prev = marks.get(memberId);
                if (date.equals(prev)) {
                    return; // 같은 날 기록을 이미 맡았거나 끝냈다
                }
                boolean claimed = prev == null
                        ? marks.putIfAbsent(memberId, date) == null
                        : marks.replace(memberId, prev, date);
                if (claimed) {
                    break;
                }
            }
            final LocalDate d = date;
            final OffsetDateTime firstSeenAt = OffsetDateTime.ofInstant(now, ZoneOffset.UTC);
            try {
                executor.execute(() -> write(memberId, d, firstSeenAt));
            } catch (RejectedExecutionException e) {
                marks.remove(memberId, d);
                logFailure(d, "QUEUE_FULL", e);
            }
        } catch (RuntimeException e) {
            logFailure(date, "UNEXPECTED", e);
        }
    }

    /** 갱신·교환 응답의 access token 에서 회원을 꺼내 기록한다. 실패해도 예외 없음. */
    public void recordAccessToken(String accessToken) {
        try {
            if (accessToken == null) {
                return;
            }
            record(jwtUtils.extractMemberId(accessToken));
        } catch (RuntimeException e) {
            logFailure(null, "TOKEN_PARSE", e);
        }
    }

    private void write(long memberId, LocalDate date, OffsetDateTime firstSeenAt) {
        try {
            writer.write(memberId, date, firstSeenAt);
        } catch (RuntimeException e) {
            marks.remove(memberId, date);
            logFailure(date, "WRITE_ERROR", e);
        }
    }

    private static void logFailure(LocalDate date, String kind, Throwable e) {
        log.error("[AccessLog] record failed date={} kind={} exception={}", date, kind, e.getClass().getName());
    }

    /** 정상 종료 때 대기열을 비우고 끝낸다(최대 5초). */
    @PreDestroy
    void shutdown() {
        if (!ownsExecutor) {
            return;
        }
        executor.shutdown();
        try {
            if (!executor.awaitTermination(5, TimeUnit.SECONDS)) {
                executor.shutdownNow();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            executor.shutdownNow();
        }
    }
}
