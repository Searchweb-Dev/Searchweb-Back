package com.web.SearchWeb.linkanalysis.service;

import com.web.SearchWeb.folder.domain.FolderType;
import com.web.SearchWeb.folder.domain.MemberFolder;
import com.web.SearchWeb.linkanalysis.domain.FolderContext;
import com.web.SearchWeb.linkanalysis.domain.LinkAnalysisContextLevel;
import com.web.SearchWeb.linkanalysis.domain.PageContent;
import com.web.SearchWeb.tag.domain.MemberTag;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 한국어 링크 분석 프롬프트 골든 시험
 * - 변경 전 코드(b2d07fe)로 만든 기준 파일과 한국어 프롬프트 조립 결과를 바이트 단위로 비교한다.
 * - 기준 파일 생성: 환경 변수 LINK_ANALYSIS_GOLDEN_WRITE=1 로 실행하면 src/test/resources 아래에 쓴다(첫 커밋 때 1회).
 */
class LinkAnalysisPromptGoldenTest {

    /** 한국어 v4 시스템 프롬프트 파일 SHA-256 (기술 설계 7.7절) */
    private static final String KO_SYSTEM_SHA256 = "3a900d17453e0fec465192c146e98cf2c287ed75e19feb590fcd996cec3d6f7b";
    private static final String GOLDEN_DIR = "link-analysis/golden/";
    private static final Path GOLDEN_SOURCE_DIR = Path.of("src/test/resources", GOLDEN_DIR);

    private LinkAnalysisServiceImpl service;

    @BeforeEach
    void setUp() throws Exception {
        service = new LinkAnalysisServiceImpl(null, null, null, null, null, null, null);
        injectPromptResources(service);
        Method init = LinkAnalysisServiceImpl.class.getDeclaredMethod("init");
        init.setAccessible(true);
        init.invoke(service);
    }

    @Test
    void koreanSystemPromptMatchesGolden() throws Exception {
        String system = koreanSystemPrompt();

        assertThat(sha256(system.getBytes(StandardCharsets.UTF_8))).isEqualTo(KO_SYSTEM_SHA256);
        assertGolden("ko-system.txt", system);
    }

    @Test
    void koreanUserPromptsMatchGolden() throws Exception {
        for (Map.Entry<String, String> entry : renderAllCases().entrySet()) {
            assertGolden(entry.getKey(), entry.getValue());
        }
    }

    // 고정 입력 조합: 기본형/강화형 × HIGH/LOW × 태그·키워드 있음/없음 + 폴더 없음 기본형
    private Map<String, String> renderAllCases() throws Exception {
        Map<String, String> out = new LinkedHashMap<>();
        for (String kind : List.of("basic", "enriched")) {
            for (LinkAnalysisContextLevel level : LinkAnalysisContextLevel.values()) {
                for (boolean rich : List.of(true, false)) {
                    String name = "ko-" + kind + "-" + level.name().toLowerCase() + "-" + (rich ? "with-tags" : "no-tags") + ".txt";
                    List<FolderContext> contexts = "enriched".equals(kind) ? folderContexts() : List.of();
                    List<MemberFolder> folders = level == LinkAnalysisContextLevel.HIGH_CONTEXT ? manyFolders() : fewFolders();
                    out.put(name, buildPrompt(page(rich), folders, rich ? tags() : List.of(), contexts, level));
                }
            }
        }
        out.put("ko-basic-low_context-no-folders.txt",
                buildPrompt(page(false), List.of(), List.of(), List.of(), LinkAnalysisContextLevel.LOW_CONTEXT));
        return out;
    }

    private PageContent page(boolean rich) {
        return PageContent.builder()
                .title("인프런 {강의} - 스프링\u0007 입문")
                .description("스프링 부트 입문 강의 {설명}")
                .mainTextSnippet("본문 ".repeat(400))
                .domain("www.inflearn.com")
                .url("https://www.inflearn.com/course/spring?x={y}")
                .keywords(rich ? List.of("spring", "자바", "백엔드") : List.of())
                .headings(rich ? List.of("스프링 입문", "커리큘럼") : List.of())
                .build();
    }

    private List<MemberTag> tags() {
        return List.of(
                MemberTag.builder().memberTagId(1L).tagName("강의").build(),
                MemberTag.builder().memberTagId(2L).tagName("Spring {boot}").build(),
                MemberTag.builder().memberTagId(3L).tagName("강의").build(),
                MemberTag.builder().memberTagId(4L).tagName("개발\u0001도구").build());
    }

    private List<MemberFolder> fewFolders() {
        List<MemberFolder> folders = new ArrayList<>();
        folders.add(folder(100L, "미분류", FolderType.UNORGANIZED));
        folders.add(folder(1L, "강의", FolderType.CUSTOM));
        folders.add(folder(2L, "개발", FolderType.CUSTOM));
        return folders;
    }

    private List<MemberFolder> manyFolders() {
        List<MemberFolder> folders = new ArrayList<>();
        folders.add(folder(100L, "미분류", FolderType.UNORGANIZED));
        for (long id = 1; id <= 11; id++) {
            folders.add(folder(id, "폴더" + id, FolderType.CUSTOM));
        }
        return folders;
    }

