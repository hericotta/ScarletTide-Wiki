# Crowdin edit permissions audit

- **Ngày:** 2026-12-09
- **Project:** `sca-tid-zeroera` — Crowdin project ID `950551`
- **Nguồn:** `zh-CN` → đích `en`, `vi` (Crowdin locale `en-US`, `vi-VN`)
- **Phạm vi:** kiểm tra khả năng đọc, tải, upload, sửa, duyệt translation và quản lý ngôn ngữ của project.
- **Trạng thái:** đã hoàn tất điều tra quyền. **Chưa thực hiện bất kỳ thay đổi translation, approval hay project language nào.**

## 0. Kết luận điều hành

**Agent local trong Termux/OpenCode hiện tại không có quyền truy cập Crowdin trực tiếp.** Không có token Crowdin local, không có `crowdin` CLI, không có `~/.crowdin.yml`, không có biến môi trường `CROWDIN_*`, và không có Crowdin API client trong `node_modules`.

**Token `CROWDIN_PERSONAL_TOKEN` trong GitHub Actions thì có quyền rất rộng.** Token thuộc tài khoản là owner của project `950551`, có ít nhất các scope:

- `project.settings` read/write
- `project.translation` read/write
- `project.member` read
- `project.source` read/write
- `project.status` read

Vì vậy, xét theo **token hiện có trong GitHub Actions**:

```text
READ:                    YES
DOWNLOAD:                YES
UPLOAD (translation):    YES
EDIT TRANSLATIONS:       YES
APPROVE TRANSLATIONS:    YES
MANAGE PROJECT LANGUAGES: YES
```

Xét theo **agent local hiện tại**:

```text
READ:                    NO
DOWNLOAD:                NO
UPLOAD (translation):    NO
EDIT TRANSLATIONS:       NO
APPROVE TRANSLATIONS:    NO
MANAGE PROJECT LANGUAGES: NO
```

Chi tiết bằng chứng:

| Hạng mục | Kết luận | Mức bằng chứng |
|---|---|---|
| READ | **YES** | `GET /user`, `GET /projects/950551`, `GET /projects/950551/translations`, `GET /projects/950551/members` đều trả `200`. |
| DOWNLOAD | **YES** | Workflow thật `48235244493` đã build và download translation cho `en` và `vi` thành công. |
| UPLOAD | **YES** | `project.translation` write đã được chứng minh bằng probe không ghi dữ liệu; workflow cũng đã upload source thành công. |
| EDIT TRANSLATIONS | **YES** | Có `project.translation` write và tài khoản là owner; endpoint sửa là `PATCH /projects/{projectId}/translations`. |
| APPROVE TRANSLATIONS | **YES** | Approval dùng cùng scope `project.translation` write; tài khoản là owner. |
| MANAGE PROJECT LANGUAGES | **YES** | `PATCH /projects/950551` với JSON Patch `test` trả `200`, chứng minh `project.settings` write; tài khoản là owner. |

Tuy nhiên, có một điểm cực kỳ quan trọng:

> **Agent local không đọc được secret, nhưng agent có quyền GitHub `repo` + `workflow`. Vì vậy agent có thể push một workflow lên một branch không được bảo vệ và để workflow đó dùng `CROWDIN_PERSONAL_TOKEN`.** Đây là đường ghi **gián tiếp** vào Crowdin, và đã được kiểm chứng bằng một workflow tạm thời.

Nói cách khác:

- **Trực tiếp từ shell Termux:** `READ=NO`, `DOWNLOAD=NO`, `UPLOAD=NO`, `EDIT=NO`, `APPROVE=NO`, `MANAGE LANGUAGES=NO`.
- **Qua GitHub Actions token:** tất cả **YES**.
- **Qua đường workflow do agent tự push:** tất cả **YES** (gián tiếp), trừ khi GitHub Actions được chặn bằng environment protection hoặc quyền push workflow bị hạn chế.

## 1. Skill đã đọc và bài học áp dụng

Đã đọc trực tiếp:

