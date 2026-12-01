---
tier: T2
suffix: brd_review_real_ai_audit_ui
workspace: refactor-ai-orchestrator-2026-11-27
status: S3_PROPOSED
---

# 09 · Solution & Code Demo — `brd_review_real_ai_audit_ui`

## 1. Phân tích Nguyên nhân Gốc (Ánh xạ F1–F3 với `file:line`)

| ID | Phát hiện thực tế (`file:line` + Runtime DB) | Giải pháp tối ưu duy nhất |
| :--- | :--- | :--- |
| **F1** | `StoryWorkspace.tsx:112-124` bấm `Chạy /brd_review` gọi `POST /api/v1/stories/{id}/brd-review`, nhưng `handlers_brd_jira.go:115-148` (`handleStoryBRDReview`) **chỉ chạy Python `lint.py` 0-token**, không gọi LLM. Kết quả live DB `story2`: `model_calls = 0`, `systematized_brd_md = 0B`. | Hợp nhất `rt.runFullStoryBRDReview(ctx, st)` chạy đủ **B1 Python Lint 0-token + B2/B3 AI Review & Systematize thật** (đọc đúng `default_runner` + `planner_model` từ `.orchestrator/cli_settings.json`) cho cả `POST /api/v1/stories/{id}/brd-review` lẫn `POST /api/v1/stories/{id}/steps/story.brd_review/run`. |
| **F2** | `brd_synthesizer.go:29-34, 155-202` chỉ yêu cầu LLM trả `frs/nfrs/acs/systematized_brd_md`, thiếu báo cáo **AI Review Findings** (review chỗ nào, vấn đề gì, đề xuất sửa ra sao, model nào đã chạy) và chưa lưu `ai_review_<suffix>.json` để nạp lại qua `GET /api/v1/stories/{id}`. | Mở rộng schema JSON thành `StoryAIReviewReport` (`verdict`, `summary`, `runner`, `model`, `duration_ms`, `findings[]`), lưu nguyên tử vào `.orchestrator/stories/<suffix>/ai_review_<suffix>.json` (mask secret qua `scout.RedactAuditText`), gắn `latest_ai_review` vào `StoryDetailDTO` và ghi đầy đủ vào SQLite `model_calls`. |
| **F3** | `StoryWorkspace.tsx` & `StoryLintPanel.tsx` chỉ hiển thị bảng 12 luật Python lint (thiếu khối **AI BRD Review** + bảng **FR/NFR/AC** đã hệ thống hóa) và không hiển thị trạng thái đang chạy AI trên nút `Chạy /brd_review`. | Tạo `StoryAIReviewPanel.tsx` (`<= 210 LOC`) hiển thị ngay trên Story: **Model AI + thời lượng + AI Verdict + Tóm tắt review + Bảng vị trí/vấn đề/đề xuất + FR/NFR/AC**; đổi nhãn `StoryLintPanel` thành `B1 · BRD Lint 0-token`; hiển thị `"Đang gọi AI /brd_review..."` khi chạy; đồng bộ ngay `AICallLogPanel`. |

---

## 2. Code Demo (Chờ User APPROVE trước khi thực thi S4)

### Code Demo 1 — Hợp nhất `runFullStoryBRDReview` + Báo cáo AI Review (`internal/adapters/api/brd_synthesizer.go` & `handlers_brd_jira.go`)
```go
type StoryAIReviewFinding struct {
	Severity       string `json:"severity"`       // S0 | S1 | S2
	Category       string `json:"category"`       // logic | ambiguity | security | edge_case | missing_ac
	Section        string `json:"section"`        // Vị trí / mục trong BRD được AI review
	Issue          string `json:"issue"`          // Vấn đề AI phát hiện
	Recommendation string `json:"recommendation"` // Đề xuất chỉnh sửa cụ thể
}

type StoryAIReviewReport struct {
	Verdict      string                 `json:"verdict"`
	Summary      string                 `json:"summary"`
	Runner       string                 `json:"runner"`
	Model        string                 `json:"model"`
	DurationMS   int64                  `json:"duration_ms"`
	ReviewedAt   string                 `json:"reviewed_at"`
	ArtifactPath string                 `json:"artifact_path,omitempty"`
	Findings     []StoryAIReviewFinding `json:"findings"`
}

func (rt *Router) runFullStoryBRDReview(ctx context.Context, st domain.Story) (brdreview.LintResult, *StoryAIReviewReport, domain.Story, error) {
	// B1: 0-token Python Lint
	lintRes, _, err := rt.executeStoryLint(ctx, st)
	if err != nil {
		return lintRes, nil, st, err
	}
	// B2/B3: Real AI Review & Systematize using user's configured planner_model (records into SQLite model_calls)
	started := time.Now().Unix()
	sysStory, aiReport, err := rt.reviewAndSystematizeStoryViaLLM(ctx, st, lintRes)
	if err != nil {
		_, _ = rt.stepStore.RecordStepRun(ctx, workflow.StepRunRecord{
			EntityType: domain.EntityStory, EntityID: st.ID, StepID: "story.brd_review",
			Status: workflow.StepStatusFailed, ErrorText: err.Error(), StartedAt: started, FinishedAt: time.Now().Unix(),
		})
		return lintRes, nil, st, err
	}
	sysStory.State = "BRD_REVIEWED"
	updated, uErr := rt.stories.UpdateStory(ctx, sysStory, "brd_review",
		fmt.Sprintf("AI BRD review (%s/%s): %s (%d findings, %d FRs, %d ACs)",
			aiReport.Runner, aiReport.Model, aiReport.Verdict, len(aiReport.Findings), len(sysStory.FRs), len(sysStory.ACs)))
	if uErr != nil {
		return lintRes, aiReport, st, uErr
	}
	_, _ = rt.stepStore.RecordStepRun(ctx, workflow.StepRunRecord{
		EntityType: domain.EntityStory, EntityID: st.ID, StepID: "story.brd_review",
		Status: workflow.StepStatusDone, ArtifactPath: aiReport.ArtifactPath, StartedAt: started, FinishedAt: time.Now().Unix(),
	})
	return lintRes, aiReport, updated, nil
}
```