    private MemberFolder folder(Long id, String name, FolderType type) {
        return MemberFolder.builder().memberFolderId(id).folderName(name).folderType(type).build();
    }

    private List<FolderContext> folderContexts() {
        return List.of(
                FolderContext.builder().memberFolderId(100L).folderName("미분류").folderType("UNORGANIZED")
                        .bookmarkCount(3).build(),
                FolderContext.builder().memberFolderId(1L).folderName("강의").folderType("CUSTOM")
                        .description("온라인 강의 모음").bookmarkCount(12)
                        .sampleTitles(List.of("인프런 - {자바} 기초\u0002", "유데미 - 리액트 " + "가".repeat(70)))
                        .topTags(List.of("강의(12)", "자바(5)"))
                        .build(),
                FolderContext.builder().memberFolderId(2L).folderName("개발").folderType("CUSTOM")
                        .description("개발 문서.").bookmarkCount(0)
                        .build());
    }

    // 리팩터링 전후 시그니처 차이를 흡수: 언어 인자가 있으면 KO를 넘긴다
    private String buildPrompt(PageContent page, List<MemberFolder> folders, List<MemberTag> tags,
                               List<FolderContext> contexts, LinkAnalysisContextLevel level) throws Exception {
        for (Method m : LinkAnalysisServiceImpl.class.getDeclaredMethods()) {
            if (!m.getName().equals("buildPrompt")) continue;
            m.setAccessible(true);
            Class<?>[] types = m.getParameterTypes();
            if (types.length == 5) {
                return (String) m.invoke(service, page, folders, tags, contexts, level);
            }
            if (types.length == 6 && types[5].isEnum()) {
                return (String) m.invoke(service, page, folders, tags, contexts, level, koEnum(types[5]));
            }
        }
        throw new IllegalStateException("buildPrompt not found");
    }

    // 리팩터링 전: systemPrompt 필드 / 후: promptSetFor(KO).system()
    private String koreanSystemPrompt() throws Exception {
        try {
            Field f = LinkAnalysisServiceImpl.class.getDeclaredField("systemPrompt");
            f.setAccessible(true);
            return (String) f.get(service);
        } catch (NoSuchFieldException ignored) {
            for (Method m : LinkAnalysisServiceImpl.class.getDeclaredMethods()) {
                if (m.getName().equals("promptSetFor") && m.getParameterCount() == 1) {
                    m.setAccessible(true);
                    Object set = m.invoke(service, koEnum(m.getParameterTypes()[0]));
                    Method system = set.getClass().getDeclaredMethod("system");
                    system.setAccessible(true);
                    return (String) system.invoke(set);
                }
            }
            throw new IllegalStateException("system prompt not found");
        }
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private Object koEnum(Class<?> type) {
        return Enum.valueOf((Class<? extends Enum>) type, "KO");
    }

    // @Value("${...}") Resource 필드를 실제 application.properties 값으로 채운다
    private void injectPromptResources(Object target) throws IOException {
        Properties props = new Properties();
        try (InputStream in = new ClassPathResource("application.properties").getInputStream()) {
            props.load(new java.io.InputStreamReader(in, StandardCharsets.UTF_8));
        }
        for (Field field : LinkAnalysisServiceImpl.class.getDeclaredFields()) {
            Value value = field.getAnnotation(Value.class);
            if (value == null || !Resource.class.isAssignableFrom(field.getType())) continue;
            String location = resolve(value.value(), props);
            assertThat(location).startsWith("classpath:");
            ReflectionTestUtils.setField(target, field.getName(), new ClassPathResource(location.substring("classpath:".length())));
        }
    }

    private String resolve(String expression, Properties props) {
        Pattern p = Pattern.compile("\\$\\{([^}:]+)}");
        String current = expression;
        for (int i = 0; i < 5; i++) {
            Matcher m = p.matcher(current);
            StringBuilder sb = new StringBuilder();
            boolean found = false;
            while (m.find()) {
                found = true;
                String v = props.getProperty(m.group(1));
                assertThat(v).as("property %s", m.group(1)).isNotNull();
                m.appendReplacement(sb, Matcher.quoteReplacement(v.trim()));
            }
            m.appendTail(sb);
            current = sb.toString();
            if (!found) break;
        }
        return current;
    }

    private void assertGolden(String name, String actual) throws IOException {
        if ("1".equals(System.getenv("LINK_ANALYSIS_GOLDEN_WRITE"))) {
            Files.createDirectories(GOLDEN_SOURCE_DIR);
            Files.write(GOLDEN_SOURCE_DIR.resolve(name), actual.getBytes(StandardCharsets.UTF_8));
            return;
        }
        ClassPathResource golden = new ClassPathResource(GOLDEN_DIR + name);
        assertThat(golden.exists()).as("golden file %s", name).isTrue();
        byte[] expected = golden.getInputStream().readAllBytes();
        assertThat(actual.getBytes(StandardCharsets.UTF_8)).as("golden %s", name).isEqualTo(expected);
    }

    private static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }
}