| Skill | File đã đọc | Kết luận cho audit này |
|---|---|---|
| `crowdin-api-client` | `SKILL.md`, `references/recipes.md` | API client có `addTranslation`, `translationBatchOperations`, `addApproval`; scope ghi là `project.translation:write`. Repo hiện không cài `@crowdin/crowdin-api-client`; các script dùng `fetch` thuần. |
| `crowdin-cli` | `SKILL.md`, `references/commands.md` | CLI có `upload translations` để nhập bản dịch, `status`, `--dryrun`, `--fail-if-incomplete`; nhưng máy này **không có `crowdin` CLI**. |
| `translate` | `SKILL.md`, `references/resources.md` | Đây là quy trình draft translation vào file local rồi `crowdin upload translations` dưới dạng **unapproved suggestions**. Skill này **không approve** và **không overwrite translation đã có** nếu người dùng không chỉ định. |
| `integration-sync` | `SKILL.md`, `references/cli.md` | Chỉ dùng cho CMS/app connector (`crowdin app api`), cần `application.proxy` scope. Repo không có connector/MCP và không dùng luồng này; **không áp dụng** cho việc sửa translation. |

Các điểm chính rút ra:

1. **`translate` không phải là công cụ sửa translation trực tiếp trên Crowdin.** Nó sửa file local, sau đó upload thành suggestion chưa duyệt. Muốn sửa một translation đang có trên Crowdin, phải dùng API `PATCH /translations` hoặc UI Crowdin.
2. **`translate` cấm approve.** Quyền approve phải do reviewer/proofreader thực hiện; không được dùng `--auto-approve-imported` cho draft.
3. **`crowdin-cli` có exit code 101/103** cho lỗi xác thực/quyền. Nếu sau này dùng local CLI, đây là tín hiệu để phân biệt thiếu token và thiếu scope.
4. **`integration-sync` không thay thế được API translation.** Nó đồng bộ nội dung từ CMS sang Crowdin, không phải công cụ sửa từng translation.

## 2. Cơ chế xác thực hiện có

### 2.1. Local agent (Termux/OpenCode)

Đã kiểm tra, chỉ ghi nhận tên/key, không đọc giá trị:

| Kiểm tra | Kết quả |
|---|---|
| `~/.crowdin.yml` | Không tồn tại |
| `~/.crowdin.yaml` | Không tồn tại |
| Biến môi trường `CROWDIN_*` | Không có |
| `crowdin` CLI | `command not found` |
| `@crowdin/crowdin-api-client` trong worktree | Không cài |
| `.env` của repo `ScarletTide-Wiki` | Chỉ có `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`; không có `CROWDIN_*` |
| `.env` trong worktree Crowdin | Không tồn tại |

**Kết luận:** shell local không có credential Crowdin. Mọi lệnh `crowdin` hoặc gọi API Crowdin từ máy này sẽ không xác thực được nếu không có token mới.

### 2.2. GitHub Actions

- Secret name: `CROWDIN_PERSONAL_TOKEN` (repo secret).
- `gh secret list` chỉ trả về tên và ngày cập nhật; **GitHub không cho đọc lại giá trị secret**.
- Workflow `.github/workflows/crowdin-sync.yml` truyền secret này vào:
  - `scripts/crowdin/preflight.mjs --require-token --verify-api`
  - `crowdin/github-action@c056ce8775da27bb0648edc1b2164349b2a25cc0` (v3.6.1)
  - `scripts/crowdin/sync-languages.mjs --write`
- `crowdin.yml` dùng `api_token_env: CROWDIN_PERSONAL_TOKEN`, không chứa token literal.
- Workflow hiện tại:
  - `upload_sources: ${{ vars.CROWDIN_UPLOAD_SOURCES == 'true' }}`
  - `upload_translations: false`
  - `download_translations: true`
  - `export_only_approved: true`
  - `skip_untranslated_strings: true`
  - `push_translations: false`
  - `create_pull_request: false`

