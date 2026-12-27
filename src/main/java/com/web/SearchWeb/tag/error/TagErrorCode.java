package com.web.SearchWeb.tag.error;

import com.web.SearchWeb.config.exception.ErrorCode;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;

@Getter
@RequiredArgsConstructor
public enum TagErrorCode implements ErrorCode {
    Tag_NOT_FOUND(HttpStatus.NOT_FOUND, "T001", "태그를 찾을 수 없습니다."),
    TAG_FORBIDDEN(HttpStatus.FORBIDDEN, "T002", "해당 태그에 대한 권한이 없습니다."),
    TAG_NAME_TOO_LONG(HttpStatus.BAD_REQUEST, "T003", "태그는 50자까지 입력할 수 있습니다."),
    DUPLICATE_TAG_NAME(HttpStatus.CONFLICT, "T004", "이미 사용한 태그 이름입니다.");
    private final HttpStatus status;
    private final String code;
    private final String message;
}
