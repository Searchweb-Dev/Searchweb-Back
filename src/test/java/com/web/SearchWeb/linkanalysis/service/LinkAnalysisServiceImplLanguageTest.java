package com.web.SearchWeb.linkanalysis.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.web.SearchWeb.bookmark.dao.BookmarkDao;
import com.web.SearchWeb.folder.domain.FolderType;
import com.web.SearchWeb.folder.domain.MemberFolder;
import com.web.SearchWeb.folder.service.MemberFolderService;
import com.web.SearchWeb.linkanalysis.domain.FolderContext;
import com.web.SearchWeb.linkanalysis.domain.LinkAnalysisContextLevel;
import com.web.SearchWeb.linkanalysis.domain.LinkAnalysisLanguage;
import com.web.SearchWeb.linkanalysis.domain.LinkAnalysisResult;
import com.web.SearchWeb.linkanalysis.domain.PageContent;
import com.web.SearchWeb.tag.domain.MemberTag;
import com.web.SearchWeb.tag.service.MemberTagService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Answers;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 링크 분석 언어별 프롬프트 선택·라벨·미분류 보정 시험 (AI 호출 없음)
 */
class LinkAnalysisServiceImplLanguageTest {

    private static final String KO_GOLDEN = "link-analysis/golden/";

    private LinkAnalysisServiceImpl service;

    @BeforeEach
    void setUp() throws Exception {
        service = new LinkAnalysisServiceImpl(null, null, null, null, null, new ObjectMapper(), null);
        LinkAnalysisTestSupport.initWithClasspathPrompts(service);
    }

    // ---------- 프롬프트 선택 ----------

    @Test
    void missingOrUnknownLanguageUsesKoreanGoldenPrompts() throws Exception {
        for (String raw : new String[]{null, "", "ko", "fr", "en-US"}) {
            LinkAnalysisLanguage language = LinkAnalysisLanguage.from(raw);
            assertThat(systemPrompt(language)).isEqualTo(LinkAnalysisTestSupport.classpathText(KO_GOLDEN + "ko-system.txt"));
            String basic = buildPrompt(page(true), fewFolders(), tags(), List.of(), LinkAnalysisContextLevel.LOW_CONTEXT, language);
            assertThat(basic).isEqualTo(LinkAnalysisTestSupport.classpathText(KO_GOLDEN + "ko-basic-low_context-with-tags.txt"));
            String enriched = buildPrompt(page(false), manyFolders(), List.of(), folderContexts(), LinkAnalysisContextLevel.HIGH_CONTEXT, language);
            assertThat(enriched).isEqualTo(LinkAnalysisTestSupport.classpathText(KO_GOLDEN + "ko-enriched-high_context-no-tags.txt"));
        }
    }

    @Test
    void englishUsesEnglishSystemPromptFile() throws Exception {
        assertThat(systemPrompt(LinkAnalysisLanguage.EN))
                .isEqualTo(LinkAnalysisTestSupport.classpathText("prompts/link-analysis-system-v4-en.md"))
                .startsWith("You are an expert bookmark link analyzer.");
    }

    @Test
    void englishBasicPromptUsesEnglishLabelsAndUnsortedSystemFolderName() throws Exception {
        String prompt = buildPrompt(page(false), fewFolders(), List.of(), List.of(), LinkAnalysisContextLevel.LOW_CONTEXT, LinkAnalysisLanguage.EN);

        assertThat(prompt).startsWith("Context level:LOW_CONTEXT\nRecommendation policy:context: LOW_CONTEXT\n"
                + "folder: prefer proposing a new folder based on the link content; reuse an existing folder only on a strong match\n");
        assertThat(prompt).contains("User's existing folder candidates:[Unsorted (system folder), 강의, 개발]");
        assertThat(prompt).contains("\nKeywords: none\n").contains("\nMain headings: none\n");
        assertThat(prompt).doesNotContain("없음").doesNotContain("미분류").doesNotContain("페이지 정보");
    }

    @Test
    void englishBasicPromptWithoutFoldersFallsBackToUnsorted() throws Exception {
        String prompt = buildPrompt(page(true), List.of(), tags(), List.of(), LinkAnalysisContextLevel.HIGH_CONTEXT, LinkAnalysisLanguage.EN);

        assertThat(prompt).contains("User's existing folder candidates:[Unsorted]");
        assertThat(prompt).contains("folder: prefer a strong match with an existing folder; otherwise propose a new one\n");
        assertThat(prompt).contains("\nKeywords: spring, 자바, 백엔드\n");
    }