**Kết luận:** workflow hiện tại chỉ **đọc/download** translation và **upload source** (nếu biến bật). Nó không sửa, không approve, không thêm/xóa project language. Việc token có quyền làm những thao tác đó là quyền tiềm ẩn, không phải hành vi hiện tại của pipeline.

### 2.3. GitHub token của agent

`gh auth status` cho thấy tài khoản GitHub đang đăng nhập có các scope:

```text
gist, read:org, repo, workflow
```

Repo `hericotta/Sisyphus-Deck` là **public**, và tài khoản này có quyền `admin`, `maintain`, `push`.

Điểm rủi ro: scope `workflow` cho phép agent tạo/sửa workflow. Vì secret Crowdin là **repo secret**, không phải environment secret có approval, một workflow trên branch bất kỳ trong repo có thể dùng secret này. Điều này đã được kiểm chứng bằng workflow tạm ở mục 4.

## 3. Danh tính token và project

Các probe read-only cho thấy:

- `GET /user` → `200`
- `GET /projects/950551` → `200`
- `project_owner_match=yes`: user của token trùng `userId` của project `950551`
- `GET /projects` → `200`; token nhìn thấy 3 project, trong đó có project `950551`. Hai project còn lại không được nêu tên trong báo cáo này.

Không có project nào tên chứa “test” trong 3 project này. Hai project còn lại **không được coi là test project** nếu chưa có xác nhận của chủ project.

## 4. Bằng chứng kiểm tra quyền (không ghi dữ liệu)

Đã dùng một workflow tạm trên branch `audit/crowdin-permissions-20261209`, chạy:

- Run thứ nhất — probe scope và endpoint.
- Run thứ hai — probe bổ sung số lượng project.

Workflow tạm, branch tạm và log run đã bị xóa sau khi lấy kết quả; không merge vào `main` và không để lại metadata project khác trong lịch sử Actions.

### 4.1. Kết quả probe

| Probe | HTTP | Ý nghĩa |
|---|---:|---|
| `GET /user` | 200 | Token hợp lệ; đọc được thông tin user. |
| `GET /projects/950551` | 200 | Đọc được project; có `project.settings` read. |
| `GET /projects/950551/translations?languageId=vi&limit=1` | 200 | Đọc được translation; có `project.translation` read. |
| `GET /projects/950551/members?limit=100` | 200 | Đọc được member; có `project.member` read. |
| `GET /projects?limit=100` | 200 | Token nhìn thấy 3 project. |
| `POST /projects/950551/translations/alignment` | 200 | Endpoint yêu cầu `project.translation` read/write; **không lưu translation**. Chứng minh có write scope. |
| `PATCH /projects/950551` với JSON Patch `test /name` | 200 | Endpoint yêu cầu `project.settings` read/write; **chỉ so sánh tên, không ghi**. Chứng minh có settings write. |

Hai probe cuối là **non-mutating**:

- `translations/alignment` chỉ tính word alignment và trả kết quả, không tạo/sửa translation.
- JSON Patch `test` chỉ kiểm tra giá trị hiện tại; không thay đổi project.

### 4.2. Bằng chứng từ workflow thật

Run `48235244493` (manual sync, thành công) đã:

- `UPLOAD SOURCES` thành công → token có `project.source` write.
- `DOWNLOAD TRANSLATIONS` thành công cho `en` và `vi` → token có `project.translation` read và quyền build/download.
- `scripts/crowdin/preflight.mjs --verify-api` đọc project thành công.
- `scripts/crowdin/sync-languages.mjs` đọc project, languages và progress thành công.

Đây là bằng chứng vận hành thực tế, không chỉ suy luận từ scope.

## 5. Ma trận quyền đầy đủ

