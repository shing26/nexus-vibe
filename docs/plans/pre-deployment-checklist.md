# Nexus-Vibe 部署前优化清单

> 日期：2026-08-15
> 状态：全部实施完成；部署仍未执行，不 push。
> 基线：优化前 `mvn test` 167 个全绿；体验报告修复后 188 个全绿，`npm run build` 与 `npm run lint` 通过。

## 安全

- [x] 上传接口改为扩展名白名单 + 魔数嗅探，文件名只使用 `UUID.扩展名`，杜绝路径穿越与伪造 Content-Type。
- [x] CORS 从通配 `*` 改为配置注入，prod 只允许线上域名。
- [x] 限流优先信任 nginx 的 `X-Real-IP`，XFF 只取最右段；登录/注册也纳入限流。
- [x] JWT 过滤器细化公开路由：用户资料更新/改密必须带 token，agent 日志列表与统计仅管理员可见。
- [x] 新增公开 `agent-logs/ticker` 轻量接口，首页页脚不再调用管理员接口。
- [x] Demo 展示控制器加 `@Profile("!prod")`，prod 关闭 springdoc/Swagger，收紧 actuator 详情。
- [x] 生产环境 demo 账号改为显式开关（默认关闭），不再由 `init.sql` 写入已知密码。
- [x] 日志切面脱敏：不再把登录请求参数与 JWT 响应体打进日志。
- [x] 消息已读接口增加收件人归属校验；系统消息类型不再被错误映射成评论。
- [x] LLM 客户端在 API Key 为空时不发送空 `Authorization` 头。
- [x] 全局异常处理器补齐参数缺失/类型不匹配/请求体不可读/上传超限等 4xx 映射。
- [x] nginx 增加 CSP/HSTS/上传代理/上传体积限制/隐藏版本号/拒绝点文件。
- [x] nginx CSP 的 `font-src` 增加 `data:`，允许前端内置 data URI 字体（浏览器验证曾出现 13 条字体拦截报错）。

## 部署配置

- [x] Dockerfile 统一 `SPRING_PROFILES_ACTIVE=prod`、版本标签与可用的健康检查。
- [x] 前端镜像删除 nginx 默认站点配置，避免端口冲突。
- [x] Compose 删除 MySQL/Redis/ES 宿主端口映射，新增 Ollama 服务与上传命名卷。
- [x] `.env.example` 改为 Ollama 内网默认，补充 `DEMO_SEED_ENABLED` 与 CORS 配置。
- [x] CORS 允许源同时包含 `http://localhost:8080` 与线上域名，修复本地 Docker 全栈浏览器登录 403 `Invalid CORS request`。
- [x] `.dockerignore` 排除 `.env` 等本地敏感文件。

## 前端体验

- [x] 发帖/编辑/设置/消息/草稿等页面接入认证路由守卫。
- [x] 侧边栏移除硬编码频道计数与草稿/日志假数字，Agent Logs 只对管理员显示。
- [x] 页脚 agent ticker 改用公开接口，401 不再触发全局登出噪音。
- [x] 本地化字体替换 Google Fonts 外链，`lang` 改为中文并补 meta 描述。
- [x] 图标按钮补 `aria-label`，修复 lint 警告。
- [x] 按 `docs/archive/Nexus-Campus-体验报告.md` 修复 H1-H3、M4-M10、L11-L15、D1-D10（Prompt 工坊、Agent Logs 崩溃、公告越权、AI 降级文案、发帖默认频道、标题/密码校验、真实计数、敏感词审核提示、模板变量、移动端溢出、Dashboard 密度与 Playground 折叠等），并补充对应测试。

## 文档与 CI

- [x] README 更新测试数、端口表、部署步骤、Ollama、demo 账号开关与安全说明。
- [x] frontend README 替换 Vite 模板说明。
- [x] GitHub Actions 前端任务增加 lint 步骤。

## 测试

- [x] 新增上传接口测试：合法 PNG、伪装 HTML、扩展名/魔数不一致、超 5MB。
- [x] 扩展限流测试：`X-Real-IP` 优先、XFF 最右段防伪造。
- [x] 新增认证边界测试：用户资料接口未带 token 返回 401，agent 日志接口区分公开/管理员。
- [x] 回归 `mvn test` 188 全绿、前端 `npm run build` 与 `npm run lint` 通过；Playwright 验证登录、Agent Logs、首页计数、375px 溢出、Dashboard、Playground 替换均正常。

## 可观测性与生产种子（2026-09-13，分支 `codex/production-readiness`）

- [x] 日志落盘：prod 用 `logback-spring.xml` 把 JSON 写进 `/app/logs`（命名卷 `app-logs`，单件 100MB / 7 天 / 总量 1GB），外层 `AsyncAppender`；compose 全部服务 json-file 上限 10m x 3，重建容器不再丢日志。
- [x] 指标暴露：`/actuator/prometheus` 只在 compose 内网可达，prod 暴露 `health,info,prometheus`；去掉 `SystemMetricsAutoConfiguration` 的 exclude 以恢复 OS/磁盘指标（由容器演练验证）。
- [x] AI 链路埋点：`llm_chat_completions_total{outcome}`、`llm_chat_completion_duration_seconds`、`llm_circuit_breaker_open`、`rate_limit_rejected_total{path}`、`ai_review_pending_posts`、`ai_review_reconcile_repairs_total{kind}`、`ai_review_lease_attempts_exhausted_total`。
- [x] 告警闭环：Grafana 6 条规则（熔断打开、评审积压、5xx 比率、限流突增、抓不到 target、99.9% 错误预算快烧）→ `alert-bridge` → 飞书自定义机器人（HMAC-SHA256 加签）；webhook 与密钥只进 `.env`。
- [x] 监控栈（prometheus / grafana / alert-bridge）挂在 `monitoring` profile 下且不映射宿主端口；不开 profile 时 `docker compose up` 行为不变，公网面仍只有 nginx:80。
- [x] 部署命令写死在这里，别让"要不要开监控"变成一次临场决定：
      `APP_TAG=<新值> docker compose --profile monitoring up -d --build`（默认 6 个服务 + prometheus/grafana/alert-bridge 3 个）。
      开 profile 就必须先填 `FEISHU_ALERT_WEBHOOK`：`alert-bridge` 在没有收件人时直接拒绝启动（`restart: unless-stopped` 会把它变成明显的重启循环），
      没有飞书机器人就整个去掉 `--profile monitoring`，别留一个绿色但没人收信的面板。
- [x] 健康语义：`DEGRADED` 显式映射 200，`/actuator/health` 只回答可服务性，细节在 `/actuator/health/deps`；nginx 对其余 actuator 路径显式 404（ADR-0007）。
- [x] 生产账号与种子：`DEMO_SEED_ENABLED=false` 时既不写样例账号也不写样例内容，`init.sql` 只留 schema + 频道/标签；`BOOTSTRAP_ADMIN_PASSWORD` 一次性引导 `admin`（ADR-0008）。
- [x] traceId 贯穿：过滤器生成 16-hex 写 MDC 并回写 `X-Trace-Id`，异步池与定时任务继承/新建，5xx 响应体带 `traceId`，前端错误 toast 显示前 8 位追踪号。
- [x] 部署前 `.env` 必填：`BOOTSTRAP_ADMIN_PASSWORD`、`FEISHU_ALERT_WEBHOOK`、`FEISHU_ALERT_SECRET`、`GRAFANA_ADMIN_PASSWORD`。`GRAFANA_ADMIN_PASSWORD` 只能定义一次；Grafana 的 compose entrypoint 现在会在空值时明确拒绝启动，不再回落到 `changeme`。**2026-09-28 复核：四项均非空。**
- [x] 上线前跑 `benchmark/observability/drill.ps1` 并把结论写进 `docs/research/observability-drill-2026-09.md`：
      2026-09-13 13:19 那次 16 步全绿（真容器、真断流、真打满限流），演练脚本本身修掉 4 处，产品侧暴露并修掉 1 个真 bug
      （告警规则依赖的 `application` 指标标签缺失）。