### Code Demo 2 — `handleStoryBRDReview` gọi thật `runFullStoryBRDReview` (`internal/adapters/api/handlers_brd_jira.go`)
```go
func (rt *Router) handleStoryBRDReview(w http.ResponseWriter, r *http.Request) {
	if !rt.requirePool(w) {
		return
	}
	id, err := parsePathInt64(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		LintOnly bool `json:"lint_only"`
	}
	_ = decodeJSONBody(r, &req)
	st, err := rt.stories.GetStory(r.Context(), id)
	if err != nil {
		mapStoreError(w, err)
		return
	}
	if strings.TrimSpace(effectiveStoryBRD(st)) == "" {
		writeError(w, http.StatusBadRequest, "empty_brd", "story has no BRD content to review")
		return
	}
	if req.LintOnly {
		lintRes, updated, lErr := rt.executeStoryLint(r.Context(), st)
		if lErr != nil {
			writeError(w, http.StatusBadGateway, "brd_review_failed", lErr.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"story": updated, "lint": lintRes})
		return
	}
	lintRes, aiReport, updated, err := rt.runFullStoryBRDReview(r.Context(), st)
	if err != nil {
		writeError(w, http.StatusBadGateway, "brd_review_failed", err.Error())
		return
	}
	rt.sse.Publish("story.brd_reviewed", string(domain.EntityStory), st.ID, map[string]any{
		"external_key": st.ExternalKey,
		"verdict":      aiReport.Verdict,
		"runner":       aiReport.Runner,
		"model":        aiReport.Model,
		"ai_findings":  len(aiReport.Findings),
		"lint_count":   len(lintRes.Findings),
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"story":     updated,
		"lint":      lintRes,
		"ai_review": aiReport,
	})
}
```

### Code Demo 3 — `StoryAIReviewPanel.tsx` hiển thị trực quan Model AI, vị trí review, đề xuất & FR/NFR/AC (`web/src/components/StoryAIReviewPanel.tsx`)
```tsx
export function StoryAIReviewPanel(props: {
  review: StoryAIReviewReport | null | undefined;
  frs: RequirementItem[];
  nfrs: RequirementItem[];
  acs: string[];
}) {
  const { review, frs, nfrs, acs } = props;
  if (!review) return null;
  const findings = review.findings ?? [];
  return (
    <section className="cms-card p-4 space-y-3" aria-label="AI BRD Review Report">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles size={16} style={{ color: "var(--cms-primary)" }} />
          <h3 className="cms-title-md m-0">Kết quả AI Review BRD ({findings.length} nhận xét)</h3>
          <StatusBadge label={`${review.runner} / ${review.model}`} tone="primary" />
          <StatusBadge label={review.verdict || "REVIEWED"} />
          <span className="cms-meta cms-num">{review.duration_ms}ms</span>
        </div>
      </div>
      {review.summary && (
        <div className="p-3 rounded-xl border text-xs" style={{ background: "var(--cms-surface-strong)", borderColor: "var(--cms-border)" }}>
          {review.summary}
        </div>
      )}
      {findings.length > 0 && (
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="text-left border-b" style={{ borderColor: "var(--cms-border)" }}>
              <th className="py-2 pr-3">Mức độ</th>
              <th className="py-2 pr-3">Vị trí / Hạng mục</th>
              <th className="py-2 pr-3">Vấn đề AI phát hiện</th>
              <th className="py-2">Đề xuất sửa</th>
            </tr>
          </thead>
          <tbody>
            {findings.map((f, i) => (
              <tr key={i} className="border-b align-top" style={{ borderColor: "var(--cms-border)" }}>
                <td className="py-2 pr-3"><StatusBadge label={f.severity} /></td>
                <td className="py-2 pr-3"><strong>{f.section}</strong><div className="cms-meta">{f.category}</div></td>
                <td className="py-2 pr-3">{f.issue}</td>
                <td className="py-2">{f.recommendation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(frs.length > 0 || nfrs.length > 0 || acs.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
          {/* Hiển thị tóm tắt FRs, NFRs, ACs AI vừa hệ thống hóa */}
        </div>
      )}
    </section>
  );
}
```

## 3. Kế hoạch Kiểm chứng Sau khi User APPROVE
1. Cập nhật test `internal/adapters/api/exec_bridge_test.go` (xác nhận `POST /api/v1/stories/{id}/brd-review` chạy thật LLM, sinh `ai_review` + `systematized_brd_md` + ghi `model_calls`, trả 502 khi LLM lỗi) và `api_stories_tasks_test.go` (dùng `lint_only: true` cho bài test offline `lint.py`).
2. Cập nhật `web/src/App.test.tsx` kiểm chứng render `StoryAIReviewPanel` + `AICallLogPanel` sau khi bấm `Chạy /brd_review`.
3. Kiểm thử trình duyệt thật ngoài `/tmp` gọi `agentapi` thật trên nút `Chạy /brd_review` → xác nhận hiện rõ Model AI, nhận xét chi tiết từng phần BRD, `Systematized BRD` tự điền, và bảng `Nhật ký gọi AI & Tóm tắt phiên` tăng lên `1 phiên gọi AI`.