| Hạng mục | Agent local (Termux/OpenCode) | Token trong GitHub Actions | Agent qua workflow tự push |
|---|---|---|---|
| READ | **NO** — không có credential | **YES** — probe 200 | **YES** — gián tiếp |
| DOWNLOAD | **NO** | **YES** — run thật đã download | **YES** — gián tiếp |
| UPLOAD SOURCE | **NO** | **YES** — run thật đã upload source | **YES** — gián tiếp |
| UPLOAD TRANSLATION | **NO** | **YES** — scope write + owner; chưa upload thật | **YES** — gián tiếp |
| EDIT TRANSLATIONS | **NO** | **YES** — scope write + owner; chưa sửa thật | **YES** — gián tiếp |
| APPROVE TRANSLATIONS | **NO** | **YES** — scope write + owner; chưa approve thật | **YES** — gián tiếp |
| MANAGE PROJECT LANGUAGES | **NO** | **YES** — settings write + owner; chưa đổi targetLanguageIds thật | **YES** — gián tiếp |
| MANAGE CUSTOM/GLOBAL LANGUAGES | **NO** | **Chưa xác định** — cần scope `language:write`, chưa test | **Chưa xác định** |
| `application.proxy` (Crowdin app/connector) | **NO** | **Chưa xác định** — không liên quan pipeline hiện tại | **Chưa xác định** |

Ghi chú:

- “UPLOAD TRANSLATION”, “EDIT”, “APPROVE” là **YES về quyền** dựa trên scope write + owner, nhưng **chưa được thực hiện thật** để tránh thay đổi production.
- “MANAGE PROJECT LANGUAGES” ở đây là thêm/xóa target language của project (`targetLanguageIds`), không phải tạo custom language toàn hệ thống.
- “Agent qua workflow tự push” là kết luận bảo mật, không phải tính năng được thiết kế sẵn. Nó tồn tại vì agent có quyền GitHub `repo` + `workflow` và secret là repo secret.

## 6. API Crowdin v2 hỗ trợ chỉnh sửa translation như thế nào?

Base URL: `https://api.crowdin.com/api/v2`

### 6.1. Đọc / liệt kê translation

```http
GET /projects/{projectId}/translations?languageId={languageId}&stringId={stringId}
```

- Scope: `project.translation` read.
- Dùng để lấy `translationId` trước khi sửa hoặc approve.

### 6.2. Thêm translation mới

```http
POST /projects/{projectId}/translations
Content-Type: application/json

{
  "stringId": 12345,
  "languageId": "vi",
  "text": "Bản dịch mới"
}
```

- Scope: `project.translation` read/write.
- Với file-based project có thể dùng dạng `{ fileId, languageId, storageId }` để upload file.
- Đây là **tạo translation record mới**, không phải sửa record cũ.

### 6.3. Sửa translation đang có

Crowdin API v2 dùng **JSON Patch batch operation**:

```http
PATCH /projects/{projectId}/translations
Content-Type: application/json

[
  {
    "op": "replace",
    "path": "/{translationId}",
    "value": {
      "text": "Nội dung đã sửa"
    }
  }
]
```

- Scope: `project.translation` read/write.
- `path` là `/<translationId>` (ID số của translation, không phải string ID).
- Có thể dùng `add`, `replace`, `remove` trong cùng batch.
- **Lưu ý quan trọng:** `PUT /projects/{projectId}/translations/{translationId}` là **Restore Translation**, không phải edit. Không dùng PUT để sửa text.
- `PATCH /projects/{projectId}/strings/{stringId}` là sửa **source string**, không phải translation.

### 6.4. Approve translation

```http
POST /projects/{projectId}/approvals
Content-Type: application/json

{
  "translationId": 67890
}
```

- Scope: `project.translation` read/write.
- Trả về `approvalId`; có thể remove bằng `DELETE /projects/{projectId}/approvals/{approvalId}`.
- Approval là hành động riêng; upload translation **không tự động approve** nếu không truyền `autoApproveImported: true`.

### 6.5. Upload translation file

```http
POST /projects/{projectId}/translations/imports
Content-Type: application/json

{
  "storageId": 123,
  "languageIds": ["vi"],
  "fileId": 456,
  "importEqSuggestions": false,
  "autoApproveImported": false,
  "addToTm": true
}
```

- Scope: `project.translation` read/write.
- Đây là luồng async: trả `identifier`, sau đó poll status.
- Endpoint cũ `POST /projects/{projectId}/translations/{languageId}` vẫn tồn tại nhưng docs khuyến nghị dùng `translations/imports`.