- [x] 同一件事在本轮重做了一遍：E3/E6 之后演练是 21 步，且断言换了对象（告警规则要经 Grafana 引擎读回、
      告警要走到会验签的假收件人、回滚要读容器自己的镜像名）。2026-09-14 05:25 那次 **21/21 PASS**，
      逐条证据与本轮纠偏记录在 `docs/research/observability-drill-2026-09.md` 第六节；
      上面那句"16 步全绿"只描述 09-13 的那个版本，不能拿来证明这一版。
- [x] 配好 `FEISHU_ALERT_WEBHOOK` / `FEISHU_ALERT_SECRET` 后，人工发一条测试告警到群里确认真的收得到——
      演练只能证明"告警到得了桥、桥失败时会喊出来"。**2026-09-17 完成**，两次结果与当天撞出来的
      那个网络缺陷见下面的「OPS-1 / OPS-2 收口」一节。
- [x] 面板真的被打开看过（E10）：`check_panels.py` 逐条表达式过 datasource 代理，`render_panels.py`
      用无头浏览器渲染两张 dashboard。scratch 栈上的结果 `ok=22 / empty=2`（那两条是没 LLM 流量的
      LLM 面板，故意不置零）、Overview 9/9 canvas 全画、AI Pipeline 5/5 全画、`console_errors=0`。
      这一步不是形式：修之前 `Latency p50/p95/p99` 查的 `http_server_requests_seconds_bucket` 根本不存在，
      面板从提交起就没画过图，而 21 步演练一直是绿的。渲染栈只把 Grafana 绑在 `127.0.0.1:3000`，
      部署形态依旧不映射任何监控端口。
      带着这项改动重跑演练：`drill-20260914-093857`，**21/21**。
- [ ] 上线 24 小时后回看 `/app/logs`（卷 `app-logs`）：确认滚动按 100MB / 7 天 / 1GB 收口，`docker logs` 侧 10m x 3 也没漏。
- [ ] 同一次回看顺手看一眼延迟面板上的 p99：scratch 栈里唯一超过 2s 的请求是 `/actuator/health`
      （max `3.16s`），而它是 healthcheck 每 30s 调的 URL、`--timeout=10s`。真负载下这个余量是变小还是
      吃掉一半，现在看得见，也就必须有人看。

## 备份与恢复（E5，2026-09-14，分支 `codex/production-readiness`）

- [x] `scripts/backup.ps1` 真跑通：对运行中的栈导出备份集，逐件校验明文 SHA-256 / gzip / dump 结束标记，`manifest.json` 记行数与卷清单（本机 8 个声明卷里 5 个存在）。
      过程里修掉两处会让脚本一步都跑不动的问题：`docker compose ls` 不接受 Go 模板（改 `--format json`），以及 `-p` 只管卷不管 `container_name`（新增 `docs/runbook/docker-compose.restore-test.yml` 把演练容器改名为 `nexus-restore-*`）。
- [x] 按 `docs/runbook/restore.md` 把一次真实恢复演练做完（2026-09-14）：dump 哈希与 manifest 一致 → 导入退出码 0 → 10 张表行数逐项相等 → 中文标题可读 → `migrate-0005/6/7` 的对象都在 → 恢复出的 app 以 `200 70` 提供还原后的上传文件且三处哈希一致；演练后 6 个临时卷清干净、生产栈 `Up 2 days` 未被碰。
- [x] 演练暴露的两处文字坑就地改掉：section 2 的 `mysqladmin` 占位命令原本不可执行（容器 `healthy` 早于 TCP 可连，第一次导入死在 `ERROR 2003`），section 1 补上"容器名不是 project-scoped"这条前提。
- [ ] **换一块真正的异盘或异机副本**：本机是单块 NVMe 分区成 C/D/E，所谓"第二卷"和数据库同盘，盘坏即一起没。脚本现在会把这件事打印出来并写进 `manifest.json` -> `warnings`，但没人替你把副本搬走。
- [x] `es-data` 的全量重建索引写进恢复流程（E9 + `restore.md` 第 7 节）：索引不在任何 dump 里，恢复后必须调 `POST /api/v1/admin/search/reindex` 并核对 `requested/reindexed/failed/complete`，否则搜索静默返回空且不报错。
      顺带纠正一个本轮自己写进仓库的错误断言：文档曾称"代码里根本没有全量重建路径"，而该端点自 `9c4b002`（2026-08-14）就在；真正的缺陷是 `rebuildIndex` 返回它从 MySQL 读到的行数，ES 全拒或根本没起也照样报 `reindexed: 32`——现在计数来自 `_bulk` 响应里逐项 2xx，解析不了按 0 计（fail-closed）。
- [x] 第 7 节的两条 reindex 路径都在真集群上跑过（2026-09-14 第二遍，scratch 里补起 `elasticsearch`）：
      重建返回 `{"requested":32,"reindexed":32,"failed":0,"complete":true}`，`nexus_posts` 的 `docs.count` 从 0 变 32，
      用 dump 之前就存在的老帖子关键词 `RAG` 搜得回来，`_analyze` 对 `构建教程` 切出 `构建/建教/教程` 二元组（证明确实带上了 CJK mapping，不是自动建的默认索引）；
      再把集群中途 `docker stop`，同一个端点如实返回 `{"requested":32,"reindexed":0,"failed":32,"complete":false}` —— 被替换掉的实现在这一枪下报的是 `reindexed: 32`。
- [ ] 决定 `es-data` 的读时修复策略（E9 的遗留项）：ES 宕机期间写的帖子只在下一次成功写入时补索引，没有谁去扫差额；全量重建是把钝刀，要不要定时跑还没人拍板。
- [ ] 装上周计划任务并确认它真的在跑（`Get-ScheduledTask`），第一次触发后回看 `manifest.json` 的 `complete` 与 `warnings`。

## 发布与回滚（E4，2026-09-14，分支 `codex/production-readiness`）

- [x] compose 的 `app`/`web` 不再匿名：`image: nexus-vibe-app:${APP_TAG:?}` 与 `nexus-vibe-web:${APP_TAG:?}`（`alert-bridge` 本来就有 tag）。缺 `APP_TAG` 时 `docker compose config` 直接报错，而不是留下一个没有回滚目标的 latest。本机 `.env` 若还没有这个键，先补一行 `APP_TAG=dev`。
- [x] `.env.example` 写清 `APP_TAG` 语义：每个发布值唯一标识一次构建（git short SHA 或 `20260914-01`）；发布 = 改 tag 后带 `--build` 起，回滚 = 改回旧值后不带 build 起。
- [x] 内存上限补齐：`elasticsearch` 1g、`ollama` 8g（原先全栈只有 `app` 有 `mem_limit`）。这两个不自我封顶——app 的堆按容器上限自适应，ES 的堆钉死在 `ES_JAVA_OPTS`、Ollama 按模型体积增长；没有上限时，OOM killer 随机挑的受害者可能是 MySQL。
- [x] CI 在 master push 用 `actions/upload-artifact@v4` 落 `target/nexus-campus.jar` 与 `frontend/dist`（private registry 按票面 Rejected，先要一个可指认的对象）；同时后端 job 换到 JDK 21（运行时），镜像 job 对 `Dockerfile`、`frontend/Dockerfile`、`pom.xml`、`src/main/**` 的 PR 变更做构建验证，master push 构建后真 `docker run` 探 `/actuator/health`。
- [ ] 发布纪律：宿主机上始终保留最近两个 `APP_TAG` 的镜像；回滚窗口内禁止 `docker image prune -a` 和 `docker compose down --rmi all`（E4 票面的 Rejected 段已把 registry 出圈，旧 tag 不 prune 是回滚唯一还活着的前提）。
- [x] 回滚一条命令（A→B→A 已在演练里跑通：换 `APP_TAG` 后不带 `--build` 起，读容器自己的 `Config.Image` 确认换到的就是目标 tag，两侧 `/api/v1/posts` 都 200）：
      `APP_TAG=<上一个值> docker compose up -d app web`（不带 `--build`，直接用留在宿主机上的旧镜像），
      随后 `curl -s http://localhost:8080/api/v1/posts` 确认真的答回来了，再把该值写回 `.env`，防止下次 `up` 又漂回新版本。
