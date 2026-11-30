# 可选：Chubbyfish 人格锚

大肥鱼原本只显示「任务进行到哪一步」。这个可选能力多加一层：**同一个 agent 在同样任务下，用什么姿态说话**。姿态由本地 [Chubbyfish](https://github.com/williamchen520/Chubbyfish) 计算，大肥鱼只把它显示在气泡里。

默认关闭，开启后失败也不影响原功能（sidecar 不可用就跳过）。

## 为什么不是提示词

「你是一个温柔的人」这类提示词在长对话里会被稀释，也无法解释某一次语气为什么变了。这里用的是**条件概率的姿态模型 + 关系状态**：

- 五维人格基线（审慎 / 委婉 / 追问 / 活跃 / 共情），由 OCEAN 投影而来；
- 六个关系状态（信任 / 好感 / 耐心 / 疲劳 / 安全 / 投入），随反馈更新、有半衰期和硬边界；
- 模式机（normal / defensive / warm / withdrawn），滞回切换，只改权重不改基线；
- 每一步输出 8 个行为姿态上的概率分布，取一个执行，并记录审计。

理论来源是现成的，不是我们发明的：Mischel & Shoda 的 CAPS if–then 签名、Russell 的环形情绪模型、OCC 的评价结构、ALMA/FAtiMA 的指数衰减、以及状态空间模型里的 OU 过程。我们做的是把它们拼成一个**可估计、可审计、有边界**的组件，而不是做一个完整的人。

## 记忆库

大肥鱼不需要保存完整转写。Chubbyfish 只存四类与人格一致性有关的片段：

- 边界（「不喜欢被催」）；
- 承诺（「答应帮你查资料」）；
- 冲突（「上次为这个吵过」）；
- 偏好（「喜欢先给结论」）。

召回按字面重合度取 top-3，作为「相关记忆」注入下一轮指令。这样做的目的不是让 pet 记住一切，而是**不让它忘掉自己说过的话**。全文检索会退化成另一个上下文，反而稀释人格。

## 接口

`POST {endpoint}/v1/decide`

```json
{
  "session_id": "session-…",
  "personality": "chubby_calm",
  "text": "你根本没用"
}
```

返回（节选）：

```json
{
  "behavior": "set_boundary",
  "probs": { "set_boundary": 0.35, "soothe": 0.2 },
  "mode": "defensive",
  "states": { "safety": 0.31, "trust": 0.42 }
}
```

- 只发往 `127.0.0.1`，文本截断 500 字；
- 超时 1.5s，失败静默返回，气泡保持原样；
- 没有新增 npm 依赖，没有新增素材。

## 配置

| 字段 | 默认 | 说明 |
|---|---|---|
| `personaEnabled` | `false` | 开启人格行 |
| `personaEndpoint` | `http://127.0.0.1:8765` | sidecar 地址 |
| `personaId` | `chubby_calm` | 人格 id |

## 限制

- 这是**锚定层**，不是人类仿真：不建模意识、主观体验或完整成长史；
- 记忆是窄口径的（四类片段），不是完整对话记忆；
- 异步调用有一拍延迟：姿态行出现在下一条状态消息里；
- 改 `personaEndpoint` / `personaId` 需要重载插件；
- sidecar 是外部进程，本项目不负责启动它。

## 上游集成建议

当前实现只改 `plugin.js` 的 `session/event` 处理器和气泡 `detail`，不动协议。如果维护者希望长期支持，可以把它提升为正式协议：新增 `PERSONA` 消息类型，helper 用独立字段渲染，避免拼接 `detail`。这需要 Python helper 一起改，所以本次没有做。