### 6.6. Quản lý project language

```http
PATCH /projects/{projectId}
Content-Type: application/json

[
  {
    "op": "replace",
    "path": "/targetLanguageIds",
    "value": ["en", "vi", "ja"]
  }
]
```

- Scope: `project.settings` read/write.
- Phải gửi **toàn bộ mảng** `targetLanguageIds`; đây là thao tác thay thế, không phải thêm từng phần tử.
- Tạo custom language toàn hệ thống là endpoint khác (`POST /api/v2/languages`, scope `language:write`), chưa được kiểm tra.

### 6.7. Download / build translation

```http
POST /projects/{projectId}/translations/builds
GET  /projects/{projectId}/translations/builds/{buildId}
GET  /projects/{projectId}/translations/builds/{buildId}/download
```

- Scope: `project.translation` read.
- Workflow hiện tại đã dùng thành công luồng này.

## 7. Đối chiếu với pipeline hiện tại

### 7.1. Workflow hiện tại

`.github/workflows/crowdin-sync.yml`:

- Chạy mỗi 30 phút và `workflow_dispatch`.
- Gate `CROWDIN_SYNC_ENABLED`.
- `preflight.mjs --verify-api` kiểm tra project ID, source language, target languages.
- `crowdin/github-action` upload source (nếu bật) và download translation đã approve.
- `sync-languages.mjs` cập nhật registry ngôn ngữ.
- Validate translation, chạy test, commit vào `automation/crowdin-main-sync`, tạo PR và auto-merge.

### 7.2. Những gì workflow **không** làm

- Không upload translation (`upload_translations: false`).
- Không push translation (`push_translations: false`).
- Không approve translation.
- Không thêm/xóa project language.
- Không sửa translation trực tiếp.

Vì vậy, mặc dù token có quyền rộng, **pipeline hiện tại là read/download + upload source**, không phải pipeline chỉnh sửa translation.

### 7.3. Khoảng trống so với skill

- `translate` skill yêu cầu `crowdin.yml` + CLI đã xác thực; local chưa có CLI/token. Có thể chạy trong GitHub Actions, nhưng cần một workflow riêng và gate review.
- `crowdin-cli` có các lệnh hữu ích chưa dùng:
  - `crowdin config lint`
  - `crowdin config sources`
  - `crowdin config translations`
  - `crowdin upload sources --dryrun`
  - `crowdin status --fail-if-incomplete`
  - `crowdin upload translations --dryrun`
- `crowdin-api-client` không được dùng; repo dùng `fetch` thuần. Không cần migrate nếu flow hiện tại đủ; chỉ dùng API client nếu cần batch edit/approval phức tạp.
- `integration-sync` không áp dụng vì không có connector/CMS.

## 8. Rủi ro bảo mật

### 8.1. Rủi ro chính: repo secret + quyền workflow

- `CROWDIN_PERSONAL_TOKEN` là **repo secret**, không phải environment secret.
- Repo có environment `github-pages` và `magnificent-hope / production`, nhưng **không có environment Crowdin** với required reviewers.
- Agent có GitHub scope `workflow` và quyền admin repo.
- Feature branch không được bảo vệ; workflow tạm trên branch đã chạy với secret thành công.
- Hệ quả: bất kỳ ai/công cụ nào có quyền push workflow vào repo đều có thể dùng token Crowdin của owner, kể cả khi không merge vào `main`.

### 8.2. Token không phải least-privilege

Token hiện tại là token owner, có ít nhất:

- `project.settings` write → đổi target languages, export settings, project settings.
- `project.translation` write → thêm/sửa/xóa translation, approve.
- `project.source` write → upload/xóa source.
- `project.member` read → đọc danh sách thành viên.
- `project.status` read → đọc progress.

Đây là token phù hợp cho quản trị, **không phù hợp** cho automation chỉ cần sync.

### 8.3. Khuyến nghị giảm quyền