- [ ] **回滚只在数据兼容窗口内成立**（2026-09-16 演练撞出来的边界）。演练把 `APP_TAG` 换成上一轮的构建后，第一次探活是 200，隔一会儿再请求就成了"连接被拒"：Tomcat 在 `CommandLineRunner` 跑完之前就开始监听，而旧构建的 `DataPreloader` 坚持要插一个用户名为 `admin` 的样例账号，撞上 `BootstrapAdminInitializer` 已经写进库里的那一行，runner 抛异常 → Spring 关掉上下文。**"换完镜像 health 变绿"不等于回滚成功**，要看下一个请求。因此：回滚目标必须是仍能在当前库上启动的构建（本轮没有改表结构，所以前后两个 round-six 构建之间可滚；pre-ADR-0008 的构建不可），演练的 `rollback-swaps-between-two-real-image-tags` 现在用 `-RollbackTag` 显式指定目标、比对两个 tag 背后的 image id、并对每侧连探两次（间隔 12 秒）。真实的一次"滚到坏版本"仍然没有样本。
- [ ] 发布与回滚都动 `app` + `web` 两个服务、共用同一个 `APP_TAG` 值：SPA 和 API 是一组，不拆开滚。

### 上线前全检收口（2026-09-18）

- [x] 限流信任链只接受 nginx 覆盖的 `X-Real-IP`，不再读取 `CF-Connecting-IP` 或客户端可追加的 `X-Forwarded-For`；旋转请求头不再能创建新计数桶。
- [x] Redis 点赞成功/取消同时镜像到 `vibe_post_like`；漂移对账按 Redis/MySQL 成员并集修复，永不删除成员，并在两边都无成员但计数非零时保留该计数等待人工恢复。
- [x] 编辑帖在标题或正文变化后重新跑 DFA，并重新发布代码评审/安全审核事件；已有拒绝或待审状态不会被一次干净编辑自动翻回 ACTIVE。
- [x] 评论数和 AI 评审评论数改为按可见评论行重算；缺少 multipart `file` 返回 400；`OPTIONS` 预检交给 Spring CORS。
- [x] 应用镜像同时写入 `org.opencontainers.image.revision` 与 `org.opencontainers.image.version`；本地构建读 `GIT_REVISION`/`APP_TAG`，CI 构建读提交 SHA。
- [x] 删除不可达的 `DraftService`/`DraftDto`，并修正详情页 like state 的 hooks 依赖告警。
- [x] 数据库凭据分离：应用改用仅拥有 `nexus_campus` 权限的 `nexus_app`，MySQL `root` 仅供容器初始化与维护；`MYSQL_ROOT_PASSWORD` 与应用 `DB_PASSWORD` 分开管理并在上线前轮换。
- [x] QA 数据已清：备份先落 `E:\nexus-backups\20260918-135855`，随后删除报告点名的 9 个账号、8 篇帖、1 条评论、审核日志、消息和 1 个测试上传文件；库与 Redis 复核零残留。名单在 `deliverables/gstack/pre-launch-check-nexus-vibe-2026-09-17.md:162`（machine-local、不入库），`9 → 0` 的对照在同一目录的 `defect-fix-plan-nexus-vibe-2026-09-18.md:30`；删除本身是手工 SQL，没有脚本。
- [x] 本机线上已切到 `nexus-vibe-{app,web}:20260918-hardening`（`org.opencontainers.image.revision=12c21e2-dirty-20260918`）。限流探测走已提交的 `scripts/rate-limit-probe.ps1`：旋转 15 个 `CF-Connecting-IP` 得 `401 x 10 / 429 x 5`，因为 nginx 把 `X-Real-IP` 覆盖成 `$remote_addr`，客户端选的头不再决定分桶；启动对账把 Redis 中 2 个点赞成员回填到 `vibe_post_like`，全表评论数与可见评论行对账后差异为 0。
- [x] 仍有 2 篇历史帖分别保留 `like_count=42/35` 但没有可恢复成员；对账任务按设计不清零，等待人工恢复。这个“计数存在、成员不可恢复”的状态已经被日志显式标出。

> **更正，2026-09-23。** 上面这条记的是当时的状态。对账任务现在不再保留这个计数：空的成员表是
> 权威，`DriftReconcileTask` 会把"两侧都没有成员、`like_count` 非零"写成零（`docs/tickets/like-count-convergence.md`）。
> 那 2 篇帖的 `42/35` 会在下一次漂移对账时归零，不再等待人工恢复。

> **这一节数字的来源。** 它记的是一次部署上的手工抽查，不是可重跑的回归。按 `AGENTS.md` 的规矩，能指认命令的指认命令，指认不出的直接说指认不出。
>
> - `401 x 10 / 429 x 5`：`pwsh -File scripts/rate-limit-probe.ps1`（脚本随本次提交入库）。同一支探针绕开 nginx、直连 app 并旋转 app 真正信任的 `X-Real-IP` 时得到 `15 x 401 / 0 x 429`，也就是修复前“每个头一个新桶”的形状——所以这条信号能区分两态，不是恒绿的摆设：
>   `docker compose exec -T web sh -c 'for i in $(seq 1 15); do curl -s -o /dev/null -w "%{http_code}\n" -H "Content-Type: application/json" -H "X-Real-IP: 198.51.100.$i" -d "{\"username\":\"rate-limit-probe\",\"password\":\"not-a-real-password\"}" http://app:8080/api/v1/auth/login; done | sort | uniq -c'`
> - 启动对账回填的 `2` 个成员、评论数差异 `0`：来自 `docker compose logs app` 里的 `[DRIFT] Reconciled ...` 与对 `vibe_post` 计数列的查询复核。**没有脚本**，要复现得重新造一次“Redis 丢成员”的场景。
> - `like_count=42/35`：`docker compose exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -N -B nexus_campus -e "SELECT id, like_count FROM vibe_post WHERE like_count > 0 ORDER BY id"'` 读出（当天是 post 100/101）。**这两个值不是待修项**：成员不可恢复时保留计数是 `DriftReconcileTask` 的设计，见上一行。
> - QA 清理的计数：见上一条 checklist 项，名单与对照在 `deliverables/gstack/` 下，同样是手工执行的。

> 本机后端正式多阶段镜像仍受 Docker Hub `maven:3.9-eclipse-temurin-21` 元数据代理超时阻塞；线上切换用的是本机 jar + 官方 JRE 的 runtime-only 临时装配，`frontend/Dockerfile` 的 `--check` 已通过。提交的多阶段 Dockerfile 仍以 CI 构建为权威验证，不能把本次本机装配当成它已通过。

## 部署执行记录（2026-09-16，本机全栈）

> 范围：把 master（`538dd9e`，PR #2 + PR #3 都已合并）真正起成本机部署形态，并逐条验收。
> 结论：**应用层部署形态已验证通过；公网可达与飞书告警送达仍未完成**，原因都是外部条件而不是代码。

