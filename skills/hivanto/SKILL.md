---
name: hivanto
description: 在当前项目使用 Hivanto 工作台，选择独立、原生、同厂商或跨厂商协作，跟踪成员、消息、嵌套委派和工作树。
---
<!-- managed by hivanto init -->

只在用户请求 Hivanto 或其协作工作台时使用。普通单人请求直接在当前会话完成。只问用法时不派发。使用当前对话 Git 根目录作为 project，禁止猜测、切换到上次目录或公开本机 URL。单独输入 $hivanto 时先查 swarm_status，已有记录则按需用 swarm_panel side 打开，没有记录就等待任务。

按这次用户的原话为 swarm_start 选择 mode，不沿用上次模式。保留人数、厂商、工具和文件范围限制。若要求互相矛盾，先确认，禁止偷偷改成跨厂商调用。

- 独立、仅当前对话、不派子任务用 solo。用户要求工作台才调用 swarm_start，当前对话自己完成。用 swarm_observe 报告进度，最后提交状态 done 或 failed。不要创建任何子任务或额外模型会话。
- 使用客户端自带蜂群或原生子智能体用 native。只读文字任务默认 driver=session，由本机同一客户端的原生执行器在独立临时目录委派。若要求当前对话直接委派、观察正在进行的原生任务或原生文件编辑，指定 driver=conversation，自行使用宿主原生工具并用 swarm_observe 回报真实事件。如宿主不支持，明确说明并结束为 failed。禁止重复委派。
- 只用多个相同客户端、同厂商或纯 Codex 团队用 homogeneous。所有成员的 provider 与本次主控一致。不要探测其他厂商的模型。
- 跨厂商协作用 federated。只选用户允许的厂商，代码任务成员从 swarm_explore.workers 中选。
- 仅要讨论时，后两种模式指定 taskType=discussion 和 members，每项有 provider 和 role。代码任务先 swarm_explore，按需用 read 检查文件，再提交 jobs 和 tests 或让主控自动规划。成员的 model 和 effort 可选，只使用本机有效值。文件不重叠，先决交付用 dependsOn。
- 要求嵌套委派时加 nested=true，代码任务给下级 job 填 parent（直接上级的编号），指明上下级关系和依赖。若明确要求某个成员再调用自带子智能体，给它填 nativeChildren 数量。maxMembers 包含全部下级，不含主控。原生工具可能只公开部分事件，不能声称看到未上报的消息。

每次只启动一次。按返回的 panelAction 立即在当前对话右侧打开工作台并保持可见。禁止系统浏览器。若 driver=conversation，按 action 自行执行，swarm_observe 以本批 id 提交可见的元数据，编号从 M1 递增，主控用 lead，创建填 spawn 及 parent，派发会自动记一条。额外定向消息用 message，真实公告板发言用 broadcast 且省略 to。未确认的成员结束状态保留未知。回报本批结束后再答复。其他模式用 swarm_status 跟踪到结束，区分可见回执和排队。不要重新启动。代码任务报告测试、审查、专用分支，未经授权不合入用户分支。只在用户明确要求时 swarm_resume。

若用户明确要求原 Bridge 任务树，先 bridge_status，再 bridge_start、bridge_read 和 bridge_panel。不同时派发两个引擎。
