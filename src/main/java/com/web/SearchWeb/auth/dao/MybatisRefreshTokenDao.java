package com.web.SearchWeb.auth.dao;

import com.web.SearchWeb.auth.domain.RefreshToken;
import lombok.RequiredArgsConstructor;
import org.apache.ibatis.session.SqlSession;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.Map;

/**
 * 리프레시 토큰 데이터 접근 객체(DAO) 인터페이스
 */
@Repository
@RequiredArgsConstructor
public class MybatisRefreshTokenDao implements RefreshTokenDao {

    private final SqlSession sqlSession;
    private static final String NAMESPACE = "com.web.SearchWeb.auth.dao.RefreshTokenDao.";

    /**
     * 새로운 리프레시 토큰 저장
     */
    @Override
    public void insertRefreshToken(RefreshToken refreshToken) {
        sqlSession.insert(NAMESPACE + "insertRefreshToken", refreshToken);
    }

    /**
     * 토큰 해시값으로 리프레시 토큰 조회
     */
    @Override
    public RefreshToken findByTokenHash(String tokenHash) {
        return sqlSession.selectOne(NAMESPACE + "findByTokenHash", tokenHash);
    }

    /**
     * 토큰 해시값으로 리프레시 토큰 조회 (비관적 락 적용)
     */
    @Override
    public RefreshToken findByTokenHashForUpdate(String tokenHash) {
        return sqlSession.selectOne(NAMESPACE + "findByTokenHashForUpdate", tokenHash);
    }

    /**
     * 세션 ID + 버전으로 후속 토큰 조회
     */
    @Override
    public RefreshToken findBySessionIdAndVersion(String sessionId, int version) {
        Map<String, Object> params = new HashMap<>();
        params.put("sessionId", sessionId);
        params.put("version", version);
        return sqlSession.selectOne(NAMESPACE + "findBySessionIdAndVersion", params);
    }

    /**
     * 특정 토큰 해시값 삭제
     */
    @Override
    public void deleteByTokenHash(String tokenHash) {
        sqlSession.delete(NAMESPACE + "deleteByTokenHash", tokenHash);
    }

    /**
     * 한 번의 로그인(세션)에서 발급한 토큰 모두 삭제
     */
    @Override
    public void deleteBySessionId(String sessionId) {
        sqlSession.delete(NAMESPACE + "deleteBySessionId", sessionId);
    }

    /**
     * 특정 회원의 웹 세션 토큰 삭제 (확장 세션은 남긴다)
     */
    @Override
    public void deleteWebSessionsByMemberId(Long memberId, String extensionSessionPrefix) {
        Map<String, Object> params = new HashMap<>();
        params.put("memberId", memberId);
        params.put("extensionSessionPrefix", extensionSessionPrefix);
        sqlSession.delete(NAMESPACE + "deleteWebSessionsByMemberId", params);
    }

    /**
     * 만료된 토큰 일괄 삭제
     */
    @Override
    public int deleteExpired() {
        return sqlSession.delete(NAMESPACE + "deleteExpired");
    }

    /**
     * 토큰 로테이션 시 후속 버전 / grace 정보 저장
     */
    @Override
    public int markRotated(RefreshToken refreshToken) {
        return sqlSession.update(NAMESPACE + "markRotated", refreshToken);
    }
}