- [x] 发布 tag 定为 `20260916-01`，`.env` 里 `APP_TAG` 与两个镜像 tag 一致；`app`/`web` 容器读到的 `Config.Image` 就是这两个 tag。
- [x] 本机 Docker 多阶段构建仍然卡在容器内依赖下载（buildx CPU 长时间不动，与 09-15 记录的同一条环境问题一致），所以镜像由宿主机构建的构件装配：`mvn -DskipTests package`（BUILD SUCCESS，24.5s）+ `npm run build`（6.0s），运行时形态与提交的 Dockerfile 第二段一致（temurin 21 JRE + curl + uid 10001 + 同一条 entrypoint）。**这条不能当成"提交的 Dockerfile 已验证"**，CI 的 Docker image build job 才是那份证据。
- [x] 一次性卷属主迁移已执行：`nexus-vibe_app-uploads` / `nexus-vibe_app-logs` 从 root 改为 `10001:10001`，`docker compose exec app id -u` 出 `10001`，`touch /app/uploads/probe` 成功，`/app/logs/nexus-vibe.json` 由 `appuser` 写入。
- [x] 日志：prod 走 JSON 行，字段含 `@timestamp`/`level`/`logger_name`/`thread_name`/`traceId`/`app`；实测一行示例 `{"...","message":"Business rejection 404: Post not found.","traceId":"523c98ccb8a874a1","app":"nexus-vibe"}`。
- [x] 公网面收敛：`/actuator/health` → 200 `{"status":"UP"}`；`/actuator/prometheus`、`/actuator/health/deps`、`/actuator/info` → 全部 404。
- [x] 指标：`jvm_memory_used_bytes`、`http_server_requests_seconds_count`、`process_cpu_usage`、`system_cpu_usage`、`disk_free_bytes` 在 prod 容器里都有序列；`CgroupV2Subsystem` NPE 未复现，`SystemMetricsAutoConfiguration` 的 exclude 可以保持删除状态。
- [x] Prometheus 抓取 `app:8080/actuator/prometheus`，`up{job="nexus-vibe"}=1`；Grafana 11.1.4 健康，三张 dashboard（Overview / AI Pipeline / Product Loop）与 6 条 alert rule 都已 provisioning。
- [x] 产品闭环真跑一遍：注册（带 nickname/email）→ 登录 → 在「代码急诊室」发帖 → 异步 AI 评审写回评分 8，日志里事件监听线程 `agent-llm-1` 与请求线程共享同一个 `traceId`。
- [x] 埋点随之递增：`post_submitted_total{status="published"}=1`、`llm_chat_completions_total{outcome="success"}=2`、`llm_chat_completion_duration_seconds_count=2`、`ai_review_pending_posts=0`、`funnel_activation_ratio` 有值。
- [x] 契约抽查：404 与 400 响应体都是 `{code,message,data}`，`X-Trace-Id` 响应头存在，body 不带 `traceId`（只有 5xx 才带，符合 R2/T6）。
- [x] `alert-bridge` 在 `FEISHU_ALERT_WEBHOOK` 为空时按设计拒绝启动并打印原因，`docker compose ps` 显示 `Restarting`。
- [x] **飞书告警送达**：需要在 `.env` 填 `FEISHU_ALERT_WEBHOOK`（有加签再填 `FEISHU_ALERT_SECRET`），然后人工触发一条告警确认群里真的收到。**2026-09-17 已完成**，见下方 OPS-1。
- [x] **公网可达**：本机 `cert.pem` 与 `~/.cloudflared/config.yml` 都不存在，`cloudflared tunnel login` / `tunnel create` / DNS 路由这三步必须由域名持有者本人完成。**2026-09-16 已改用 ngrok 固定域名完成**，见下方公网部署一节。
- [x] **生产数据基线：2026-09-28 明确接受当前 Demo 数据。** 验收后库内保留早期演示账号、验收探针、37 篇帖、23 条评论和 966 条评审日志，作为作品集展示数据；不做清库，也不把这份数据描述成干净生产基线。
- [x] `GRAFANA_ADMIN_PASSWORD` 目前与 `BOOTSTRAP_ADMIN_PASSWORD` 是同一个值，上线前应各自轮换。**2026-09-28 复核：两者已不同。**

### 发布与验收记录（2026-09-28，`20260928-02`）

> 范围：修复新帖在创建事务提交前触发 AI 评审、导致 `REVIEWING` 标记被清回的竞态，并重新发布本机全栈。
> 结论：**发布与公网黑盒验收均通过。**

