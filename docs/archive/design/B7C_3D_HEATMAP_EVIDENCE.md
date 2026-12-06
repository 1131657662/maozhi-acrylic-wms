# B7c-3d 热力图悬停证据索引 · 开发样本库克隆

源库 `maozhi_dev_sample` 只读。使用一致性快照克隆到 `maozhi_heat_real_5cebeeca8f861ee7`，启动取证 API 前逐表核对 58 张基表行数一致，其中 `stock_journal` 有 841 行。另核对克隆库的 12 个触发器与指向本库的兼容视图。API 连接该克隆库，沿用缺省 `app_meta.go_live_date`，由聚合层返回最早流水日 `2026-05-08`，`goLiveSource=earliest-movement`。[隔离与逐表计数](../../../.local/evidence/b7c-3d/clone.json)

实际路由为 `http://127.0.0.1:5174/dashboard?fromDay=2026-08-01&toDay=2026-08-31&basis=posted`。入账视图的 183 日窗口为 2026-03-02 至 2026-08-31，实测正值 36 日、负值 51 日、零值 29 日、起点前未知 67 日。两种视口均使用 Chromium `158.0.8127.18`、DPR 1、缩放 100%。每张图先核对当前页面返回的逐日数据，再悬停对应日历单元格并核对绘制出的全部 tooltip 文字。[接口返回的热力数据](../../../.local/evidence/b7c-3d/heatmap.json) · [浏览器逐图记录](../../../.local/evidence/b7c-3d/capture.json)

| 日期与状态 | 日合计（吨） | 入库（吨） | 出库（吨） | 悬停证据 |
|---|---:|---:|---:|---|
| 2026-05-28 正值 | +62.1640 | 67.2625 | −5.0985 | [1440×960](../../../.local/evidence/b7c-3d/positive-1440x960.png) · [1280×800](../../../.local/evidence/b7c-3d/positive-1280x800.png) |
| 2026-05-08 负值 | −21.3315 | 0.0000 | −21.3315 | [1440×960](../../../.local/evidence/b7c-3d/negative-1440x960.png) · [1280×800](../../../.local/evidence/b7c-3d/negative-1280x800.png) |
| 2026-05-07 起点前 | 未知 | — | — | [1440×960](../../../.local/evidence/b7c-3d/unknown-1440x960.png) · [1280×800](../../../.local/evidence/b7c-3d/unknown-1280x800.png) |

5 月 7 日的 tooltip 显示日期和「未知：系统可核验起点之前的日期不可核验」。在该跨起点窗口，页面同时展示已知日的实际收发与窗口级的「无法验证」提示。

| PNG | 摄于 2026-11-19（上海时间） | SHA-256 |
|---|---|---|
| `positive-1440x960.png` | 07:52:27.646 | `ff69e77f9765ebf05ab830987f42517b37e64b71e3d60047c785a8d19eca4a78` |
| `negative-1440x960.png` | 07:52:27.830 | `5a3d570b83e9b1eb71823dfd503ca49db084b58d45e2604e1302130bfd3358a4` |
| `unknown-1440x960.png` | 07:52:28.016 | `88be6540d176ce3b6b131063e9edf3d066c6d05065d37c4be2882bf1567d234c` |
| `positive-1280x800.png` | 07:52:30.255 | `5459339a32462ce30b9b62477b3c65352b4194467522c1ce47533a5238bf75d5` |
| `negative-1280x800.png` | 07:52:30.421 | `ef3d36890dd3c629df3dcbb94f303b423a54b77e0c256f89b21b6bd44dc7c838` |
| `unknown-1280x800.png` | 07:52:30.586 | `3967624b1d8cf0f166d952cf6b45c2ee8e22c930d4c60fc64f4a033b72cf9371` |

六份 PNG 的实际尺寸与文件哈希均已复核。上海时间 07:53:52 删除本次克隆库后，按完整库名查询 `information_schema.schemata` 返回 0 行。截图和运行日志按项目约定仅保存在 `.local/evidence/b7c-3d/`。[删除复核结果](../../../.local/evidence/b7c-3d/cleanup.json)