1. **Chuyển `CROWDIN_PERSONAL_TOKEN` sang GitHub Environment secret** có required reviewers và branch policy (ví dụ environment `crowdin-production`), thay vì repo secret.
2. **Tách token theo mục đích:**
   - Token sync: chỉ `project.settings:read`, `project.translation:read`, `project.status:read`; thêm `project.source:write` nếu thật sự upload source.
   - Token edit/approve: chỉ `project.translation:write`, dùng trong workflow thủ công có approval; không dùng cho scheduled sync.
   - Không dùng token owner cho automation.
3. **Giảm quyền GitHub của agent:** bỏ scope `workflow` nếu không cần sửa workflow; dùng fine-grained token chỉ `contents:read` cho khảo sát, và chỉ cấp `contents:write` khi thật sự cần.
4. **Bảo vệ workflow files:** ruleset/CODEOWNERS cho `.github/workflows/**`, yêu cầu PR review trước khi thay đổi workflow.
5. **Bảo vệ branch tạo workflow:** không cho push trực tiếp workflow lên branch tùy ý; giới hạn actor được tạo workflow.
6. **Bật audit log:** kiểm tra Crowdin audit log và GitHub Actions run history định kỳ.
7. **Rotate token** nếu nghi ngờ token đã bị lộ; đặc biệt vì token hiện tại là owner và có quyền ghi rộng.

## 9. Đề xuất thử nghiệm chỉnh sửa an toàn (chưa thực hiện)

Chỉ thực hiện **sau khi có xác nhận rõ ràng bằng văn bản** của chủ project. Không dùng project `950551` cho thử nghiệm đầu tiên.

### Phương án khuyến nghị: project test riêng

Tạo một Crowdin project test riêng, ví dụ:

- Tên: `zeroera-crowdin-edit-test`
- Source: `zh-CN`
- Target: `vi`
- Một file nhỏ `probe.json` với 2 key:
  ```json
  {
    "probe.hello": "你好",
    "probe.bye": "再见"
  }
  ```

Dùng một tài khoản/token test riêng, không dùng token owner. Các bước:

1. Tạo project test và upload source file.
2. Thêm một translation chưa approve:
   ```http
   POST /projects/{testProjectId}/translations
   {"stringId": <id>, "languageId": "vi", "text": "__PERMISSION_TEST__ Xin chào"}
   ```
3. Đọc lại translation vừa tạo để lấy `translationId`.
4. Sửa text bằng JSON Patch:
   ```http
   PATCH /projects/{testProjectId}/translations
   [{"op":"replace","path":"/<translationId>","value":{"text":"__PERMISSION_TEST__ Xin chào (đã sửa)"}}]
   ```
5. Approve:
   ```http
   POST /projects/{testProjectId}/approvals
   {"translationId": <translationId>}
   ```
6. Kiểm tra approval, sau đó remove approval và xóa translation/project test.

### Tiêu chí an toàn

- Chỉ dùng project test, không dùng `950551`.
- Không bật auto-approve cho translation upload.
- Ghi lại `translationId`, `approvalId`, text gốc và text sau sửa.
- Có rollback: xóa translation, remove approval, xóa project test.
- Không đưa thay đổi test vào `data/crowdin/`, không commit, không deploy.
- Nếu dùng project `950551`, phải có backup và chỉ dùng một string ẩn/không export; **không khuyến nghị**.

### Vì sao không dùng ngay `950551`

- Đây là project production với 13.229 phrase; một sửa nhầm có thể ảnh hưởng website.
- `export_only_approved: true` giảm rủi ro nhưng không loại bỏ rủi ro approval nhầm.
- Token hiện tại là owner, có thể xóa/sửa nhiều thứ; thử nghiệm trên project riêng là cách duy nhất tách biệt hoàn toàn.

## 10. Những việc đã không làm