    @Test
    void englishEnrichedPromptUsesEnglishContextLabels() throws Exception {
        String prompt = buildPrompt(page(true), manyFolders(), tags(), folderContexts(), LinkAnalysisContextLevel.HIGH_CONTEXT, LinkAnalysisLanguage.EN);

        assertThat(prompt).contains("- Unsorted (system folder - only when analysis is impossible)\n");
        assertThat(prompt).contains("- 강의: 온라인 강의 모음.\n  Hashtags (frequency): [강의(12), 자바(5)]\n  Representative links: 인프런 - (자바) 기초");
        assertThat(prompt).contains("User's full existing tag dictionary:[강의, Spring (boot), 개발 도구]");
        assertThat(prompt).doesNotContain("시스템 폴더").doesNotContain("해시태그").doesNotContain("대표 링크").doesNotContain("미분류");
    }

    // ---------- 미분류 보정 ----------

    @Test
    void englishUnsortedSuggestionsAreCorrectedToCapitalizedFirstTag() throws Exception {
        for (String suggested : List.of("Unsorted", "unsorted", "Unorganized", "UNCATEGORIZED", "Default folder",
                "Unsorted (system folder)", "Uncategorized (misc)", "미분류", "기본 폴더")) {
            LinkAnalysisResult result = parse(aiJson(suggested, "code review", "tool"), LinkAnalysisLanguage.EN);
            assertThat(result.getSuggestedFolder().getFolderName()).as(suggested).isEqualTo("Code review");
            assertThat(result.getSuggestedFolder().isExisting()).as(suggested).isFalse();
            assertThat(result.getSuggestedFolder().getMemberFolderId()).as(suggested).isNull();
        }
    }

    @Test
    void englishCorrectionKeepsProperNounCasingAndMatchesExistingFolder() throws Exception {
        LinkAnalysisResult github = parse(aiJson("Unsorted", "GitHub", "development"), LinkAnalysisLanguage.EN);
        assertThat(github.getSuggestedFolder().getFolderName()).isEqualTo("GitHub");

        LinkAnalysisResult existing = parse(aiJson("Unsorted", "강의", "course"), LinkAnalysisLanguage.EN);
        assertThat(existing.getSuggestedFolder().getFolderName()).isEqualTo("강의");
        assertThat(existing.getSuggestedFolder().getMemberFolderId()).isEqualTo(1L);
        assertThat(existing.getSuggestedFolder().isExisting()).isTrue();
    }

    @Test
    void englishUnsortedWithoutTagsLinksToActualUnorganizedFolder() throws Exception {
        LinkAnalysisResult result = parse(aiJson("Unsorted"), LinkAnalysisLanguage.EN);

        assertThat(result.getSuggestedFolder().getMemberFolderId()).isEqualTo(100L);
        assertThat(result.getSuggestedFolder().getFolderName()).isEqualTo("미분류");
        assertThat(result.getSuggestedFolder().isExisting()).isTrue();
    }

    @Test
    void englishSharesTagLimitAndCaseInsensitiveMatching() throws Exception {
        LinkAnalysisResult result = parse(aiJson("Docs", "SPRING {BOOT}", "a", "b", "c", "d", "e"), LinkAnalysisLanguage.EN);

        assertThat(result.getSuggestedTags()).hasSize(5);
        assertThat(result.getSuggestedTags().get(0).getTagName()).isEqualTo("Spring {boot}");
        assertThat(result.getSuggestedTags().get(0).isExisting()).isTrue();
        assertThat(result.getSuggestedFolder().getFolderName()).isEqualTo("Docs");
    }

