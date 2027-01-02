# 双面扫描合并工具

https://nocostpdfedit.com/zh/merge-double-sided-scans

## 使用方法

- 配对扫描件的正反面，调整顺序并保存为一个 PDF。所有操作均在此标签页内进行。
- 总计最多 100 页、64 MiB。支持 PDF 或 JPG / PNG。
- 正面 + 反面 · 若最先扫描的是最后一张的反面，请将反面倒序。图示以三张纸为例。
- 预览 → 检查首尾及中间的每一对页面。拖动可互换，用箭头移动，点击可放大。
- 如缺少一面，请在对应纸张处插入空白页或选择“跳过此面”。后续扫描件会下移。每张纸至少要有一个实际扫描面。
- 我已检查页面顺序、旋转方向、空白页及跳过的页面。 → 创建并验证 PDF → 下载 PDF

## 模式

- 两个 PDF
- 一个 PDF，先正面后反面 · 输入第一张反面之前的正面页数。自动模式将总页数除以二并向上取整。
- 两组图片
- 一个 PDF，正反面交替

## 分组设置

- 倒序 · 旋转 · 交换正反面 · 排除
- 空白页 / 跳过此面
- 可能为空白 · 可能重复 · 尺寸不同 · 检查旋转方向
- 提示仅供参考。无 OCR。验证会将已保存的页面与预览比较。只有您能确认阅读顺序。

## 创建并验证 PDF

- 已检查页数、尺寸、旋转方向和渲染预览。
- 不支持带批注或链接的 PDF。
- 不支持已签名、已加密或可填写表单的 PDF。书签和元数据可能会改变。本工具不会移除敏感信息。
- 仅在此标签页内传递合并后的 PDF。合并工具将关闭并停用助手。请先保存副本。
- PDF 隐私检查器 · 批量遮盖 PDF 多页内容 · 合并为一个低于大小限制的 PDF

## 使用 AI 助手

- 可访问浏览器或屏幕的助手可能看到隐私信息。请先使用示例，在关闭助手访问权限后再用新标签页打开个人文件。
- 可选工具只返回设置、计数和进度。无法读取页面、选择文件、批准、下载或传递。
- WebMCP · 使用 AI 助手 → 在此标签页启用助手工具
- 此浏览器不支持直接调用工具。请使用普通控件。

## 工具定义

get_scan_merge_job · set_scan_input_mode · set_stack_order · set_stack_rotation · run_scan_checks · get_scan_summary · preview_scan_merge · navigate_sheet · get_review_progress · verify_merged_pdf · cancel_scan_merge

https://nocostpdfedit.com/tools.json

- [双面扫描合并工具](https://nocostpdfedit.com/zh/merge-double-sided-scans?demo=1)
- [合并 PDF 奇偶页](https://nocostpdfedit.com/zh/merge-odd-even-pdf?demo=1)
- [交错合并 PDF 页面](https://nocostpdfedit.com/zh/interleave-pdf?demo=1)
- [交替合并两个 PDF](https://nocostpdfedit.com/zh/alternate-mix-pdf?demo=1)
- [合并正反面扫描件](https://nocostpdfedit.com/zh/merge-front-back-scans?demo=1)
- [倒排 PDF 偶数页](https://nocostpdfedit.com/zh/reverse-even-pages-pdf?demo=1)
- [隔页旋转 PDF](https://nocostpdfedit.com/zh/rotate-every-other-page?demo=1)
- [用单面扫描仪制作双面 PDF](https://nocostpdfedit.com/zh/single-sided-scanner-to-double-sided-pdf?demo=1)
