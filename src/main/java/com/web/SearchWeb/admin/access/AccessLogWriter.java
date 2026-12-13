package com.web.SearchWeb.admin.access;

import org.apache.ibatis.session.SqlSession;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * AccessLogWriter
 * - 접속 기록 DB 쓰기. 인증 서비스 트랜잭션과 분리된 자체 짧은 트랜잭션(문장 시간 제한 2초)으로 실행한다(4.4절).
 * - 예외는 호출자(AccessRecorder 작업 스레드)가 받아 개인정보 없는 오류 로그만 남긴다.
 */
@Component
public class AccessLogWriter {

    private final AccessLogDao mapper;

    @Autowired
    public AccessLogWriter(SqlSession sqlSession) {
        this.mapper = sqlSession.getMapper(AccessLogDao.class);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 2)
    public void write(long memberId, LocalDate accessDate, OffsetDateTime firstSeenAt) {
        mapper.insertIfAbsent(memberId, accessDate, firstSeenAt);
    }
}