    @Test
    void koreanCorrectionIsUnchanged() throws Exception {
        // 한국어 요청: 영어 미분류 이름은 보정 대상이 아니다
        LinkAnalysisResult unsorted = parse(aiJson("Unsorted", "code review"), LinkAnalysisLanguage.KO);
        assertThat(unsorted.getSuggestedFolder().getFolderName()).isEqualTo("Unsorted");
        assertThat(unsorted.getSuggestedFolder().isExisting()).isFalse();

        // 한국어 요청: 첫 태그 그대로(대문자 보정 없음)
        LinkAnalysisResult korean = parse(aiJson("미분류", "code review"), LinkAnalysisLanguage.KO);
        assertThat(korean.getSuggestedFolder().getFolderName()).isEqualTo("code review");

        // 한국어 요청: 태그 없으면 DB 미분류 폴더 그대로
        LinkAnalysisResult noTags = parse(aiJson("미분류"), LinkAnalysisLanguage.KO);
        assertThat(noTags.getSuggestedFolder().getFolderName()).isEqualTo("미분류");
        assertThat(noTags.getSuggestedFolder().getMemberFolderId()).isEqualTo(100L);
    }

    @Test
    void parseFailureReturnsPageTitleAndDescriptionOnlyInBothLanguages() throws Exception {
        for (LinkAnalysisLanguage language : LinkAnalysisLanguage.values()) {
            LinkAnalysisResult result = parse("not json", language);
            assertThat(result.getTitle()).isEqualTo(page(true).getTitle());
            assertThat(result.getSuggestedTags()).isEmpty();
            assertThat(result.getSuggestedFolder()).isNull();
        }
    }

    // ---------- analyze 흐름 ----------

    @Test
    void analyzePassesLanguageToExtractorAndUsesEnglishSystemPrompt() throws Exception {
        ChatClient chatClient = mock(ChatClient.class, Answers.RETURNS_DEEP_STUBS);
        LinkMetadataExtractor extractor = mock(LinkMetadataExtractor.class);
        MemberFolderService folderService = mock(MemberFolderService.class);
        MemberTagService tagService = mock(MemberTagService.class);
        BookmarkDao bookmarkDao = mock(BookmarkDao.class);
        LinkAnalysisServiceImpl analyzer = new LinkAnalysisServiceImpl(chatClient, extractor, folderService, tagService, bookmarkDao, new ObjectMapper(), new OutboundUrlGuard());
        LinkAnalysisTestSupport.initWithClasspathPrompts(analyzer);

        String url = "http://93.184.216.34/page";
        when(extractor.extract(url, LinkAnalysisLanguage.EN)).thenReturn(page(true));
        when(folderService.listRootFolders(anyLong(), anyLong())).thenReturn(fewFolders());
        when(tagService.listByOwner(anyLong(), anyLong())).thenReturn(tags());
        when(bookmarkDao.selectFolderContexts(anyLong(), anyInt(), anyInt())).thenReturn(List.of());
        when(chatClient.prompt().system(anyString()).user(anyString()).call().content())
                .thenReturn(aiJson("Unsorted", "docs", "tool"));

        LinkAnalysisResult result = analyzer.analyze(7L, url, LinkAnalysisLanguage.EN);

        verify(extractor).extract(url, LinkAnalysisLanguage.EN);
        ArgumentCaptor<String> system = ArgumentCaptor.forClass(String.class);
        verify(chatClient.prompt(), atLeastOnce()).system(system.capture());
        assertThat(system.getAllValues()).contains(LinkAnalysisTestSupport.classpathText("prompts/link-analysis-system-v4-en.md"));
        assertThat(result.getSuggestedFolder().getFolderName()).isEqualTo("Docs");
    }

    // ---------- 고정 입력 ----------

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

    private String aiJson(String folder, String... tags) throws Exception {
        return new ObjectMapper().writeValueAsString(Map.of(
                "title", "Inflearn - Spring course",
                "description", "Introductory Spring Boot course covering core concepts and setup",
                "suggestedTags", List.of(tags),
                "suggestedFolder", folder));
    }

    // ---------- 리플렉션 호출 ----------

    private String systemPrompt(LinkAnalysisLanguage language) {
        Object set = ReflectionTestUtils.invokeMethod(service, "promptSetFor", language);
        return ((PromptSet) set).system();
    }

    private String buildPrompt(PageContent page, List<MemberFolder> folders, List<MemberTag> tags,
                               List<FolderContext> contexts, LinkAnalysisContextLevel level, LinkAnalysisLanguage language) {
        return ReflectionTestUtils.invokeMethod(service, "buildPrompt", page, folders, tags, contexts, level, language);
    }

    private LinkAnalysisResult parse(String aiResponse, LinkAnalysisLanguage language) {
        return ReflectionTestUtils.invokeMethod(service, "parseAndEnrich", aiResponse, fewFolders(), tags(), page(true), language);
    }
}