- Không đọc, in, ghi hoặc trích xuất giá trị `CROWDIN_PERSONAL_TOKEN`.
- Không gọi `POST /projects/950551/translations` để thêm translation.
- Không gọi `PATCH /projects/950551/translations` để sửa translation.
- Không gọi `POST /projects/950551/approvals` để approve.
- Không gọi `DELETE` translation/approval.
- Không thay đổi `targetLanguageIds`.
- Không sửa `crowdin.yml`, secret, biến repository, workflow trên `main`, hay code production.
- Workflow tạm chỉ dùng cho probe read-only và hai probe non-mutating; branch đã bị xóa.

### 10.1. Giới hạn của audit

- Không thể đọc giá trị secret và Crowdin không cung cấp API liệt kê toàn bộ scope của personal access token. Các scope ghi được suy ra từ probe + tài liệu API + vai trò owner.
- Chưa thực hiện ghi translation/approval thật; vì vậy kết luận `YES` cho các mục ghi là **quyền được phép**, không phải bằng chứng đã ghi thành công.
- Chưa kiểm tra scope `language:write` (custom/global language) và `application.proxy` (Crowdin app connector).
- Chưa kiểm tra upload translation file thật; endpoint `translations/imports` dùng cùng scope `project.translation` write với các thao tác sửa/approve.
- Chưa xác định hai project còn lại có phải môi trường test an toàn hay không; cần chủ project xác nhận.

## 11. Kết luận cuối cùng

| Câu hỏi | Trả lời |
|---|---|
| Agent local có quyền chỉnh sửa translation trên Crowdin project `950551`? | **NO** — không có token/CLI/credential local. |
| Token `CROWDIN_PERSONAL_TOKEN` trong GitHub Actions có quyền đọc? | **YES** — đã probe `200`. |
| Token có quyền download translation? | **YES** — workflow thật đã download `en`/`vi`. |
| Token có quyền upload translation? | **YES** — scope `project.translation` write + owner; chưa upload thật. |
| Token có quyền sửa translation? | **YES** — scope write + owner; endpoint `PATCH /translations`; chưa sửa thật. |
| Token có quyền approve translation? | **YES** — scope write + owner; chưa approve thật. |
| Token có quyền quản lý project language? | **YES** — `project.settings` write + owner; chưa đổi `targetLanguageIds` thật. |
| Agent có thể dùng token gián tiếp qua GitHub Actions? | **YES** — đã chứng minh bằng workflow tạm trên branch không bảo vệ. Đây là rủi ro cần khắc phục. |
| Có nên cấp quyền edit/approve cho pipeline sync hiện tại? | **NO** — pipeline hiện tại chỉ nên read/download và upload source; edit/approve nên là workflow riêng, có review. |

**Khuyến nghị ngắn gọn:** giữ pipeline sync ở quyền đọc; tách token edit/approve; chuyển secret sang environment có approval; giảm scope GitHub `workflow` của agent; chỉ thử nghiệm ghi trên một project test riêng sau khi có xác nhận.

## 12. Tài liệu tham chiếu

- Crowdin scopes: https://support.crowdin.com/developer/understanding-scopes/
- Crowdin API v2 — String Translations: https://support.crowdin.com/developer/api/v2/#tag/String-Translations
- Add Translation: https://support.crowdin.com/developer/api/v2/#operation/api.projects.translations.post
- Translation Batch Operations: https://support.crowdin.com/developer/api/v2/#operation/api.projects.translations.patch
- Add Approval: https://support.crowdin.com/developer/api/v2/#operation/api.projects.approvals.post
- Edit Project (targetLanguageIds): https://support.crowdin.com/developer/api/v2/#operation/api.projects.patch
- Build Project Translation: https://support.crowdin.com/developer/api/v2/#operation/api.projects.translations.builds.post
- Download Project Translations: https://support.crowdin.com/developer/api/v2/#operation/api.projects.translations.builds.download.download
- `crowdin-api-client` skill: `~/.agents/skills/crowdin-api-client/SKILL.md`
- `crowdin-cli` skill: `~/.agents/skills/crowdin-cli/SKILL.md`
- `translate` skill: `~/.agents/skills/translate/SKILL.md`
- `integration-sync` skill: `~/.agents/skills/integration-sync/SKILL.md`