- [x] 代码合并：PR [#18](https://github.com/shing26/nexus-vibe/pull/18) 合并到 `master`，合并提交 `e724b45`。
- [x] CI：master 运行 [#36408231358](https://github.com/shing26/nexus-vibe/actions/runs/36408231358) 全部通过，包括后端 414 用例、前端 33 用例 + lint + build、告警桥 28 条、提交的 `Dockerfile` 构建与镜像 smoke-run。
- [x] 发布 tag：`APP_TAG=20260928-02`，`GIT_REVISION=e724b45`；镜像 `nexus-vibe-app:20260928-02` 与 `nexus-vibe-web:20260928-02` 已重建，`docker compose up -d --no-build app web` 后两个容器均读该 tag。
- [x] 本机多阶段构建仍受 Docker Hub 的 `maven:3.9-eclipse-temurin-21` metadata 问题阻塞；本次发布使用宿主 Maven/npm 产物 + 已存在的官方 runtime 基础镜像完成。**CI 构建才是提交 Dockerfile 的权威验证**，本次 CI 的 Docker image build 已通过。
- [x] 运行时健康：`app` healthy，`/actuator/health/deps` 的 `db`、`redis`、`elasticsearch`、`llm` 全部 `UP`。
- [x] 公网黑盒验收：`https://qualifier-discuss-marry.ngrok-free.dev` 注册 → 发帖 → 轮询 AI 评论通过；验收时间 `2026-09-28T18:19:37+08:00`，探针帖 `2104516266387906562`，`aiReviewed=1`、`aiReviewScore=5`，AI 评论 `2104516346104848386`（`userId=999`、`status=1`、长度 615）。
- [x] 验收产物：`scratch/final-acceptance-20260928.json`（machine-local，不入库）。
- [x] README 一致性修正：测试 badge 与 Testing 段更新为 `414 Java + 33 frontend`；运行描述改为 compose-local Ollama；AGENTS 的验证计数同步更新。
- [x] **2026-10-01 更正**：上面这条竞态修复的实现方式（listener 改 `@TransactionalEventListener(AFTER_COMMIT)`）经审查后被推翻——它让池饱和时的 fail-closed 失效，已改为在 publisher 侧等提交后再派发（[ADR-0014](../adr/0014-agent-dispatch-defers-at-the-publisher-not-the-listener.md)）。竞态本身仍已修复，变化的是实现位置。`20260928-02` 镜像里是旧实现，下次发布才会带上修正。

## 待执行（需用户确认）

- [x] 部署已按上面这一节在本机执行（应用层）；仍需用户提供飞书 webhook 并完成 Cloudflare Tunnel 登录后，公网发布才算完成。


## 容器与升级路径（R5，2026-09-15，分支 `codex/http-contract-and-product-loop`）

- [x] `Dockerfile` 运行时阶段建 `appuser`（uid/gid 10001，`--no-create-home`、`nologin`），jar 用 `--chown` 落盘，`/app`、`/app/uploads`、`/app/logs` 一并 `chown`，最后 `USER appuser`。8080 不是特权端口，非 root 不需要任何额外放行。
- [x] `docker/nginx/nginx.conf` 去掉 `upstream { server app:8080; }`：那串名字是在**配置加载期**解析的，冷启动时 app 容器还没建出来，nginx 就以 `host not found in upstream` 退出，全靠 `restart: unless-stopped` 把自己救回来——静态站跟着一起消失。改成 `resolver 127.0.0.11 valid=10s` + 变量 `proxy_pass`，解析发生在请求期。代价写进了配置文件：OSS nginx 对变量后端用不了 `keepalive`，每个代理请求新建一条到 app 的连接。
- [ ] **一次性卷属主迁移（升级必做，全新安装不需要）**：Docker 只在命名卷**为空**时用镜像里的属主初始化它。开发机与任何已部署主机上的 `nexus-vibe_app-uploads` / `nexus-vibe_app-logs` 都是 root:root，换镜像不会改它们。后果在 2026-09-16 被演练量出来，比这一条原先写的严重：JVM 打不开 `/app/logs/nexus-vibe.json` 时，Spring Boot 会把 logback 记录下来的失败升级成 `IllegalStateException`，在 `prepareEnvironment` 阶段退出——容器不是降级，是四分钟重启十次、`/actuator/health` 一次都没答过、公网整站消失。现在的镜像在 entry point 里先探一次目录：可写就用 `/app/logs`，不可写就退回 `/tmp/nexus-logs` 并在 stderr 打一条 `WARN: /app/logs is not writable by uid 10001 …`，站点照常服务，代价是那段时间的 JSON 日志不跨容器存活；上传目录不可写仍然是运行时 500。所以这一步不是可选清理，而是升级之前应该先跑的那一步。在项目所在主机上跑一次，`<project>` 是 compose 项目名（默认目录名 `nexus-vibe`，演练里是 `nexus-drill`）：
      ```
      docker compose stop app
      docker run --rm \
        -v <project>_app-uploads:/uploads \
        -v <project>_app-logs:/logs \
        alpine sh -c 'chown -R 10001:10001 /uploads /logs'
      docker compose up -d app
      ```
      验证：`docker compose exec -T app id -u` 出 `10001`；`docker compose exec -T app touch /app/uploads/probe && docker compose exec -T app rm /app/uploads/probe` 不报错；发一条请求后 `docker compose exec -T app tail -n 1 /app/logs/nexus-vibe.json` 有带 `traceId` 的 JSON 行。
      这一段走的是 `benchmark/observability/drill.ps1` 的 `non-root-app-and-the-root-owned-volume-upgrade` 真路径：它先把两个卷 chown 回 root（并留一个哨兵文件证明没修错卷），再按上面的命令修回来，另外断言「退到 `/tmp` 的日志真的在写」和「重启后 `/app/logs` 的 mtime 前进」。该步骤第一次执行（2026-09-16）是红的，红在 crash loop 那一处；entry point 的目录探测是看完现场之后才加的。
- [ ] `web` 的 `depends_on` 保持 `service_started`，**不要**改 `service_healthy`：那也能消掉 nginx 的启动竞态，但代价是 app 真死的时候连静态页一起起不来，正是 ADR-0007 要避免的失败形态。
- [ ] 本轮不动 `nginx-unprivileged`：它要换监听端口（80→8080）、compose 映射、日志路径三处，值得单独一轮带验证的改动，而不是顺路捎带。`web` 容器仍以 root 运行 nginx master（worker 是 `nginx` 用户），这一条如实记为未完成。

## 公网部署（2026-09-16，方向 A · 面试作品）

> 结论：**已上线**。地址 `https://qualifier-discuss-marry.ngrok-free.dev`，
> 本机 `docker compose` 全栈 + ngrok 隧道。下面每条都是实测，不是计划。

- [x] **选 ngrok 而不是 Cloudflare Tunnel 的原因**：`cloudflared tunnel create` 需要先 `login`，
  而命名隧道要往 `nexus-vibe.shing26.is-a.dev` 写一条 CNAME——本机没有该子域的 DNS 编辑权
  （`cert.pem` 与 `~/.cloudflared/config.yml` 都不存在，且 is-a.dev 公共注册库里查不到 `shing26.json`）。
  ngrok 免费层提供账号绑定的固定 dev domain，重启不变，且完全不碰 DNS。
- [x] **代价如实记下**：该域名与 `nexus-vibe.shing26.is-a.dev`、`localhost:8080` 一起写进
  `CORS_ALLOWED_ORIGINS`，少了任何一项前端都会"页面能开、所有 API 403"。这条已写进 README，
  因为浏览器控制台里它长得像站点坏了。
- [x] **ngrok 免费层的插页实测清楚了**：一个从没见过该域名的浏览器会先看到 ngrok 的
  "Visit Site" 警告页（2900 字节，标题为空），点一次后写入 `abuse_interstitial` cookie，
  7 天内不再出现。API 客户端不受影响；浏览器导航**无法**用
  `ngrok-skip-browser-warning` 头绕过，因为导航不能带自定义头。
- [x] 公网暴露面：`/` 200、`/api/v1/channels` 200 且返回真实 JSON、`/actuator/health` 200；
  `/actuator/prometheus`、`/actuator/health/deps`、`/actuator/info` 全部 **404**。
- [x] 真实浏览器端到端（Playwright，公网地址）：过掉插页 → 首页标题 `Nexus-Vibe`（29913 字节真实页面）
  → 浏览器 `fetch('/api/v1/channels')` 拿到真实数据 → 注册 → 登录 → **发帖成功**
  → 跳到 `/post/2100108239693271041` → 异步 **AI 评审写回评分 5**，
  日志里 `agent-llm-1` 与请求线程共享同一 `traceId`。
- [x] 隧道常驻脚本入库：`scripts/tunnel-ngrok.ps1`（同一域名不会起第二份）。
- [ ] **开机自启未做**：`Register-ScheduledTask` 被系统拒绝（需要管理员权限，我没有自行提权），
  所以隧道目前是手工进程。机器重启后需重跑 `pwsh scripts/tunnel-ngrok.ps1`，
  或由管理员执行 README 里那条 `schtasks` 命令。
- [x] **落地页 / 免登录示例档案（A4）已完成（2026-09-28）**：访客能看到首页并直接读到一份被策展的 AI 评审样本——
  该样本由真实管线录制，`benchmark/showcase/` 保存生成脚本；访客不需要先注册发帖才能看到它。
- [ ] **真人实证（A5）未做**：这是方向 A 里唯一"没有新数据产生"的一项，按 ADR-0009 维持不做。

## OPS-1 / OPS-2 收口（2026-09-17）

> 结论：**两张票都关了**，下面每条都是当天实测。OPS-2 的公网地址是 ngrok 的
> `https://qualifier-discuss-marry.ngrok-free.dev`，**不是票面写的 `nexus-vibe.shing26.is-a.dev`**；
> 替换原因与代价在上一节，票面原文留在 `docs/tickets/next-cycle-backlog.md` 里没有擦掉。
> 当天还撞出并修掉一个会吞掉**所有**告警的真缺陷，见 OPS-1 的第 4 条。

### OPS-1 真实飞书投递

- [x] **正向**：一条带签名的测试告警真的进了群 —— 2026-09-17 02:30:31（容器时钟，UTC；本机 +08 是
      10:30:31）。飞书应答 `{"StatusCode":0,"StatusMessage":"success","code":0,"msg":"success"}`，
      群里出现 `[Nexus-Vibe] alerting: Nexus-Vibe OPS-1 delivery check`。
- [x] **负向**：故意用错密钥时，桥把飞书的拒绝**报了出来而不是吞掉**。从一个只改
      `FEISHU_ALERT_SECRET` 的临时容器打 `/notify`，拿回 HTTP `502`，正文与日志同为
      `code=19021 msg=sign match fail or timestamp is not within one hour from current time`。
      命令（验完即删）：
      ```
      docker run -d --name feishu-wrong-secret --network nexus-vibe_nexus-net \
        --env-file .env -e FEISHU_ALERT_SECRET=deliberately-wrong-secret nexus-alert-bridge:local
      docker exec nexus-app curl -sS -o - -w '\nHTTP %{http_code}\n' -X POST \
        http://feishu-wrong-secret:8080/notify -H 'Content-Type: application/json' \
        --data-binary '{"state":"alerting","title":"OPS-1 negative check","alerts":[]}'
      docker logs feishu-wrong-secret   # 期望含 "[alert-bridge] refused: ... code=19021 ..."
      ```
- [x] `19021` 的文案自带"**或**时钟偏超过一小时"的歧义，所以同一分钟内用**正确**密钥发同一条载荷作了
      对照，成功送达。同一个时钟既签得出有效签名，错密钥那次拿到的 `19021` 就只能是签名不符。
- [x] **这条负向检查不是"跑一下"就完了**：第一次跑它时五次尝试全部死在
      `_ssl.c:993: The handshake operation timed out`。那不是一个网络抖动，是一个会丢掉**所有**告警的真缺陷：
      `open.feishu.cn` 有 20 个 A 记录，其中一个接受 TCP 握手后把 TLS 黑洞掉，而
      `urllib.request.urlopen` 只认 TCP 那一步是否成功，认定了就不换。修法、实机对照与"这次没有证明的"
      见 `docs/research/alert-bridge-address-fallback-2026-09.md`。
      **"拒绝会被报出来"这个断言能成立，前提是先修掉那个把拒绝挡在外面的东西。**

### OPS-2 公网地址

- [x] SPA over HTTPS：`https://qualifier-discuss-marry.ngrok-free.dev/` → 200 `text/html`，
      `<title>Nexus-Vibe | AI 开发者社区</title>`，是真 index.html 而不是 ngrok 插页。
- [x] **POST 到同一个域名能打到 API**：`POST /api/v1/auth/login`（错口令）→ 401
      `{"code":401,"message":"Invalid username or password.","data":null}`；
      `POST /api/v1/auth/register`（空体）→ 400 带四条校验明细。两条都用无效载荷，没有新建账号。
- [x] 公网探测：`/actuator/prometheus`、`/actuator/health/deps`、`/actuator/info` 全部 **404**；
      `/actuator/health` → 200 `{"status":"UP"}`。
- [x] `docker compose ps`：只有 `web` 有宿主发布端口（`0.0.0.0:8080->80`）；`db` / `redis` /
      `elasticsearch` 都是"暴露但不发布"（published 为 0）。
- [x] GitHub 仓库 homepage 指向 `https://qualifier-discuss-marry.ngrok-free.dev`（用 `gh repo view` 读回确认）。

> 探测口径：ngrok 免费层对**浏览器导航**会插一页警告，命令行探测必须带
> `ngrok-skip-browser-warning: true`，否则每个路径都会"返回 200"，那一轮测量就没有任何意义。

## 发布与验收记录（2026-11-02，`20261102-01`）

> 范围：重新发布本机全栈，带上 PR #26（AI 融合轮：评论安全检查、Prompt 专属评审、@ai-agent 提及）
> 与 PR #27（前端打磨：焦点可见性、审计反馈、首页分页等）。机器曾关机重启，docker 栈是从零拉起的。
> 结论：**发布与公网验收通过；环境侧撞掉并修复两处故障，记录如下。**

- [x] 代码基线：`master` 合并提交 `a516f0d`（含 #26、#27），CI 两侧全绿后合并。
- [x] 发布 tag：`APP_TAG=20261102-01`，`GIT_REVISION=a516f0d`；`nexus-vibe-app:20261102-01` 与
      `nexus-vibe-web:20261102-01` 由宿主产物 + scratch 的 runtime 装配 Dockerfile 构建
      （多阶段构建依旧受 Docker Hub 拉取故障阻塞，本次表现为匿名 HEAD 请求 401，
      与 2026-09-16 记录的 metadata 超时是同一条环境故障链）。
- [x] **环境故障一（Docker Desktop 拒绝启动）**：`com.docker.backend` 在初始化 Inference manager /
      Secrets Engine 时对陈旧 AF_UNIX socket 文件（`%LOCALAPPDATA%\Docker\run\dockerInference`、
      `%LOCALAPPDATA%\docker-secrets-engine\engine.sock`）执行 remove 失败即退出。这些条目由强杀
      `com.docker.backend` 产生，处于任何权限都删不掉、重启也清不掉的损坏状态；父目录改名可以绕开
      （10-29 的 `run.codex-backup-*` 目录名是同一次事故的遗迹）。本次的解法：重启后由用户手删
      `Docker\run`（其中由崩溃实例重建的 socket 是健康的，删掉后 Docker 自启重建一切正常）；
      `EnableDockerAI=false` 与猜测的 `EnableSecretsEngine` 键均无效，如实记录。
      **教训：永远不要对运行中的 `com.docker.backend` 使用 Stop-Process——先 `docker compose down`。**
- [x] **环境故障二（Docker Hub 匿名拉取 401）**：宿主上旧基础镜像与 `20260928-02` 旧发布镜像已不存在
      （回滚镜像链断了，见下一条），重新拉取时 `registry-1.docker.io` 匿名 HEAD 全部 401。
      解法：改走 `docker.m.daocloud.io` 镜像源拉取 mysql:8.0 / elasticsearch:7.17.24 / ollama:latest /
      grafana:11.1.4 / prometheus:v2.53.2 / python:3.12-alpine / temurin:21-jre / nginx:1.27-alpine，
      本地 retag 回官方名；构建用 `DOCKER_BUILDKIT=0`（BuildKit 即使镜像在本地也会先查 registry 元数据）。
- [x] **回滚目标缺失，如实记录**：宿主机上没有保留最近两个 `APP_TAG` 的镜像（`20260928-02` 已不在），
      发布纪律中"回滚窗口内禁止 prune"这一条在前一轮的某个时点被打破。本次不补建旧镜像；下一次发布起
      恢复保留最近两个 tag 的纪律。
- [x] `docker compose --profile monitoring up -d --no-build`：9 个容器全部 Up
      （db / redis / es / ollama healthy；app / web / prometheus / grafana / alert-bridge 运行中）。
- [x] 运行时健康：`/actuator/health` → `{"status":"UP"}`；容器内 `/actuator/health/deps` 的
      db、elasticsearch、llm、redis 全部 UP；LLM 指向 compose 内 `ollama:11434/v1`，模型 `qwen2.5:3b`
      （命名卷持久化的那份，与 `.env` 的 `LLM_MODEL` 一致）。`app` 日志无 `/app/logs` 不可写回退警告，
      卷属主迁移状态保持。
- [x] 镜像标签核对：两个容器 `Config.Image` 均为 `*:20261102-01`，`org.opencontainers.image.revision=a516f0d`。
- [x] 公网黑盒验收（带 `ngrok-skip-browser-warning: true`）：SPA `/` → 200 且 `<title>Nexus-Vibe | AI 开发者社区`；
      `/api/v1/channels` → 200 真实 JSON；`/actuator/health` → UP；
      `/actuator/prometheus` → 404（公网面收敛未被破坏）。CORS 三源（`localhost:8080`、
      `nexus-vibe.shing26.is-a.dev`、`qualifier-discuss-marry.ngrok-free.dev`）与隧道域名配对未变。
- [x] 隧道由 `scripts/tunnel-ngrok.ps1` 手工进程提供，开机自启仍未做（历史遗留，见上节）。

## 发布与验收记录（2026-11-14，`20261114-01`）

> 范围：重新发布本机全栈，带上 PR [#36](https://github.com/shing26/nexus-vibe/pull/36)
> （前端打磨第三轮九项 + ADR-0019）与 PR [#37](https://github.com/shing26/nexus-vibe/pull/37)
> （R3-2：迁移演练覆盖全部迁移对）。此前机器因 Docker 损坏 socket 修过两轮 chkdsk 并重启。
> 结论：**发布通过（本机全栈全绿）；公网黑盒验收在本机侧无法完成——两条本地网络路径当前
> 都到不了 ngrok 域名，隧道会话本身已建立，如实记录。**

- [x] 代码基线：`master` 合并提交 `6b69fe1`（#36、#37 已合并）；#37 在 CI 全绿（四项 pass，
      Docker image build 按检测任务判定 skip）后按"盯一轮、绿灯才合"的方式条件合并。
- [x] 发布 tag：`APP_TAG=20261114-01`，`GIT_REVISION=6b69fe1`；宿主产物
      （`mvn -DskipTests -Djacoco.skip=true package` + `npm run build`）+ scratch 的
      `Dockerfile.app-release`/`Dockerfile.web-release` 装配（`DOCKER_BUILDKIT=0`，多阶段构建仍受
      Docker Hub 拉取故障阻塞，与 09-16/11-02 是同一条环境故障链）。两容器 `Config.Image` 为
      `nexus-vibe-{app,web}:20261114-01`，`org.opencontainers.image.revision=6b69fe1`。
      **`-Djacoco.skip` 说明**：`-DskipTests` 时 JaCoCo 的 check 会按 0% 覆盖率挂掉（AGENTS.md
      记录过这个交互）；同一提交的全量覆盖率已由 #37 的 CI 后端 job 验证通过，这里跳过的只是
      发布构建里的本地重复。
- [x] **数据卷完好，未做恢复**：出厂重置没有清掉命名卷。起库后实测 17 用户 / 37 帖 / 23 评论 /
      966 评审日志，与 2026-09-28 验收时定下的演示基线一致。`E:\nexus-backups\20260918-135855`
      不需要也不应该恢复——那份 dump 先于 QA 数据删除，恢复它会把已清的账号和帖子带回来。
- [x] 运行时健康：9 个容器全部 Up（db / redis / es / ollama healthy；app healthy 且日志无
      `/app/logs` 回退警告，卷属主迁移状态保持）；`/actuator/health` UP，容器内
      `/actuator/health/deps` 的 db / elasticsearch / llm / redis 全部 UP。
- [x] 新增公面核对：`GET /api/v1/status/capabilities` → 200 `{"data":[]}`（ADR-0019 的闭合词表，
      一切健康时为空表——这是健康形状，不是缺陷）；`/actuator/prometheus` 与
      `/actuator/health/deps` 公开面 404 收敛未破；`/api/v1/posts` 200。
- [x] 回滚目标：宿主机保留 `20261102-01` 与 `20261114-01` 两个 tag 的镜像（上轮发布的"最近两个
      tag"纪律恢复执行）。
- [x] 隧道：`scripts/tunnel-ngrok.ps1` 起的 ngrok agent 会话建立（13:25:43，前两次
      `lookup connect.ngrok-agent.com: i/o timeout` 后第三次成功；agent 与边缘
      `52.220.69.60:443` 连接存活），`started tunnel` 日志在案。
- [x] **隧道端到端已验证（绕过 DNS 的定点探测）**：腾讯 DoH（doh.pub）给出域名的真实边缘 IP
      （13.158.194.126 等）后，`curl --proxy --connect-to` 以正确 SNI 直连**两个不同的边缘 IP**
      （13.158.194.126 与 18.139.9.214），都拿回本栈的 200：`/actuator/health` →
      `{"status":"UP"}`，`/` → 真实 SPA（`<title>Nexus-Vibe | AI 开发者社区</title>`）；
      ngrok agent 日志同期出现真实的 `join connections` 流量。域名在边缘侧已绑定且服务正常。
      **共域隐患记一笔**：本机另一个项目 moa-gateway 的飞书回调测试脚本
      （`D:\HermesData\moa-gateway\test_feishu_challenge.py`）指向同一个保留域名的
      `/feishu/event` 路径——ngrok 不按路径路由，两个项目不能同时共用一个免费域名；为
      moa-gateway 起 ngrok 会把本隧道踢掉（或其自身拿到 `ERR_NGROK_3121`）。moa-gateway 需要
      自己的公网入口（如它实际使用的 Tailscale），那条测试脚本里的常量迟早要改。
- [x] **上线后首个功能缺陷与修复：线上库 schema 缺 0008/0009**。用户报告"评论不能发送"，复现为
      `POST /api/v1/comments` → 500，日志 `Unknown column 'sentiment' in 'field list'`。根因：数据卷
      从出厂重置中幸存，但其 schema 停在 20260928-02——**0008/0009 从未跑在这个卷上**（R3-2 预演的
      正是这一步；无 schema 版本表，卷的历史由 dump 日期 + 探针判断，本次探针三对象全缺）。修复按
      纪律执行：先手工 mysqldump 备份到 `E:\nexus-backups\20261114-pre-migrate\`
      （205KB，"Dump completed" 尾标在，SHA256 前缀 `a057a6077a4e36b5`；迁移前 23 评论 / 37 帖），
      再升序应用 `migrate-0008-add-comment-safety.sql` 与 `migrate-0009-add-comment-sentiment.sql`
      （演练过的同一对文件），三对象复核齐全；此后评论创建 200、`sentiment=0` 落库、中文 UTF-8 无损、
      `AiCommentSafetyCheckListener` 对新评论正常触发（探针评论被安全流水线判有害并隐藏——流水线
      活着）。探针账号与探针评论已清除，库回到 23 评论；维护者本人 11-14 注册的 `shing426` 保留。
      **教训**：卷幸存 ≠ schema 是最新的；"卷的历史"必须在每次发布时用探针核对，这正是 DB-1
      （schema 版本表）反复出现在 backlog 上的原因。
- [ ] **待执行（2026-12-03 版本部署时）：`migrate-0010-add-post-rejection-reason.sql`**。线上卷可能还没有
      `vibe_post.reject_reason` / `rejected_at` / `rejected_by` 三列。按 `docs/runbook/restore.md` 第 4 节规则：
      先备份，再升序应用该迁移，并用探针核对三列齐全；预演命令与结果记录在本轮 PR 的验证正文。
- [ ] **公网访问被解析器层挡住（外部条件，不是栈）**：手机实测"找不到服务器"（DNS 失败）。
      诊断结论：`*.ngrok-free.dev` 的 DNS 记录在权威侧健康（腾讯 DoH 对本域名与随机子域都答
      Status 0、TTL 60 的边缘 IP），但**大陆侧解析器对这个 zone 间歇性 SERVFAIL**——阿里 DoH
      在同一次诊断里先对随机子域解析成功、随后连随机子域一起全 SERVFAIL（RA=false 的策略性
      拒答形状）；本机直连 DNS 与手机运营商 DNS 同病。本机用户层代理（`127.0.0.1:31180/31181`）
      对 baidu 正常（200）但对 ngrok 域名失败，另占去早期两次 400/000 的假象——那些不是栈的
      答案。栈在 `localhost:8080` 的等效探测全部通过。09-28 与 11-02 两次发布时公网都可达，
      说明这是最近才出现的解析器侧行为；**手机换用腾讯 DNS（119.29.29.29）后仍然打不开**
      ——拦截不止 DNS 一层，SNI/TLS 层大概率也在拦。ngrok 域名在大陆被间歇性过滤是已知
      现象，本轮从 DNS 层深入到了 TLS 层。是否等待自愈、或迁移隧道方案（ngrok 付费自定义
      域名 / Cloudflare Tunnel——后者受限于没有 is-a.dev 的 DNS 编辑权），留给维护者决定；
      在此之前，边缘定点探测是"栈完好"的既存证据。**本机侧的解法（2026-11-14）**：直连
      `13.158.194.126:443`（腾讯 DoH 给出的边缘 IP）+ 正确 SNI 实测可达且未被 SNI 拦，
      唯一坏的是本机 DNS 解析，故往本机 hosts 写入
      `13.158.194.126 qualifier-discuss-marry.ngrok-free.dev` 后本机浏览器可正常打开公网地址
      （不经代理）。这是机器本地条目：边缘 IP 可能轮换，届时用
      `https://doh.pub/dns-query?name=qualifier-discuss-marry.ngrok-free.dev&type=A` 重查并更新；
      它不改变外部访客的处境。
- [x] 环境故障链补记（Docker Desktop 启动崩溃循环，比 11-02 的记录多一层）：**崩溃本身会把
      刚建好的 socket 留成死 ReparsePoint**，下次启动在第一个死 socket 处再崩溃，循环自我喂养
      （`engine.sock` → `dockerInference` → 新 `engine.sock`）。`chkdsk C: /f` 修复过一次
      （修后该文件首次变得可删），提权 + 停 WSLService 也删不掉的是另一种。绕行方案不变：
      停净进程后把父目录改名（本轮留下 `run.broken-20261114-*` 与
      `docker-secrets-engine.broken-20261114-045626`），空目录由 Docker 自建重建。

## 发布与运维记录（2026-11-15，`20261115-01`）

- [x] 代码基线：`master` 合并提交 `8daefc7`（PR #39，core-loop-corrections 轮）。验收链路完整：
      契约冻结（`plans/core-loop-corrections.md`）→ 独立 worktree 实现 → 独立 Verifier 重跑
      （`mvn -B test` 539/0/0/0，契约 1–11 全 PASS，证据绑 `c2fe9c3`）→ 人审签收 → CI 五项
      全绿后合并。该提交已含 ADR-0021（入口原文存储、出口转义）。
- [x] 发布 tag：`APP_TAG=20261115-01`，`GIT_REVISION=8daefc7`；宿主产物
      （`mvn -DskipTests -Djacoco.skip=true package` + `npm run build`）+ scratch 的
      `Dockerfile.app-release`/`Dockerfile.web-release` 装配（`DOCKER_BUILDKIT=0`，同 09-16 /
      11-02 / 11-14 的环境故障链）。`-Djacoco.skip` 说明同上轮：同一提交的全量覆盖率已由
      #39 的 Verifier 本机重跑与 CI 双重验证，这里跳过的只是发布构建里的本地重复。
      两容器 `Config.Image` 为 `nexus-vibe-{app,web}:20261115-01`，
      `org.opencontainers.image.revision=8daefc7`。
- [x] **存量工件修复（ADR-0021 的运维步骤，合并签收后执行）**：前置备份
      `E:\nexus-backups\20261114-pre-migrate\`（205KB，dump 尾标在，SHA256 前缀
      `a057a6077a4e36b5`）核实在位后，`fix-escaped-content-artifacts.ps1` 先对线上卷
      dry-run（7/37 帖 + 2/23 评论含 `&lt;`/`&gt;`/`&amp;&amp;` 工件，零写入），再
      `-Apply`：pass 1 改 7+2 行，修后 0 工件，pass 2 改 0+0（幂等证明）。修复前样本含
      4 个并发计数器演示帖与 2 条 AI 评审评论。反例帖 id `2096843254191030274` 修复后经
      线上 API 读回 `a < b and c > d`（存储→JSON→公面全链路字节保真）。
      独立 `&amp;` 有意不修（markdown 渲染等价，代码围栏内会二次破坏）；jsoup 整段删除的
      泛型内容不可恢复，已在脚本报告书面记录。
- [x] 运行时健康：9 容器全部 Up（app healthy；deps 的 db / elasticsearch / llm / redis
      全 UP；日志无 `/app/logs` 回退警告，卷属主状态保持）；`/actuator/health` UP；
      `GET /api/v1/status/capabilities` → 200 `{"data":[]}`；`/api/v1/posts` 200；
      `/actuator/health/deps` 公面 404 收敛未破。
- [x] 回滚目标：宿主机保留 `20261102-01`、`20261114-01`、`20261115-01` 三个 tag 的镜像
      （最近两个 tag 纪律之上多留一个，不删）。

## 发布与运维记录（2026-11-28，`20261128-01`）

- [x] 代码基线：`master` `e96c706`，含 #66（两份 prompt 的漂移测量）、#67（结构化输出 +
      内容寻址去重 + 熔断/归档）、#68（版本化 golden set + eval harness）、#69
      （evidence anchoring）。合并前记录：三份独立 Verifier PASS，CI 七项检查全绿；
      本机 `mvn -B test` 602、`ai-service` 82、eval harness 38。本轮只发布，未改代码，
      因此没有重跑这三套测试。
- [x] 发布 tag：`APP_TAG=20261128-01`，`GIT_REVISION=e96c706`；`.env` 从
      `20261127-02`/`8daefc7` 更新。运行时另改两项 AI 配置：`AI_LLM_TIMEOUT=60s`
      （本机 CPU 热路径实测 20–53 s，30 s 必然超时），并新增
      `AI_SERVICE_READ_TIMEOUT=200s`。后者是 `.env.example` 写明的
      `AI_LLM_TIMEOUT × 3 + backoff < AI_SERVICE_READ_TIMEOUT` 不变量：60 s × 3 = 180 s，
      停在默认 120 s 时服务只容得下一次尝试，冷启动必 504。200 s 仍低于 240 s 的评审 lease。
- [x] 构建路径：本机 `docker compose build` 仍因容器内 Maven/npm 镜像不可达失败
      （AGENTS.md 记录的环境故障，CI 是 Docker 构建权威）。沿用宿主机产物 +
      `scratch/release-20261128` 的运行时层装配：以三个 `20261127-02` 镜像为底座，
      `COPY` 新产物并写入标签，`nexus-ai` 重新 `USER 10001`。
      - `nexus-vibe-app:20261128-01` → `sha256:651c1f2fc255…`
        （label `version=20261128-01`，`revision=e96c706`）
      - `nexus-vibe-web:20261128-01` → `sha256:f4dcd809cb55…`
      - `nexus-ai-service:20261128-01` → `sha256:a84f344574e3…`
      宿主产物与镜像内文件 SHA256 一致：app `05be0bda…f8f60`、ai `3471b1dc…3ba1506`、
      web `42fb21bd…2df132`。标签由构建参数写入，不是供应链证明；`e96c706` 的构建权威是 CI。
- [x] 切换：`docker compose -p nexus-vibe --project-directory D:\Nexus-Campus
      -f D:\Nexus-Campus-deploy\docker-compose.yml up -d --no-build app ai web`；
      db/redis/es/ollama 未重建。补上 200 s 读超时后单独 recreate 了一次 `app`（约 25 s 恢复）。
- [x] 运行时健康：10 容器 Up；`app`/`ai` healthy；`/actuator/health` → UP
      （groups `deps`/`servable`），`deps` 的 db / elasticsearch / llm / redis 全 UP；
      `nexus-ai:/readyz` → `{"status":"ready"}`。`llm: UP` 由应用侧 `AiServiceClient` 经
      compose 网络探测 `http://ai:8000/readyz` 得出，而 `/readyz` 又要求 provider probe
      通过，所以这一条覆盖 app → ai → ollama 三跳。
- [x] 公网入口（ngrok）：`/` 200 / 0.96 s；`/api/v1/posts?page=1&size=1` 200
      （app 重启后首探 2.12 s，37 帖）；带 `Origin` 的响应回显
      `Access-Control-Allow-Origin: https://qualifier-discuss-marry.ngrok-free.dev`；
      `/api/v1/status/capabilities` → `{"data":[]}`。浏览器 UA 会先看到 ngrok 的
      `ERR_NGROK_6024` 提示页，curl 不会；不是站点故障。
- [x] AI 服务实调（容器内直连 `:8000`，带 `X-AI-Service-Key`；所有 200 响应均为
      `X-Prompt-Version: eb5421e62edc`）：
      - 热路径：200 / 53.1 s，score 2 / low，`evidence` 1 条
        `String password = "hunter2";`，`startLine=2,endLine=2`，`evidenceRejected=0`，
        `repaired=false`。
      - 同 body 重放：0.03 s 返回同一 payload（含原始 `latencyMs=53111`），
        `ai_review_dedup_total{outcome="hit"}=1`。
      - 冷启动 + 旧 120 s 读超时：60.3 s 后 504 `model_timeout`；Ollama 侧同一请求
        1m0s→500。
      - 冷启动 + 200 s 读超时（`ollama stop qwen2.5:3b` 后实测）：第一次 60 s 500，
        第二次 28.2 s 200，服务 89.0 s 返回 200。重试阶梯在冷启动下能自愈，前提是预算
        容得下第二次尝试。
      - 另一内容热路径：200 / 20.7 s，score 8 / high，`evidenceRejected=5`、
        `evidence=[]`（模型给的 5 条引文全部未通过原文校验被丢弃）。同一响应
        `approved=true` 与 high 不一致，属单样本模型质量问题，不是服务回归；
        `AI_EVIDENCE_REQUIRED=false` 是当前默认，空证据 verdict 仍会被接受。
      - 指标终值：`ai_provider_calls_total` success 3 / error 3；
        `ai_review_requests_total` success 3 / error 0 / invalid 0；dedup hit 1 / miss 5。
        504 记在 provider 计数器，不在 `ai.review.requests{outcome="error"}`——观测口径的
        已知缺口。
- [x] 回滚目标：宿主机保留 `nexus-vibe-app:20261127-02`（`c45ff8809308`）、
      `nexus-vibe-web:20261127-02`（`416b9c4d0570`）、
      `nexus-ai-service:20261127-02`（`56c274369840`）。回滚 = `.env` 改回
      `APP_TAG=20261127-02` / `GIT_REVISION=8daefc7`（200 s/60 s 可保留），同样命令
      加 `--no-build`；按 runbook 连探两次，不以 health 变绿为准。
- [x] 证据绑定：记录时生产镜像对应 `e96c706`；`D:\Nexus-Campus` 的
      `git status --short` 仍有 22 个既有无关改动，本轮未改代码、未动它们。

### 这次 smoke 不能证明什么

- 没有在线重跑 20 例 golden set；`docs/research/ai-service-evidence-2026-11-28.md`
  的基线来自另一时间、另一个临时容器。
- 只有一个模型（`qwen2.5:3b`）和 CPU 推理。冷启动首次尝试在这台机器上稳定超过 60 s；
  现在靠第二次尝试自愈，但单次评审从发起到有结果可能接近 2 分钟（不含 reconcile 的
  10 分钟窗口）。
- 没有通过应用公网接口触发一次真实评审（没有 force-review 端点）；app → service 的证据
  是 `llm: UP` 的健康探测，不是一次完整的评审写入与评论渲染。
- `approved` 与 severity 的一致性没有被服务校验；本次 8/high/approved=true 是一个反例
  样本，检测它属于 eval harness 的职责，不属于运行时 gate。

### 后续

- 给 Ollama 设 `OLLAMA_KEEP_ALIVE=-1` 或启动预热，消除冷启动首次超时；否则低流量时段的
  每次 reconcile 仍要先付一次 60 s 失败。
- `ai.review.requests{outcome="error"}` 补上 `model_timeout`，让 504 在评审口径可见。
- 在 `AI_EVIDENCE_REQUIRED=true` 下跑一次完整基线，再决定是否把证据设为必填。
